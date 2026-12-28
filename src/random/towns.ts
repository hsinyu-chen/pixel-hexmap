import type { Ground } from './biomes.js';
import type { Chance } from './chance.js';
import { apart, lastingNumber, type Grid } from './grid.js';

/** The least cells from one town to the next, squared. */
const LEAST_APART = 9;
/** How much of the land each town has to itself, as a square around it. */
const OWN_LAND = 0.45;

/** At most `many` cells of `sites` for towns, the best first: by water, low, neither hot nor cold, with room around, and by `roll`. */
export function townsOf(grid: Grid, sites: readonly number[], groundOf: (cell: number) => Ground, isWater: (cell: number) => boolean, many: number, roll: (cell: number) => number): number[] {
  const worthOf = (cell: number) => {
    const { height, temperature, moisture } = groundOf(cell);
    const dry = grid.neighbours[cell].filter(beside => !isWater(beside)).length;
    return dry / 6 + (dry < grid.neighbours[cell].length ? 0.35 : 0) - height * 0.7 - Math.abs(temperature - 0.5) * 0.6 - Math.abs(moisture - 0.5) * 0.4 + roll(lastingNumber(grid, cell)) * 0.6;
  };
  const worth = new Float64Array(grid.count);
  for (const cell of sites) worth[cell] = worthOf(cell);
  const least = Math.max(LEAST_APART, sites.length / many * OWN_LAND);
  const towns: number[] = [];
  for (const site of Int32Array.from(sites).sort((a, b) => worth[b] - worth[a] || a - b)) {
    if (towns.length === many) break;
    if (towns.every(town => apart(grid, town, site) >= least)) towns.push(site);
  }
  return towns;
}

/** What stands around `towns`: houses beside each, on one cell at least where any is free, and fields where the land is good for them, two cells far at most. */
export function outskirtsOf({ neighbours }: Grid, towns: readonly number[], groundOf: (cell: number) => Ground, isFree: (cell: number) => boolean, chance: Chance): { readonly houses: ReadonlySet<number>; readonly fields: ReadonlySet<number> } {
  const roll = chance.rolls();
  const isGood = (cell: number) => {
    const { height, temperature, moisture, isCoast } = groundOf(cell);
    return !isCoast && height < 0.72 && temperature > 0.25 && moisture > 0.2;
  };
  const beside = towns.map(town => neighbours[town].filter(isFree));
  const houses = new Set(beside.flatMap(free => {
    const built = free.filter(cell => roll(cell) < 0.7 || !isGood(cell));
    return built.length > 0 ? built : free.slice(0, 1);
  }));
  const near = beside.flat();
  const beyond = near.flatMap(cell => neighbours[cell]).filter(cell => isFree(cell) && roll(cell) < 0.3);
  return { houses, fields: new Set([...near, ...beyond].filter(cell => !houses.has(cell) && isGood(cell))) };
}
