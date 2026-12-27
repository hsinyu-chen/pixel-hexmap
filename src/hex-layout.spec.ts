import { describe, expect, it } from 'vitest';
import { CELL_REACH, besideIn, cellAt, cellIn, cellsIn, centerAt, centerIn, centerOf, colIn, extentOf, hexDistance, mapSpan, neighborsOf, numberIn, rowIn, standsEast, wholeOf } from './hex-layout.js';

const SIZE = { cols: 6, rows: 5 };

/** The column and the row of every cell of a map, in the order their numbers go. */
const cellsOf = ({ cols, rows }: typeof SIZE) => Array.from({ length: cols * rows }, (_, i) => [i % cols, Math.floor(i / cols)] as const);

describe('centerAt', () => {
  it('draws every other row half a cell off the ones beside it, the first one to the west', () => {
    expect([0, 1, 2, 3, 4].map(row => centerAt(1, row))).toEqual([
      { x: 1.5, y: 0.75 }, { x: 2, y: 1.75 }, { x: 1.5, y: 2.75 }, { x: 2, y: 3.75 }, { x: 1.5, y: 4.75 },
    ]);
    expect([-1, 0, 1, 2].map(standsEast)).toEqual([true, false, true, false]);
  });

  it('keeps cells side by side in the data side by side in the picture', () => {
    for (const [col, row] of cellsOf(SIZE)) {
      const { x, y } = centerAt(col, row);
      for (const beside of [[col + 1, row], [col, row + 1]] as const) {
        const other = centerAt(...beside);
        const middle = [(other.x - x) / 2, (other.y - y) / 2] as const;
        expect(hexDistance(...middle), `${col},${row} to ${beside.join()}`).toBeCloseTo(0, 3);
      }
    }
  });

  it('keeps every hexagon inside the span of the map', () => {
    const { width, height } = mapSpan(SIZE);
    for (const { x, y } of cellsOf(SIZE).map(cell => centerAt(...cell))) {
      expect(Math.min(x - 0.5, width - x - 0.5, y - 2 / 3, height - y - 2 / 3)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('centerOf', () => {
  it('goes by the number of the cell', () => {
    expect(cellsOf(SIZE).map((_, cell) => centerOf(SIZE, cell))).toEqual(cellsOf(SIZE).map(([col, row]) => centerAt(col, row)));
  });

  it.each([-1, 30, 1.5, NaN])('takes no cell that the map does not have: %d', cell => {
    expect(() => centerOf(SIZE, cell)).toThrow(`The cell is ${cell}; the cells of the map go from 0 to 29.`);
  });
});

describe('neighborsOf', () => {
  it.each([SIZE, { cols: 1, rows: 1 }, { cols: 1, rows: 4 }])('gives the cells of the map whose hexagons touch: %j', size => {
    const centres = cellsOf(size).map(cell => centerAt(...cell));
    centres.forEach(({ x, y }, cell) => {
      const touching = centres.flatMap((other, i) => (i !== cell && hexDistance((other.x - x) / 2, (other.y - y) / 2) < 0.001 ? [i] : []));
      expect([...neighborsOf(size, cell)].sort((a, b) => a - b)).toEqual(touching);
    });
  });

  it('goes clockwise from the east', () => {
    expect(neighborsOf(SIZE, 7)).toEqual([8, 14, 13, 6, 1, 2]);
  });
});

describe('cellAt', () => {
  it('finds each cell at its centre and just inside its sides and corners', () => {
    const inside = [[0, 0], [0.49, 0], [-0.49, 0], [0, 0.65], [0, -0.65], [0.48, 0.32], [-0.48, -0.32]];
    for (const [number, cell] of cellsOf(SIZE).entries()) {
      const { x, y } = centerAt(...cell);
      for (const [dx, dy] of inside) expect(cellAt(SIZE, { x: x + dx, y: y + dy }), `${cell.join()} at ${dx},${dy}`).toBe(number);
    }
  });

  it.each([SIZE, { cols: 1, rows: 1 }, { cols: 5, rows: 1 }, { cols: 1, rows: 4 }])('gives every point of the map, the gaps at its edge included, to the nearest cell: %j', size => {
    const { width, height } = mapSpan(size);
    const cells = cellsOf(size);
    for (let y = 0.02; y < height; y += 0.04) {
      for (let x = 0.02; x < width; x += 0.04) {
        const far = (cell: typeof cells[number]) => { const centre = centerAt(...cell); return hexDistance(x - centre.x, y - centre.y); };
        const at = cells[cellAt(size, { x, y })!];
        expect(far(at), `${x},${y}`).toBeCloseTo(Math.min(...cells.map(far)), 9);
        const [left, top] = [x - at[0], y - at[1]];
        expect(left >= CELL_REACH.west && left <= CELL_REACH.east && top >= CELL_REACH.north && top <= CELL_REACH.south, `${x},${y} in ${at.join()}`).toBe(true);
      }
    }
  });

  it('finds none off the map', () => {
    const { width, height } = mapSpan(SIZE);
    for (const point of [{ x: -0.01, y: 1 }, { x: 1, y: -0.01 }, { x: width, y: 1 }, { x: 1, y: height }]) expect(cellAt(SIZE, point)).toBeNull();
  });
});

describe('cellsIn', () => {
  it('counts the cells of a rectangle row by row, those off the map left out', () => {
    const map = wholeOf({ cols: 9, rows: 8 });
    expect(cellsIn(map, { west: 7.5, north: -2, east: 12, south: 1.9 })).toEqual([7, 8, 16, 17]);
    expect(cellsIn(map, { west: 3, north: 8, east: 5, south: 9 })).toEqual([]);
  });
});

describe.each([[2, 2], [3, 1]])('a part of a map from column %i and row %i on', (west, north) => {
  const MAP = wholeOf({ cols: 12, rows: 9 });
  const PART = { cols: 5, rows: 4, west, north };
  const cells = Array.from({ length: PART.cols * PART.rows }, (_, cell) => cell);
  /** The number on the map of a cell of the part. */
  const onMap = (cell: number) => (cell < 0 ? -1 : numberIn(MAP, colIn(PART, cell), rowIn(PART, cell)));

  it('numbers its own cells row by row, and has none past them', () => {
    expect(cellsIn(PART, extentOf(PART))).toEqual(cells);
    expect(cellsIn(MAP, extentOf(PART))).toEqual(cells.map(onMap));
    expect(cellsIn(PART, { west: 0, north: 0, east: west + 1, south: north + 1 })).toEqual([0, 1, 5, 6]);
    expect([[west - 1, north], [west, north - 1], [west + 5, north], [west, north + 4]].map(([col, row]) => numberIn(PART, col, row))).toEqual([-1, -1, -1, -1]);
  });

  it('has each cell where that is on the map, with the same ones beside it', () => {
    for (const cell of cells) {
      expect(centerIn(PART, cell)).toEqual(centerOf(MAP, onMap(cell)));
      const beside = besideIn(MAP, onMap(cell));
      besideIn(PART, cell).forEach((at, side) => expect(at < 0 ? cells.map(onMap).includes(beside[side]) : onMap(at) === beside[side]).toBe(at >= 0));
    }
  });

  it('finds the cell of a point as the map does', () => {
    for (let y = north + 1; y < north + 3.5; y += 0.09) {
      for (let x = west + 1; x < west + 4.4; x += 0.09) expect(onMap(cellIn(PART, { x, y })), `${x},${y}`).toBe(cellAt(MAP, { x, y }));
    }
    const { width, height } = mapSpan(PART);
    for (const [x, y] of [[west - 0.01, north + 1], [west + 1, north - 0.01], [west + width, north + 1], [west + 1, north + height]]) expect(cellIn(PART, { x, y })).toBe(-1);
  });
});
