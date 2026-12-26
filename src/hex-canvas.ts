import { FilterCanvas } from './filter-canvas.js';
import { MapCanvases, putPixels, type KeptMap } from './map-canvases.js';
import { shownFilters, type MapFilter } from './map-filter.js';
import { FIRST_PIECE_PIXELS, pacedPixels, pacedSteps, pageTurn, type Pace } from './page-turn.js';
import { changedBox, movingBox } from './tile-change.js';
import { Land } from './tile-land.js';
import { piecesOf, waterPainter } from './tile-paint.js';
import { TILE_SIDE } from './tile-recipe.js';
import { insideOf, joinedBox, pictureSize, wholeBox, type PixelBox, type TileScene } from './tile-scene.js';
import { WATER_FRAMES } from './tile-water.js';

/** How many canvases {@link HexCanvas.moveWater} takes, one for each frame of the water after the one in the picture. */
export const WATER_CANVASES = WATER_FRAMES - 1;

/** How long painted pieces wait for the next ones: after any change of a canvas the browser hands all of it to the screen anew. */
const SHOW_MS = 100;
/** How long the map stays as it is before its water is painted, which takes far longer than a change of a few cells. */
const CALM_MS = 300;

/**
 * Paints maps on a canvas, whose size in pixels it sets. A map is painted piece by piece, each as large as the time the last
 * one took allows, giving the page a turn after each, and only where it differs from what is painted already.
 *
 * `onWater` is told the part of the picture that water moves in, in pixels, as the last piece or a kept picture shows,
 * null when there is none or its cells are too small for waves; and null before the picture changes, which stops the water.
 */
export class HexCanvas {
  /** The land on the canvas, but for the part still {@link unpainted}. */
  private shown: Land | null = null;
  private unpainted: PixelBox | null = null;
  private readonly landPace: Pace = { pixels: FIRST_PIECE_PIXELS, showEvery: SHOW_MS };
  private painting = new AbortController();
  /** The painting that goes on, with all that belongs to it; null for none. */
  private showing: Promise<boolean> | null = null;
  /** How many cells the map shown last has, painted or not. */
  private cells: number | null = null;
  private readonly map: MapCanvases;
  private readonly filters: FilterCanvas;
  private laying = new AbortController();
  /** Shows the painted pieces of the land that wait. */
  private showWaiting: () => void = () => undefined;

  /** The land and the box of the water while all of the picture is on the canvas. */
  private water: { readonly land: Land; readonly box: PixelBox } | null = null;
  private waves: readonly HTMLCanvasElement[] = [];
  private flowing = new AbortController();

  constructor(canvas: HTMLCanvasElement, private readonly onWater: (box: PixelBox | null) => void = () => undefined) {
    this.map = new MapCanvases(canvas);
    this.filters = new FilterCanvas(this.map);
  }

  /**
   * Paints `scene`, and stops what is painted of the one before. The filters of {@link layFilters} go on lying over it, and change on their canvas together with
   * each piece of the map. Resolves to whether all of it is on the canvas, and the filters on theirs: not once it is stopped. Rejects when it could not be painted,
   * and the next one is then painted all of it.
   */
  show(scene: TileScene): Promise<boolean> {
    return this.paintNext(scene, async signal => {
      // Whoever changes the map faster than it is painted sees it change all the same.
      this.showWaiting();
      await this.paint(scene, signal);
    });
  }

  /**
   * Puts `kept`, the {@link copy} of a canvas with `scene` on it, on this one at once in place of what is painted there, and goes on from it as {@link show} does.
   * It is only read. The filters over the whole map lie over it at once, those over some of its cells as soon as they are painted, and so does what shines through them
   * where it was kept without; it resolves then as `show` does. Throws, with nothing changed, where `kept` has not the size of the picture of `scene`; whether it is
   * that one is not looked at.
   */
  showKept(scene: TileScene, kept: KeptMap): Promise<boolean> {
    if (!(kept instanceof MapCanvases)) throw new Error('What is shown again has to be what `copy` gave.');
    const [size, { width, height }] = [pictureSize(scene), kept.picture];
    if (width !== size.width || height !== size.height) throw new Error(`The kept picture is ${width} × ${height} pixels, that of the scene ${size.width} × ${size.height}.`);
    this.painting.abort();
    // What waits is of the map before.
    this.showWaiting = () => undefined;
    this.setWater(null);
    this.shown = null;
    this.map.take(kept);
    this.filters.startOver(size);
    this.shown = new Land(scene);
    this.unpainted = null;
    this.setWater(this.shown);
    return this.goOn(this.shown);
  }

