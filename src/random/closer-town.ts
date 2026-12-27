import { centerAt, type GridSize, type MapPoint } from '../hex-layout.js';
import { bendOf } from './closer-bend.js';
import { laidOut, rowsOf, TAKEN } from './closer-cells.js';
import { spotOf, type Spot } from './closer-drawn.js';
import type { CloserJob } from './closer-job.js';
import { cellsWhere, farFrom, stepsFrom } from './grid.js';
import { reach, wayBack, type Reach } from './reach.js';

/** How many times as far a way through houses and over land counts beside one along a street. */
const OFF_STREET = 2;

/** All that {@link closerTown} tells about a town from, as plain data. Its fields may change in any version. */
export interface CloserTownJob {
  /** The town with what is around it. */
  readonly land: CloserJob;
  /** The size of the closer map. */
  readonly map: GridSize;
  /** Its number in `land`; -1 where there is no settlement. */
  readonly town: number;
  /** Where its middle is and how far that is to its outermost houses, if nothing were bent, in cells of the first map. */
  readonly middle: MapPoint;
  readonly unit: number;
  readonly quarters: readonly (Settled | null)[];
  readonly grounds: readonly (Settled | null)[];
  readonly spots: readonly (Settled | null)[];
  readonly buildings: readonly (Settled | null)[];
}

/** Where something is, and where it was said to be. */
interface Settled {
  readonly asked: Spot;
  readonly at: Spot;
}

/** Where something is in a town or near it, to compare with what was meant: with the houses and the water in sight. */
export interface TownThing {
  /** The middle of the cell that it is in. */
  readonly at: MapPoint;
  /** What it stands on: the number of the terrain in the `looks` of the world, for a building of what would be there without it. Null for something that is more than 100 cells outside of the town, of which only `at` is known. */
  readonly on: number | null;
  /** How many metres it is from where it was said to be. */
  readonly moved: number;
  /** How many metres it is to the nearest house of the town, and to the sea, a lake or a river; null where there is none around. */
  readonly houses: number | null;
  readonly water: number | null;
}

/** One of the `towns` of a closer map. All points are on that map; those of single things are in the middle of a cell. */
export interface TownPlan {
  readonly middle: MapPoint;
  /** How many cells from the middle its outermost houses are: 1 in what `towns` says. */
  readonly size: number;
  readonly gates: readonly MapPoint[];
  /** The cells of the closer map that the settlement takes up, in rows from one column to another: its houses, streets and rivers, its walls with the gates, and all that is inside of them. Empty for a building that stands by itself, and where no settlement is. */
  readonly inside: readonly (readonly [row: number, west: number, east: number])[];
  /** The middle of each of its `quarters`, `grounds` and `spots`; null for one that is off the map, and for one with nothing but water and small islands around. */
  readonly quarters: readonly (TownThing | null)[];
  readonly grounds: readonly (TownThing | null)[];
  readonly spots: readonly (TownThing | null)[];
  /** Where each of its `buildings` stands; null for one that has no room on dry land other than small islands. */
  readonly buildings: readonly (TownThing | null)[];
  /** What `at` in `towns` is for a point of the map. */
  at(point: MapPoint): MapPoint;
  /**
   * The way on foot from one point to another, through walls by their gates and over rivers by bridges, along streets where that is not much farther: how many metres it is, and
   * the cells of the map it goes through, both ends among them. Null where there is none, and for a point that is far from the town.
   */
  walk(from: MapPoint, to: MapPoint): { readonly meters: number; readonly cells: readonly number[] } | null;
}

