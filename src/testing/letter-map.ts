import { UNSEEN, type HexMap, type TerrainLook } from '../hex-map.js';

/** A cell by its column and its row, both counted from 0. */
export type At = readonly [col: number, row: number];

/** The number of a cell on a map `cols` wide. */
export const numberOf = (cols: number, [col, row]: At) => row * cols + col;

/** The column and the row of the cell with a number on a map `cols` wide. */
export const atNumber = (cols: number, cell: number): At => [cell % cols, Math.floor(cell / cols)];

/** Which cells of a map are seen, by their number, and in which shade. */
export type Seen = ReadonlyMap<number, number>;

/** A map whose rows are `rows`, one letter a cell, each letter a terrain that looks as `looks` says; a letter it does not have is a cell never seen. */
export function letterMap(rows: readonly string[], looks: Readonly<Record<string, TerrainLook>>, keepClear: readonly At[] = []): HexMap {
  const letters = Object.keys(looks);
  const cols = rows[0].length;
  return { cols, rows: rows.length, cells: [...rows.join('')].map(letter => letters.indexOf(letter)), looks: Object.values(looks), keepClear: keepClear.map(at => numberOf(cols, at)) };
}

/** `map` with no cell seen but those of `seen`; as it is for null. */
export function seenAs(map: HexMap, seen: Seen | null): HexMap {
  if (!seen) return map;
  return { ...map, cells: Array.from(map.cells, (terrain, cell) => (seen.has(cell) ? terrain : UNSEEN)), shades: Array.from(map.cells, (_, cell) => seen.get(cell) ?? 0) };
}

/** Every cell of `rows` seen now but the `hidden` ones. */
export function seenBut(rows: readonly string[], ...hidden: readonly At[]): Seen {
  const cols = rows[0].length;
  const dark = new Set(hidden.map(at => numberOf(cols, at)));
  return new Map(Array.from({ length: cols * rows.length }, (_, cell): [number, number] => [cell, 0]).filter(([cell]) => !dark.has(cell)));
}
