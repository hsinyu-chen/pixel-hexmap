import { farFrom, type MapPoint } from '../hex-layout.js';
import { RING, WATER, type Kind, type Settlements } from './closer-towns.js';
import { stepsFrom, type Grid } from './grid.js';

type Kinds = readonly Kind[];

/** A line of a map: for each cell of it those that it goes on to. */
export type Net = ReadonlyMap<number, readonly number[]>;

/** What of a map is a line from cell to cell. */
export interface Lines {
  readonly rivers: Net;
  readonly roads: Net;
  readonly walls: Net;
  /** For each cell of a river how many it has come through at most. */
  readonly lengths: ReadonlyMap<number, number>;
}

/** A piece of a line on the first map: it goes from one point to another, drawn towards a third in between. */
export interface Curve {
  readonly from: MapPoint;
  readonly over: MapPoint;
  readonly to: MapPoint;
  /** The cell that has its look; null for a street that the map does not have. */
  readonly source: number | null;
  /** How many of the cells beside each of its own are of it too, counted from the east. */
  readonly more: number;
  /** The cell whose bridge a road is on where it is over water. */
  readonly bridge?: number;
}

const ROADS: Kinds = ['road', 'track'];
export const WAY: Kinds = [...ROADS, 'bridge', 'gate'];
/** From how many cells of the first map on a river has how many cells beside each of its middle ones: all, or the two to the east and southeast, which make it two wide whichever way it goes. */
const WIDTHS = [{ from: 25, more: 6 }, { from: 11, more: 2 }];
/** How far a road goes straight on where it crosses something, and how far beside a river or a wall one runs that goes along it, in cells of the first map. */
const [STRAIGHT, BESIDE] = [0.35, 0.3];
/** How many cells of road hide a river at most. */
const LONGEST_BRIDGE = 3;
/** How many cells a street goes at most to the middle of a settlement, and the land that a line takes is at most away. */
const FARTHEST = 9;

/** The rivers of a map, under its bridges too. `under` has the kinds with the water in the cells of a bridge over the sea or a lake. */
export function riversOf(grid: Grid, kinds: Kinds, under: Kinds): Net {
  const { neighbours } = grid;
  const rivers = new Line(grid, kinds, ['river']);
  for (const cell of [...rivers.on.keys()]) {
    const [from, second] = rivers.on.get(cell)!;
    if (second !== undefined) continue;
    const water = neighbours[cell].filter(beside => WATER.includes(under[beside]));
    if (water.length > 0) for (const end of endsAt(grid, from, cell, water)) rivers.link([cell, end]);
    else rivers.link(past(grid, cell, from, beside => WAY.includes(kinds[beside]), far => kinds[far] === 'river', LONGEST_BRIDGE));
  }
  return rivers.on;
}

export function linesOf(grid: Grid, kinds: Kinds, under: Kinds, { all }: Settlements, rivers: Net): Lines {
  const { neighbours } = grid;
  const roads = new Line(grid, kinds, WAY);
  for (const { cells, heart } of all) {
    const streets = [...new Set(cells.flatMap(cell => neighbours[cell]))].filter(cell => WAY.includes(kinds[cell]));
    for (const cell of streets) if (neighbours[heart].includes(cell)) roads.link([cell, heart]);
    const ends = streets.filter(cell => roads.on.get(cell)!.length < 2);
    const steps = stepsFrom(grid, heart, FARTHEST);
    for (const end of ends.length > 0 || roads.on.has(heart) ? ends : streets.slice(0, 1)) {
      const way = [end];
      for (let cell = end; cell !== heart && (cell === end || !WAY.includes(kinds[cell])); way.push(cell)) {
        const next = neighbours[cell].find(beside => (cells.includes(beside) || WAY.includes(kinds[beside])) && (steps.get(beside) ?? FARTHEST) < (steps.get(cell) ?? FARTHEST));
        if (next === undefined) break;
        cell = next;
      }
      roads.link(way);
    }
  }

  const walls = new Line(grid, kinds, RING);
  for (const cell of [...walls.on.keys()]) {
    const [from, second] = walls.on.get(cell)!;
    if (second !== undefined) continue;
    const river = neighbours[cell].filter(beside => kinds[beside] === 'river');
    if (river.length > 0) for (const end of endsAt(grid, from, cell, river)) walls.link([cell, end]);
    else walls.link(past(grid, cell, from, beside => all.some(({ cells }) => cells.includes(beside)), far => RING.includes(kinds[far]), 1));
  }
  return { rivers, roads: roads.on, walls: walls.on, lengths: lengthsOf(rivers, cell => WATER.includes(under[cell])) };
}

