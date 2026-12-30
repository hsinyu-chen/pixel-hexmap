import { CLIMB_ROOM, type ClimbCells } from './climb-cells.js';
import { SIDES, besideIn, cellIn, cellsIn, centerIn, colIn, farFrom, rowIn, type CellRect, type MapPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { HexScene } from './hex-scene.js';
import { shortOf, type Bands } from './tile-bands.js';
import type { Box } from './tile-box.js';
import type { Rise } from './tile-cut.js';
import { hash } from './tile-noise.js';
import { CELL_SIDE } from './tile-recipe.js';
import { remembered } from './tile-values.js';

/** How many cells around another what runs through that one goes by at most: how deep in the mountains the ones beside it are does by the cells two further on. */
export const WAYS_ROOM = CLIMB_ROOM + 3;

/** How far what climbs bends off its line, in cells: to either side on its way down the map, and up and down across it. */
const BENDS: MapPoint = { x: 0.3, y: 0.22 };
/** How wide a way is, as a share of what it is on flat land: from further away it takes more room for its edges to be seen. */
const WIDE = { near: 1.05, far: 1.3 } as const;
/** Half the width of a water at the edge of the mountains and deep in them, in cells, and how much of that it has where it comes out between the rocks. */
const WATER = { flat: 0.38, deep: 0.22, begins: 0.1 } as const;
/** How far into a flat cell a water goes on, from the middle of one that climbs, in steps from one middle to the next. */
const INTO_FLAT = 0.7;
/** Into how many pieces the way through a cell is cut. */
const STEPS = 24;
/** How far south of the middle of its cell a way comes in the order from north to south, in cells: after the mountain that carries it, before those that stand in front of it. */
export const WAY_ORDER = 1;
/** How far below a way the mountain that carries it has its foot, in cells. */
export const BELOW = 0.8;
const WEST = 3;
/** How many columns to either side and rows north and south of a way a bridge is at most that it comes before in the order, and how far north of the middle of a cell of that it does, in cells. */
const UNDER_BRIDGE = { cols: 1, up: 2, down: 3, before: 1 } as const;

/** A point along the middle of a way or a water: where it is on the map, and half its width there, in cells. */
export interface Stop extends MapPoint {
  readonly half: number;
  /** How much it climbs there: from 0 where it goes over into what lies flat to 1. */
  readonly weight: number;
  /** Where in the order from north to south it comes, in cells: right after the mountain that it runs on. */
  readonly order: number;
  /** Which turn of what runs down the map comes there or next to the south. */
  readonly turn: number;
  /** It is on the side of that mountain that lies in the shade. */
  readonly isShaded: boolean;
  /** How far through its cell it is, from 0 to 1. */
  readonly along: number;
  /** How much of it earth and rocks have come down over: from 0 to 1 at the end of a way among them, or where a water comes out between them. */
  readonly buried: number;
}

/** What runs through a cell, from side to side or from the middle to a side. */
export interface Line {
  /** The index of the terrain whose ground it is of. */
  readonly of: number;
  readonly stops: readonly Stop[];
  /** What all it covers lies in, in cells. */
  readonly box: Box;
  readonly isBridge: boolean;
  /** The markings of a way run along it: on flat land there are none on planks. */
  readonly isMarked: boolean;
  /** All of a way is to be seen, as where some meet or one ends, and on a bridge. */
  readonly isKept: boolean;
  /** It has the mountain it runs on up the map from it, else to one side. */
  readonly isLevel: boolean;
}

/** A place that a line goes by: how much it bends there, from 0 where it goes over into what lies flat to 1, half its width, and {@link Stop.buried}. */
interface Spot {
  readonly at: MapPoint;
  readonly weight: number;
  readonly half: number;
  readonly buried: number;
}

/** How many sides further on the others of a cell are than the one that something comes in by, the straightest way on first. */
const ONWARD = [3, 2, 4, 1, 5] as const;

/** The middles of the ways and waters of a scene in the cells that climb. Those through a cell are found once, when they are asked for. */
export class ClimbWays {
  private readonly bridges: ReadonlySet<number>;

  constructor(private readonly scene: HexScene, private readonly cells: ClimbCells, private readonly bands: Bands | null) {
    this.bridges = new Set(scene.bridges.map(({ cell }) => cell));
  }

  /** What runs through a cell, the last on top; nothing where none climbs. */
  readonly linesIn = remembered((cell: number): readonly Line[] => {
    const { scene, scene: { ground }, cells } = this;
    if (!cells.climbs(cell)) return [];
    if (cells.isWater(cell)) return this.watersIn(cell, ground[cell]);
    const under = this.carriesWater(cell) ? besideIn(scene, cell).filter(at => cells.isWater(at)).slice(0, 1) : [];
    return [...under.flatMap(at => this.watersIn(cell, ground[at])), ...this.waysIn(cell)];
  });

  /** The lines through the cells of `rect`. */
  linesNear(rect: CellRect): readonly Line[] {
    return this.cells.near(rect, this.linesIn);
  }

  /** Where the way of the terrain `of` nearest to `x` is at `y`; null where none comes by there. */
  stopNear(of: number, { x, y }: MapPoint): Stop | null {
    let [best, off]: [Stop | null, number] = [null, 1.7];
    for (const line of this.linesNear({ west: x - 3, north: y - 1.6, east: x + 2, south: y + 0.4 })) {
      if (line.of !== of) continue;
      for (const stop of line.stops) if (Math.abs(stop.y - y) < 0.1 && Math.abs(stop.x - x) < off) [best, off] = [stop, Math.abs(stop.x - x)];
    }
    return best;
  }

  /** To which side its mountain rises of the way of the terrain `of` at one of its stops on its way down the map: by the turns before and after that. */
  riseAt(of: number, { x, turn }: Stop): Rise {
    const next = turnAt(DOWN, turn);
    const low = this.stopNear(of, { x, y: next.at });
    return riseBetween(low, this.stopNear(of, { x: low?.x ?? x, y: turnAt(DOWN, next.k - 1).at }), Math.sign(next.value));
  }

  /** Whether a way, not a water, runs over a point. */
  isWayAt(point: MapPoint): boolean {
    return this.linesAt(point).some(line => this.isWay(line) && line.stops.some(stop => isOver(stop, point)));
  }

  /** Where in the order from north to south the way comes that somebody at a point is on: the nearest of what runs over that or through the cell it is in; null for none. */
  orderAt(point: MapPoint): number | null {
    const cell = cellIn(this.scene, point);
    const inCell = cell < 0 ? [] : this.linesIn(cell);
    let [order, least]: [number | null, number] = [null, Infinity];
    for (const line of [...inCell, ...this.linesAt(point)]) {
      if (!this.isWay(line)) continue;
      for (const stop of line.stops) {
        const off = farFrom(stop, point);
        if (off < least && (inCell.includes(line) || isOver(stop, point))) [order, least] = [stop.order, off];
      }
    }
    return order;
  }

  /** Whether the foot of something at a point would show on what climbs, or in the rock right below a way. */
  covers(point: MapPoint): boolean {
    const { x, y } = point;
    return this.linesAt(point).some(({ of, stops, box }) => {
      const below = this.scene.looks[of].liquid ? 0.04 : 0.36;
      if (x < box.left - 0.1 || x > box.right + 0.1 || y < box.top - 0.02 || y > box.bottom + below) return false;
      return stops.some((stop, i) => i % 3 === 0 && Math.abs(stop.x - x) < stop.half + 0.1 && y - stop.y > -stop.half - 0.02 && y - stop.y < stop.half + below);
    });
  }

  private isWay({ of }: Line): boolean {
    return !this.scene.looks[of].liquid;
  }

  /** The lines that can come into `box`, in cells. */
  linesInto({ left, top, right, bottom }: Box): readonly Line[] {
    return this.linesNear({ west: left - 1.8, north: top - 2, east: right + 0.6, south: bottom + 1 });
  }

  /** The lines that can be at a point. */
  private linesAt({ x, y }: MapPoint): readonly Line[] {
    return this.linesInto({ left: x, top: y, right: x, bottom: y });
  }

  /** The ways through a cell that climbs. */
  private waysIn(cell: number): readonly Line[] {
    const { scene, scene: { ground } } = this;
    const middle = centerIn(scene, cell);
    const beside = besideIn(scene, cell);
    const passages = this.bands?.waysIn(cell) ?? [];
    const latest = this.beforeBridges(cell);
    return passages.flatMap(({ terrain, look, isBridge, isLine, ends }) => {
      const wide = wideOf(look, scene.side);
      const isOwn = ground[cell] === terrain;
      // In a cell of another way none is left out, which the cells beside it do not see as one of three.
      const own = isOwn ? ends.map(({ side }) => side).filter(side => ground[beside[side]] === terrain) : [];
      const leaving = ends.filter(({ side }) => !isThird(side, own));
      const out = leaving.map(({ side, at: [x, y] }): Spot => (
        this.isFlat(beside[side]) ? { at: { x, y }, weight: 0, half: look.half, buried: 0 } : { at: { x, y }, weight: 1, half: wide, buried: 0 }
      ));
      // One that ends at another way stays under it, however much wider it is.
      const short = out.length === 1 && !isOwn ? shortOf(look.half, scene.looks[ground[cell]].band?.half ?? 0, 0) : 0;
      const start = short > 0 ? towards(middle, out[0].at, short) : middle;
      const isKept = isBridge || out.length !== 2;
      const isAcross = out.length === 2 && runsAcross(out[0].at, out[1].at);
      // Where ways of two kinds meet both run on the one mountain that carries that.
      const isLevel = isKept || isAcross || passages.length > 1;
      const onMountainAt = ({ x, y }: MapPoint, turn: Turn): OnMountain => ({
        order: Math.min(latest, isLevel ? middle.y + WAY_ORDER : turn.at + BELOW + 0.01),
        // Across the map it is east of the mountain that it goes round there.
        isShaded: isAcross ? turnFrom(ACROSS, x).value < 0 : waveAt(DOWN, y) > 0.1,
      });
      const buried = isOwn && leaving.length === 1 && beside.every((at, side) => side === leaving[0].side || (this.isSeen(at) && this.cells.isMountainous(at))) ? 1 : 0;
      return linesOf({ at: start, weight: 1, half: wide, buried }, out, onMountainAt).map(stops => ({ of: terrain, stops, box: boxAlong(stops), isBridge, isMarked: isLine && look.line !== null && !(isBridge && look.planks !== null), isKept, isLevel }));
    });
  }

  /** Where in the order from north to south the ways through a cell come at the latest: before the bridge that they come to, which lies on their end, and before one right south of them, whose towers and gates rise over them. */
  private beforeBridges(cell: number): number {
    const { scene, bridges } = this;
    if (bridges.size === 0) return Infinity;
    const [col, row] = [colIn(scene, cell), rowIn(scene, cell)];
    const { cols, up, down, before } = UNDER_BRIDGE;
    const near = cellsIn(scene, { west: col - cols, north: row - up, east: col + cols, south: row + down }).filter(at => bridges.has(at));
    return Math.min(...near.map(at => centerIn(scene, at).y - before));
  }

  /** The water of the terrain `of` through a cell that climbs. */
  private watersIn(cell: number, of: number): readonly Line[] {
    const { scene } = this;
    const middle = centerIn(scene, cell);
    const beside = besideIn(scene, cell);
    const half = this.halfOfWater(cell);
    const wet = beside.flatMap((at, side) => (this.cells.isWater(at) || (this.cells.climbs(at) && this.carriesWater(at)) ? [side] : []));
    const sides = wet.filter(side => !isThird(side, wet));
    if (sides.length === 1) {
      // At the edge of the map, or of what is seen of it, it goes on over that.
      const onward = ONWARD.map(on => (sides[0] + on) % SIDES.length).find(side => !this.isSeen(beside[side]));
      if (onward !== undefined) sides.push(onward);
    }
    const out = sides.map((side): Spot => {
      const isFlat = this.isFlat(beside[side]);
      const [far, [dx, dy]] = [isFlat ? INTO_FLAT : 0.5, SIDES[side]];
      const there = isFlat ? WATER.flat : !this.isSeen(beside[side]) ? half : (half + this.halfOfWater(beside[side])) / 2;
      return { at: { x: middle.x + dx * far, y: middle.y + dy * far }, weight: isFlat ? 0 : 1, half: there, buried: 0 };
    });
    return linesOf({ at: middle, weight: 1, ...(sides.length === 1 ? { half: half * WATER.begins, buried: 1 } : { half, buried: 0 }) }, out, () => ({ order: middle.y - 0.5, isShaded: false }))
      .map(stops => ({ of, stops, box: boxAlong(stops), isBridge: false, isMarked: false, isKept: false, isLevel: true }));
  }

  /** Half how wide a water is in the middle of a cell that climbs. */
  private halfOfWater(cell: number): number {
    return WATER.flat + (WATER.deep - WATER.flat) * this.cells.insideOf(cell);
  }

  /** Whether a water goes on under the way in a cell: of two beside each other between the same waters it does so under the western one alone. */
  private carriesWater(cell: number): boolean {
    const { cells, bands, scene } = this;
    if (!bands?.isOverWater(cell)) return false;
    const beside = besideIn(scene, cell);
    const west = beside[WEST];
    if (cells.isWater(west) || !cells.climbs(west) || !bands.isOverWater(west)) return true;
    const besideWest = besideIn(scene, west);
    return beside.some(at => cells.isWater(at) && !besideWest.includes(at));
  }

  private isSeen(cell: number): boolean {
    return cell >= 0 && this.scene.terrain[cell] !== UNSEEN;
  }

  /** Whether a cell is seen and does not climb. */
  private isFlat(cell: number): boolean {
    return this.isSeen(cell) && !this.cells.climbs(cell);
  }
}

/** Whether a line covers a point at one of its stops. */
function isOver(stop: Stop, point: MapPoint): boolean {
  return farFrom(stop, point) < stop.half;
}

/** What a line along `stops` covers lies in, in cells. */
export function boxAlong(stops: readonly Stop[]): Box {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { x, y, half } of stops) {
    left = Math.min(left, x - half);
    top = Math.min(top, y - half);
    right = Math.max(right, x + half);
    bottom = Math.max(bottom, y + half);
  }
  return { left, top, right, bottom };
}

