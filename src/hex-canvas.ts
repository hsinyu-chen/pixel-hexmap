import { putPixels } from './canvases.js';
import { FilterCanvas } from './filter-canvas.js';
import { HdrLights, assertBrightness } from './hdr-lights.js';
import { insideOf, joinedBox, litScene, pictureSize, wholeBox, type HexScene, type PixelBox } from './hex-scene.js';
import { MapCanvases, type FilterPart, type MapSnapshot } from './map-canvases.js';
import { shownFilters, type MapFilter } from './map-filter.js';
import { FIRST_PIECE_PIXELS, pacedPixels, pacedSteps, pageTurn, type Pace } from './page-turn.js';
import { changedBox, movingBox } from './tile-change.js';
import { Land } from './tile-land.js';
import { frontPainter, piecesOf, waterPainter } from './tile-paint.js';
import { CELL_SIDE } from './tile-recipe.js';
import { WATER_FRAMES } from './tile-water.js';

/** How many canvases {@link HexCanvas.paintWater} takes, one for each frame of the water after the one in the picture. */
export const WATER_CANVASES = WATER_FRAMES - 1;

/** How long painted pieces wait for the next ones: after any change of a canvas the browser hands all of it to the screen anew. */
const SHOW_MS = 100;
/** How long the map stays as it is before its water is painted, which takes far longer than a change of a few cells. */
const CALM_MS = 300;

/**
 * Paints maps on a canvas, whose size in pixels it sets. A map is painted piece by piece, each as large as the time the last
 * one took allows, giving the page a turn after each, and only where it differs from what is painted already.
 *
 * `onWater` is told once for each map, when all of it is there: the part of the picture that water can move in, in pixels, or null for none, also where the cells are
 * too small for waves. It is not told of a map that ends before that, nor of one with the same picture, over which the water goes on. As soon as the picture changes
 * the water of the one before is taken off its canvases. A map with a pattern that is `lit` changes too as it gets dark or light, and is told of again.
 */
export class HexCanvas {
  /** The map that was asked for last. */
  private asked: HexScene | null = null;
  /** The land on the canvas, but for the part still {@link unpainted}. */
  private shown: Land | null = null;
  private unpainted: PixelBox | null = null;
  private readonly landPace: Pace = { pixels: FIRST_PIECE_PIXELS, showEvery: SHOW_MS };
  private painting = new AbortController();
  /** The painting that goes on, with all that belongs to it; null for none. */
  private showing: Promise<boolean> | null = null;
  private readonly map: MapCanvases;
  private readonly filters: FilterCanvas;
  private readonly hdr: HdrLights;
  private laying = new AbortController();
  /** Shows the painted pieces of the land that wait. */
  private showWaiting: () => void = () => undefined;

  /** The land and the box of the water while all of the picture is on the canvas. */
  private water: { readonly land: Land; readonly box: PixelBox } | null = null;
  private waves: readonly HTMLCanvasElement[] = [];
  private flowing = new AbortController();
  private readonly onWater: (box: PixelBox | null) => void;
  private isDisposed = false;

  constructor(canvas: HTMLCanvasElement, { onWater = () => undefined }: { readonly onWater?: (box: PixelBox | null) => void } = {}) {
    this.map = new MapCanvases(canvas);
    this.filters = new FilterCanvas(this.map);
    this.hdr = new HdrLights(this.filters);
    this.filters.onLaid = box => void this.hdr.draw(box);
    this.onWater = onWater;
  }

  /**
   * Paints `scene`, and ends the painting of the one before. The filters of {@link setFilters} go on lying over it, and change on their canvas together with
   * each piece of the map. Resolves to whether all of it is on the canvas, and the filters on theirs: not once another map ends it. Rejects when it could not be painted,
   * and the next one is then painted all of it.
   */
  show(scene: HexScene): Promise<boolean> {
    if (this.isDisposed) return Promise.resolve(false);
    this.asked = scene;
    return this.paintNext(async signal => {
      // Whoever changes the map faster than it is painted sees it change all the same.
      this.showWaiting();
      await this.paint(scene, signal, (box, isFirst) => {
        const size = pictureSize(scene);
        const isEmpty = this.map.fit(size) || isFirst;
        return this.filters.follow(scene, size, box, isEmpty);
      }, () => signal.aborted);
    });
  }