/** The cells of some kinds, each with those beside it. */
class Line {
  readonly on = new Map<number, readonly number[]>();

  constructor({ neighbours, count }: Grid, kinds: Kinds, are: Kinds) {
    kinds.forEach((kind, cell) => {
      if (are.includes(kind)) this.on.set(cell, neighbours[cell].filter(beside => are.includes(kinds[beside])));
    });
    // Of three cells that are all beside each other two of the ways are enough: the last in one order over the whole map goes, so that nothing comes apart.
    const orderOf = (one: number, other: number) => Math.min(one, other) * count + Math.max(one, other);
    const spare = [...this.on].flatMap(([cell, besides]) => besides.filter(beside => beside > cell && besides.some(third => this.on.get(beside)!.includes(third)
      && orderOf(cell, beside) > orderOf(cell, third) && orderOf(cell, beside) > orderOf(beside, third))).map(beside => [cell, beside] as const));
    for (const [one, other] of spare) {
      this.on.set(one, this.on.get(one)!.filter(cell => cell !== other));
      this.on.set(other, this.on.get(other)!.filter(cell => cell !== one));
    }
  }

  /** Goes on from each cell of `way` to the next. */
  link(way: readonly number[]): void {
    way.slice(1).forEach((other, i) => {
      for (const [from, to] of [[way[i], other], [other, way[i]]]) {
        const on = this.on.get(from) ?? [];
        if (!on.includes(to)) this.on.set(from, [...on, to]);
      }
    });
  }
}

/** Which of `cells` around `cell` a line goes on to that ends there: the most straight on for one that comes over `from`, and for one of a single cell one of each stretch that they are in. */
function endsAt({ neighbours, centres }: Grid, from: number | undefined, cell: number, cells: readonly number[]): readonly number[] {
  if (from !== undefined) return [straightOn(centres, from, cells)];
  const left = new Set(cells);
  return cells.filter(first => {
    if (!left.has(first)) return false;
    const stretch = [first];
    for (const one of stretch) stretch.push(...neighbours[one].filter(beside => left.delete(beside)));
    return true;
  });
}

/** The one of `cells` that is the farthest on from `from`. */
function straightOn(centres: readonly MapPoint[], from: number, cells: readonly number[]): number {
  return cells.reduce((best, one) => (farFrom(centres[one], centres[from]) > farFrom(centres[best], centres[from]) ? one : best));
}

/** The way from `start`, to which the line comes over `from`, across at most `most` cells that `isOver` to the first that `isEnd`; none where that is only beside `start`. */
function past({ neighbours, centres }: Grid, start: number, from: number | undefined, isOver: (cell: number) => boolean, isEnd: (cell: number) => boolean, most: number): readonly number[] {
  const behind = new Set([start, ...neighbours[start], ...(from === undefined ? [] : neighbours[from])]);
  let ways = [[start]];
  for (let i = 0; i < most; i++) {
    const goOn = (is: (cell: number) => boolean) => ways.flatMap(way => neighbours[way[way.length - 1]].filter(cell => is(cell) && !way.includes(cell)).map(cell => [...way, cell]));
    ways = goOn(isOver);
    const there = goOn(cell => isEnd(cell) && !behind.has(cell));
    if (there.length === 0) continue;
    const last = straightOn(centres, from ?? start, there.map(way => way[way.length - 1]));
    return there.find(way => way[way.length - 1] === last)!;
  }
  return [];
}

