import { centerAt, neighborsOf, type GridSize, type MapPoint } from '../hex-layout.js';

/** The cells of a map by their numbers, with where each is and what is beside it. */
export interface Grid extends GridSize {
  readonly count: number;
  /** The shorter side of the map, in cells: what the size of things on it goes by. */
  readonly span: number;
  readonly centres: readonly MapPoint[];
  readonly neighbours: readonly (readonly number[])[];
}

export function gridOf(size: GridSize): Grid {
  return gridFrom(size, 0, 0, neighboursIn(size));
}

/** What is beside what in the part that was made last: nearly all parts of a map are of one size, and this takes the most time and memory of a grid. */
let lastPart: Pick<Grid, 'cols' | 'rows' | 'neighbours'> | null = null;

/** The cells of a part of a map that begins in the column `left` and the row `top`, which is an even one, with where they are on the whole. */
export function gridOfPart({ cols, rows }: GridSize, left: number, top: number): Grid {
  if (lastPart?.cols !== cols || lastPart.rows !== rows) lastPart = { cols, rows, neighbours: neighboursIn({ cols, rows }) };
  return gridFrom({ cols, rows }, left, top, lastPart.neighbours);
}

function gridFrom({ cols, rows }: GridSize, left: number, top: number, neighbours: Grid['neighbours']): Grid {
  const count = cols * rows;
  return { cols, rows, count, span: Math.min(cols, rows), centres: Array.from({ length: count }, (_, cell) => centerAt(left + cell % cols, top + Math.floor(cell / cols))), neighbours };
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

/** How many cells lie between a cell and the nearest edge of the map. */
export function offEdge({ cols, rows }: Grid, cell: number): number {
  const [col, row] = [cell % cols, Math.floor(cell / cols)];
  return Math.min(col, row, cols - 1 - col, rows - 1 - row);
}

/** Whether a point, in cells, is past the edge of the map. */
export function isOff({ cols, rows }: GridSize, { x, y }: MapPoint): boolean {
  return x < 0 || y < 0 || x > cols || y > rows;
}

/** How far two points are apart. */
export function farFrom(one: MapPoint, other: MapPoint): number {
  const [dx, dy] = [one.x - other.x, one.y - other.y];
  return Math.sqrt(dx * dx + dy * dy);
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