  /**
   * Puts `snapshot`, the {@link snapshot} of a canvas with `scene` on it, on this one at once in place of what is painted there, and goes on from it as {@link show} does.
   * It is only read. The filters over the whole map lie over it at once, those over some of its cells as soon as they are painted, and so does what shines through them
   * where the snapshot has none of that; it resolves then as `show` does. Throws, with nothing changed, where `snapshot` has not the size of the picture of `scene`;
   * whether it is that one is not looked at.
   */
  restore(scene: HexScene, snapshot: MapSnapshot): Promise<boolean> {
    if (this.isDisposed) return Promise.resolve(false);
    if (!(snapshot instanceof MapCanvases)) throw new Error('Only what `snapshot` gave can be restored.');
    const [size, { width, height }] = [pictureSize(scene), snapshot.picture];
    if (width !== size.width || height !== size.height) throw new Error(`The snapshot is ${width} × ${height} pixels, the picture of the scene ${size.width} × ${size.height}.`);
    this.painting.abort();
    // What waits is of the map before.
    this.showWaiting = () => undefined;
    this.dropWater();
    this.shown = null;
    this.map.take(snapshot);
    this.filters.startOver(size);
    this.asked = scene;
    const land = this.shown = new Land(this.map.isLit ? litScene(scene) : scene);
    this.unpainted = null;
    // Whoever is told of the water may show another map at once, or dispose of this.
    const goingOn = this.goOn();
    this.tellWater(land);
    return goingOn;
  }

  /**
   * A copy of what is on the canvas, to be shown again with {@link restore}, with as much of what filters need as is painted: nothing where none were laid. null while
   * not all of a map is there: before {@link show} resolves to true, while a map with a `lit` pattern changes its colours as it gets dark or light, and after {@link dispose}.
   */
  snapshot(): MapSnapshot | null {
    return this.shown && !this.unpainted ? this.map.snapshot() : null;
  }

  /**
   * Lays `filters` over the map, the first at the bottom, on a `canvas` of their own that is shown right above that of the map, or as a texture over it in an
   * engine; it gets the size of the picture. A null among them is passed over, and an empty list takes all of them away.
   *
   * The first filters over a map that is there already lie there once what shines on it is painted, piece by piece, which takes about as long as the map did. From then on a
   * change of a filter over the whole map lies there at once and costs next to nothing, ten times a second too. One over some `cells` is painted first, unless there was
   * one with the same array, colour and opacity before; until all of them are painted those before stay in their place. While the list is empty maps are painted as if there
   * never were filters, but what shines is kept, and the next filters wait only for the part of the map that changed since. Where the ground has a pattern that is `lit`
   * the map is painted anew there, piece by piece, once the filters that bring its other colour lie over it.
   *
   * The filters stay for every map that is shown after them, and a new part of it is never there without them. Called before the first map they come with it; called
   * while one is painted, what has to be painted for them comes once that is done. Cells that the map does not have count for nothing.
   *
   * Resolves to whether all of them lie there: not without a map or once other filters came, and what is left then comes with the next map; nor after {@link dispose}. Rejects,
   * with nothing changed, where a filter is wrong. The canvas changes only until this or {@link show} has resolved.
   */
  async setFilters(canvas: HTMLCanvasElement, filters: readonly (MapFilter | null)[]): Promise<boolean> {
    if (this.isDisposed) return false;
    const shown = shownFilters(filters);
    if (canvas === this.map.picture || canvas === this.hdr.canvas) throw new Error('The filters take another canvas than the map and the HDR lights.');
    this.laying.abort();
    const { signal } = this.laying = new AbortController();
    this.filters.take(canvas, shown, !this.shown);
    if (this.shown) this.filters.lay();
    while (!signal.aborted) {
      if (this.showing) await this.showing.catch(() => false);
      else if (!this.shown) return false;
      else if (this.filters.isLaid && this.hasItsColors()) return true;
      // Goes on however often other filters come, which would never lie there if each of them began it anew.
      else await this.goOn();
    }
    return false;
  }

