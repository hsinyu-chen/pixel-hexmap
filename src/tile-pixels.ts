import { clamp } from './tile-values.js';

/** An RGBA image, row by row from the top left. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** Gives back the memory of pixels that nothing uses any more, in browsers that can: a page makes so little else that its garbage would lie around for long. */
export function letGo({ data: { buffer } }: Pick<Pixels, 'data'>): void {
  (buffer as ArrayBufferLike & { transfer?(length: number): ArrayBuffer }).transfer?.(0);
}

export type Rgb = readonly [r: number, g: number, b: number];

/** What colours are darkened with. */
export const BLACK: Rgb = [0, 0, 0];

/** Gives what a colour of a recipe is drawn in. */
export type Ink = (color: string) => Rgb;

/** The parts of a colour written as `#rrggbb`, from 0 to 255. What is written otherwise is not looked at, and gives some other colour. */
export function rgbOf(color: string): Rgb {
  const value = parseInt(color.slice(1), 16);
  return [value >> 16, value >> 8 & 255, value & 255];
}

/** `rgb` as `#rrggbb`, each part rounded and kept in range. */
export function colorOf(rgb: Rgb): string {
  return `#${rgb.map(part => Math.round(clamp(part, 0, 255)).toString(16).padStart(2, '0')).join('')}`;
}

export function mixed(a: Rgb, b: Rgb, t: number): Rgb {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
}

/** How light a colour looks, from 0 to 255. */
export function lightness([r, g, b]: Rgb): number {
  return 0.3 * r + 0.59 * g + 0.11 * b;
}

/** Lays the colour that `color` has from its index `from` on over the pixel at index `at`, hiding `share` of what is there. */
export function layOver({ data }: Pixels, at: number, color: ArrayLike<number>, share: number, from = 0): void {
  const behind = data[at * 4 + 3] / 255 * (1 - share);
  const alpha = share + behind;
  if (alpha === 0) return;
  for (let k = 0; k < 3; k++) data[at * 4 + k] = (color[from + k] * share + data[at * 4 + k] * behind) / alpha;
  data[at * 4 + 3] = alpha * 255;
}

/** Lays the colour that `color` has from its index `from` on over the pixel at index `at` until `share` of it is hidden: only by what is not hidden yet, so that two never hide more than the stronger one. */
export function layUpTo(pixels: Pixels, at: number, color: ArrayLike<number>, share: number, from: number): void {
  const hidden = pixels.data[at * 4 + 3] / 255;
  if (share > hidden) layOver(pixels, at, color, share === 1 ? 1 : (share - hidden) / (1 - hidden), from);
}

export function emptyPixels(width: number, height: number): Pixels {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

/** `pixels` with `room` empty ones more on every side. */
export function padded({ width, height, data }: Pixels, room: number): Pixels {
  const out = emptyPixels(width + 2 * room, height + 2 * room);
  for (let y = 0; y < height; y++) out.data.set(data.subarray(y * width * 4, (y + 1) * width * 4), ((y + room) * out.width + room) * 4);
  return out;
}