/** For each cell of a river how many it has come through at most, counted from its mouth where `isMouth`, else from an end. */
function lengthsOf(net: Net, isMouth: (cell: number) => boolean): ReadonlyMap<number, number> {
  const far = new Map<number, number>();
  const order: number[] = [];
  const cells = [...net.keys()];
  for (const start of [...cells.filter(isMouth), ...cells.filter(cell => net.get(cell)!.length === 1), ...cells]) {
    if (far.has(start)) continue;
    far.set(start, 0);
    const open = [start];
    for (const cell of open) {
      for (const next of net.get(cell)!) {
        if (far.has(next)) continue;
        far.set(next, far.get(cell)! + 1);
        open.push(next);
      }
    }
    for (const cell of open) order.push(cell);
  }
  const lengths = new Map<number, number>();
  for (const cell of order.reverse()) lengths.set(cell, 1 + Math.max(0, ...net.get(cell)!.filter(next => far.get(next)! > far.get(cell)!).map(next => lengths.get(next) ?? 0)));

  // Both arms around an island are as long as what goes on beyond it.
  const seen = new Set<number>();
  const isInArm = (cell: number) => net.get(cell)!.length === 2;
  for (const start of cells.filter(isInArm)) {
    if (seen.has(start)) continue;
    const arm = new Set([start]);
    const ends: number[] = [];
    for (const cell of arm) for (const next of net.get(cell)!) if (isInArm(next)) arm.add(next); else ends.push(next);
    for (const cell of arm) {
      seen.add(cell);
      if (ends.length > 1) lengths.set(cell, Math.max(lengths.get(cell)!, Math.min(...ends.map(end => lengths.get(end)!))));
    }
  }
  return lengths;
}