/** The point `by` cells from `from` on the way to `to`. */
function towards(from: MapPoint, to: MapPoint, by: number): MapPoint {
  const share = by / farFrom(from, to);
  return { x: from.x + (to.x - from.x) * share, y: from.y + (to.y - from.y) * share };
}

type OnMountain = Pick<Stop, 'order' | 'isShaded'>;

/** The stops along what leaves a cell by `out`: from one side to the other where that is two, else from the middle to each. */
function linesOf(middle: Spot, out: readonly Spot[], onMountainAt: (at: MapPoint, turn: Turn) => OnMountain): readonly (readonly Stop[])[] {
  const ways = out.length === 2 ? [[out[0], out[1]]] : (out.length > 0 ? out : [middle]).map(end => [middle, end]);
  return ways.map(([from, to]) => Array.from({ length: STEPS + 1 }, (_, i): Stop => {
    const { at: { x, y }, weight, half, buried } = between(from, middle, to, i / STEPS);
    const turn = turnFrom(DOWN, y);
    // By where on the map it is, so that all that runs there bends alike.
    return { x: x + waveAt(DOWN, y) * BENDS.x * weight, y: y + waveAt(ACROSS, x) * BENDS.y * weight, half, weight, buried, along: i / STEPS, turn: turn.k, ...onMountainAt({ x, y }, turn) };
  }));
}

