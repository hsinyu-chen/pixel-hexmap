import { describe, expect, it } from 'vitest';
import { around, boxOfCells, cellsIn, cellsReaching, farthest, widened, type Box, type Reach } from './tile-box.js';

const SIZE = { cols: 9, rows: 8 };
const ALL = Array.from({ length: SIZE.cols * SIZE.rows }, (_, cell) => cell);
/** What the pixels of `cell` lie in. */
const boxOfCell = (cell: number): Box => {
  const [col, row] = [cell % SIZE.cols, Math.floor(cell / SIZE.cols)];
  return boxOfCells({ west: col, north: row, east: col, south: row });
};
const overlap = (a: Box, b: Box) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

describe('cellsReaching', () => {
  const still: Reach = { side: 0, up: 0, down: 0 };
  /** Small parts of the picture, all over it. */
  const parts = Array.from({ length: 200 }, (_, i): Box => ({ left: i % 20 / 2, top: Math.floor(i / 20) * 0.9, right: i % 20 / 2 + 0.25, bottom: Math.floor(i / 20) * 0.9 + 0.2 }));

  it.each<[string, Reach]>([
    ['nowhere', still],
    ['to the sides', { ...still, side: 2.3 }],
    ['up', { ...still, up: 3.1 }],
    ['down', { ...still, down: 2.6 }],
    ['every way', { side: 0.7, up: 2.2, down: 1.4 }],
  ])('has every cell that shows in a part of the picture with what stands in it and reaches %s', (_way, reach) => {
    for (const part of parts) {
      const showing = ALL.filter(cell => overlap(widened(boxOfCell(cell), reach), part));
      expect(cellsReaching(SIZE, part, reach)).toEqual(expect.arrayContaining(showing));
    }
  });

  it('leaves out the cells far from the part, on the side nothing reaches it from', () => {
    const middle = { left: 4, top: 4, right: 4.2, bottom: 4.2 };
    const rowsOf = (reach: Reach) => [...new Set(cellsReaching(SIZE, middle, reach).map(cell => Math.floor(cell / SIZE.cols)))];
    expect(rowsOf(still)).toEqual([2, 3, 4]);
    expect(rowsOf({ ...still, down: 2 })).toEqual([0, 1, 2, 3, 4]);
    expect(rowsOf({ ...still, up: 2 })).toEqual([2, 3, 4, 5, 6]);
  });
});

describe('cellsIn', () => {
  it('counts the cells of a rectangle row by row, those off the map left out', () => {
    expect(cellsIn(SIZE, { west: 7.5, north: -2, east: 12, south: 1.9 })).toEqual([7, 8, 16, 17]);
    expect(cellsIn(SIZE, { west: 3, north: 8, east: 5, south: 9 })).toEqual([]);
  });
});

describe('boxes and reaches', () => {
  it('takes the farthest each way, and none without any', () => {
    expect(farthest([{ side: 1, up: 5, down: 0 }, { side: 2, up: 3, down: 1 }])).toEqual({ side: 2, up: 5, down: 1 });
    expect(farthest([])).toEqual({ side: 0, up: 0, down: 0 });
  });

  it('is around all of the boxes', () => {
    expect(around([{ left: 1, top: 2, right: 3, bottom: 4 }, { left: 2, top: 0, right: 5, bottom: 3 }])).toEqual({ left: 1, top: 0, right: 5, bottom: 4 });
  });
});
