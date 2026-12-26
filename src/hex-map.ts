import type { GridSize } from './hex-layout.js';
import type { TerrainLook } from './looks.js';
import type { StyleAndScale } from './styles.js';
import { assertWhole } from './tile-values.js';

/** In {@link HexMap.cells}: a cell never seen, of which the picture tells nothing. */
export const UNSEEN = -1;

/** A map to draw. Its cells go by their number, `row * cols + col`, both counted from 0. */
export interface HexMap extends GridSize, StyleAndScale {
  /** For each cell the index of its terrain in {@link looks}, or {@link UNSEEN}. */
  readonly cells: ArrayLike<number>;
  readonly looks: readonly TerrainLook[];
  /** The cells whose middle stays free of things and of fog, for a marker. Those never seen do not count. */
  readonly keepClear?: readonly number[];
  /** The outlines of the cells show. */
  readonly gridLines?: boolean;
}

/** Throws where `map` does not hold together, saying what is wrong. */
export function assertHexMap({ cols, rows, cells, looks, keepClear = [] }: HexMap): void {
  assertWhole({ cols, rows }, 1);
  const count = cols * rows;
  assertList('cells', cells, count, UNSEEN, looks.length - 1, `the index of one of the ${looks.length} \`looks\`, or ${UNSEEN} for a cell never seen`);
  for (const cell of keepClear) {
    if (!Number.isInteger(cell) || cell < 0 || cell >= count) throw new Error(`\`keepClear\` has the cell ${cell}; the cells of the map go from 0 to ${count - 1}.`);
  }
}

function assertList(name: string, list: ArrayLike<number>, count: number, least: number, most: number, meaning: string): void {
  if (list.length !== count) throw new Error(`\`${name}\` has ${list.length} entries; the map has ${count} cells.`);
  for (let cell = 0; cell < count; cell++) {
    const value = list[cell];
    if (!Number.isInteger(value) || value < least || value > most) throw new Error(`\`${name}[${cell}]\` is ${value}; it takes ${meaning}.`);
  }
}