/** The lines of a map as they are drawn on the closer one, in their order: of two rivers and of two walls in one place the later one counts, of two roads the first. */
export function curvesOf({ rivers, roads, walls, lengths }: Lines, { centres, neighbours }: Grid, kinds: Kinds, { walledIn }: Settlements): Readonly<Record<'rivers' | 'roads' | 'walls', readonly Curve[]>> {
  const between = (one: number, other: number): MapPoint => ({ x: (centres[one].x + centres[other].x) / 2, y: (centres[one].y + centres[other].y) / 2 });
  const through = (cell: number, on: readonly number[], look: Pick<Curve, 'source' | 'more'>, end = centres[cell]): Curve[] => (on.length === 2
    ? [{ from: between(cell, on[0]), over: centres[cell], to: between(cell, on[1]), ...look }]
    : [end, ...on.map(other => between(cell, other))].map(from => ({ from, over: end, to: end, ...look })));
  /** Where the river in `cell` is, which cuts the corner where it bends. */
  const inRiver = (cell: number): MapPoint => {
    const on = rivers.get(cell);
    if (on?.length !== 2) return centres[cell];
    const [a, b, over] = [between(cell, on[0]), between(cell, on[1]), centres[cell]];
    return { x: (a.x + b.x) / 4 + over.x / 2, y: (a.y + b.y) / 4 + over.y / 2 };
  };
  /** The cell of a line whose look it has in `cell`: the first one along it from there that is of `are`. */
  const lookOf = (net: Net, cell: number, are: Kinds): number | undefined => {
    const along = new Set([cell]);
    for (const one of along) {
      if (are.includes(kinds[one])) return one;
      for (const next of net.get(one) ?? []) along.add(next);
    }
    return undefined;
  };
  const isRoad = (cell: number) => ROADS.includes(kinds[cell]);
  const isBridge = (cell: number) => kinds[cell] === 'bridge';
  const isAlongWall = (cell: number, other: number) => walls.get(cell)?.includes(other) ?? false;
  /** A point beside the wall from one gate to the next, on the side that the town is on. */
  const insideOf = (cell: number, other: number): MapPoint => {
    const [one, last] = [Math.min(cell, other), Math.max(cell, other)];
    const [left, right] = [aside(centres[one], centres[last], between(one, last)), aside(centres[last], centres[one], between(one, last))];
    const town = neighbours[one].find(beside => walledIn[beside] >= 0 && neighbours[last].includes(beside));
    return town !== undefined && farFrom(right, centres[town]) < farFrom(left, centres[town]) ? right : left;
  };
  const roadsIn = (cell: number, on: readonly number[]): Curve[] => {
    const here = centres[cell];
    const curve = (source: number | null, from: MapPoint, over: MapPoint, to: MapPoint, others = on): Curve => {
      const bridge = [cell, ...others].find(isBridge);
      return { from, over, to, source, more: 0, ...(bridge !== undefined && { bridge }) };
    };
    const crossed = [walls, rivers].map(net => net.get(cell)).find(ends => ends?.length === 2);
    const ends = on.map(other => (rivers.get(cell)?.includes(other) ? aside(centres[Math.min(cell, other)], centres[Math.max(cell, other)], between(cell, other)) : isAlongWall(cell, other) ? insideOf(cell, other) : between(cell, other)));
    const sourceTo = (other: number) => [cell, other].find(isRoad) ?? ([cell, other].some(isBridge) ? lookOf(roads, cell, ROADS) : undefined) ?? null;
    if (on.length === 0) return [curve(isRoad(cell) ? cell : null, here, here, here)];
    // One that comes along the wall to a gate, and goes on on the same side of it, does not go through.
    if (on.length === 2 && crossed && on.some(other => isAlongWall(cell, other))) {
      const [one, other] = ends.map(end => acrossFrom(here, centres[crossed[0]], centres[crossed[1]], end));
      if (farFrom(one, other) < STRAIGHT) return [curve(sourceTo(on[0]), ends[0], one, ends[1])];
    }
    if (on.length === 2 && !crossed) return [curve(sourceTo(on[0]), ends[0], here, ends[1])];
    return on.map((other, i) => curve(sourceTo(other), ends[i], crossed ? acrossFrom(here, centres[crossed[0]], centres[crossed[1]], ends[i]) : here, here, [other]));
  };
  return {
    rivers: [...rivers].flatMap(([cell, on]) => through(cell, on, { source: lookOf(rivers, cell, ['river'])!, more: WIDTHS.find(({ from }) => lengths.get(cell)! >= from)?.more ?? 0 })),
    walls: [...walls].flatMap(([cell, on]) => through(cell, on, { source: [cell, ...on].find(one => kinds[one] === 'wall' || kinds[one] === 'fence') ?? lookOf(walls, cell, RING)!, more: 0 }, inRiver(cell))),
    roads: [...roads].flatMap(([cell, on]) => roadsIn(cell, on)),
  };
}

/** A point beside `middle`, which is on the way from `one` to `other`. */
function aside(one: MapPoint, other: MapPoint, middle: MapPoint): MapPoint {
  return { x: middle.x - (other.y - one.y) * BESIDE, y: middle.y + (other.x - one.x) * BESIDE };
}

/** A point straight across from `here`, on a line from `one` to `other`, on the side of it that `to` is on. */
function acrossFrom(here: MapPoint, one: MapPoint, other: MapPoint, to: MapPoint): MapPoint {
  const far = farFrom(one, other);
  const [x, y] = [(one.y - other.y) / far, (other.x - one.x) / far];
  const side = (to.x - here.x) * x + (to.y - here.y) * y < 0 ? -STRAIGHT : STRAIGHT;
  return { x: here.x + x * side, y: here.y + y * side };
}
