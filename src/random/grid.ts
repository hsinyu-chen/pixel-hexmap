import { centerAt, neighborsOf, type GridSize, type MapPoint } from '../hex-layout.js';

/** The cells of a map by their numbers, with where each is and what is beside it. */
export interface Grid extends GridSize {
  readonly count: number;
  /** The shorter side of the map, in cells, before it grew: what the size of things on it goes by. */
  readonly span: number;
  readonly centres: readonly MapPoint[];
  readonly neighbours: readonly (readonly number[])[];
  readonly first: First;
}

/** The size of a map before it grew, which all that goes by the size of it still goes by, and how many columns and rows there are before that now. Its corner is where points are counted from. */
export interface First extends GridSize {
  readonly left: number;
  readonly top: number;
}

export function gridOf(size: GridSize, first: First = { cols: size.cols, rows: size.rows, left: 0, top: 0 }): Grid {
  return gridFrom(size, -first.left, -first.top, neighboursIn(size), first);
}

/** What is beside what in the part that was made last: nearly all parts of a map are of one size, and this takes the most time and memory of a grid. */
let lastPart: Pick<Grid, 'cols' | 'rows' | 'neighbours'> | null = null;

/** The cells of a part of a map that begins in the column `left` and the row `top`, which is an even one, with where they are on the whole. */
export function gridOfPart({ cols, rows }: GridSize, left: number, top: number): Grid {
  if (lastPart?.cols !== cols || lastPart.rows !== rows) lastPart = { cols, rows, neighbours: neighboursIn({ cols, rows }) };
  return gridFrom({ cols, rows }, left, top, lastPart.neighbours);
}

function gridFrom({ cols, rows }: GridSize, left: number, top: number, neighbours: Grid['neighbours'], first: First = { cols, rows, left: 0, top: 0 }): Grid {
  const count = cols * rows;
  return { cols, rows, count, first, span: Math.min(first.cols, first.rows), centres: Array.from({ length: count }, (_, cell) => centerAt(left + cell % cols, top + Math.floor(cell / cols))), neighbours };
}

function neighboursIn({ cols, rows }: GridSize): Grid['neighbours'] {
  return Array.from({ length: cols * rows }, (_, cell) => neighborsOf({ cols, rows }, cell));
}

/** The numbers of the cells `is` holds for, in order. */
export function cellsWhere({ count }: Grid, is: (cell: number) => boolean): number[] {
  const cells: number[] = [];
  for (let cell = 0; cell < count; cell++) if (is(cell)) cells.push(cell);
  return cells;
}

/** The cells that `isIn` holds for and that hang together with `start`. */
export function pieceFrom({ neighbours }: Grid, start: number, isIn: (cell: number) => boolean): ReadonlySet<number> {
  const piece = new Set([start]);
  for (const cell of piece) for (const beside of neighbours[cell]) if (isIn(beside)) piece.add(beside);
  return piece;
}

/** How many cells lie between a cell and the nearest edge of the map. */
export function offEdge({ cols, rows }: Grid, cell: number): number {
  const [col, row] = [cell % cols, Math.floor(cell / cols)];
  return Math.min(col, row, cols - 1 - col, rows - 1 - row);
}

/** Whether a point, in cells, is past the edge of the map. */
export function isOff({ cols, rows, first: { left, top } }: Grid, { x, y }: MapPoint): boolean {
  return x < -left || y < -top || x > cols - left || y > rows - top;
}

/** Whether a cell was on the map before it grew. */
export function isInFirst({ cols, first }: Grid, cell: number): boolean {
  const [col, row] = [cell % cols - first.left, Math.floor(cell / cols) - first.top];
  return col >= 0 && row >= 0 && col < first.cols && row < first.rows;
}

/** Whether the sea is open in a cell where it is: at the edge of the map, and where that was before the map grew. */
export function isAtOpen(grid: Grid, cell: number): boolean {
  const { cols, first } = grid;
  const [col, row] = [cell % cols - first.left, Math.floor(cell / cols) - first.top];
  return offEdge(grid, cell) === 0 || (isInFirst(grid, cell) && (col === 0 || row === 0 || col === first.cols - 1 || row === first.rows - 1));
}

/** More than there are of anything in a row or a column of a map. */
const MANY = 1 << 21;

/** The number of what is in a column and a row, `cols` of which there were before the map grew: that number still, and another one for each that came since. */
export function numberIn(cols: number, rows: number, col: number, row: number): number {
  return col >= 0 && row >= 0 && col < cols && row < rows ? row * cols + col : (row + MANY / 2) * MANY + col + MANY / 2;
}

/** A number for a cell that it keeps when the map grows: what is left to chance goes by it. */
export function lastingNumber({ cols, first }: Grid, cell: number): number {
  return numberIn(first.cols, first.rows, cell % cols - first.left, Math.floor(cell / cols) - first.top);
}

/** The square of how far the middles of two cells are apart, in cells. */
export function apart({ centres }: Grid, one: number, other: number): number {
  const [dx, dy] = [centres[one].x - centres[other].x, centres[one].y - centres[other].y];
  return dx * dx + dy * dy;
}

/** The cell nearest to a point, in cells, that `is` holds for; 0 where it holds for none. */
export function nearestTo({ count, centres }: Grid, { x, y }: MapPoint, is: (cell: number) => boolean): number {
  let [best, least] = [0, Infinity];
  for (let cell = 0; cell < count; cell++) {
    const [dx, dy] = [centres[cell].x - x, centres[cell].y - y];
    const far = dx * dx + dy * dy;
    if (far < least && is(cell)) [best, least] = [cell, far];
  }
  return best;
}

/** The cells at most `far` steps from `cell`, by how many steps, itself first. */
export function stepsFrom({ neighbours }: Grid, cell: number, far: number): ReadonlyMap<number, number> {
  const found = new Map([[cell, 0]]);
  for (const [at, steps] of found) if (steps < far) for (const next of neighbours[at]) if (!found.has(next)) found.set(next, steps + 1);
  return found;
}

/** For each cell that `is` the number of the piece that it hangs together with; -1 for the others. */
export function piecesOf({ neighbours, count }: Grid, is: (cell: number) => boolean): Int32Array {
  const pieceOf = new Int32Array(count).fill(-1);
  let pieces = 0;
  for (let start = 0; start < count; start++) {
    if (pieceOf[start] >= 0 || !is(start)) continue;
    pieceOf[start] = pieces;
    const piece = [start];
    for (const cell of piece) {
      for (const beside of neighbours[cell]) {
        if (pieceOf[beside] >= 0 || !is(beside)) continue;
        pieceOf[beside] = pieces;
        piece.push(beside);
      }
    }
    pieces++;
  }
  return pieceOf;
}
