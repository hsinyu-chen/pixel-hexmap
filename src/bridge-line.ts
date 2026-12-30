import { HOLD_ROOM, oppositeOf, type BridgeCell, type BridgeWay } from './bridge-cells.js';
import { SIDES, besideIn, centerIn, type MapPart } from './hex-layout.js';
import type { Point } from './tile-bands.js';
import { CELL_SIDE } from './tile-terms.js';
import { clamp } from './tile-values.js';

/** What a stretch of a bridge ends at: a hold, where the next one begins, or what is past the last cell of the bridge. */
export type StretchEnd = BridgeWay['to'];

/** A cell of a bridge on the way along it, with the side that it comes in by and the one that it leaves by. */
interface Step {
  readonly cell: number;
  readonly from: number;
  readonly to: number;
}

/** A stretch of a bridge from its head to its tail, by its cells: a hold is the last one of a stretch and the first one of the next. */
export interface StretchCells {
  readonly steps: readonly Step[];
  readonly ends: readonly [StretchEnd, StretchEnd];
  /** Whether it is the one of the two stretches at a hold that has what stands there, at its head and at its tail. */
  readonly hasHold: readonly [boolean, boolean];
  /** Some cells that the bridge goes on in past the holds at its head and at its tail, all on the way from the head to the tail. */
  readonly before: readonly Step[];
  readonly after: readonly Step[];
}

/** Into how many straight pieces the way over a cell is cut. */
const PIECES = 12;
/** How far past its last cell the line of a bridge goes on, where the shore can lie, in cells. */
export const PAST = 0.5;
/** Which way the head of a stretch lies off its tail, and which side of it one sees: about west and south, but turned a little, so that neither one straight down the map nor any that goes on by the same side all the way is near to where that changes. */
const TILT = Math.PI / 12;
const AXIS = [Math.cos(TILT), Math.sin(TILT)] as const;
/** How far on either side of a place the way the bridge runs there is looked at to tell which side of it one sees: over two cells it is the same all along one that goes to and fro straight down the map. */
const AROUND = CELL_SIDE;
/** The cosine of how far from straight across the map a bridge may run where what stands on it is a picture from beside it. */
const LEVEL = 0.966;
/** What counts as the same place, in cells. */
const HAIR = 1e-6;

const back = ({ cell, from, to }: Step): Step => ({ cell, from: to, to: from });
const along = (x: number, y: number) => x * AXIS[0] + y * AXIS[1];

/** The stretches of the bridges in a part of a map, found along the cells beside each other. */
export class BridgeWalk {
  private readonly known: ReadonlyMap<number, BridgeCell>;

  constructor(private readonly part: MapPart, bridges: readonly BridgeCell[]) {
    this.known = new Map(bridges.map(bridge => [bridge.cell, bridge]));
  }

  /** The stretches that a cell is in: two for a hold, none without a bridge. */
  stretchesIn(cell: number): readonly StretchCells[] {
    const bridge = this.known.get(cell);
    if (!bridge) return [];
    const [a, b] = bridge.ways.map(({ side }) => side);
    if (bridge.isHold) return [{ cell, from: b, to: a }, { cell, from: a, to: b }].map(step => this.stretchFrom(step));
    const start: Step = { cell, from: b, to: a };
    return [this.stretchFrom(back([start, ...this.stepsAfter(start)].pop()!))];
  }

  /** The stretch that begins with a step, or ends with it. */
  private stretchFrom(first: Step): StretchCells {
    const steps = [first, ...this.stepsAfter(first)];
    const last = steps[steps.length - 1];
    const [start, end] = [this.endAt(back(first)), this.endAt(last)];
    const [startX, startY] = pointAt(this.part, first, start);
    const [endX, endY] = pointAt(this.part, back(last), end);
    const east = along(endX - startX, endY - startY);
    // Around a ring it ends where it began: at its only hold, or at the one cell of land in it.
    const isTurned = Math.abs(east) < HAIR ? (first.cell - last.cell || first.to - last.from) > 0 : east < 0;
    const own = isTurned ? steps.map(back).reverse() : steps;
    const [head, tail] = [own[0], own[own.length - 1]];
    const ends = isTurned ? [end, start] as const : [start, end] as const;
    const past = (step: Step, to: StretchEnd) => (to === 'hold' ? this.stepsAfter(step).slice(0, HOLD_ROOM) : []);
    return {
      steps: own, ends,
      hasHold: [ends[0] === 'hold' && this.firstSide(head) === head.to, ends[1] === 'hold' && this.firstSide(tail) === tail.from],
      before: past(back(head), ends[0]).map(back).reverse(),
      after: past(tail, ends[1]),
    };
  }

