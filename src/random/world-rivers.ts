import type { MapPoint } from '../hex-layout.js';
import type { Chance } from './chance.js';
import { cellsWhere, farFrom, isOff, nearestTo, offEdge, type Grid } from './grid.js';
import { reach, wayBack } from './reach.js';
import { flowOf, watersOf, type Waters } from './rivers.js';
import { NEAR, type Around } from './world-land.js';
import type { MapProblem } from './world-problem.js';
import type { WorldLake, WorldRiver } from './world.js';

/** What a step into a cell costs a river: over plain land from 1 to 5 where it bends, up to the highest mountains `climb` more. */
const COST = { climb: 10, bend: 1.5 } as const;
/** How far from the first of its points a river rises, as parts of the shorter side of the map. */
const SPRING = { least: 1 / 9, most: 1 / 5 } as const;
/** How high the bed of a river of the world is at its spring: under all land without one. */
const BED = -1;

/** The lakes and the rivers of a world, first those with a name in their order, and at most `streams` more. All in cells. */
export function worldWaters(grid: Grid, isLand: Uint8Array, height: Float64Array, rough: Float64Array, lakes: readonly WorldLake[], rivers: readonly WorldRiver[], streams: number, around: Around, chance: Chance, report: (problem: MapProblem) => void): Waters {
  const isLake = new Set(lakes.flatMap(({ name, at, radius }) => {
    const holds = around(at, Math.max(1, radius), 0.8);
    const cells = cellsWhere(grid, cell => isLand[cell] === 1 && holds(cell) > 0.42);
    if (cells.length > 0) return cells;
    const nearest = nearestTo(grid, at, cell => isLand[cell] === 1);
    if (farFrom(grid.centres[nearest], at) <= Math.max(1, radius)) return [nearest];
    report({ code: isOff(grid, at) ? 'off-map' : 'under-sea', of: 'lake', name });
    return [];
  }));
  const bends = chance.field(grid, grid.span / 12, 0.6);
  const isDry = (cell: number) => isLand[cell] === 1 && !isLake.has(cell);
  const isRiver = new Set<number>();
  const courses = rivers.map(river => {
    const course = courseOf(grid, river, {
      isLand: cell => isLand[cell] === 1,
      isLake: cell => isLake.has(cell),
      isMouth: cell => !isDry(cell) || isRiver.has(cell) || offEdge(grid, cell) === 0,
      springFor: stop => springOf(grid, stop, cell => isDry(cell) && !isRiver.has(cell), height),
      costOf: cell => 1 + (bends[cell] + rough[cell] + 2) * COST.bend + height[cell] * height[cell] * height[cell] * COST.climb,
    }, report);
    for (const cell of course) isRiver.add(cell);
    return course;
  });
  const fromSea = reach(grid, cellsWhere(grid, cell => !isLand[cell]), far => far + 1).far;
  const falls = height.map((high, cell) => high * 0.7 + 0.3 * Math.min(1, fromSea[cell] / (grid.span / 5)) + rough[cell] * 0.03);
  // The beds are the lowest land and fall to the mouth, so that all other water runs into them.
  for (const course of courses) course.forEach((cell, i) => {
    falls[cell] = BED - i / course.length;
  });
  return watersOf(grid, isLand, [...isLake], flowOf(grid, isLand, falls), courses, streams);
}

interface RiverLand {
  readonly isLand: (cell: number) => boolean;
  readonly isLake: (cell: number) => boolean;
  /** Whether a river can end in a cell. */
  readonly isMouth: (cell: number) => boolean;
  /** Where one rises that goes by `stop` first. */
  readonly springFor: (stop: number) => number;
  readonly costOf: (cell: number) => number;
}

/** The course of a river from its spring by its points to its mouth, both in it. It goes through lakes on its way. */
function courseOf(grid: Grid, { name, through, into }: WorldRiver, { isLand, isLake, isMouth, springFor, costOf }: RiverLand, report: (problem: MapProblem) => void): number[] {
  const stops = through.map(at => nearestTo(grid, at, isLand));
  const course = [springFor(stops[0])];
  /** The lake it rises in. */
  const source = new Set(isLake(course[0]) ? reach(grid, course, (far, next) => (isLake(next) ? far + 1 : Infinity)).order : []);
  const isOtherWater = (cell: number) => isMouth(cell) && !source.has(cell);
  const goOn = (isThere: (cell: number) => boolean): boolean => {
    const gone = new Set(course);
    const net = reach(grid, course.slice(-1), (far, next) => (gone.has(next) || (isMouth(next) && !isThere(next) && !isLake(next)) ? Infinity : far + costOf(next)));
    const there = net.order.find(cell => !gone.has(cell) && isThere(cell));
    if (there === undefined) return false;
    course.push(...wayBack(net, there).reverse().slice(1));
    return true;
  };
  const isNear = (at: MapPoint, i: number) => farFrom(grid.centres[stops[i]], at) <= NEAR;
  if (!stops.every(stop => course.includes(stop) || goOn(cell => cell === stop)) || !through.every(isNear)) report({ code: through.some(at => isOff(grid, at)) ? 'off-map' : 'off-course', of: 'river', name });
  const isEnd = into === 'sea' ? (cell: number) => !isLand(cell) : into === 'edge' ? (cell: number) => isLand(cell) && offEdge(grid, cell) === 0 : isOtherWater;
  if (isEnd(course[course.length - 1]) || goOn(isEnd)) return course;
  report({ code: 'no-mouth', of: 'river', name, ...(into && { into }) });
  goOn(isOtherWater);
  return course;
}

/** The highest cell not far from `from` that a river can rise in. */
function springOf(grid: Grid, from: number, isOpen: (cell: number) => boolean, height: Float64Array): number {
  const near = reach(grid, [from], (far, next) => (isOpen(next) && far < grid.span * SPRING.most ? far + 1 : Infinity));
  const sites = near.order.filter(cell => near.far[cell] > grid.span * SPRING.least && offEdge(grid, cell) > 0);
  return sites.reduce((best, cell) => (height[cell] > height[best] ? cell : best), sites[0] ?? from);
}
