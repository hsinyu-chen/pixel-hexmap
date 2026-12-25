import { clamp } from './tile-values.js';

/** An RGBA image, row by row from the top left. */
export interface Pixels {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export type Rgb = readonly [r: number, g: number, b: number];

/** What colours are darkened with. */
export const BLACK: Rgb = [0, 0, 0];

/** Gives what a colour of a recipe is drawn in. */
export type Ink = (color: string) => Rgb;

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

/** Lays `color` over the pixel at index `at`, hiding `share` of what is there. */
export function layOver({ data }: Pixels, at: number, color: Rgb, share: number): void {
  const behind: Rgb = [data[at * 4], data[at * 4 + 1], data[at * 4 + 2]];
  const alpha = share + data[at * 4 + 3] / 255 * (1 - share);
  data.set([...mixed(color, behind, 1 - share / alpha), alpha * 255], at * 4);
}

export function emptyPixels(width: number, height: number): Pixels {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}