  /**
   * Makes what shines on the map brighter than white, as far as the screen can: lit windows, neon, lava. `canvas` is one of its own on the page that nothing was drawn on, shown right above
   * that of the filters with `pointer-events: none`; it gets the size of the picture, and holds only what is added to the light there. `brightness`, from 1, is how many times as much light
   * a lamp gives as without. null takes the lights off their canvas. They stay for all maps and filters after that, and are there where a filter has `lights`.
   *
   * Resolves to whether the lights are HDR now, by day too, when there are none: not in a browser without WebGPU or its extended tone mapping, on a screen that has HDR turned off, with a map
   * too large for the graphics card, for null, once this is called again, nor after {@link dispose}. The canvas is empty then, and the map looks as it does without. Lights that the graphics card loses come back by themselves once. It goes by the screen from then on:
   * `matchMedia('(dynamic-range: high)')` tells a page when that changes, and whether to offer the lights at all. Rejects, with nothing changed, where the canvas or `brightness` is wrong.
   *
   * These are many small bright points on a dark map. A screen whose pixels each shine by themselves, an OLED, shows them best, and a Mini LED one with many zones does well. On an LCD with few zones or
   * none, as many a QLED is, the dark around them turns grey or gets a halo. No browser tells which kind it is, so give people a way to turn the lights off.
   */
  async setHdrLights(canvas: HTMLCanvasElement | null, { brightness = 3 }: { readonly brightness?: number } = {}): Promise<boolean> {
    if (this.isDisposed) return false;
    assertBrightness(brightness);
    if (canvas && (canvas === this.map.picture || canvas === this.filters.canvas)) throw new Error('The HDR lights take another canvas than the map and its filters.');
    return this.hdr.take(canvas, brightness);
  }

