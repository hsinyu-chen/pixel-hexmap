import type { MapOfLevels } from '../cell-source.js';
import { fartherSource } from '../farther-source.js';
import type { MapPart } from '../hex-layout.js';
import type { HexMap } from '../hex-map.js';
import { FILTERS, type MapFilter, type PartFilter } from '../map-filter.js';
import { noise } from '../tile-noise.js';
import { WorkerHere } from './scrolled-page.js';
import type { ToldSource } from './told-source.js';
import { mapOf } from './view-bench.js';

export const [COLS, ROWS] = [560, 60];
const LETTERS = ['m', 'm', 'g', 'f', 'c', 'g', 'w', 'w'];
/** Land of all kinds with a road and settlements, wider than two of the parts that are asked for. On a map of single houses nothing lies over the towns. */
export const LAND: HexMap = {
  ...mapOf(Array.from({ length: ROWS }, (_, row) => Array.from({ length: COLS }, (_, col) => (row === 21 ? 'r' : col % 40 < 3 && row % 13 < 3 ? 't' : LETTERS[Math.min(7, Math.floor((noise(col / 6, row / 6, 3) * 1.4 - 0.2) * 8))] ?? 'g')).join(''))),
  scale: 'village',
};
export const MOUNTAIN = 2;
/** `map` with another look in the cells from `col`, `row` on, two each way. */
export const changedAt = (map: HexMap, col: number, row: number): HexMap => {
  const cells = Array.from(map.cells);
  for (const at of [0, 1, map.cols, map.cols + 1]) cells[row * map.cols + col + at] = MOUNTAIN;
  return { ...map, cells };
};
export const partAt = (col: number, row: number): MapPart => ({ west: col, north: row, cols: 2, rows: 2 });
export const later = (ms: number) => new Promise(resolve => { setTimeout(resolve, ms); });
export const never = () => new Promise<never>(() => undefined);

/** The map in the closest cells, and in those 3 and 9 times as large. */
export function levelsOf(source: ToldSource): MapOfLevels {
  const far = fartherSource(source, 3);
  return { scale: LAND.scale, levels: [source, far, fartherSource(far, 3)] };
}

export const inWorkers = { createWorker: () => new WorkerHere() as unknown as Worker };

export const isUnder = (col: number, row: number) => (col + row) % 60 < 25;
const over = (isIn: typeof isUnder): MapFilter => ({ ...FILTERS.remembered, cells: Array.from(LAND.cells, (_, cell) => cell).filter(cell => isIn(cell % COLS, Math.floor(cell / COLS))) });
export const WHOLE = over(isUnder);
export const THIRD = over((_, row) => row % 10 < 5);
export const OTHER = over(col => col % 40 < 20);

/** A 1 for each cell of a part of {@link LAND} that `filter` lies over, and a 0 for each other. */
export function cellsOf(filter: MapFilter, { west, north, cols, rows }: MapPart): Uint8Array {
  const under = new Set(filter.cells);
  return Uint8Array.from({ length: cols * rows }, (_, cell) => (under.has((north + Math.floor(cell / cols)) * COLS + west + cell % cols) ? 1 : 0));
}

/** `filter` as one that is asked for the cells of each part. */
export function inParts(filter: MapFilter, answer: (cells: Uint8Array) => ReturnType<PartFilter['cells']> = cells => cells): PartFilter {
  return { ...filter, cells: part => answer(cellsOf(filter, part)) };
}
