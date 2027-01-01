import { centerAt, farFrom, type GridSize, type MapPoint } from '../hex-layout.js';
import { bendOf } from './closer-bend.js';
import { furnished, rowsOf } from './closer-cells.js';
import { TAKEN } from './closer-taken.js';
import { spotOf, type Spot } from './closer-drawn.js';
import type { CloserJob, JobQuarter } from './closer-job.js';
import type { Things } from './closer-painting.js';
import type { Water } from './closer-towns.js';
import { enclosed } from './enclosed.js';
import { cellsWhere, stepsFrom } from './grid.js';
import { reach, wayBack, type Reach } from './reach.js';

/** How many times as far a way through houses and over land counts beside one along a street. */
const OFF_STREET = 2;
/** How many times as far as over land and streets it counts over water, on a bridge too, and over a wall, for the quarter that a cell belongs to. */
const [OVER_WATER, OVER_WALL] = [12, 6];
/** How many cells it is at most to the shore of a pond in a town. */
const POND = 3;
/** How much more it takes to shut in a cell of land than one of water, where the walls of a town are open. */
const LAND_TO_SHUT = 4;

/** All that {@link closerTown} tells about a town from, as plain data. Its fields may change in any version. */
export interface CloserTownJob {
  /** The town with what is around it. */
  readonly land: CloserJob;
  /** The size of the closer map. */
  readonly map: GridSize;
  /** The cell of the first map that the settings have it by. */
  readonly cell: number;
  /** Its number in `land`; -1 where there is no settlement. */
  readonly town: number;
  /** Where its middle is and how far that is to its outermost houses, if nothing were bent, in cells of the first map. */
  readonly middle: MapPoint;
  readonly unit: number;
  readonly quarters: readonly (Settled | null)[];
  readonly grounds: readonly (Settled | null)[];
  readonly spots: readonly (Settled | null)[];
  readonly buildings: readonly (Settled | null)[];
  readonly crossings: readonly (Settled | null)[];
  /** Where its painting has those that it says something of, as far as each list goes. */
  readonly painted?: Readonly<Partial<Record<Things, readonly (Settled | null)[]>>>;
}

/** Where something is, and where it was said to be. */
interface Settled {
  readonly asked: Spot;
  readonly at: Spot;
  readonly by?: Water;
}

/** Where something is in a town or near it, to compare with what was meant: with the houses and the water in sight. */
export interface TownThing {
  /** The middle of the cell that it is in. */
  readonly at: MapPoint;
  /** What it stands on: the number of the terrain in the `looks` of the world, for a building of what would be there without it. Null for something that is more than 100 cells outside of the town, or that a `painting` has far from all that is said of the town, of which only `at` and `moved` are known. */
  readonly on: number | null;
  /** How many metres it is from where it was said to be. */
  readonly moved: number;
  /** How many metres it is to the nearest house of the town, and to the sea, a lake or a river, only the one it is to be at where `by` has one; null where there is none around. */
  readonly houses: number | null;
  readonly water: number | null;
}

/** One of the `towns` of a closer map. All points are on that map; those of single things are in the middle of a cell. */
export interface TownPlan {
  readonly middle: MapPoint;
  /** How many cells from the middle its outermost houses are: 1 in what `towns` says. */
  readonly size: number;
  readonly gates: readonly MapPoint[];
  /** The cells of the closer map that the settlement takes up, in rows from one column to another: its houses, streets and rivers, its walls with the gates, and all that is inside of them, be it a field or water, also where they are open for a river or the shore: there it ends in as short a line as can be. A wall between two towns is in both. Fields between the walls that are more than a cell of the first map away from all that is built can be left out, and so can some at the edge of the map. Empty for a building that stands by itself, and where no settlement is. */
  readonly inside: readonly (readonly [row: number, west: number, east: number])[];
  /**
   * The same cells with the one of its `quarters` that each belongs to, by its place among them: the nearest, where water, also under a bridge, counts 12 times as far as land and streets and a wall 6 times. So the far bank of a
   * river is mostly in another one. One with a `size` has the cells that it has in {@link closerCells}, and a cell that is in none is left out. In rows from the north, and in these from the west; empty where it has no quarter on the map.
   */
  readonly insideByQuarter: readonly (readonly [row: number, west: number, east: number, quarter: number])[];
  /** The middle of each of its `quarters`, `grounds` and `spots`; null for one that its `painting` has nowhere on the map, as in the lists after these, for one that is off the map, for one with nothing but water and small islands around, and for a spot also where each cell that it could be in has one already. */
  readonly quarters: readonly (TownThing | null)[];
  readonly grounds: readonly (TownThing | null)[];
  readonly spots: readonly (TownThing | null)[];
  /** Where each of its `buildings` stands; null for one that has no room on dry land other than small islands. */
  readonly buildings: readonly (TownThing | null)[];
  /** The middle of each of its `crossings`: `water` is 0 for a bridge over a river and for a ferry in any water, and more for one that is only a spot; null as for those. */
  readonly crossings: readonly (TownThing | null)[];
  /** What `at` in `towns` is for a point of the map. */
  at(point: MapPoint): MapPoint;
  /**
   * The way on foot from one point to another, through walls by their gates and over water by bridges, along streets where that is not much farther: how many metres it is, and
   * the cells of the map it goes through, both ends among them. Null where there is none, and for a point that is far from the town.
   */
  walk(from: MapPoint, to: MapPoint): { readonly meters: number; readonly cells: readonly number[] } | null;
}

