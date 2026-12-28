import { hash, noise } from './tile-noise.js';
import { mixed, type Rgb } from './tile-pixels.js';
import { CELL_SIDE } from './tile-recipe.js';
import { SHADE, type Pen, type Summit } from './tile-summits.js';

/** To which side of a way its mountain rises: up the map, or to the west (-1) or the east (1) of it. */
export type Rise = 'up' | -1 | 1;

/** How deep the step is, in widths of the way, up close and from further away, and how much of that the part past it is aside. */
const DEPTH = { near: 1.7, far: 1.35, aside: 0.8 };
/** Lengths in pixels at {@link CELL_SIDE} a cell: how much narrower the part past the way is to either side, how high the dark face of the cut is about, and how far from the way there is about no snow and how far its shade reaches. */
const NOTCH = 1.5;
const FACE = 2.2;
const SNOWLESS = 6;
const SHADY = 7;
/** How far past the way the mountain hides all that is behind it, in the same pixels. */
const SOLID = 10;
/** How high the rough foot is at most that a mountain is seen down to before a way that comes out from behind it, in the same pixels, and how much more than others such a one hides. */
const BEFORE = { foot: 6, more: 1.4 } as const;
/** How much of its height a summit goes on over the foot of its part past the way. */
const UNDER = 0.25;

const SALT = { foot: 9, face: 161, snow: 162, side: 163 } as const;

/** A point along the middle of a way and half its width there, in pixels of the picture. */
export interface WaySpot {
  readonly x: number;
  readonly y: number;
  readonly half: number;
}

/** Where a way is in each column of pixels, or in each row for one that has its mountain to a side, and half how wide it is along that. */
interface Course {
  readonly middles: Float32Array;
  readonly halves: Float32Array;
}

/** How deep the step of a way `half` as wide to either side is, and how far to a side what is past it stands: in pixels of a picture with `side` pixels a cell, as `half` is. */
export function stepOf(half: number, side: number): { readonly depth: number; readonly aside: number } {
  const depth = Math.max(2, Math.round(half * 2 * (side < CELL_SIDE ? DEPTH.far : DEPTH.near)));
  return { depth, aside: Math.max(1, Math.round(depth * DEPTH.aside)) };
}

/**
 * The step a way is cut into the mountain that carries it: what of that is past the way stands back by the depth of the step,
 * so that its outline, its ridge and its light and shade are broken off along the way and go on beside where they were.
 */
export class Cut {
  private found: Course | null = null;
  private readonly from: number;
  private readonly unit: number;
  /** How far the part past the way stands off its place, in pixels of the picture. */
  readonly shift: { readonly x: number; readonly y: number };
  /** How much narrower that is, in the same pixels. */
  readonly notch: number;

  /** The step along the `spots` of the ways there around `at`, on a map of `side` pixels a cell, as far as `reach` pixels to either side. Those are asked for only once some of it is to be drawn. */
  constructor(private readonly spots: () => readonly WaySpot[], private readonly at: WaySpot, private readonly rise: Rise, private readonly side: number, private readonly reach: number, seed: number) {
    this.unit = side / CELL_SIDE;
    const isUp = rise === 'up';
    this.from = Math.floor(isUp ? at.x : at.y) - reach;
    const { depth, aside } = stepOf(at.half, side);
    this.shift = isUp ? { x: hash(seed, 0, SALT.side) < 0.5 ? -aside : aside, y: -depth } : { x: rise * depth, y: -aside };
    this.notch = Math.max(1, NOTCH * this.unit);
  }

  private get course(): Course {
    return this.found ??= this.newCourse();
  }

  private newCourse(): Course {
    const { at, rise, reach } = this;
    const isUp = rise === 'up';
    const [middles, halves] = [new Float32Array(2 * reach + 1), new Float32Array(2 * reach + 1)];
    const byPlace = new Map<number, { across: number; half: number }[]>();
    for (const { x, y, half } of this.spots()) {
      const [along, across] = isUp ? [x, y] : [y, x];
      const place = Math.floor(along) - this.from;
      const others = byPlace.get(place);
      if (others) others.push({ across, half });
      else byPlace.set(place, [{ across, half }]);
    }
    for (const way of [-1, 1]) {
      let [was, slope, wide, gap] = [isUp ? at.y : at.x, 0, at.half, 0];
      for (let i = reach; i >= 0 && i <= 2 * reach; i += way) {
        const near = byPlace.get(i)?.filter(({ across }) => Math.abs(across - was) < 3 + Math.min(gap, 3)) ?? [];
        if (near.length > 0) {
          const next = near.reduce((sum, { across }) => sum + across, 0) / near.length;
          slope = slope * 0.7 + (next - was) / (gap + 1) * 0.3;
          [was, wide, gap] = [next, near[0].half, 0];
        } else gap++;
        const isEnded = gap > 4;
        // Past its end the step runs out along the slope, so that above it all of the mountain is past the way, and below it none.
        middles[i] = isEnded && !isUp ? was + way * rise * 1.5 * (gap - 4) : was;
        halves[i] = isEnded ? 0 : wide * Math.hypot(1, Math.min(2, Math.abs(slope)));
      }
    }
    return { middles, halves };
  }

  /** What tells it from others. */
  get key(): readonly unknown[] {
    const { rise, from, shift: { x, y }, course: { middles, halves } } = this;
    return [rise, from, x, y, ...middles, ...halves];
  }

