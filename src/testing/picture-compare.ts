import { changedBox } from '../tile-change.js';
import type { Land } from '../tile-land.js';
import { landPainter } from '../tile-paint.js';
import { emptyPixels, type Pixels } from '../tile-pixels.js';
import { wholeBox, type PixelBox } from '../tile-scene.js';

/** The box {@link changedBox} finds between two lands, all of its steps taken at once. */
export function changedBetween(before: Land, next: Land): PixelBox | null {
  const steps = changedBox(before, next);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** The whole picture of `land`, painted at once. */
export const wholePicture = (land: Land): Pixels => landPainter(land)(wholeBox(land.scene));

/** Gives the land `landOf` makes for a name with its whole picture, painted only the first time the name is asked for. */
export function paintedOnce(landOf: (name: string) => Land): (name: string) => { readonly land: Land; readonly picture: Pixels } {
  const known = new Map<string, { readonly land: Land; readonly picture: Pixels }>();
  return name => {
    const before = known.get(name);
    if (before) return before;
    const land = landOf(name);
    const shown = { land, picture: wholePicture(land) };
    known.set(name, shown);
    return shown;
  };
}

/** Where a part of a picture has its top left pixel. */
type Corner = Pick<PixelBox, 'left' | 'top'>;

/** The pixels of a picture, each as one number. */
export function pixelWords({ data }: Pick<Pixels, 'data'>): Uint32Array {
  return new Uint32Array(data.buffer, data.byteOffset, data.length / 4);
}

/** The first pixel `part` has otherwise than `whole`, in which it lies at `left`, `top`, as its `x,y` in `whole`; null for none. */
function differenceIn(part: Pixels, whole: Pixels, { left, top }: Corner): string | null {
  const [own, all] = [pixelWords(part), pixelWords(whole)];
  for (let y = 0, at = 0; y < part.height; y++) {
    const row = (top + y) * whole.width + left;
    for (let x = 0; x < part.width; x++, at++) {
      if (own[at] !== all[row + x]) return `${left + x},${top + y}`;
    }
  }
  return null;
}

/** The `x,y` of the first pixel two pictures differ at, or their sizes when those do; null for none. */
export function firstDifference(a: Pixels, b: Pixels): string | null {
  if (a.width !== b.width || a.height !== b.height) return `${a.width} × ${a.height} and ${b.width} × ${b.height} pixels`;
  return differenceIn(a, b, { left: 0, top: 0 });
}

/**
 * The `pieces` that `paint` paints otherwise than they are in `whole`, a picture whose top left pixel is at `corner`, each
 * with the `x,y` of its first pixel that differs, counted from that corner.
 */
export function differingPieces(paint: (piece: PixelBox) => Pixels, pieces: Iterable<PixelBox>, whole: Pixels, corner: Corner = { left: 0, top: 0 }): string[] {
  const differing: string[] = [];
  for (const piece of pieces) {
    const { left, top, right, bottom } = piece;
    const part = paint(piece);
    const isWhole = part.width === right - left && part.height === bottom - top;
    const at = isWhole ? differenceIn(part, whole, { left: left - corner.left, top: top - corner.top }) : `${part.width} × ${part.height} pixels`;
    if (at !== null) differing.push(`${left},${top} to ${right},${bottom}: ${at}`);
  }
  return differing;
}

/** How many pixels two pictures of one size differ at, and the `x,y` of those that are not in `box`. */
export function differencesOutside(box: PixelBox, a: Pixels, b: Pixels): { readonly count: number; readonly outside: readonly string[] } {
  const [before, after] = [pixelWords(a), pixelWords(b)];
  const outside: string[] = [];
  let count = 0;
  for (let y = 0, at = 0; y < b.height; y++) {
    for (let x = 0; x < b.width; x++, at++) {
      if (before[at] === after[at]) continue;
      count++;
      if (x < box.left || x >= box.right || y < box.top || y >= box.bottom) outside.push(`${x},${y}`);
    }
  }
  return { count, outside };
}

/** A picture put together from `parts`, each laid at its place over those before it; empty where none lies. */
export function joinedPicture({ width, height }: Pick<Pixels, 'width' | 'height'>, parts: Iterable<Pixels & Corner>): Pixels {
  const joined = emptyPixels(width, height);
  const words = pixelWords(joined);
  for (const part of parts) {
    const own = pixelWords(part);
    for (let y = 0; y < part.height; y++) words.set(own.subarray(y * part.width, (y + 1) * part.width), (part.top + y) * width + part.left);
  }
  return joined;
}

/** FNV-1a of `bytes`. */
export function hashOf(bytes: Iterable<number>): string {
  let hash = 0x811c9dc5;
  for (const byte of bytes) hash = Math.imul(hash ^ byte, 0x01000193) >>> 0;
  return hash.toString(16).padStart(8, '0');
}
