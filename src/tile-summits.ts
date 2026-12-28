import type { Ink, Rgb } from './tile-pixels.js';
import type { PeakShape, RiseShape } from './tile-recipe.js';

/** What the light and the shade on what rises are mixed from, with its own colour. */
export const LIGHT: Rgb = [255, 250, 225];
export const SHADE: Rgb = [14, 10, 14];
/** The colour of the shadow of what stands on the ground. */
export const SHADOW: Rgb = [10, 16, 10];

/** How high what rises stands at most at its normal size, in pixels at 24 a cell. */
export const TALLEST = 66;

/** The outlines of what rises, by what makes each its own. */
export const FORM_KINDS = ['horn', 'leaning', 'left shoulder', 'right shoulder', 'twin'] as const;
export type FormKind = typeof FORM_KINDS[number];

/** How one of many mountains or mounds differs from the others: `blunt` from 0, pointed, to 1, round. */
export interface Form {
  readonly seed: number;
  readonly kind: FormKind;
  readonly blunt: number;
}

/** One top on a foot of its own, in pixels at 24 a cell: `x` and `foot` are the middle of the foot off the middle of the thing it is part of. */
export interface Summit {
  readonly x: number;
  readonly foot: number;
  readonly width: number;
  readonly height: number;
  readonly blunt: number;
  readonly leaning: boolean;
  readonly seed: number;
}

/** What a summit draws itself with, on the pixels from `west` to `east` of its middle and from `low` to `high` above the ground in front of it. */
export interface Pen {
  readonly west: number;
  readonly east: number;
  readonly low: number;
  readonly high: number;
  /** Paints the pixel `i` east of the middle and `up` above the ground, hiding `share` of what is behind it. */
  readonly put: (i: number, up: number, color: Rgb, share: number) => void;
  /** Whether such a pixel shows the rock where a summit has a coloured top; without it none does. */
  readonly isBare?: (i: number, up: number) => boolean;
}

/** How a shape that rises is drawn, and how the props of it stand over their land; heights are shares of the tallest. */
export interface RiseRule {
  /** How wide a prop of normal size is at most, in pixels at 24 a cell, which makes a flat one low. */
  readonly widest: number;
  /** How slowly the props thin out and shrink from the middle of the land outward. */
  readonly spread: number;
  /** The height of a large one at the edge, and what a cell of depth adds to it. */
  readonly high: { readonly least: number; readonly perCell: number };
  /** The least height of a small one between them, and the share of these that is kept. */
  readonly low: { readonly least: number; readonly kept: number };
  /** It is drawn only where its own land shows, not over what lies beside or on that. */
  readonly keepsToLand: boolean;
  /** How far its slopes reach at most to either side of the middle of a summit, in pixels at 24 a cell, and how much further it is drawn, in pixels of the picture. */
  readonly halfSpan: (summit: Summit) => number;
  readonly aside: number;
  /** Gives what draws the summits of a shape in its colours in `ink`, on ground of the colour `ground`, `scale` times as large. */
  readonly drawer: (colors: Pick<PeakShape, 'color' | 'top'>, ground: Rgb, ink: Ink) => (summit: Summit, scale: number, pen: Pen) => void;
}

/** The lesser summit behind the main one of some kinds: its side, of a twin either one by its seed, and its size, the main one's being 1. */
const LESSER: Readonly<Partial<Record<FormKind, { readonly side: -1 | 1 | null; readonly size: number }>>> = {
  'left shoulder': { side: -1, size: 0.6 },
  'right shoulder': { side: 1, size: 0.6 },
  twin: { side: null, size: 0.84 },
};
/** How far apart the two are, in widths of the main one. */
const LESSER_OFFSET = 0.32;
const LESSER_BLUNTER = 0.15;
/** The least height of a main summit that has a lesser one. */
const LEAST_WITH_LESSER = 11;

/** The summits of `shape`, kept to its canvas `width` × `height`, drawn `scale` times as large, the main one last; none for one off the canvas. */
export function summitsOf({ x, y, w, h }: RiseShape, canvas: { readonly width: number; readonly height: number }, scale: number, form: Form): readonly Summit[] {
  const [west, east] = [Math.max(0, x), Math.min(canvas.width, x + w)];
  const [top, bottom] = [Math.max(0, y), Math.min(canvas.height, y + h)];
  if (east <= west || bottom <= top) return [];
  const { seed, kind, blunt } = form;
  const [middle, foot] = [((west + east) / 2 - canvas.width / 2) * scale, (bottom - canvas.height) * scale];
  const [width, height] = [(east - west) * scale, (bottom - top) * scale];
  const main: Summit = { x: middle, foot, width, height, blunt, leaning: kind === 'leaning', seed };
  const lesser = LESSER[kind];
  if (!lesser || height <= LEAST_WITH_LESSER) return [main];
  const { side = null, size } = lesser;
  return [{
    x: middle + (side ?? (seed % 2 === 0 ? -1 : 1)) * width * LESSER_OFFSET,
    foot: foot - 0.5,
    width: width * size,
    height: height * size,
    blunt: Math.min(1, blunt + LESSER_BLUNTER),
    leaning: false,
    seed: seed + 1,
  }, main];
}

/**
 * Draws a summit `height` pixels high row by row from its tip, each reaching as far to the `sides` as that gives, but no less far than the one above it.
 * `rowOf` gives what paints the pixels of a row; it is asked for every one down to the lowest the pen reaches.
 */
export function drawRows(height: number, pen: Pen, sides: (row: number) => readonly [west: number, east: number], rowOf: (row: number, west: number, east: number) => (i: number, isEdge: boolean) => void): void {
  let [west, east] = [0, 0];
  // Wider than none: all of the first row is an edge.
  let [wasWest, wasEast] = [-1, -1];
  for (let row = 0; row < height && height - row >= pen.low; row++) {
    const wide = sides(row);
    [west, east] = [Math.max(west, wide[0]), Math.max(east, wide[1])];
    const paint = rowOf(row, west, east);
    const [first, last] = [-Math.round(west), Math.round(east)];
    for (let i = Math.max(pen.west, first); i <= Math.min(pen.east, last) && height - row <= pen.high; i++) paint(i, i < -wasWest || i > wasEast);
    [wasWest, wasEast] = [-first, last];
  }
}

/** The part of the height, from the foot up, over which what rises fades into what is behind it, and the fewest rows: more than one, so that the last never hides all. */
export interface Fade {
  readonly share: number;
  readonly rows: number;
}

/** How much of what is behind it a row of a summit `height` pixels high hides. */
export function hiddenBy(row: number, height: number, { share, rows }: Fade): number {
  return Math.min(1, (1 - row / height) / Math.max(share, rows / height));
}