  /** The rows of pixels from `top`, in which some of the columns `from` to `to` are on the way or below it, to `bottom`, in which some are past it: all where the mountain is to a side. */
  rowsIn(from: number, to: number): { readonly top: number; readonly bottom: number } {
    let [top, bottom] = [Infinity, -Infinity];
    if (this.rise !== 'up') return { top: bottom, bottom: top };
    const { middles, halves } = this.course;
    const last = middles.length - 1;
    for (let i = Math.min(last, Math.max(0, from - this.from)); i <= Math.min(last, Math.max(0, to - this.from)); i++) {
      top = Math.min(top, middles[i] - halves[i]);
      bottom = Math.max(bottom, middles[i]);
    }
    return { top: Math.floor(top) - 1, bottom: Math.ceil(bottom) };
  }

  /** How far past the way a pixel is, up the mountain, or below 0 down it; 0 on the way. */
  pastWay(px: number, py: number): number {
    const { middles, halves } = this.course;
    const isUp = this.rise === 'up';
    const i = Math.max(0, Math.min(middles.length - 1, (isUp ? px : py) - this.from));
    const off = isUp ? middles[i] - py - 0.5 : (px + 0.5 - middles[i]) * (this.rise as number);
    // Nothing is cut or in the shade where there is no way.
    if (halves[i] === 0) return off > 0 ? Infinity : -Infinity;
    return Math.sign(off) * Math.max(0, Math.abs(off) - halves[i]);
  }

  /** Whether no snow lies on a pixel `past` the way: none down to it nor right below. */
  isBare(px: number, py: number, past: number): boolean {
    const along = (this.rise === 'up' ? px : py) / this.unit;
    if (this.rise === 'up' && past <= 0) return true;
    return Math.abs(past) / this.unit < SNOWLESS * (0.55 + 0.9 * noise(along / 2.6, 0, SALT.snow));
  }

  /** The `color` of the mountain at a pixel `past` the way: dark where it is cut, and in the shade of that. */
  shaded(color: Rgb, px: number, py: number, past: number): Rgb {
    if (past <= 0) return color;
    const along = (this.rise === 'up' ? px : py) / this.unit;
    const face = Math.max(this.unit < 1 ? 1 : 0, FACE * (0.5 + noise(along / 2.2, 1, SALT.face)) * this.unit);
    if (past <= face) return mixed(color, SHADE, 0.6);
    const far = (past - face) / (SHADY * this.unit);
    return far < 1 ? mixed(color, SHADE, 0.3 * (1 - far)) : color;
  }
}

/** One of the two parts that a summit with a way cut into it is drawn in. */
export interface CutPart {
  readonly summit: Summit;
  /** The `pen` for all of that, on a part of the picture with its upper left pixel at `left`, `top`, kept to the part. */
  readonly keptTo: (pen: Pen, corner: { readonly left: number; readonly top: number }) => Pen;
}

/** The parts of a summit that `cut` is in, on a picture of which a pixel is `scale` at {@link CELL_SIDE} a cell: what is below the way, then what is past it, which stands back and is a little narrower. */
export function cutInTwo(summit: Summit, cut: Cut, scale: number): readonly CutPart[] {
  const { shift: { x, y }, notch } = cut;
  // The foot of the part past the way stands higher, with the slope of the other below it.
  const under = summit.height / scale * UNDER - y;
  const narrower = 1 - Math.min(0.3, 2 * notch * scale / summit.width);
  const partOf = (part: Summit, isPast: boolean, colorAt: typeof cut.shaded, isShown: (past: number, up: number) => boolean, isSolid: (past: number) => boolean): CutPart => ({
    summit: part,
    keptTo: (pen, corner) => {
      const [left, bottom] = [corner.left - pen.west, corner.top + pen.high];
      const rows = cut.rowsIn(left + pen.west, left + pen.east);
      const pastAt = (i: number, up: number) => cut.pastWay(left + i, bottom - up);
      return {
        ...pen,
        // No row is drawn in vain that is all of the other part.
        ...(isPast ? { low: Math.max(pen.low, bottom - rows.bottom) } : { high: Math.min(pen.high, Math.max(under, bottom - rows.top)) }),
        isBare: (i, up) => cut.isBare(left + i, bottom - up, pastAt(i, up)),
        put: (i, up, color, share) => {
          const past = pastAt(i, up);
          if (isShown(past, up)) pen.put(i, up, colorAt(color, left + i, bottom - up, past), isSolid(past) ? 1 : share);
        },
      };
    },
  });
  return [
    partOf(summit, false, color => color, (past, up) => past <= 0 || up < under, () => false),
    partOf({ ...summit, x: summit.x + x * scale, foot: summit.foot + y * scale, width: summit.width * narrower }, true, (...at) => cut.shaded(...at), past => past > 0, past => past < SOLID / scale),
  ];
}

/** `pen` for a mountain of its `seed` that a way comes out from behind of, which hides that nearly down to its foot; a pixel is `scale` at {@link CELL_SIDE} a cell. */
export function beforeWay(pen: Pen, seed: number, scale: number): Pen {
  return {
    ...pen,
    put: (i, up, color, share) => {
      if (up * scale > BEFORE.foot * hash(i >> 1, seed, SALT.foot)) pen.put(i, up, color, Math.min(1, share * BEFORE.more));
    },
  };
}