  /**
   * What is on the canvas, to be shown again with {@link showKept}, with as much of what filters need as is painted: nothing where none were laid. Throws while not all
   * of a map is there: wait until {@link show} resolves to true.
   */
  copy(): KeptMap {
    if (!this.shown || this.unpainted) throw new Error('Only a map that is painted to its end can be kept.');
    return this.map.copy();
  }

  /**
   * Lays `filters` over the map, the first at the bottom, on a `canvas` of their own that is shown right above that of the map, or as a texture over it in an
   * engine; it gets the size of the picture. A null among them is passed over, and an empty list takes all of them away.
   *
   * The first filters over a map that is there already lie there once what shines on it is painted, piece by piece, which takes about as long as the map did. From then on a
   * change of a filter over the whole map lies there at once and costs next to nothing, ten times a second too. One over some `cells` is painted first, unless there was
   * one with the same array, colour and share before; until all of them are painted those before stay in their place. While the list is empty maps are painted as if there
   * never were filters, but what shines is kept, and the next filters wait only for the part of the map that changed since.
   *
   * The filters stay for every map that is shown after them, and a new part of it is never there without them. Called before the first map they come with it; called
   * while one is painted, what has to be painted for them comes once that is done. On a map with fewer cells the ones it does not have count for nothing.
   *
   * Resolves to whether all of them lie there: not without a map, once other filters came, or once it is stopped; what is left then comes with the next map. Rejects,
   * with nothing changed, where a filter is wrong. The canvas changes only until this or {@link show} has resolved.
   */
  async layFilters(canvas: HTMLCanvasElement, filters: readonly (MapFilter | null)[]): Promise<boolean> {
    const shown = shownFilters(filters, this.cells);
    if (canvas === this.map.picture) throw new Error('The filters take another canvas than the map.');
    this.laying.abort();
    const { signal } = this.laying = new AbortController();
    this.filters.take(canvas, shown, !this.shown);
    if (this.shown) this.filters.lay();
    while (!signal.aborted) {
      if (this.showing) await this.showing.catch(() => false);
      else if (!this.shown) return false;
      else if (this.filters.isLaid) return true;
      // Goes on however often other filters come, which would never lie there if each of them began it anew.
      else await this.goOn(this.shown);
    }
    return false;
  }

  /**
   * Paints the later frames of the water, each on one of `canvases`, which get the size of the box `onWater` was told, once
   * the map has stayed as it is for a moment.
   * Resolves to whether all of them are painted: not without water, before the picture is done, or once it is stopped.
   */
  async moveWater(canvases: readonly HTMLCanvasElement[]): Promise<boolean> {
    this.stopWater();
    if (!this.water) return false;
    const { land, box } = this.water;
    const { signal } = this.flowing = new AbortController();
    this.waves = canvases;
    for (const canvas of canvases) {
      canvas.width = box.right - box.left;
      canvas.height = box.bottom - box.top;
    }
    await new Promise(resolve => setTimeout(resolve, CALM_MS));
    if (signal.aborted) return false;
    const paint = waterPainter(land);
    await this.paintPieces(box, { pixels: FIRST_PIECE_PIXELS, showEvery: SHOW_MS }, () => signal.aborted, piece => {
      const frames = paint(piece);
      return frames && (() => frames.forEach((pixels, i) => putPixels(canvases[i], pixels, piece.left - box.left, piece.top - box.top)));
    });
    return !signal.aborted;
  }

  /** Stops the painting of the water and lets the pixels of its canvases go; the picture stays. */
  stopWater(): void {
    this.flowing.abort();
    // Safari holds on to the pixels of a canvas that is gone from the page until it has none.
    for (const canvas of this.waves) canvas.width = 0;
    this.waves = [];
  }

  /** Stops all painting. */
  stop(): void {
    this.painting.abort();
    this.laying.abort();
    this.stopWater();
  }

  /** Paints what the filters over `land` still need, which is on the canvas. */
  private goOn(land: Land): Promise<boolean> {
    return this.paintNext(land.scene, () => Promise.resolve());
  }

