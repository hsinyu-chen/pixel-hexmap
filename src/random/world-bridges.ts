import { farFrom, type MapPoint } from '../hex-layout.js';
import type { TileParamValues } from '../tile-terms.js';
import { isOff, type Grid } from './grid.js';
import type { RoadLand } from './roads.js';
import type { Stage } from './stages.js';
import { NEAR } from './world-land.js';
import type { WorldMap } from './world-map.js';

/** The cell of a river that a bridge is in, with the road that goes over it from bank to bank, and straight on from each where there is dry land: a road that came in at the water could have its end in it on the closer map. */
export interface Span {
  readonly river: number;
  readonly road: readonly number[];
}

/** How far from its point a bridge can come to stand, as a part of the shorter side of the map. */
const REACH = 1 / 8;

/** The nearest place to the point `at` for a bridge, between two banks that `isFree` holds for, with its road over cells that `isLoose` holds for; null without a river near. It is looked for in the first of `stages` that has the point, and so stays as the map grows. */
export function spanNear(grid: Grid, stages: readonly Stage[], { isOpen, isRiver, heightOf }: RoadLand, at: MapPoint, isFree: (cell: number) => boolean, isLoose: (cell: number) => boolean): Span | null {
  const { has } = stages.find(stage => !isOff(stage.grid, at)) ?? stages[stages.length - 1];
  const isDry = (cell: number) => isOpen(cell) && !isRiver(cell);
  type Banks = readonly [bank: number, across: number];
  const banksOf = (cell: number): Banks[] => {
    const around = grid.neighbours[cell];
    // Off the edge of the map, or of what it was, it is not known what is across.
    if (around.length < 6 || !around.every(has)) return [];
    const isWet = (...sides: readonly number[]) => sides.some(side => !isDry(around[side]));
    return [0, 1, 2].filter(side => [around[side], around[side + 3]].every(bank => isDry(bank) && isFree(bank)) && isWet(side + 1, side + 2) && isWet((side + 4) % 6, (side + 5) % 6)).map(side => [around[side], around[side + 3]]);
  };
  let [best, least]: [{ readonly river: number; readonly banks: Banks } | null, number] = [null, Math.max(NEAR, grid.span * REACH)];
  for (let cell = 0; cell < grid.count; cell++) {
    const far = farFrom(grid.centres[cell], at);
    if (far >= least || !has(cell) || !isOpen(cell) || !isRiver(cell) || !isFree(cell)) continue;
    const [first, ...more] = banksOf(cell);
    const steepOf = ([bank, across]: Banks) => heightOf(bank) + heightOf(across);
    if (first) [best, least] = [{ river: cell, banks: more.reduce((flat, banks) => (steepOf(banks) < steepOf(flat) ? banks : flat), first) }, far];
  }
  if (!best) return null;
  const { river, banks } = best;
  /** The cell past a bank, straight on from the river. */
  const onFrom = (bank: number): number[] => {
    const around = grid.neighbours[bank];
    if (around.length < 6 || !around.every(has)) return [];
    const next = around[(around.indexOf(river) + 3) % 6];
    return isDry(next) && isLoose(next) ? [next] : [];
  };
  return { river, road: [...onFrom(banks[0]), banks[0], river, banks[1], ...onFrom(banks[1])] };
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
