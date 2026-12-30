import type { Line, Stop } from './climb-ways.js';
import type { Box } from './tile-box.js';
import type { Rise } from './tile-cut.js';
import { noise } from './tile-noise.js';
import { CELL_SIDE } from './tile-recipe.js';
import { clamp } from './tile-values.js';

/** What is noted of a pixel: that a line covers it, that it does so on the side of its mountain in the shade, and that the line goes over into what lies flat there; this without the first is right beside such a place. */
export const COVERED = 1;
export const SHADED = 2;
export const OPEN = 4;

/** How far past its edges a line is known, a way in cells and a water in pixels. */
const ROOM = { way: 0.5, water: 4 } as const;
/** How much a line climbs at most where it goes over into what lies flat, and how far from there that takes the ground beside it, in pixels. */
const FLAT = { most: 0.4, beside: 2 } as const;
/** How far the edges of a water wander in all, and how long the waves of that are, in pixels at {@link CELL_SIDE} a cell. */
const RAGGED = { by: 3.4, wave: 3.5, salt: 155 } as const;

/** By how much a pixel has to be past the middle between two spots, times how far those are apart, for the further one to be passed over there, in square pixels: enough for what rounding makes of the squares. */
const CLEARLY = 0.01;

/** One edge of a line at one of its stops. */
interface Edge {
  /** How far it is off the middle, in pixels. */
  readonly half: number;
  /** How far among the mountains it is, from 0 where the line comes in from flat land to 1. */
  readonly inside: number;
  /** How far down the map it looks: 1 straight down, below 0 up the map. */
  readonly south: number;
  /** {@link Stop.buried} there. */
  readonly buried: number;
  /** Where the markings run there; null for none. */
  readonly mark: Mark | null;
}

/** The middle of a line at one of its stops, in pixels: which way it goes on there, 1 long, how far through its cell that is, and how much further each pixel of the way. */
export interface Mark {
  readonly x: number;
  readonly y: number;
  readonly alongX: number;
  readonly alongY: number;
  readonly along: number;
  readonly perPixel: number;
}

/** That of a pixel that is near none. */
const NO_EDGE: Edge = { half: 0, inside: 0, south: 0, buried: 0, mark: null };

/** What a line covers of the picture, and how far off its middle the pixels are, row by row of `box`. */
export interface Strip {
  readonly box: Box;
  readonly mask: Uint8Array;
  /** In pixels, above 0 on the side that its mountain rises to and below 0 on the other; infinite too far off, and all along a water, of which nobody asks it. */
  readonly off: Float32Array;
  /** Which of the `edges` is the nearest. */
  readonly nearest: Uint8Array;
  readonly edges: readonly Edge[];
}

/** What the strip of a line that covers a `box` of the map, in cells, lies in on a picture of `side` pixels a cell, in pixels. */
export function stripBox({ left, top, right, bottom }: Box, isWater: boolean, side: number): Box {
  const room = roomOf(isWater, side);
  return { left: Math.floor(left * side) - room, top: Math.floor(top * side) - room, right: Math.floor(right * side) + room + 1, bottom: Math.floor(bottom * side) + room + 1 };
}

function roomOf(isWater: boolean, side: number): number {
  return isWater ? ROOM.water : Math.ceil(ROOM.way * side);
}

/** A stop of a line in pixels, which way the line goes on there, always to the east, and the box that it is looked for in. */
interface Spot {
  readonly x: number;
  readonly y: number;
  readonly half: number;
  readonly alongX: number;
  readonly alongY: number;
  readonly within: Box;
}