/** What one of the `towns` has where, from what `townJob` of `closerWorld` says of it. */
export function closerTown({ land, map, town, middle, unit, ...things }: CloserTownJob): TownPlan {
  const laid = laidOut(land);
  const { grid, cellAt, spotAt, isInPart, cells: looks, taken, isBarred, waterAt, walls, builtAt, townAt, buildings } = laid;
  const { bend } = bendOf(land);
  const metersOf = (cells: number) => Math.round(cells * land.cellSize / land.by * 1000);
  const homes = cellsWhere(grid, cell => taken[cell] === TAKEN.houses && town >= 0 && builtAt(cell) === town);
  const waters = cellsWhere(grid, cell => waterAt(cell) !== null);
  const stood = new Map(buildings.flatMap(one => (one ? [[one.cell, one.on]] : [])));
  const farTo = (at: MapPoint, cells: readonly number[]) => (cells.length === 0 ? null : metersOf(cells.reduce((least, cell) => Math.min(least, farFrom(grid.centres[cell], at)), Infinity)));
  const thingsOf = (list: readonly (Settled | null)[]) => list.map((one): TownThing | null => {
    if (!one) return null;
    const [at, cell] = [centerAt(...one.at), cellAt(one.at)];
    const moved = metersOf(farFrom(at, centerAt(...one.asked)));
    return cell === null ? { at, on: null, moved, houses: null, water: null } : { at, on: stood.get(cell) ?? looks[cell], moved, houses: farTo(at, homes), water: farTo(at, waters) };
  });
  const isGate = (cell: number) => walls.has(cell) && taken[cell] === TAKEN.road && isInPart(cell);
  const gates = [...walls.keys()].filter(cell => isGate(cell) && town >= 0 && townAt(cell) === town).sort((a, b) => a - b);

  const isStreet = (cell: number) => taken[cell] === TAKEN.road;
  const isWay = (cell: number) => isInPart(cell) && !isBarred(cell) && (isStreet(cell) || taken[cell] <= TAKEN.ground);
  const lengthOf = (one: number, other: number) => farFrom(grid.centres[one], grid.centres[other]);
  const costOf = (one: number, other: number) => lengthOf(one, other) * (isStreet(one) && isStreet(other) ? 1 : OFF_STREET);
  let last: { readonly start: number; readonly reached: Reach } | null = null;
  const reachedFrom = (start: number) => {
    if (last?.start !== start) last = { start, reached: reach(grid, [start], (far, next, cell) => (isWay(next) ? far + costOf(cell, next) : Infinity)) };
    return last.reached;
  };
  /** The cells of the way to `end`, which itself can be one that nobody goes through, such as a building; from `end` on back. */
  const wayTo = (start: number, end: number): readonly number[] | null => {
    const reached = reachedFrom(start);
    if (reached.far[end] < Infinity) return wayBack(reached, end);
    const costThrough = (cell: number) => reached.far[cell] + costOf(cell, end);
    const [first, ...others] = grid.neighbours[end].filter(cell => reached.far[cell] < Infinity);
    return first === undefined ? null : [end, ...wayBack(reached, others.reduce((best, cell) => (costThrough(cell) < costThrough(best) ? cell : best), first))];
  };

  return {
    middle: bend.crooked(middle),
    size: unit * land.by,
    gates: gates.filter((cell, i) => !gates.slice(0, i).some(other => stepsFrom(grid, cell, 1).has(other))).map(cell => grid.centres[cell]),
    inside: rowsOf(laid, cellsWhere(grid, cell => town >= 0 && isInPart(cell) && townAt(cell) === town)),
    quarters: thingsOf(things.quarters),
    grounds: thingsOf(things.grounds),
    spots: thingsOf(things.spots),
    buildings: thingsOf(things.buildings),
    at: point => {
      const { x, y } = bend.straightened(point);
      return { x: (x - middle.x) / unit, y: (y - middle.y) / unit };
    },
    walk: (from, to) => {
      const [start, end] = [from, to].map(point => cellAt(spotOf(point)));
      const back = start !== null && end !== null && isInPart(start) && isInPart(end) ? wayTo(start, end) : null;
      if (!back) return null;
      const way = [...back].reverse();
      const length = way.slice(1).reduce((sum, cell, i) => sum + lengthOf(way[i], cell), 0);
      return { meters: metersOf(length), cells: way.map(cell => { const [col, row] = spotAt(cell); return row * map.cols + col; }) };
    },
  };
}
