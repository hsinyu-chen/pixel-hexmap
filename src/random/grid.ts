import { centreAt, neighboursOf, type GridSize, type MapPoint } from '../hex-layout.js';

/** The cells of a map by their numbers, with where each is and what is beside it. */
export interface Grid extends GridSize {
  readonly count: number;
  /** The shorter side of the map, in cells: what the size of things on it goes by. */
  readonly span: number;
  readonly centres: readonly MapPoint[];
  readonly neighbours: readonly (readonly number[])[];
}

export function gridOf({ cols, rows }: GridSize): Grid {
  const count = cols * rows;
  const each = <T>(of: (cell: number) => T) => Array.from({ length: count }, (_, cell) => of(cell));
  return {
    cols,
    rows,
    count,
    span: Math.min(cols, rows),
    centres: each(cell => centreAt(cell % cols, Math.floor(cell / cols))),
    neighbours: each(cell => neighboursOf({ cols, rows }, cell)),
  };
}

/** The numbers of the cells `is` holds for, in order. */
export function cellsWhere({ count }: Grid, is: (cell: number) => boolean): number[] {
  const cells: number[] = [];
  for (let cell = 0; cell < count; cell++) if (is(cell)) cells.push(cell);
  return cells;
}

/** How many cells lie between a cell and the nearest edge of the map. */
export function offEdge({ cols, rows }: Grid, cell: number): number {
  const [col, row] = [cell % cols, Math.floor(cell / cols)];
  return Math.min(col, row, cols - 1 - col, rows - 1 - row);
}

/** The square of how far the middles of two cells are apart, in cells. */
export function apart({ centres }: Grid, one: number, other: number): number {
  const [dx, dy] = [centres[one].x - centres[other].x, centres[one].y - centres[other].y];
  return dx * dx + dy * dy;
}
