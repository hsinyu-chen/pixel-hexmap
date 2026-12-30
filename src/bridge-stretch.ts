import { HOLD_ROOM } from './bridge-cells.js';
import { PAST, type StretchCells, type StretchEnd, type StretchLine } from './bridge-line.js';
import type { Rgb } from './tile-pixels.js';
import { CELL_SIDE, type TileParamValues } from './tile-terms.js';
import { clamp } from './tile-values.js';

/** What is given for one bridge here is in pixels at {@link CELL_SIDE} a cell. */

/** Half the width of the deck by the size, and of the ways that it joins. */
export const HALF: Readonly<Record<TileParamValues['size'], number>> = { small: 2.6, normal: 4.6, large: 7.6 };
export const JOINED = 3.6;
/** How far on land a bridge begins. */
export const LANDING: Readonly<Record<TileParamValues['size'], number>> = { small: 2, normal: 3, large: 5 };
/** How far off its middle one sees where the shore runs: right beside a way that comes up to it the water reaches into the land. */
const SHORE = 9;
/** How far over water a bridge is taken to begin where there is none under it, and how far from a hold the shore is at least. */
const DRY = 3;
const LEAST_STRETCH = 4 * CELL_SIDE;
/** How much of its height a bridge straight down the map rises by, and how much longer its ramps are: what rises there moves along the way it goes, which looks like a step to the side on one aslant. */
const STEEP = { rises: 0.45, ramp: 1 } as const;
/** Over how much of its length the water beside the shore comes to lie as deep as it does. */
const SINKING = 9;
/** Over how much of its length on either side of a hold a bridge comes to rise as one does that runs the way it goes there. */
const TURNING = 2 * CELL_SIDE;
/** The least share of its length that one straight down the map is taken to go across it. */
const LEAST_LEVEL = 0.4;
/** How far a bridge goes on at least for each pixel across the map that does not count as level. */
const LEANING = 1.25;

/** How the deck of a bridge lies. */
export interface DeckShape {
  /** How high over the water, and how far from either end it is as high. */
  readonly rises: number;
  readonly ramp: number;
  /** How much of its length each of its ramps can take; 0.3 without it. */
  readonly slopes?: number;
  /** How much lower the water lies under one straight down the map, which rises by less instead: its side is seen by that. */
  readonly sinks?: number;
  /** How far it hangs through in the middle. */
  readonly sags?: number;
}

/** Where a stretch begins and ends, and the water under it: on past where nobody sees it goes on, and right to a hold. */
export interface StretchReach {
  readonly from: number;
  readonly to: number;
  readonly wetFrom: number;
  readonly wetTo: number;
}

/** Where the bridge of a `size` along a line begins and ends, by where `isWaterBeside` says that there is water at a place `off` its middle. */
export function reachOf({ length }: StretchLine, ends: StretchCells['ends'], size: TileParamValues['size'], isWaterBeside: (at: number, off: number) => boolean): StretchReach {
  const cell = PAST * CELL_SIDE;
  /** How far in from an end the first water is `off` the middle. */
  const wetFrom = (end: 0 | 1, off: number) => {
    const most = ends[1 - end] === 'hold' ? length - LEAST_STRETCH : length;
    for (let far = 0; far <= most; far++) if (isWaterBeside(end === 0 ? far : length - far, off)) return far;
    return Infinity;
  };
  /** Where the shore that runs from one side of the bridge to the other crosses the corner of its end that is further out over the water; never short of the water in its middle. */
  const shoreAt = (end: 0 | 1) => {
    const [left, on, right] = [-SHORE, 0, SHORE].map(off => wetFrom(end, off));
    const across = (left + right - Math.abs(left - right) * Math.min(HALF[size], JOINED + 1) / SHORE) / 2;
    return Math.min(on, Number.isFinite(across) ? across : Infinity);
  };
  let [head, tail] = [0, 1].map(end => (ends[end] === 'shore' ? shoreAt(end as 0 | 1) : 0));
  if (!(head + tail < length)) [head, tail] = [cell + DRY, cell + DRY];
  const startAt = (end: StretchEnd, shore: number) => (end === 'shore' ? Math.max(0, shore - LANDING[size]) : end === 'water' ? cell : 0);
  const wetAt = (end: StretchEnd, start: number) => (end === 'shore' ? start + LANDING[size] : 0);
  const [from, to] = [startAt(ends[0], head), startAt(ends[1], tail)];
  return { from, to: length - to, wetFrom: wetAt(ends[0], from), wetTo: length - wetAt(ends[1], to) };
}

/** The colours of a stretch. */
export interface BridgeColors {
  readonly body: Rgb;
  readonly light: Rgb;
  readonly dark: Rgb;
  readonly outline: Rgb;
  readonly trim: Rgb;
  readonly trimDark: Rgb;
  readonly roof: Rgb;
  /** What shows under the bridge: the water there in the shade, and right over the water where one looks down on it from beside the bridge. */
  readonly under: Rgb;
  readonly low: Rgb;
  /** What shines at night, wherever it is this very one, and its lamps, which do too; null for none. */
  readonly shines: Rgb | null;
  readonly lamp: Rgb | null;
  /** The strip along the middle of the deck; null for none. */
  readonly inlay: Rgb | null;
}

