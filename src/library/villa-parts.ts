import { hash } from '../tile-noise.js';
import type { PixelShape, TileLayer, TilePicture, TilePlot, TileProp, TileRecipe } from '../tile-recipe.js';
import { grouped } from './place-parts.js';
import { mottled, pixelPicture } from './tile-parts.js';

/** The side of a plot, in pixels, and how much of it along the bottom the lane takes. */
const SIDE = 24;
const LANE = 3;
/** How many pixels of the ground of a yard have its darker, and its lighter tone. */
const GRAIN = { dark: 0.13, light: 0.08 } as const;

/** What is around the plots of a style, and the ground in them. */
export interface Frame {
  /** The top of the hedge, the wall or the rail, its front below that, and the run of it down either side. */
  readonly top: string;
  readonly face: string;
  readonly side: string;
  /** Every how many pixels a post stands in it, with the ground between them over the rail; none for a hedge or a wall. */
  readonly posts?: number;
  /** What its top, or the posts of one with any, shines in at night. */
  readonly shines?: string;
  /** What stands on both sides of a gate; the front of the wall without it. */
  readonly pillar?: string;
  /** The ground with its darker and its lighter grains. */
  readonly ground: string;
  readonly dark: string;
  readonly light: string;
  /** What one goes to the house on. */
  readonly way: string;
  /** The lane, from its edge before the gates on. */
  readonly lane: readonly [string, string, string];
  /** Every how many pixels something lies on the lane, such as a line or a stone, and its colour. */
  readonly marks: readonly [every: number, color: string];
}

/** A way from a gate `wide` pixels wide, its left side at `x`, up to the row `from`. */
export type Way = readonly [x: number, wide: number, from: number];

type Part = readonly [picture: TilePicture, x: number, y: number];

/** A plot within its `frame`, with the `ways` to what stands there, and that: pictures put together as in {@link grouped}. */
export function plot(name: string, frame: Frame, ways: readonly Way[], ...things: readonly Part[]): TilePlot {
  return { name, amount: 5, ...grouped([pixelPicture(...yard(frame, ways)), 0, 0], ...things) };
}

/** The rows of an empty plot. Letters: `t` top, `f` face and `s` side of what is around it, `p` pillars of its gates, `g`, `d` and `l` ground, `w` ways, `a`, `b` and `c` lane, `m` marks on that. */
function yard({ posts, shines, pillar, marks, lane, ...colors }: Frame, ways: readonly Way[]): [palette: PixelShape['palette'], rows: string[], shines?: PixelShape['shines']] {
  const front = SIDE - LANE - 2;
  const isPost = (along: number) => posts === undefined || along % posts === 0;
  const groundAt = (x: number, y: number) => {
    const grain = hash(x, y, ways[0]?.[0] ?? 0);
    return grain < GRAIN.dark ? 'd' : grain > 1 - GRAIN.light ? 'l' : 'g';
  };
  const letterAt = (x: number, y: number): string => {
    const row = y - front - 2;
    if (row >= 0) return row === 1 && x % marks[0] < 2 ? 'm' : 'abc'[row];
    if (ways.some(([left, wide, from]) => x >= left && x < left + wide && y >= from)) return 'w';
    const isGate = pillar !== undefined && ways.some(([left, wide]) => x === left - 1 || x === left + wide);
    if (y >= front) return isGate ? 'p' : y > front ? 'f' : isPost(x) ? 't' : 'g';
    if (y < 2) return y > 0 ? 'f' : isPost(x) ? 't' : 'g';
    if (x === 0 || x === SIDE - 1) return posts !== undefined && isPost(y) ? 't' : 's';
    return groundAt(x, y);
  };
  const palette = { t: colors.top, f: colors.face, s: colors.side, g: colors.ground, d: colors.dark, l: colors.light, w: colors.way, a: lane[0], b: lane[1], c: lane[2], ...(pillar && { p: pillar }), m: marks[1] };
  const rows = Array.from({ length: SIDE }, (_, y) => Array.from({ length: SIDE }, (_, x) => letterAt(x, y)).join(''));
  return [palette, rows, shines === undefined ? undefined : { t: shines }];
}

/** What grows on many plots, a style bringing its colours. Letters: `o` outline, `l`, `m` and `d` leaves from light to dark, `t` trunk, `s` shadow on the ground, `p` flowers or fruit. */
export const GARDEN_TREE_ROWS = [
  '..ooo..',
  '.ollmo.',
  'olmmmdo',
  'olmmddo',
  'ommmddo',
  '.oddoo.',
  '...t...',
  '...t...',
];
export const LARGE_TREE_ROWS = [
  '..oooo..',
  '.ollmmo.',
  'ollmmmmo',
  'olmmlmdo',
  'ommmmddo',
  'osmmdddo',
  '.soodos.',
  '..ssss..',
];
export const CYPRESS_ROWS = ['.o.', 'olo', 'olo', 'olo', 'omo', 'omo', '.t.'];
export const BUSH_ROWS = ['.oo.', 'ompo', 'opmo', '.oo.'];
export const FRUIT_TREE_ROWS = ['.ooo.', 'olpmo', 'opmpo', 'ommdo', '.oto.'];
/** Letters: `l` canes, `o` their shade, `m` leaves. */
export const BAMBOO_ROWS = ['.m..m..m.', 'mlomlomlo', '.lo.lomlo', 'mlomlo.lo', '.lomlomlo', '.lo.lo.lo', '.lo.lo.lo', '.lo.lo.lo'];
/** Letters: `g` leaves, `p`, `w` and `y` flowers. */
export const FLOWERBED_ROWS = ['gpgygpg', 'pgwgpgy'];
/** Letters: `g` and `h` two kinds of plants, `p` what is ripe, `e` earth. */
export const KITCHEN_BED_ROWS = ['ghghghgh', 'eeeeeeee', 'hphphphp', 'eeeeeeee', 'ghghghgh'];

/** A quarter of homes, each on a plot of its own, with the ground of its gardens, and what grows along their edges and where there are none. */
export function gardenQuarter({ ground, dark, light }: Pick<Frame, 'ground' | 'dark' | 'light'>, flowers: string, plots: readonly TilePlot[], props: readonly TileProp[]): TileRecipe {
  const layers: TileLayer[] = [...mottled(dark, light), { pattern: 'dots', color: flowers, size: 5, amount: 1 }];
  return { height: 5, liquid: false, ground: { base: ground, layers }, props, plots };
}
