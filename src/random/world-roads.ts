import { farFrom } from '../hex-layout.js';
import { type Grid } from './grid.js';
import { roadsOf, type RoadLand } from './roads.js';
import type { Stage } from './stages.js';

/** The roads between all of `sites` and `villages` of a map, by its `stages`: what is on it in one stays, and what came since is joined to that, from the nearest cell of a road if that is nearer. One of the first stage that comes to one of the `passes` goes on over it. */
export function worldRoads(stages: readonly Stage[], sites: readonly number[], villages: readonly number[], passes: readonly number[], land: RoadLand): number[][] {
  const roads: number[][] = [];
  stages.forEach(({ grid, up, down, has }, i) => {
    const isWhole = i === stages.length - 1;
    const part: RoadLand = isWhole ? land : {
      isOpen: cell => land.isOpen(up(cell)), isRiver: cell => land.isRiver(up(cell)), isShore: cell => land.isShore(up(cell)), isWall: cell => land.isWall(up(cell)), heightOf: cell => land.heightOf(up(cell)), roughOf: cell => land.roughOf(up(cell)),
    };
    const on = (cells: readonly number[]) => (isWhole ? cells : cells.filter(has).map(down));
    if (i === 0) {
      roads.push(...joined(grid, on(sites), on(villages), on(passes), part).map(road => road.map(up)));
      return;
    }
    const before = roads.map(road => road.map(down));
    const ends = new Set([...before.flat().filter(part.isOpen), ...on(sites), ...on(villages)]);
    roads.push(...roadsOf(grid, [...ends], part, before).map(road => road.map(up)));
  });
  return roads;
}

/** The roads between all of `sites` and `villages`. One that comes to a pass goes on over it. */
function joined(grid: Grid, sites: readonly number[], villages: readonly number[], passes: readonly number[], land: RoadLand): number[][] {
  const { centres } = grid;
  const ends = [...sites, ...villages];
  const roads = roadsOf(grid, ends, land);
  for (const pass of passes) {
    const [road, ...more] = roads.filter(way => way[0] === pass || way[way.length - 1] === pass);
    if (!road || more.length > 0) continue;
    const from = centres[pass];
    const came = centres[(road[0] === pass ? road : [...road].reverse())[Math.min(4, road.length - 1)]];
    const beyond = ends.filter(end => (centres[end].x - from.x) * (came.x - from.x) + (centres[end].y - from.y) * (came.y - from.y) < 0);
    if (beyond.length === 0) continue;
    roads.push(...roadsOf(grid, [pass, beyond.reduce((best, end) => (farFrom(centres[end], from) < farFrom(centres[best], from) ? end : best))], land));
  }
  return roads;
}
