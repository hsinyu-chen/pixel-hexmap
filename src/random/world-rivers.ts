import { farFrom, type MapPoint } from '../hex-layout.js';
import type { Chance } from './chance.js';
import { cellsWhere, isOff, nearestTo, offEdge, type Grid } from './grid.js';
import { reach, wayBack } from './reach.js';
import { flowOf, watersOf, type Waters } from './rivers.js';
import { NEAR, type Around } from './world-land.js';
import type { MapProblem } from './world-problem.js';
import type { WorldLake, WorldRiver } from './world.js';

type OfCell = (cell: number) => boolean;

/** What a step into a cell costs a river: over plain land from 1 to 5 where it bends, up to the highest mountains `climb` more. */
const COST = { climb: 10, bend: 1.5 } as const;
/** How far from the first of its points a river rises, as parts of the shorter side of the map. */
const SPRING = { least: 1 / 9, most: 1 / 5 } as const;
/** How far behind the first of its points a river rises where it can, by the cosine: up to about 75 degrees off straight behind. */
const UPSTREAM = 0.25;
/** How high the bed of a river of the world is at its spring: under all land without one. */
const BED = -1;

/** What the water of a world goes by: values by cell, and the cells of the lakes that the world names. */
export interface Lie {
  readonly isLand: Uint8Array;
  readonly height: Float64Array;
  readonly rough: Float64Array;
  /** What rivers bend around. */
  readonly bends: Float64Array;
  readonly isLake: ReadonlySet<number>;
}

export function lieOf(grid: Grid, isLand: Uint8Array, height: Float64Array, rough: Float64Array, lakes: readonly WorldLake[], around: Around, chance: Chance, report: (problem: MapProblem) => void): Lie {
  const isLake = new Set(lakes.flatMap(({ name, at, radius }) => {
    const holds = around(at, Math.max(1, radius), 0.8);
    const cells = cellsWhere(grid, cell => isLand[cell] === 1 && holds(cell) > 0.42);
    if (cells.length > 0) return cells;
    const nearest = nearestTo(grid, at, cell => isLand[cell] === 1);
    if (farFrom(grid.centres[nearest], at) <= Math.max(1, radius)) return [nearest];
    report({ code: isOff(grid, at) ? 'off-map' : 'under-sea', of: 'lake', name });
    return [];
  }));
  return { isLand, height, rough, bends: chance.field(grid, grid.span / 12, 0.6), isLake };
}

/** The lakes and the rivers of a world, first those with a name in their order, and at most `streams` more. All in cells. */
export function worldWaters(grid: Grid, lie: Lie, rivers: readonly WorldRiver[], streams: number, report: (problem: MapProblem) => void): Waters {
  const isRiver = new Set<number>();
  const land = riverLandOf(grid, lie, isRiver);
  const courses = rivers.map(river => {
    const course = courseOf(grid, river, land, report);
    for (const cell of course) isRiver.add(cell);
    return course;
  });
  return withStreams(grid, lie, courses, streams);
}

/** The lakes and the rivers `courses`, and at most `streams` more. */
export function withStreams(grid: Grid, { isLand, height, rough, isLake }: Lie, courses: Waters['rivers'], streams: number, isShut?: (cell: number) => boolean): Waters {
  const fromSea = reach(grid, cellsWhere(grid, cell => !isLand[cell]), far => far + 1).far;
  const falls = height.map((high, cell) => high * 0.7 + 0.3 * Math.min(1, fromSea[cell] / (grid.span / 5)) + rough[cell] * 0.03);
  // The beds are the lowest land and fall to the mouth, so that all other water runs into them.
  for (const course of courses) course.forEach((cell, i) => {
    falls[cell] = BED - i / course.length;
  });
  return watersOf(grid, isLand, [...isLake], flowOf(grid, isLand, falls), courses, streams, isShut);
}

/** What a river goes over, where `isRiver` has the cells of others; what is added to that later counts too. */
export function riverLandOf(grid: Grid, { isLand, height, rough, bends, isLake }: Lie, isRiver: ReadonlySet<number>): RiverLand {
  const isDry = (cell: number) => isLand[cell] === 1 && !isLake.has(cell);
  return {
    isLand: cell => isLand[cell] === 1,
    isLake: cell => isLake.has(cell),
    isMouth: cell => !isDry(cell) || isRiver.has(cell) || offEdge(grid, cell) === 0,
    springFor: (stop, through) => springOf(grid, stop, through, cell => isDry(cell) && !isRiver.has(cell), height),
    costOf: cell => 1 + (bends[cell] + rough[cell] + 2) * COST.bend + height[cell] * height[cell] * height[cell] * COST.climb,
  };
}

