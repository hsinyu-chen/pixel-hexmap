import { farFrom, type MapPoint } from '../hex-layout.js';
import type { TileParamValues } from '../tile-terms.js';
import { isOff, type Grid } from './grid.js';
import type { RoadLand } from './roads.js';
import type { Stage } from './stages.js';
import { NEAR } from './world-land.js';
import type { WorldMap } from './world-map.js';

/** The cells that a bridge joins and its own between them: a bank, the river, and the bank across. */
export type Span = readonly [bank: number, river: number, across: number];

/** How far from its point a bridge can come to stand, as a part of the shorter side of the map. */
const REACH = 1 / 8;

/** The nearest place to the point `at` for a bridge, between two banks that `isFree` holds for; null without a river near. It is looked for in the first of `stages` that has the point, and so stays as the map grows. */
export function spanNear(grid: Grid, stages: readonly Stage[], { isOpen, isRiver, heightOf }: RoadLand, at: MapPoint, isFree: (cell: number) => boolean): Span | null {
  const { has } = stages.find(stage => !isOff(stage.grid, at)) ?? stages[stages.length - 1];
  const isDry = (cell: number) => isOpen(cell) && !isRiver(cell);
  const spansOver = (cell: number): Span[] => {
    const around = grid.neighbours[cell];
    // Off the edge of the map, or of what it was, it is not known what is across.
    if (around.length < 6 || !around.every(has)) return [];
    const isWet = (...sides: readonly number[]) => sides.some(side => !isDry(around[side]));
    return [0, 1, 2].filter(side => [around[side], around[side + 3]].every(bank => isDry(bank) && isFree(bank)) && isWet(side + 1, side + 2) && isWet((side + 4) % 6, (side + 5) % 6)).map(side => [around[side], cell, around[side + 3]]);
  };
  let [best, least]: [Span | null, number] = [null, Math.max(NEAR, grid.span * REACH)];
  for (let cell = 0; cell < grid.count; cell++) {
    const far = farFrom(grid.centres[cell], at);
    if (far >= least || !has(cell) || !isOpen(cell) || !isRiver(cell) || !isFree(cell)) continue;
    const [first, ...more] = spansOver(cell);
    const steepOf = ([bank, , across]: Span) => heightOf(bank) + heightOf(across);
    if (first) [best, least] = [more.reduce((flat, span) => (steepOf(span) < steepOf(flat) ? span : flat), first), far];
  }
  return best;
}

/** `map` with a bridge in each of the cells of `told`, of the size that is told for it, or else as large as the way there. */
export function withBridges(map: WorldMap['map'], told: ReadonlyMap<number, TileParamValues['size'] | undefined>): WorldMap['map'] {
  if (told.size === 0) return map;
  const [looks, cells] = [[...map.looks], [...map.cells]];
  const bridges = new Map(Array.from(told, ([cell, size]) => [cell, size ?? (looks[cells[cell]] === 'track' ? 'small' : 'normal')] as const));
  for (const size of new Set(bridges.values())) {
    looks.push(size === 'normal' ? 'bridge' : { kind: 'bridge', size });
    for (const [cell, own] of bridges) if (own === size) cells[cell] = looks.length - 1;
  }
  return { ...map, looks, cells };
}
