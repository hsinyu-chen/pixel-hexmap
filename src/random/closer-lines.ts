import type { MapPoint } from '../hex-layout.js';
import { ALONE, RING, WATER, type Kind, type Settlements } from './closer-towns.js';
import { farFrom, stepsFrom, type Grid } from './grid.js';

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
  readonly kinds: Kinds;
  readonly centres: readonly MapPoint[];
}

const WAY: Kinds = ['road', 'track', 'gate'];
/** How many cells of road hide a river at most. */
const LONGEST_BRIDGE = 3;
/** How many cells a street goes at most to the middle of a settlement, and the land that a line takes is at most away. */
const FARTHEST = 9;

export function linesOf(grid: Grid, kinds: Kinds, { all }: Settlements): Lines {
  const { neighbours, centres } = grid;
  const rivers = new Line(grid, kinds, ['river']);
  for (const cell of [...rivers.on.keys()]) {
    const [from, second] = rivers.on.get(cell)!;
    if (second !== undefined) continue;
    const water = neighbours[cell].filter(beside => WATER.includes(kinds[beside]));
    if (water.length > 0) for (const end of endsAt(grid, from, cell, water)) rivers.link([cell, end]);
    else rivers.link(past(grid, cell, from, beside => WAY.includes(kinds[beside]), far => kinds[far] === 'river', LONGEST_BRIDGE));
  }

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
  return { rivers: rivers.on, roads: roads.on, walls: walls.on, lengths: lengthsOf(rivers.on, cell => WATER.includes(kinds[cell])), kinds, centres };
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

/** Whose land there is where a map has a line. */
export interface LandUnder {
  /** The cell of the map whose land a point has that is in the cell `within`: that itself, or where that has a line on it the nearest beside it that has none, on the same side of a wall; -1 where nobody ever saw one. */
  at(within: number, point: MapPoint): number;
  /** In the same way what a point in `within` has that is on the side of a wall or a river that the cell `side` is on. */
  beside(side: number, within: number, point: MapPoint): number;
  /** Whether a wall goes through a cell, or a river that a town ends at, so that it is on both sides. */
  isBetween(cell: number): boolean;
}

export function landUnder(grid: Grid, kinds: Kinds, { all, of, walledIn }: Settlements, walls: Net, isSeen: (cell: number) => boolean): LandUnder {
  const { neighbours, centres } = grid;
  const areAlone = all.map(({ cells }) => cells.every(cell => ALONE.includes(kinds[cell])));
  const isAlone = (cell: number) => ALONE.includes(kinds[cell]) && areAlone[of[cell]];
  const isLand = (cell: number) => !([...RING, ...WAY, 'river'] as Kinds).includes(kinds[cell]) && !isAlone(cell);
  const nearestOf = (cells: readonly number[], point: MapPoint) => cells.reduce((best, one) => (farFrom(centres[one], point) < farFrom(centres[best], point) ? one : best), cells[0]) as number | undefined;
  /** The settlement that `cell` is in the middle of, not only at its edge. */
  const inTown = (cell: number) => (walledIn[cell] >= 0 ? walledIn[cell] : neighbours[cell].map(beside => of[beside]).find((town, i, towns) => town >= 0 && towns.indexOf(town) < i) ?? -1);
  const around = new Map<string, readonly number[]>();
  const landAround = (cell: number, inside: number): readonly number[] => {
    const key = `${cell} ${inside}`;
    let land = around.get(key);
    if (land) return land;
    const town = inside >= 0 ? inside : inTown(cell);
    land = [];
    for (let far = 1; land.length === 0 && far < FARTHEST; far++) {
      land = [...stepsFrom(grid, cell, far).keys()].filter(one => isLand(one) && isSeen(one) && !WATER.includes(kinds[one]) && walledIn[one] === inside && (of[one] < 0 || of[one] === town));
    }
    around.set(key, land);
    return land;
  };
  const beside = (side: number, within: number, point: MapPoint): number => {
    if (side !== within && WATER.includes(kinds[side])) return nearestOf(landAround(within, walledIn[side]), point) ?? -1;
    return isLand(side) ? side : nearestOf(landAround(side, walledIn[side]), point) ?? -1;
  };
  return {
    beside,
    at: (within, point) => (isSeen(within) ? beside(walls.has(within) ? nearestOf(neighbours[within].filter(one => !walls.has(one) && isSeen(one)), point) ?? within : within, within, point) : within),
    isBetween: cell => walls.has(cell) || kinds[cell] === 'river' && walledIn[cell] >= 0 && neighbours[cell].some(one => walledIn[one] < 0 && isLand(one)),
  };
}