/** The spot `t` of the way from `a` to `b` in a curve towards `middle`. */
function between(a: Spot, middle: Spot, b: Spot, t: number): Spot {
  const mix = (p: number, q: number, r: number) => (1 - t) ** 2 * p + 2 * t * (1 - t) * q + t * t * r;
  return { at: { x: mix(a.at.x, middle.at.x, b.at.x), y: mix(a.at.y, middle.at.y, b.at.y) }, weight: mix(a.weight, middle.weight, b.weight), half: mix(a.half, middle.half, b.half), buried: mix(a.buried, middle.buried, b.buried) };
}

/** Half how wide a way that is `half` as wide to either side on flat land is where it climbs, on a map of `side` pixels a cell. */
export function wideOf({ half }: { readonly half: number }, side: number): number {
  return half * (side < CELL_SIDE ? WIDE.far : WIDE.near);
}

/** Whether what goes from `a` to `b` runs rather across the map than down it. */
export function runsAcross(a: MapPoint, b: MapPoint): boolean {
  return Math.abs(b.y - a.y) < 0.6 * Math.abs(b.x - a.x);
}

/** To which side the mountain rises that a way goes up from `low` to `high`, with its lower turn `by` to one side: up the map where it goes aside about as far as up. */
export function riseBetween(low: Stop | null, high: Stop | null, by: number): Rise {
  const [aside, up] = low && high ? [high.x - low.x, low.y - high.y] : [0, 0];
  if (Math.abs(aside) > 0.6 * up) return 'up';
  return (aside || -by) > 0 ? 1 : -1;
}

