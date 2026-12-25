import type { Rgb } from './tile-pixels.js';
import type { RiseShape } from './tile-recipe.js';

/** What the light and the shade on what rises are mixed from, with its own colour. */
export const LIGHT: Rgb = [255, 250, 225];
export const SHADE: Rgb = [14, 10, 14];

/** The outlines of what rises, by what makes each its own. */
export const FORM_KINDS = ['horn', 'leaning', 'left shoulder', 'right shoulder', 'twin'] as const;
export type FormKind = typeof FORM_KINDS[number];

/** How one of many mountains or mounds differs from the others: `blunt` from 0, pointed, to 1, round. */
export interface Form {
  readonly seed: number;
  readonly kind: FormKind;
  readonly blunt: number;
}

/** How far past its size on the map a thing is drawn, in pixels of the picture. */
export interface DrawnRoom {
  readonly aside: number;
  readonly above: number;
  readonly below: number;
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

/** A summit at the size it is drawn, row by row from its tip; the last row is for its shadow on the ground. */
export interface Rise {
  readonly rows: number;
  /** By row: how far it reaches west and east of the middle, in pixels. */
  readonly west: Int16Array;
  readonly east: Int16Array;
  /** The colour of the pixel `i` east of the middle on `row`, one of its rows but the last. */
  colorAt(i: number, row: number): Rgb;
  /** How much that pixel hides of what is behind it, up to 1 for all. */
  shareAt(i: number, row: number): number;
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
export function summitsOf({ x, y, w, h }: RiseShape, { width, height }: { readonly width: number; readonly height: number }, scale: number, { seed, kind, blunt }: Form): readonly Summit[] {
  const [west, east] = [Math.max(0, x), Math.min(width, x + w)];
  const [top, bottom] = [Math.max(0, y), Math.min(height, y + h)];
  if (east <= west || bottom <= top) return [];
  const main: Summit = {
    x: ((west + east) / 2 - width / 2) * scale,
    foot: (bottom - height) * scale,
    width: (east - west) * scale,
    height: (bottom - top) * scale,
    blunt,
    leaning: kind === 'leaning',
    seed,
  };
  const lesser = LESSER[kind];
  if (!lesser || main.height <= LEAST_WITH_LESSER) return [main];
  return [{
    x: main.x + (lesser.side ?? (seed % 2 === 0 ? -1 : 1)) * main.width * LESSER_OFFSET,
    foot: main.foot - 0.5,
    width: main.width * lesser.size,
    height: main.height * lesser.size,
    blunt: Math.min(1, blunt + LESSER_BLUNTER),
    leaning: false,
    seed: seed + 1,
  }, main];
}
