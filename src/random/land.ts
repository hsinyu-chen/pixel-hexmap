import { clamp } from '../tile-values.js';
import type { Chance } from './chance.js';
import { apart, cellsWhere, offEdge, type Grid } from './grid.js';
import { reach } from './reach.js';

/** How the land lies: one island, several, land with the sea on one side, or land all over. */
export const LANDS = ['island', 'archipelago', 'continent', 'inland'] as const;
export type Land = typeof LANDS[number];

/** How much of the map is land. */
const SHARES: Readonly<Record<Land, number>> = { island: 0.5, archipelago: 0.36, continent: 0.72, inland: 1 };

/** The least cells an island of an archipelago has. */
const LEAST_ISLAND = 6;
/** How many islands there are: about one for so many cells of land, but not fewer or more than these. */
const ISLANDS = { least: 2, most: 9, cells: 45 } as const;
const MOST_TRIES = 30;
/** How much colder the north is than the south, against the hills of the field, which go from -1 to 1. */
const NORTH = 1.7;

/** By cell, whether it is land. */
export function landOf(grid: Grid, land: Land, chance: Chance): Uint8Array {
  const count = Math.max(1, Math.round(grid.count * SHARES[land]));
  if (land === 'inland') return new Uint8Array(grid.count).fill(1);
  if (land === 'archipelago') return islandsOf(grid, count, chance);
  const lie = land === 'island' ? risingToTheMiddle(grid, chance) : risingToOneSide(grid, chance);
  return marked(grid, cellsWhere(grid, () => true).sort((a, b) => lie[b] - lie[a] || a - b).slice(0, count));
}

/** How high the land is, by cell: in ridges, `rough`, and rising from the sea. */
export function heightsOf(grid: Grid, isLand: Uint8Array, rough: Float64Array, chance: Chance): Float64Array {
  const ridges = chance.field(grid, Math.max(5, grid.span / 1.6), 0.4);
  const fromSea = reach(grid, cellsWhere(grid, cell => !isLand[cell]), far => far + 1).far;
  const inland = Math.max(2, grid.span / 6);
  return rough.map((value, cell) => (1 - Math.abs(ridges[cell]) * 1.8) * 0.6 + value * 0.1 + 0.45 * Math.min(1, fromSea[cell] / inland));
}

/** How warm and how wet it is by cell, each against the other cells of the map. */
export function warmthOf(grid: Grid, chance: Chance): Float64Array {
  return chance.field(grid, Math.max(5, grid.span / 1.3), 0.42).map((value, cell) => value + NORTH * (Math.floor(cell / grid.cols) - grid.first.top) / grid.first.rows);
}

export function wetnessOf(grid: Grid, chance: Chance): Float64Array {
  return chance.field(grid, Math.max(5, grid.span / 1.6), 0.42);
}

function marked({ count }: Grid, cells: readonly number[]): Uint8Array {
  const is = new Uint8Array(count);
  for (const cell of cells) is[cell] = 1;
  return is;
}

/** Where a cell is on the map as it was before it grew, from -1 at one edge of that to 1 at the other, eastward and southward. */
export function placeOf({ first: { cols, rows }, centres }: Grid, cell: number): readonly [x: number, y: number] {
  return [2 * centres[cell].x / (cols + 0.5) - 1, 2 * centres[cell].y / (rows + 0.5) - 1];
}

function risingToTheMiddle(grid: Grid, chance: Chance): Float64Array {
  return chance.field(grid, Math.max(3, grid.span / 1.6), 0.5).map((lie, cell) => {
    const [x, y] = placeOf(grid, cell);
    const off = x * x + y * y;
    return lie * 0.55 - off * off * 0.6 - off * 0.5 - (offEdge(grid, cell) === 0 ? 9 : 0);
  });
}

function risingToOneSide(grid: Grid, chance: Chance): Float64Array {
  const roll = chance.rolls();
  const [toX, toY] = [roll(0) * 2 - 1, roll(1) * 2 - 1];
  const most = Math.max(Math.abs(toX), Math.abs(toY), 0.001);
  return chance.field(grid, Math.max(3, grid.span / 1.6), 0.5).map((lie, cell) => {
    const [x, y] = placeOf(grid, cell);
    return lie * 0.5 + (x * toX + y * toY) / most * 0.55;
  });
}

/** Islands of `count` cells in all. Where one has too little room as they come to lie, they are laid out anew, up to {@link MOST_TRIES} times. */
function islandsOf(grid: Grid, count: number, chance: Chance): Uint8Array {
  const wanted = Math.round(count / ISLANDS.cells * (0.6 + 0.8 * chance.rolls()(0)));
  const many = Math.min(ISLANDS.most, Math.max(ISLANDS.least, wanted), Math.max(1, Math.floor(count / LEAST_ISLAND)));
  let islands = laidOut(grid, count, many, chance);
  for (let tries = 1; tries < MOST_TRIES && islands.some(island => island.length < LEAST_ISLAND); tries++) islands = laidOut(grid, count, many, chance);
  return marked(grid, islands.flat());
}

/** `many` islands, each grown from the middle of a part of the map of its own with a strait around it. */
function laidOut(grid: Grid, count: number, many: number, chance: Chance): number[][] {
  const { neighbours } = grid;
  const lie = chance.field(grid, Math.max(3, grid.span / 3), 0.5);
  const middles = middlesOf(grid, many, chance.rolls());
  const partOf = reach(grid, middles, far => far + 1).startOf;
  const isStrait = (cell: number) => neighbours[cell].some(beside => partOf[beside] < partOf[cell]);

  const roll = chance.rolls();
  const sizes = middles.map(middle => 0.35 + roll(middle));
  const all = sizes.reduce((sum, size) => sum + size, 0);
  /** How far off its middle, squared, an island of the usual size reaches. */
  const usual = count / many / 2;
  const costOf = (middle: number, cell: number) => apart(grid, middle, cell) / usual - lie[cell] + 1.5 / (1 + offEdge(grid, cell));
  const rooms = middles.map(middle => reach(grid, isStrait(middle) ? [] : [middle], (_, next) => (partOf[next] === middle && !isStrait(next) ? costOf(middle, next) : Infinity)).order);
  const lengths = rooms.map((room, i) => Math.min(room.length, Math.max(LEAST_ISLAND, Math.round(count * sizes[i] / all))));
  let left = count - lengths.reduce((sum, length) => sum + length, 0);
  return rooms.map((room, i) => {
    const more = clamp(left, LEAST_ISLAND - lengths[i], room.length - lengths[i]);
    left -= more;
    return room.slice(0, lengths[i] + more);
  });
}

/** `many` cells far from each other, and rather not by the edge. */
function middlesOf(grid: Grid, many: number, roll: (cell: number) => number): number[] {
  const all = cellsWhere(grid, () => true);
  const near = new Float64Array(grid.count).fill(Infinity);
  const middles: number[] = [];
  while (middles.length < many) {
    const worths = all.map(cell => {
      const room = Math.min(1, (0.2 + offEdge(grid, cell)) / (grid.span / 5));
      return (middles.length === 0 ? 1 : near[cell]) * (0.5 + roll(cell)) * room * room;
    });
    const middle = all.reduce((best, cell) => (worths[cell] > worths[best] ? cell : best));
    if (near[middle] === 0) break;
    middles.push(middle);
    for (const cell of all) near[cell] = Math.min(near[cell], apart(grid, cell, middle));
  }
  return middles;
}