  private firstSide({ cell }: Step): number {
    return this.known.get(cell)!.ways[0].side;
  }

  private wayOf({ cell, to }: Step): BridgeWay {
    return this.known.get(cell)!.ways.find(({ side }) => side === to)!;
  }

  /** What the bridge comes to by a step past which its stretch does not go on; what nobody sees where the map does not have more of it. */
  private endAt(step: Step): StretchEnd {
    if (this.known.get(step.cell)!.isHold) return 'hold';
    const { cells, to } = this.wayOf(step);
    return cells === 0 ? to : 'open';
  }

  /** The steps after another one up to the next hold or the end of the bridge. */
  private stepsAfter(step: Step): readonly Step[] {
    const steps: Step[] = [];
    for (let at = step; this.wayOf(at).cells > 0;) {
      const [cell, from] = [besideIn(this.part, at.cell)[at.to], oppositeOf(at.to)];
      const next = this.known.get(cell);
      if (!next) break;
      steps.push(at = { cell, from, to: next.ways.find(({ side }) => side !== from)!.side });
      if (next.isHold) break;
    }
    return steps;
  }
}

/** The point that a stretch begins at whose first step that is: the middle of a hold, or a little past the side that the bridge ends by. */
function pointAt(part: MapPart, { cell, from }: Step, end: StretchEnd): Point {
  const { x, y } = centerIn(part, cell);
  if (end === 'hold') return [x, y];
  const [dx, dy] = SIDES[from];
  const by = 0.5 + PAST / Math.hypot(dx, dy);
  return [x + dx * by, y + dy * by];
}

/** How a stretch runs at a place. */
export interface Facing {
  /** Whether it runs across the map there. */
  readonly isLevel: boolean;
  /** How far to the east on the map something is that is that far along it and that far off its middle: by the first of the two where it is level, else by the other. */
  readonly eastOf: (along: number, off: number) => number;
}

/** The middle of a stretch as a line. Places along it are pixels at {@link CELL_SIDE} a cell from its head, and less than 0 before that; off it they are more than 0 to the side that one sees. */
export class StretchLine {
  readonly points: readonly Point[];
  readonly lengths: readonly number[];
  /** How long the stretch is. */
  readonly length: number;
  /** For the piece up to each point 1 where one sees the right side of it on the way to the tail, and -1 for the left one. */
  readonly sides: readonly number[];

  constructor(part: MapPart, { steps, ends, before, after }: StretchCells) {
    const points: Point[] = [];
    const add = (some: readonly Step[]) => some.forEach(({ cell, from, to }) => {
      const { x, y } = centerIn(part, cell);
      const [[fromX, fromY], [toX, toY]] = [SIDES[from], SIDES[to]];
      for (let i = points.length === 0 ? 0 : 1; i <= PIECES; i++) {
        const [a, b] = [(1 - i / PIECES) ** 2 / 2, (i / PIECES) ** 2 / 2];
        points.push([x + a * fromX + b * toX, y + a * fromY + b * toY]);
      }
    });
    add(before);
    let first = points.length === 0 ? PIECES / 2 : points.length - 1 + PIECES / 2;
    add(steps);
    let last = points.length - 1 - PIECES / 2;
    add(after);
    if (ends[0] !== 'hold') {
      points.unshift(pointAt(part, steps[0], ends[0]));
      [first, last] = [0, last + 1];
    }
    if (ends[1] !== 'hold') last = points.push(pointAt(part, back(steps[steps.length - 1]), ends[1])) - 1;
    const lengths = [0];
    for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]) * CELL_SIDE);
    this.points = points;
    this.lengths = lengths.map(length => length - lengths[first]);
    this.length = this.lengths[last];
    this.sides = this.lengths.map((length, i) => {
      // Near an end the two cells next to that: a single one of those that go to and fro runs aslant.
      const middle = clamp((length + this.lengths[Math.max(0, i - 1)]) / 2, this.lengths[0] + AROUND, this.lengths[lengths.length - 1] - AROUND);
      const [from, to] = [this.at(middle - AROUND), this.at(middle + AROUND)];
      return along(to.x - from.x, to.y - from.y) < 0 ? -1 : 1;
    });
  }

  /** The number of the point that the piece goes up to that a place is on. */
  private pieceAt(place: number): number {
    const { lengths } = this;
    let [low, high] = [1, lengths.length - 1];
    while (low < high) {
      const middle = (low + high) >> 1;
      if (lengths[middle] >= place) high = middle;
      else low = middle + 1;
    }
    return low;
  }

  /** The point at a place, in cells, and which way the line goes there. */
  at(place: number): { readonly x: number; readonly y: number; readonly ux: number; readonly uy: number } {
    const { points, lengths } = this;
    const i = this.pieceAt(place);
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    const span = lengths[i] - lengths[i - 1];
    const [ux, uy] = [(bx - ax) * CELL_SIDE / span, (by - ay) * CELL_SIDE / span];
    const past = (place - lengths[i - 1]) / CELL_SIDE;
    return { x: ax + ux * past, y: ay + uy * past, ux, uy };
  }

  /** The point `off` the line at a place, in cells. */
  beside(place: number, off: number): Point {
    const { x, y, ux, uy } = this.at(place);
    const by = off * this.sides[this.pieceAt(place)] / CELL_SIDE;
    return [x - uy * by, y + ux * by];
  }

  facingAt(place: number): Facing {
    const { ux, uy } = this.at(place);
    const isLevel = Math.abs(ux) > LEVEL;
    const east = Math.sign(isLevel ? ux : -uy * this.sides[this.pieceAt(place)]);
    return { isLevel, eastOf: (along, off) => (isLevel ? along : off) * east };
  }

  /** How steep it runs from one place to another: 0 across the map, 1 straight down it. */
  steepness(from: number, to: number): number {
    const [a, b] = [this.at(from), this.at(to)];
    const far = Math.hypot(b.x - a.x, b.y - a.y);
    // One around a ring comes back to where it began.
    return far < HAIR ? 0 : 1 - Math.abs(b.x - a.x) / far;
  }

  /** Whether it goes on as it came for `half` as far on either side of a place. */
  isStraight(place: number, half: number): boolean {
    const [before, after] = [this.at(place - half), this.at(place + half)];
    return before.ux * after.ux + before.uy * after.uy > 0.99;
  }
}