/** The strip of a line on a picture of `side` pixels a cell: of a way whose mountain rises to the side `rise`, or of a water with null, whose edges are ragged. */
export function stripOf({ stops, box: covered, isMarked }: Pick<Line, 'stops' | 'box' | 'isMarked'>, rise: Rise | null, side: number): Strip {
  const isWater = rise === null;
  const [upX, upY] = isWater || rise === 'up' ? [0, -1] : [rise, 0];
  const [room, unit] = [roomOf(isWater, side), side / CELL_SIDE];
  const box = stripBox(covered, isWater, side);
  const width = box.right - box.left;
  const count = width * (box.bottom - box.top);
  const mask = new Uint8Array(count);
  /** By pixel: how much further off the middle than it is one counts. */
  const wander = isWater ? Float64Array.from({ length: count }, (_, at) => (
    (noise((box.left + at % width) / unit / RAGGED.wave, (box.top + Math.floor(at / width)) / unit / RAGGED.wave, RAGGED.salt) - 0.5) * RAGGED.by * unit
  )) : null;
  const spots = stops.map(({ x, y, half }, k): Spot => {
    const [last, next] = [stops[Math.max(0, k - 1)], stops[Math.min(stops.length - 1, k + 1)]];
    const way = next.x < last.x ? -1 : 1;
    const spot = { x: x * side, y: y * side, half: half * side, alongX: (next.x - last.x) * way, alongY: (next.y - last.y) * way };
    return { ...spot, within: boxAround(spot, spot.half + room, box) };
  });
  // From one to the next it is about a pixel close by, and from further away to the one after.
  const step = Math.round(1 / unit);
  stops.forEach(({ weight, isShaded }, k) => {
    if (k % step !== 0) return;
    const { x, y, half } = spots[k];
    const isOpen = weight < FLAT.most;
    const noted = COVERED | (isShaded ? SHADED : 0) | (isOpen ? OPEN : 0);
    // Beyond that nothing is covered, whatever its edges do.
    const most = half + (isWater ? RAGGED.by / 2 * unit : 0) + (isOpen ? FLAT.beside : 0);
    const { left, top, right, bottom } = boxAround(spots[k], most, box);
    for (let j = top; j < bottom; j++) {
      const dy = j + 0.5 - y;
      for (let i = left, at = (j - box.top) * width + left - box.left; i < right; i++, at++) {
        const dx = i + 0.5 - x;
        const past = Math.sqrt(dx * dx + dy * dy) - half + (wander ? wander[at] : 0);
        if (past <= 0) mask[at] = noted;
        else if (isOpen && past <= FLAT.beside && mask[at] === 0) mask[at] = OPEN;
      }
    }
  });
  if (isWater) return { box, mask, off: new Float32Array(count).fill(Infinity), nearest: new Uint8Array(count), edges: [] };
  const { squares: off, nearest } = nearestOf(spots, step, box);
  for (let at = 0; at < count; at++) {
    if (off[at] === Infinity) continue;
    const { x, y, alongX, alongY } = spots[nearest[at]];
    const dx = box.left + at % width + 0.5 - x;
    const dy = box.top + Math.floor(at / width) + 0.5 - y;
    off[at] = Math.sqrt(off[at]) * (dx * upX + dy * upY > 0 ? 1 : -1);
    nearest[at] = 2 * nearest[at] + (dy * alongX - dx * alongY > 0 ? 1 : 0);
  }
  return { box, mask, off, nearest, edges: stops.flatMap((stop, k) => edgesAt(spots[k], stop, isMarked ? markAt(spots, stops, k) : null)) };
}

function boxAround({ x, y }: Pick<Spot, 'x' | 'y'>, reach: number, { left, top, right, bottom }: Box): Box {
  return {
    left: Math.max(left, Math.floor(x - reach)), top: Math.max(top, Math.floor(y - reach)),
    right: Math.min(right, Math.floor(x + reach) + 1), bottom: Math.min(bottom, Math.floor(y + reach) + 1),
  };
}

/** How far among the mountains a stop with a `weight` is: {@link Edge.inside}. */
export function insideOf(weight: number): number {
  return clamp((weight - FLAT.most) / (1 - FLAT.most), 0, 1);
}

/** The edge that looks up the map of a line at one of its stops, and the one that looks down it. */
function edgesAt({ half, alongX, alongY }: Spot, { weight, buried }: Stop, mark: Mark | null): readonly Edge[] {
  const south = alongX / (Math.hypot(alongX, alongY) || 1);
  const inside = insideOf(weight);
  return [{ half, inside, south: -south, buried, mark }, { half, inside, south, buried, mark }];
}

