import { colIn, rowIn, wholeOf } from './hex-layout.js';
import type { HexMap } from './hex-map.js';

/** The side of a square of cells, how many of those with changes can be compared one by one, and the most cells that are compared together: it takes 30 microseconds for each, on a large map far longer than painting anew what is in sight. */
const SQUARE = 6;
const MOST_SQUARES = 24;
const MOST_TOGETHER = 4000;

/** Whether so much of `next` is another than of `before`, a map of the same size, that finding out what looks the same takes longer than painting. The same look is to be the same object in both. */
export function isOtherAllOver(before: HexMap, next: HexMap): boolean {
  const { cols, rows } = next;
  const whole = wholeOf(next);
  const isRestyled = before.style !== next.style || before.scale !== next.scale;
  const squares = new Set<number>();
  let [west, north, east, south] = [cols, rows, -1, -1];
  for (let cell = 0; cell < cols * rows; cell++) {
    const [was, is] = [before.cells[cell], next.cells[cell]];
    if (!isRestyled && was === is && before.looks[was] === next.looks[is]) continue;
    const [col, row] = [colIn(whole, cell), rowIn(whole, cell)];
    squares.add(Math.floor(row / SQUARE) * cols + Math.floor(col / SQUARE));
    [west, north, east, south] = [Math.min(west, col), Math.min(north, row), Math.max(east, col), Math.max(south, row)];
  }
  return squares.size > MOST_SQUARES && (east - west + 1) * (south - north + 1) > MOST_TOGETHER;
}