  /** Paints `scene` by `paint` in place of what is painted, then what the filters over it still need. */
  private paintNext(scene: TileScene, paint: (stop: AbortSignal) => Promise<void>): Promise<boolean> {
    this.painting.abort();
    const { signal } = this.painting = new AbortController();
    this.cells = scene.terrain.length;
    const painted = async () => {
      try {
        await paint(signal);
        return !signal.aborted && this.shown !== null && await this.finishFilters(this.shown, () => signal.aborted);
      } catch (e) {
        this.shown = null;
        throw e;
      } finally {
        if (this.painting.signal === signal) this.showing = null;
      }
    };
    return this.showing = painted();
  }

  /** Paints what is left of what the filters over `land` need, and lays them once that is all; returns whether it is: not when `isOver` before. */
  private async finishFilters(land: Land, isOver: () => boolean): Promise<boolean> {
    // Other filters can come after each piece.
    for (let part = this.filters.unfinished(); part; part = this.filters.unfinished()) {
      await this.paintPieces(insideOf(part.left!, land.scene), part.pace, () => isOver() || this.filters.unfinished() !== part, part.painter(land), left => {
        part.left = left;
      });
      if (isOver()) return false;
    }
    this.filters.finish();
    return true;
  }

  private async paint(scene: TileScene, stop: AbortSignal): Promise<void> {
    const land = new Land(scene);
    const changed = this.shown ? await pacedSteps(changedBox(this.shown, land), stop) : { result: wholeBox(scene) };
    // Stopped before it knew what to paint, it leaves the canvas and what is noted of it as they were.
    if (!changed || stop.aborted) return;
    const box = joinedBox(this.unpainted, changed.result, scene);
    const isFirst = !this.shown;
    this.unpainted = box;
    this.shown = land;
    if (!box) return;
    this.setWater(null);
    const size = pictureSize(scene);
    const isEmpty = this.map.fit(size) || isFirst;
    const along = this.filters.follow(scene, size, box, isEmpty);
    const { guides } = this.map;
    const paints = [this.map.painter(land, along.includes(guides)), ...along.filter(part => part !== guides).map(part => part.painter(land))];
    let shown: PixelBox | null = null;
    await this.paintPieces(box, this.landPace, () => stop.aborted, piece => {
      const puts = paints.map(paint => paint(piece));
      return () => {
        for (const put of puts) put();
        shown = joinedBox(shown, piece, scene);
      };
    }, left => {
      this.unpainted = left;
      for (const part of along) part.left = left;
      if (shown) this.filters.lay(shown);
      shown = null;
      if (!left) this.setWater(land);
    }, showWaiting => {
      this.showWaiting = showWaiting;
    });
  }

  /** Notes and tells the water of `land`, whose picture is done; null while the picture changes. */
  private setWater(land: Land | null): void {
    this.stopWater();
    const box = land && land.scene.side === TILE_SIDE ? movingBox(land) : null;
    this.water = land && box ? { land, box } : null;
    this.onWater(box);
  }

  /**
   * Paints `box` by `paint`, which returns what shows the piece, or null for one with nothing to show. `shown` is told
   * what is left each time pieces were shown, null at the end, and `waits` what shows those painted since.
   */
  private async paintPieces(
    box: PixelBox,
    pace: Pace,
    isOver: () => boolean,
    paint: (piece: PixelBox) => (() => void) | null,
    shown: (left: PixelBox | null) => void = () => undefined,
    waits: (showWaiting: () => void) => void = () => undefined,
  ): Promise<void> {
    let waiting: (() => void)[] = [];
    let shownAt = performance.now();
    let left: PixelBox | null = box;
    const showWaiting = () => {
      if (waiting.length === 0) return;
      const pieces = waiting;
      waiting = [];
      for (const show of pieces) show();
      shownAt = performance.now();
      shown(left);
    };
    waits(showWaiting);
    for (const piece of piecesOf(box, () => pace.pixels)) {
      const start = performance.now();
      const show = paint(piece);
      const end = performance.now();
      // A piece with nothing to show took next to no time, which says nothing about the next one.
      if (show) {
        pace.pixels = pacedPixels((piece.right - piece.left) * (piece.bottom - piece.top), end - start);
        waiting.push(show);
      }
      const rowDone = piece.right === box.right;
      const last = rowDone && piece.bottom === box.bottom;
      left = last ? null : { ...box, top: rowDone ? piece.bottom : piece.top };
      if (last || end - shownAt >= pace.showEvery) showWaiting();
      await pageTurn();
      if (isOver()) return;
    }
  }
}