/** Which place of a stretch each of the pixels around it is at, in a box of the map: how far along and how far off the middle; infinitely far off where none is near. */
export interface Footprint {
  readonly west: number;
  readonly north: number;
  readonly width: number;
  readonly height: number;
  readonly ats: Float64Array;
  readonly offs: Float64Array;
}

/** How far past its holds the pixels of a stretch are known. */
const SPREAD = CELL_SIDE;

/** The pixels, `side` a cell, that are up to `room` off a line that is drawn `widens` times as wide; what is nearest to an end of it that is no hold is not beside it. Each piece looks only at the pixels around itself. */
export function footprintOf({ points, lengths, length, sides }: StretchLine, ends: readonly [StretchEnd, StretchEnd], side: number, widens: number, room: number): Footprint {
  const pieces = Array.from({ length: points.length - 1 }, (_, i) => i + 1).filter(i => lengths[i] >= -SPREAD && lengths[i - 1] <= length + SPREAD);
  const some = pieces.flatMap(i => [points[i - 1], points[i]]);
  const [west, north] = [0, 1].map(axis => Math.floor(Math.min(...some.map(point => point[axis])) * side - room));
  const [east, south] = [0, 1].map(axis => Math.ceil(Math.max(...some.map(point => point[axis])) * side + room));
  const [width, height] = [east - west, south - north];
  const ats = new Float64Array(width * height);
  const offs = new Float64Array(width * height).fill(Infinity);
  const least = new Float64Array(width * height).fill((room / side) ** 2);
  for (const i of pieces) {
    const [[ax, ay], [bx, by]] = [points[i - 1], points[i]];
    const [ux, uy] = [bx - ax, by - ay];
    const square = ux * ux + uy * uy;
    const [left, right] = [Math.floor(Math.min(ax, bx) * side - room), Math.ceil(Math.max(ax, bx) * side + room)];
    const [top, bottom] = [Math.floor(Math.min(ay, by) * side - room), Math.ceil(Math.max(ay, by) * side + room)];
    for (let y = top; y < bottom; y++) {
      const py = (y + 0.5) / side - ay;
      for (let x = left; x < right; x++) {
        const px = (x + 0.5) / side - ax;
        const t = clamp((px * ux + py * uy) / square, 0, 1);
        const [dx, dy] = [px - t * ux, py - t * uy];
        const far = dx * dx + dy * dy;
        const at = (y - north) * width + x - west;
        if (far >= least[at]) continue;
        least[at] = far;
        ats[at] = lengths[i - 1] + (lengths[i] - lengths[i - 1]) * t;
        offs[at] = Math.sqrt(far) * (ux * py < uy * px ? -sides[i] : sides[i]) * CELL_SIDE / widens;
      }
    }
  }
  for (let at = 0; at < ats.length; at++) {
    if ((ends[0] !== 'hold' && ats[at] <= 0) || (ends[1] !== 'hold' && ats[at] >= length)) offs[at] = Infinity;
  }
  return { west, north, width, height, ats, offs };
}