  /**
   * Paints the later frames of the water, each on one of `canvases`, which get the size of the box `onWater` was told, once
   * the map has stayed as it is for a moment. To show them in turn, and so make the water move, is left to you.
   * Resolves to whether all of them are painted: not without water, before the picture is done, or once that changes or the water is cleared.
   */
  async paintWater(canvases: readonly HTMLCanvasElement[]): Promise<boolean> {
    this.clearWater();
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

  /**
   * Puts on `canvas` what of the map in `box` is in front of somebody whose feet are at the height `feet`, for you to show in the same place right above their picture: the
   * trees, mountains, houses and walls with their foot further south, with their shadows, and what floats above all of these. The rest is empty. Both are in pixels of the picture, `box` in whole ones; `canvas`
   * gets the size of `box`. Returns whether there is anything, which need not hide them.
   *
   * Somebody with their feet under the middle of `box` who is on a way up a mountain is not hidden by what carries that: only by what hides the way there too. On a bridge
   * they are hidden by what stands on it further south, a railing or a tower, not by the bridge itself. That is drawn higher than the ground it goes over: `feet` are where they would be on that.
   *
   * It is of the map that is there now: call it again once they moved, and once {@link show} or {@link restore} resolves. While a map is painted it is wrong where that is not there yet. Before the first map and after {@link dispose} there is nothing.
   * Throws where `box` has no whole pixels, or `feet` is no number.
   */
  paintInFront(canvas: HTMLCanvasElement, box: PixelBox, feet: number): boolean {
    const { left, top, right, bottom } = box;
    if (![left, top, right, bottom].every(Number.isInteger) || right <= left || bottom <= top) throw new Error(`A box is in whole pixels and has at least one, not ${JSON.stringify(box)}.`);
    if (!Number.isFinite(feet)) throw new Error(`The height of the feet is a number of pixels, not ${feet}.`);
    if (canvas === this.map.picture) throw new Error('What is in front takes another canvas than the map.');
    [canvas.width, canvas.height] = [right - left, bottom - top];
    const { shown } = this;
    if (!shown) return false;
    const { side } = shown.scene;
    const hidden = frontPainter(shown)(box, feet, shown.wayAt({ x: (left + right) / 2 / side, y: feet / side }));
    if (!hidden) return false;
    putPixels(canvas, hidden, 0, 0);
    const context = canvas.getContext('2d');
    if (context) {
      context.globalCompositeOperation = 'source-in';
      context.drawImage(this.map.picture, -left, -top);
      context.globalCompositeOperation = 'source-over';
    }
    return true;
  }

  /** Stops the painting of the water and empties its canvases, whose width is 0 then; the picture stays. */
  clearWater(): void {
    this.flowing.abort();
    // Safari holds on to the pixels of a canvas that is gone from the page until it has none.
    for (const canvas of this.waves) canvas.width = 0;
    this.waves = [];
  }

  /**
   * Stops all painting for good, and gives the memory back that it holds beside the picture, and with it the frames of the water. What is on the canvases of the map and of
   * its filters stays there, but the HDR lights go. The promises of {@link show}, {@link restore}, {@link setFilters}, {@link setHdrLights} and {@link paintWater} that are still open resolve to false, as does every later one.
   */
  dispose(): void {
    this.isDisposed = true;
    this.painting.abort();
    this.laying.abort();
    this.dropWater();
    this.hdr.dispose();
    this.filters.dispose();
    this.map.guides.drop();
    this.shown = this.asked = null;
    // These two hold on to the last map.
    this.showWaiting = () => undefined;
    this.flowing = new AbortController();
  }

  /** Paints what the filters over the map on the canvas still need. */
  private goOn(): Promise<boolean> {
    return this.paintNext(() => Promise.resolve());
  }

  /** Paints a map by `paint` in place of what is painted, then what the filters over it still need. */
  private paintNext(paint: (stop: AbortSignal) => Promise<void>): Promise<boolean> {
    this.painting.abort();
    const { signal } = this.painting = new AbortController();
    const painted = async () => {
      try {
        await paint(signal);
        return !signal.aborted && await this.finish(signal);
      } catch (e) {
        this.shown = null;
        throw e;
      } finally {
        if (this.painting.signal === signal) this.showing = null;
      }
    };
    return this.showing = painted();
  }

  /** Paints what is left of what the filters need, and then the map in the colours it has under them; returns whether all is there: not once `stop` is aborted. */
  private async finish(stop: AbortSignal): Promise<boolean> {
    // Other filters can come, and other colours with them, while either is painted.
    while (this.shown && this.asked) {
      if (!await this.finishFilters(this.shown, () => stop.aborted)) return false;
      if (this.hasItsColors()) return true;
      // What the filters need goes by none of the colours.
      await this.paint(this.asked, stop, () => [], isLit => stop.aborted || isLit !== this.filters.areLit);
      if (stop.aborted) return false;
    }
    return false;
  }

  /** Whether all patterns on the canvas have the colours that go with the filters. */
  private hasItsColors(): boolean {
    return !this.unpainted && (this.map.isLit === this.filters.areLit || !this.asked || litScene(this.asked) === this.asked);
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

  /** Paints `scene`, in the colours that go with the filters, where it differs from what is on the canvas. `follow` readies the rest for the box that is painted, and gives what the filters need there and is painted along. It ends at the next piece once `isOver`, which is told whether it paints the `lit` colours. */
  private async paint(scene: HexScene, stop: AbortSignal, follow: (box: PixelBox, isFirst: boolean) => readonly FilterPart[], isOver: (isLit: boolean) => boolean): Promise<void> {
    const isLit = this.filters.areLit;
    const land = new Land(isLit ? litScene(scene) : scene);
    const changed = this.shown ? await pacedSteps(changedBox(this.shown, land), stop) : { result: wholeBox(scene) };
    // Stopped before it knew what to paint, it leaves the canvas and what is noted of it as they were.
    if (!changed || stop.aborted) return;
    const box = joinedBox(this.unpainted, changed.result, scene);
    const isFirst = !this.shown;
    this.unpainted = box;
    this.shown = land;
    this.map.isLit = isLit;
    if (!box) return;
    this.dropWater();
    const along = follow(box, isFirst);
    const { guides } = this.map;
    const paints = [this.map.painter(land, along.includes(guides)), ...along.filter(part => part !== guides).map(part => part.painter(land))];
    let shown: PixelBox | null = null;
    await this.paintPieces(box, this.landPace, () => isOver(isLit), piece => {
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
      if (!left) this.tellWater(land);
    }, showWaiting => {
      this.showWaiting = showWaiting;
    });
  }

  /** Takes the water of the picture there is away, before that changes. */
  private dropWater(): void {
    this.clearWater();
    this.water = null;
  }

  /** Notes and tells the water of `land`, whose picture is done. */
  private tellWater(land: Land): void {
    const box = land.scene.side === CELL_SIDE ? movingBox(land) : null;
    this.water = box && { land, box };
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
