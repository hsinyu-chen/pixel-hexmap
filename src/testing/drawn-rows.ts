import type { Rgb } from '../tile-pixels.js';
import type { Pen, Summit } from '../tile-summits.js';

/** A row of a summit as it was painted, `west` and `east` of its middle, with the colour and the share of each pixel from its west end. */
export interface DrawnRow {
  readonly west: number;
  readonly east: number;
  readonly pixels: readonly { readonly i: number; readonly color: Rgb; readonly share: number }[];
}

/** What `draw` paints of `summit` with a pen that reaches everywhere: its rows from the tip down, and its shadow, null without one. */
export function drawnRows(draw: (summit: Summit, scale: number, pen: Pen) => void, summit: Summit, scale = 1): { readonly rows: readonly DrawnRow[]; readonly shadow: DrawnRow | null } {
  const byUp = new Map<number, { i: number; color: Rgb; share: number }[]>();
  draw(summit, scale, { west: -Infinity, east: Infinity, low: 0, high: Infinity, put: (i, up, color, share) => byUp.set(up, [...byUp.get(up) ?? [], { i, color, share }]) });
  const rowOf = (pixels: DrawnRow['pixels']): DrawnRow => ({ west: -pixels[0].i, east: pixels[pixels.length - 1].i, pixels });
  const rows = [...byUp].filter(([up]) => up > 0).sort(([a], [b]) => b - a).map(([, pixels]) => rowOf(pixels));
  const shadow = byUp.get(0);
  return { rows, shadow: shadow ? rowOf(shadow) : null };
}
