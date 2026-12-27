import { centerAt, type GridSize, type MapPoint } from '../hex-layout.js';
import { bendOf, laidOut, TAKEN } from './closer-cells.js';
import { spotOf, type Spot } from './closer-drawn.js';
import type { CloserJob } from './closer-job.js';
import { farFrom, stepsFrom } from './grid.js';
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
  readonly quarters: readonly (Spot | null)[];
  readonly grounds: readonly (Spot | null)[];
  readonly spots: readonly (Spot | null)[];
  /** The places of its buildings in those of `land`; null for one that is off that. */
  readonly buildings: readonly (number | null)[];
}

/** One of the `towns` of a closer map. All points are on that map; those of single things are in the middle of a cell. */
export interface TownPlan {
  readonly middle: MapPoint;
  /** How many cells from the middle its outermost houses are: 1 in what `towns` says. */
  readonly size: number;
  readonly gates: readonly MapPoint[];
  /** The middle of each of its `quarters`, `grounds` and `spots`; null for one that is off the map. */
  readonly quarters: readonly (MapPoint | null)[];
  readonly grounds: readonly (MapPoint | null)[];
  readonly spots: readonly (MapPoint | null)[];
  /** Where each of its `buildings` stands; null for one that has no room on dry land, and for one more than 100 cells outside of the town. */
  readonly buildings: readonly (MapPoint | null)[];
  /** What `at` in `towns` is for a point of the map. */
  at(point: MapPoint): MapPoint;
  /**
   * The way on foot from one point to another, through walls by their gates and over rivers by bridges, along streets where that is not much farther: how many metres it is, and
   * the cells of the map it goes through, both ends among them. Null where there is none, and for a point that is far from the town.
   */
  walk(from: MapPoint, to: MapPoint): { readonly meters: number; readonly cells: readonly number[] } | null;
}

/** What one of the `towns` has where, from what `townJob` of `closerWorld` says of it. */
export function closerTown({ land, map, town, middle, unit, buildings, ...spots }: CloserTownJob): TownPlan {
  const { grid, cellAt, spotAt, isInPart, taken, isBarred, walls, townAt, buildings: stood } = laidOut(land);
  const { bend } = bendOf(land, land.gatherings);
  const pointsOf = (list: readonly (Spot | null)[]) => list.map(spot => spot && centerAt(...spot));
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
    quarters: pointsOf(spots.quarters),
    grounds: pointsOf(spots.grounds),
    spots: pointsOf(spots.spots),
    buildings: buildings.map(place => {
      const cell = place === null ? null : stood[place];
      return cell === null ? null : grid.centres[cell];
    }),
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
      return { meters: Math.round(length * land.cellSize / land.by * 1000), cells: way.map(cell => { const [col, row] = spotAt(cell); return row * map.cols + col; }) };
    },
  };
}