/** Whether the way out by `side` is the third between three cells that all touch each other, past two of `sides`, of which two are enough: the one down to the west, and the same one from the cell there. */
function isThird(side: number, sides: readonly number[]): boolean {
  return side % 3 === 2 && sides.includes(side) && (sides.includes(side - 1) || sides.includes((side + 1) % SIDES.length));
}

/** One of the two ways to go through the map that what climbs bends off its line along: how far apart its turns are, in cells, and by which salt they fall. */
export interface Along {
  readonly every: number;
  readonly salt: number;
}

/** Along the columns, where a way bends up and down the map, and along the rows, where it bends to either side. */
export const ACROSS: Along = { every: 1.3, salt: 151 };
export const DOWN: Along = { every: 1.9, salt: 152 };

/** A turn of a way: which one it is, where, in cells from the corner of the map, and how far off its line the way is there, from -1 to 1. */
export interface Turn {
  readonly k: number;
  readonly at: number;
  readonly value: number;
}

/** How far the turns are off even distances, as a share of those, and the least one bends. */
const UNEVEN = 0.45;
const LEAST = 0.75;

/** The turn `k`: to one side after the other, wherever a way runs there, so that all of them bend alike. */
export function turnAt({ every, salt }: Along, k: number): Turn {
  return { k, at: (k + (hash(k, 0, salt) - 0.5) * UNEVEN) * every, value: (k % 2 === 0 ? 1 : -1) * (LEAST + (1 - LEAST) * hash(k, 1, salt)) };
}

/** The first turn that does not come before `at`. */
export function turnFrom(along: Along, at: number): Turn {
  let turn = turnAt(along, Math.ceil(at / along.every) + 1);
  for (let last = turnAt(along, turn.k - 1); last.at >= at; last = turnAt(along, turn.k - 1)) turn = last;
  return turn;
}

/** The turns in the cell with its middle at `middle`. */
export function turnsIn(along: Along, middle: number): readonly Turn[] {
  const turns: Turn[] = [];
  for (let turn = turnFrom(along, middle - 0.5); turn.at < middle + 0.5; turn = turnAt(along, turn.k + 1)) turns.push(turn);
  return turns;
}

/** How far off its line a way is at `at`, from -1 to 1: smooth between the turns. */
export function waveAt(along: Along, at: number): number {
  const to = turnFrom(along, at);
  const from = turnAt(along, to.k - 1);
  const share = (1 - Math.cos(Math.PI * ((at - from.at) / (to.at - from.at)))) / 2;
  return from.value + (to.value - from.value) * share;
}