/** A stretch of a bridge, all of it for a short one, with how high it lies at each place along it. */
export class Stretch implements StretchReach {
  readonly from: number;
  readonly to: number;
  readonly wetFrom: number;
  readonly wetTo: number;
  readonly ends: StretchCells['ends'];
  /** How many cells it is in; the one of a hold counts half for the stretches on both sides of it. */
  readonly cells: number;
  /** How far it goes on for each pixel across the map: 1 for one straight across, and more the steeper, whose side is squeezed as much. */
  readonly lean: number;
  /** Whether it does not count as level: one looks down on the water beside it. */
  readonly isLeaning: boolean;
  /** How much further along it a place is that is one pixel off to the side that one sees, but on the same row of the map; 0 for one that counts as level. */
  readonly slant: number;
  /** How steep it counts as at most. */
  readonly steepest: number;
  private readonly steepness: number;
  private readonly holds: readonly { readonly at: number; readonly steepness: number }[];

  /** One pixel of the picture is as long and as high as `pixel` of those that all lengths are in. */
  constructor(readonly line: StretchLine, { steps, ends }: StretchCells, reach: StretchReach, private readonly shape: DeckShape, readonly colors: BridgeColors, readonly pixel: number) {
    ({ from: this.from, to: this.to, wetFrom: this.wetFrom, wetTo: this.wetTo } = reach);
    this.ends = ends;
    this.cells = steps.length - ends.filter(end => end === 'hold').length / 2;
    this.steepness = line.steepness(0, line.length);
    this.lean = 1 / Math.max(LEAST_LEVEL, 1 - this.steepness);
    this.isLeaning = this.lean > LEANING;
    const [head, tail] = [line.at(0), line.at(line.length)];
    this.slant = this.isLeaning ? (tail.x - head.x) / (tail.y - head.y) : 0;
    this.holds = [0, line.length].filter((_, end) => ends[end] === 'hold').map(at => ({ at, steepness: line.steepness(at - HOLD_ROOM * CELL_SIDE, at + HOLD_ROOM * CELL_SIDE) }));
    this.steepest = Math.max(this.steepness, ...this.holds.map(({ steepness }) => steepness));
  }

  get length(): number {
    return this.to - this.from;
  }

  get middle(): number {
    return (this.from + this.to) / 2;
  }

  /** Whether it is one of several of a long bridge. */
  get isHeld(): boolean {
    return this.holds.length > 0;
  }

  /** How far a place is from the nearest shore the bridge ends at. */
  insideAt(at: number): number {
    return Math.min(this.ends[0] === 'shore' ? at - this.from : Infinity, this.ends[1] === 'shore' ? this.to - at : Infinity);
  }

  /** How high the deck is over the water. */
  readonly deckAt = (at: number): number => {
    const { rises, ramp, slopes = 0.3, sags = 0 } = this.shape;
    const steepness = this.steepnessAt(at);
    const t = clamp((at - this.from) / Math.max(1, this.length), 0, 1);
    const climbed = smooth(this.insideAt(at) / Math.min(ramp * (1 + STEEP.ramp * steepness), this.length * slopes));
    return this.sunkAt(at) + rises * (1 - (1 - STEEP.rises) * steepness) * climbed - sags * 4 * t * (1 - t);
  };

  /** How much lower than the land the water lies under the bridge. */
  sunkAt(at: number): number {
    const { sinks = 0 } = this.shape;
    return sinks === 0 ? 0 : sinks * this.steepnessAt(at) * smooth(this.insideAt(at) / SINKING);
  }

  /** How steep it counts as at a place: all along as from its head to its tail, and near a hold more and more as the bridge runs there, so that the deck comes to that as high from both sides. */
  private steepnessAt(at: number): number {
    return this.holds.reduce((steepness, hold) => steepness + (hold.steepness - steepness) * smooth(1 - Math.abs(at - hold.at) / TURNING), this.steepness);
  }

  /** How far apart what comes about `every` so far along it is: with holds as far as it takes for one in the middle and one at either end, so that it goes on evenly past those. */
  pitch(every: number): number {
    const half = this.length / 2;
    return this.isHeld ? half / Math.max(1, Math.round(half / every)) : every;
  }

  /** From where to where the one of what is `wide` and a {@link pitch} apart goes, the first in the middle, that a place is in; null for none. */
  everyAt(at: number, every: number, wide: number): readonly [from: number, to: number] | null {
    const past = this.pastEvery(at, every, wide);
    return past < wide ? [at - past, at - past + wide] : null;
  }

  isEvery(at: number, every: number, wide: number): boolean {
    return this.pastEvery(at, every, wide) < wide;
  }

  private pastEvery(at: number, every: number, wide: number): number {
    const apart = this.pitch(every);
    const off = at - this.middle + wide / 2;
    return off - Math.floor(off / apart) * apart;
  }
}

export function smooth(t: number): number {
  const at = clamp(t, 0, 1);
  return at * at * (3 - 2 * at);
}