function markAt(spots: readonly Spot[], stops: readonly Stop[], k: number): Mark {
  const { x, y } = spots[k];
  const [last, next] = [Math.max(0, k - 1), Math.min(spots.length - 1, k + 1)];
  const [dx, dy] = [spots[next].x - spots[last].x, spots[next].y - spots[last].y];
  const far = Math.sqrt(dx * dx + dy * dy) || 1;
  return { x, y, alongX: dx / far, alongY: dy / far, along: stops[k].along, perPixel: (stops[next].along - stops[last].along) / far };
}

/** For each pixel of `box` which of every `step`th of the `spots` is the nearest of those looked for there, the first of two as near, and the square of how far off it is; infinite where none is. */
function nearestOf(spots: readonly Spot[], step: number, box: Box): { readonly squares: Float32Array; readonly nearest: Uint8Array } {
  const width = box.right - box.left;
  const count = width * (box.bottom - box.top);
  const [squares, nearest] = [new Float32Array(count).fill(Infinity), new Uint8Array(count)];
  for (let k = 0; k < spots.length; k += step) {
    const { x, y, within } = spots[k];
    for (let j = within.top; j < within.bottom; j++) {
      let from = within.left;
      let to = within.right;
      for (let near = k - step; near <= k + step; near += 2 * step) {
        if (near < 0 || near >= spots.length) continue;
        const other = spots[near];
        if (j < other.within.top || j >= other.within.bottom) continue;
        // Past where both are as far off the other one is nearer: a hair further on, as the squares are rounded.
        const toX = other.x - x;
        const toY = other.y - y;
        const past = CLEARLY - (j + 0.5 - (y + other.y) / 2) * toY;
        const at = (x + other.x) / 2 + past / toX - 0.5;
        if (toX > 0 && other.within.right >= to) to = Math.min(to, Math.max(Math.floor(at) + 1, other.within.left));
        else if (toX < 0 && other.within.left <= from) from = Math.max(from, Math.min(Math.ceil(at), other.within.right));
      }
      const dy = j + 0.5 - y;
      for (let i = from, at = (j - box.top) * width + from - box.left; i < to; i++, at++) {
        const dx = i + 0.5 - x;
        const square = dx * dx + dy * dy;
        if (square >= squares[at]) continue;
        squares[at] = square;
        nearest[at] = k;
      }
    }
  }
  return { squares, nearest };
}

/** What some strips cover of a box of the picture together, row by row: for each pixel what is noted of it, how far it is off the nearest of them, and how the edge there is. */
export class Cover {
  readonly mask: Uint8Array;
  readonly off: Float32Array;
  /** The edges of all of them after {@link NO_EDGE}, and which of those is the nearest. */
  private readonly edges: readonly Edge[];
  private readonly nearest: Uint16Array;

  /** Of the strips that cover a pixel the notes of the last count. */
  constructor(box: Box, strips: readonly Strip[]) {
    const width = box.right - box.left;
    const count = width * (box.bottom - box.top);
    this.mask = new Uint8Array(count);
    this.off = new Float32Array(count).fill(Infinity);
    this.nearest = new Uint16Array(count);
    this.edges = [NO_EDGE, ...strips.flatMap(({ edges }) => edges)];
    let first = 1;
    for (const { box: own, mask, off, nearest, edges } of strips) {
      const ownWidth = own.right - own.left;
      const [left, right] = [Math.max(box.left, own.left), Math.min(box.right, own.right)];
      for (let j = Math.max(box.top, own.top); j < Math.min(box.bottom, own.bottom); j++) {
        let at = (j - box.top) * width + left - box.left;
        let from = (j - own.top) * ownWidth + left - own.left;
        for (let i = left; i < right; i++, at++, from++) {
          if (mask[from] & COVERED || this.mask[at] === 0) this.mask[at] = mask[from];
          if (Math.abs(off[from]) >= Math.abs(this.off[at])) continue;
          this.off[at] = off[from];
          this.nearest[at] = first + nearest[from];
        }
      }
      first += edges.length;
    }
  }

  /** The nearest edge to a pixel. */
  edgeAt(at: number): Edge {
    return this.edges[this.nearest[at]];
  }

  isCovered(at: number): boolean {
    return (this.mask[at] & COVERED) !== 0;
  }
}