export interface RiverLand {
  readonly isLand: (cell: number) => boolean;
  readonly isLake: (cell: number) => boolean;
  /** Whether a river can end in a cell. */
  readonly isMouth: (cell: number) => boolean;
  /** Where one rises that goes by `stop` first, the cell of the first of the points `through`, and by the others after it. */
  readonly springFor: (stop: number, through: readonly MapPoint[]) => number;
  readonly costOf: (cell: number) => number;
}

/** The course of a river from its spring by its points to its mouth, both in it. It goes through lakes on its way. */
export function courseOf(grid: Grid, river: WorldRiver, land: RiverLand, report: (problem: MapProblem) => void): number[] {
  const { name, through } = river;
  const stops = through.map(at => nearestTo(grid, at, land.isLand));
  const course = [land.springFor(stops[0], through)];
  const isNear = (at: MapPoint, i: number) => farFrom(grid.centres[stops[i]], at) <= NEAR;
  if (!stops.every(stop => course.includes(stop) || goOn(grid, land, course, cell => cell === stop)) || !through.every(isNear)) report({ code: through.some(at => isOff(grid, at)) ? 'off-map' : 'off-course', of: 'river', name });
  toMouth(grid, river, land, course, report);
  return course;
}

/** Takes `course` on to the mouth of the river where it is not there yet, through no cell that `isShut` where there is a way without one. */
export function toMouth(grid: Grid, { name, into }: WorldRiver, land: RiverLand, course: number[], report: (problem: MapProblem) => void, isShut?: OfCell): void {
  const { isLand, isLake, isMouth } = land;
  /** The lake it rises in. */
  const source = new Set(isLake(course[0]) ? reach(grid, course.slice(0, 1), (far, next) => (isLake(next) ? far + 1 : Infinity)).order : []);
  const isOtherWater = (cell: number) => isMouth(cell) && !source.has(cell);
  const isEnd = into === 'sea' ? (cell: number) => !isLand(cell) : into === 'edge' ? (cell: number) => isLand(cell) && offEdge(grid, cell) === 0 : isOtherWater;
  if (isEnd(course[course.length - 1]) || goOn(grid, land, course, isEnd, isShut)) return;
  report({ code: 'no-mouth', of: 'river', name, ...(into && { into }) });
  goOn(grid, land, course, isOtherWater, isShut);
}

/** Takes `course` on to the nearest cell that `isThere`, through no other water but lakes, and through no cell that `isShut` where there is a way without one. False where there is no way at all. */
export function goOn(grid: Grid, land: RiverLand, course: number[], isThere: OfCell, isShut?: OfCell): boolean {
  const { isLake, isMouth, costOf } = land;
  const gone = new Set(course);
  const isClosed = (cell: number) => gone.has(cell) || (!isThere(cell) && ((isMouth(cell) && !isLake(cell)) || isShut?.(cell) === true));
  const net = reach(grid, course.slice(-1), (far, next) => (isClosed(next) ? Infinity : far + costOf(next)));
  const there = net.order.find(cell => !gone.has(cell) && isThere(cell));
  if (there === undefined) return isShut !== undefined && goOn(grid, land, course, isThere);
  course.push(...wayBack(net, there).reverse().slice(1));
  return true;
}

/** The highest cell not far from `from` that a river can rise in, behind it as the river goes on by the points `through`; where all are ahead or beside it, the farthest behind. */
function springOf(grid: Grid, from: number, through: readonly MapPoint[], isOpen: (cell: number) => boolean, height: Float64Array): number {
  const near = reach(grid, [from], (far, next) => (isOpen(next) && far < grid.span * SPRING.most ? far + 1 : Infinity));
  const sites = near.order.filter(cell => near.far[cell] > grid.span * SPRING.least && offEdge(grid, cell) > 0);
  const behind = behindOf(grid, from, through);
  const upstream = sites.filter(cell => behind(cell) >= UPSTREAM);
  const most = (cells: readonly number[], value: (cell: number) => number) => cells.reduce((best, cell) => (value(cell) > value(best) ? cell : best), cells[0] ?? from);
  return upstream.length > 0 ? most(upstream, cell => height[cell]) : most(sites, behind);
}

/** How far a cell is behind `from` for one who goes on by the points `through`: from 1 straight behind to -1 straight ahead, and 1 for all where there is nowhere to go on to. */
function behindOf({ centres, span }: Grid, from: number, through: readonly MapPoint[]): (cell: number) => number {
  const [first] = through;
  // A next point that is only a step away does not tell which way a river goes.
  const next = through.find(at => farFrom(at, first) >= span * SPRING.least) ?? through[through.length - 1];
  const far = farFrom(first, next);
  if (far === 0) return () => 1;
  const [x, y] = [(first.x - next.x) / far, (first.y - next.y) / far];
  const at = centres[from];
  return cell => ((centres[cell].x - at.x) * x + (centres[cell].y - at.y) * y) / farFrom(centres[cell], at);
}