/** What one of the `towns` has where, from what `townJob` of `closerWorld` says of it. */
export function closerTown({ land, map, cell: givenBy, town, middle, unit, painted = {}, ...things }: CloserTownJob): TownPlan {
  const laid = furnished(land);
  const { grid, cellAt, spotAt, isInPart, cells: looks, taken, isBarred, isDry, waterAt, walls, builtAt, walledAt, townAt, quarterAt, buildings } = laid;
  const { bend } = bendOf(land);
  const metersOf = (cells: number) => Math.round(cells * land.cellSize / land.by * 1000);
  const homes = cellsWhere(grid, cell => taken[cell] === TAKEN.houses && town >= 0 && builtAt(cell) === town);
  const waters = cellsWhere(grid, cell => waterAt(cell) !== null);
  const stood = new Map(buildings.flatMap(one => (one ? [[one.cell, one.on]] : [])));
  const farTo = (at: MapPoint, cells: readonly number[]) => (cells.length === 0 ? null : metersOf(cells.reduce((least, cell) => Math.min(least, farFrom(grid.centres[cell], at)), Infinity)));
  /** The cells that something with a name is in. */
  const named = new Set([things.quarters, things.grounds, things.spots, things.crossings].flat().map(one => one && cellAt(one.at)));
  const isInPond = (cell: number) => taken[cell] === TAKEN.ground && !isDry(cell);
  /** The nearest cell to one in a pond, or with a building that nothing is said of, that is free of both and that nothing else went to; another cell itself. The middle of a quarter can have its building. */
  const besideFound = (cell: number, isQuarter: boolean): number => {
    if (!isInPond(cell) && (isQuarter || taken[cell] !== TAKEN.building || stood.has(cell))) return cell;
    const aside = [...stepsFrom(grid, cell, POND).keys()].find(one => isDry(one) && taken[one] <= TAKEN.ground && !named.has(one)) ?? cell;
    named.add(aside);
    return aside;
  };
  /** What there is to tell of something in `cell`, which is null where that is too far away. */
  const thingIn = (cell: number | null, one: Settled): TownThing => {
    const at = cell === null ? centerAt(...one.at) : grid.centres[cell];
    const moved = metersOf(farFrom(at, centerAt(...one.asked)));
    return cell === null ? { at, on: null, moved, houses: null, water: null } : { at, on: stood.get(cell) ?? looks[cell], moved, houses: farTo(at, homes), water: waterAt(cell) !== null ? 0 : farTo(at, one.by ? waters.filter(water => waterAt(water) === one.by) : waters) };
  };
  const thingsOf = (list: readonly (Settled | null)[], areQuarters = false) => list.map(one => {
    if (!one) return null;
    const settled = cellAt(one.at);
    return thingIn(settled === null ? null : besideFound(settled, areQuarters), one);
  });
  /** What was `made` of a list, with those that the painting says something of where that has them. */
  const asPainted = (kind: Things, made: readonly (TownThing | null)[]) => made.map((thing, i) => {
    const one = painted[kind]?.[i];
    return one === undefined ? thing : one && thingIn(cellAt(one.at), one);
  });
  const isOnMap = (cell: number) => {
    const [col, row] = spotAt(cell);
    return col >= 0 && row >= 0 && col < map.cols && row < map.rows;
  };
  const own = town < 0 ? [] : cellsWhere(grid, cell => townAt(cell) === town);
  /** All that the walls of the town enclose with them; nothing for one without walls, or with some that stand along less than half of the land around it. */
  const inWalls = (): readonly number[] => {
    if (!own.some(cell => walls.has(cell))) return [];
    const homely = own.filter(cell => !walls.has(cell) && waterAt(cell) === null);
    const walled = homely.filter(cell => walledAt(cell) === town);
    // Nothing that a cell of the first map lies between belongs to it.
    const { far } = reach(grid, own, steps => (steps < land.by ? steps + 1 : Infinity));
    const shut = enclosed(grid, walled.length > 0 ? walled : homely, {
      costOf: cell => (walls.has(cell) || !isOnMap(cell) ? 0 : waterAt(cell) === null ? LAND_TO_SHUT : 1),
      isOut: cell => far[cell] === Infinity || grid.neighbours[cell].length < 6 || (townAt(cell) >= 0 && townAt(cell) !== town),
    });
    const beside = [...new Set([...shut].flatMap(cell => grid.neighbours[cell].filter(one => !shut.has(one))))];
    const around = beside.filter(cell => walls.has(cell));
    const open = beside.filter(cell => !walls.has(cell) && isOnMap(cell) && waterAt(cell) === null);
    return around.length < open.length ? [] : [...shut, ...around];
  };
  const inside = new Set([...own, ...inWalls()].filter(isInPart));
  const isGate = (cell: number) => walls.has(cell) && taken[cell] === TAKEN.road;
  const gates = [...inside].filter(isGate).sort((a, b) => a - b);

  const isStreet = (cell: number) => taken[cell] === TAKEN.road;
  const isWay = (cell: number) => isInPart(cell) && (isStreet(cell) || !isBarred(cell) && taken[cell] <= TAKEN.ground);
  const lengthOf = (one: number, other: number) => farFrom(grid.centres[one], grid.centres[other]);
  const costOf = (one: number, other: number) => lengthOf(one, other) * (isStreet(one) && isStreet(other) ? 1 : OFF_STREET);
  const quarters = thingsOf(things.quarters, true);
  /** The quarters of this one of the `towns` in `land`, each in the place that it has here. */
  const inLand = land.quarters.filter(quarter => quarter.town === town && quarter.cell === givenBy);
  /** The cells inside by the quarter that they belong to: for one that says how far it goes those in its circle, and for any other those of the rest that are the nearest to it. */
  const byQuarter = (): readonly (readonly number[])[] => {
    const inCircle = new Map([...inside].flatMap(cell => { const one = land.quarters[quarterAt(cell, townAt(cell))] as JobQuarter | undefined; return one?.town !== town || one.far === undefined ? [] : [[cell, one] as const]; }));
    const starts = quarters.map((quarter, i) => (inLand[i]?.far === undefined ? quarter && cellAt(spotOf(quarter.at)) : null));
    const costOver = (one: number, other: number) => lengthOf(one, other) * (waterAt(other) !== null ? OVER_WATER : taken[other] === TAKEN.wall ? OVER_WALL : 1);
    const { startOf } = reach(grid, starts.filter(cell => cell !== null), (far, next, cell) => far + costOver(cell, next));
    const cells = [...inside].filter(cell => !inCircle.has(cell));
    return starts.map((start, i) => {
      if (inLand[i]?.far !== undefined) return [...inCircle].filter(([, one]) => one === inLand[i]).map(([cell]) => cell);
      return start === null || starts.indexOf(start) < i ? [] : cells.filter(cell => startOf[cell] === start);
    });
  };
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
    inside: rowsOf(laid, [...inside]),
    insideByQuarter: byQuarter().flatMap((cells, quarter) => rowsOf(laid, cells).map(row => [...row, quarter] as const)).sort(([a, west], [b, other]) => a - b || west - other),
    quarters: asPainted('quarters', quarters),
    grounds: asPainted('grounds', thingsOf(things.grounds)),
    spots: asPainted('spots', thingsOf(things.spots)),
    buildings: asPainted('buildings', thingsOf(things.buildings)),
    crossings: asPainted('crossings', thingsOf(things.crossings)),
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
