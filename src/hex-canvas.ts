import { FIRST_PIECE_PIXELS, pacedPixels, pacedSteps, pageTurn } from './page-turn.js';
import { changedBox, movingBox } from './tile-change.js';
import { Land } from './tile-land.js';
import { landPainter, piecesOf, waterPainter } from './tile-paint.js';
import type { Pixels } from './tile-pixels.js';
import { TILE_SIDE } from './tile-recipe.js';
import { joinedBox, pictureSize, wholeBox, type PixelBox, type TileScene } from './tile-scene.js';
import { WATER_FRAMES } from './tile-water.js';

/** How many canvases {@link HexCanvas.moveWater} takes, one for each frame of the water after the one in the picture. */
export const WATER_CANVASES = WATER_FRAMES - 1;

/** How long painted pieces wait for the next ones: after any change of a canvas the browser hands all of it to the screen anew. */
const SHOW_MS = 100;
/** How long the map stays as it is before its water is painted, which takes far longer than a change of a few cells. */
const CALM_MS = 300;

/** How many pixels the next piece of a picture has. */
interface Pace {
  pixels: number;
}

/** Puts `pixels` on `canvas` with their top left corner at `left`, `top`; nothing on a canvas that gives no 2D context. */
export function putPixels(canvas: HTMLCanvasElement, { width, height, data }: Pixels, left: number, top: number): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const image = context.createImageData(width, height);
  image.data.set(data);
  context.putImageData(image, left, top);
}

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
  private readonly landPace: Pace = { pixels: FIRST_PIECE_PIXELS };
  private painting = new AbortController();
  /** Shows the painted pieces of the land that wait. */
  private showWaiting: () => void = () => undefined;

  /** The land and the box of the water while all of the picture is on the canvas. */
  private water: { readonly land: Land; readonly box: PixelBox } | null = null;
  private waves: readonly HTMLCanvasElement[] = [];
  private flowing = new AbortController();

  constructor(private readonly canvas: HTMLCanvasElement, private readonly onWater: (box: PixelBox | null) => void = () => undefined) {}

  /**
   * Paints `scene`, and stops what is painted of the one before. Resolves to whether all of it is on the canvas: not once it
   * is stopped. Rejects when it could not be painted, and the next one is then painted all of it.
   */
  async show(scene: TileScene): Promise<boolean> {
    this.painting.abort();
    const { signal } = this.painting = new AbortController();
    try {
      // Whoever changes the map faster than it is painted sees it change all the same.
      this.showWaiting();
      await this.paint(scene, signal);
      return !signal.aborted;
    } catch (e) {
      this.shown = null;
      throw e;
    }
  }

  /**
   * Puts `picture`, the one `scene` was painted to before, on the canvas at once in place of what is painted there, and goes
   * on from it as {@link show} does. It is only read, and can be the canvas itself. Throws, with nothing changed, where it has
   * not the size of the picture of `scene`; whether it is that one is not looked at.
   */
  showKept(scene: TileScene, picture: HTMLCanvasElement | OffscreenCanvas | ImageBitmap): void {
    const { width, height } = pictureSize(scene);
    if (picture.width !== width || picture.height !== height) throw new Error(`The kept picture is ${picture.width} × ${picture.height} pixels, that of the scene ${width} × ${height}.`);
    this.painting.abort();
    // What waits is of the map before.
    this.showWaiting = () => undefined;
    this.setWater(null);
    this.shown = null;
    if (picture !== this.canvas) {
      // Also takes away what the page set on the context, which `drawImage` would go by.
      [this.canvas.width, this.canvas.height] = [width, height];
      this.canvas.getContext('2d')?.drawImage(picture, 0, 0);
    }
    this.shown = new Land(scene);
    this.unpainted = null;
    this.setWater(this.shown);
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
    await this.paintPieces(box, { pixels: FIRST_PIECE_PIXELS }, signal, piece => {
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
    this.stopWater();
  }

  private async paint(scene: TileScene, stop: AbortSignal): Promise<void> {
    const land = new Land(scene);
    const changed = this.shown ? await pacedSteps(changedBox(this.shown, land), stop) : { result: wholeBox(scene) };
    // Stopped before it knew what to paint, it leaves the canvas and what is noted of it as they were.
    if (!changed || stop.aborted) return;
    const box = joinedBox(this.unpainted, changed.result, scene);
    this.unpainted = box;
    this.shown = land;
    if (!box) return;
    this.setWater(null);
    this.resize(scene);
    const paint = landPainter(land);
    await this.paintPieces(box, this.landPace, stop, piece => {
      const pixels = paint(piece);
      return () => putPixels(this.canvas, pixels, piece.left, piece.top);
    }, left => {
      this.unpainted = left;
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

  /** Setting the size of a canvas empties it, even to the one it has. */
  private resize(scene: TileScene): void {
    const { width, height } = pictureSize(scene);
    if (this.canvas.width === width && this.canvas.height === height) return;
    this.canvas.width = width;
    this.canvas.height = height;
  }

  /**
   * Paints `box` by `paint`, which returns what shows the piece, or null for one with nothing to show. `shown` is told
   * what is left each time pieces were shown, null at the end, and `waits` what shows those painted since.
   */
  private async paintPieces(
    box: PixelBox,
    pace: Pace,
    stop: AbortSignal,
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
      if (last || end - shownAt >= SHOW_MS) showWaiting();
      await pageTurn();
      if (stop.aborted) return;
    }
  }
}
