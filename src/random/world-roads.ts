import { farFrom } from '../hex-layout.js';
import { type Grid } from './grid.js';
import { roadTo, roadsOf, type RoadLand } from './roads.js';
import type { Stage } from './stages.js';
import type { Span } from './world-bridges.js';

/** How much a road from a bridge to the others can cost at most, for each cell of the shorter side of the map: about as long as that over ordinary land. */
const FAR = 3;

/** The roads between all of `places` and `villages` of a map, by its `stages`: what is on it in one stays, and what came since is joined to that, from the nearest cell of a road if that is nearer. One of the first stage that comes to one of the `passes` goes on over it. The `spans` of bridges are roads that are there before all others of their stage: these come to its ends alone, and to each of them where there is one not far off on its side. */
export function worldRoads(stages: readonly Stage[], places: readonly number[], villages: readonly number[], passes: readonly number[], spans: readonly Span[], all: RoadLand): number[][] {
  const roads: number[][] = [];
  const isInner = new Set(spans.flatMap(({ road }) => road.slice(1, -1)));
  const land: RoadLand = { ...all, isOpen: cell => all.isOpen(cell) && !isInner.has(cell) };
  const sites = places.filter(cell => !isInner.has(cell));
  stages.forEach(({ grid, up, down, has }, i) => {
    const isWhole = i === stages.length - 1;
    const part: RoadLand = isWhole ? land : {
      isOpen: cell => land.isOpen(up(cell)), isRiver: cell => land.isRiver(up(cell)), isShore: cell => land.isShore(up(cell)), isWall: cell => land.isWall(up(cell)), heightOf: cell => land.heightOf(up(cell)), roughOf: cell => land.roughOf(up(cell)),
    };
    const on = (cells: readonly number[]) => (isWhole ? cells : cells.filter(has).map(down));
    const begun = spans.map(({ road }) => road).filter(road => road.every(has) && !(i > 0 && road.every(stages[i - 1].has)));
    if (i === 0) roads.push(...joined(grid, on(sites), on(villages), on(passes), begun.map(on), part).map(road => road.map(up)));
    else {
      roads.push(...begun.map(road => [...road]));
      const before = roads.map(road => road.map(down));
      const ends = new Set([...before.flat().filter(part.isOpen), ...on(sites), ...on(villages)]);
      roads.push(...roadsOf(grid, [...ends], part, before).map(road => road.map(up)));
    }
    for (const over of begun) for (const end of [over[0], over[over.length - 1]]) {
      const others = new Set(roads.filter(road => !isInner.has(road[1])).flat());
      const road = others.has(end) ? null : roadTo(grid, down(end), cell => others.has(up(cell)), part, grid.span * FAR);
      if (road) roads.push(road.map(up));
    }
  });
  return roads;
}

/** The roads between all of `sites`, `villages` and the ends of the roads `begun`, these first. One that comes to a pass goes on over it. */
function joined(grid: Grid, sites: readonly number[], villages: readonly number[], passes: readonly number[], begun: readonly (readonly number[])[], land: RoadLand): number[][] {
  const { centres } = grid;
  const ends = [...sites, ...villages, ...begun.flatMap(road => [road[0], road[road.length - 1]])];
  const roads = [...begun.map(road => [...road]), ...roadsOf(grid, ends, land, begun)];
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
