import { describe, expect, it } from 'vitest';
import { CELL_REACH, besides, drawnCellAt, drawnCentre, hexDistance, sheetSpan, standsEast } from './hex-layout.js';

const SIZE = { cols: 6, rows: 5 };

/** The column and the row of every cell of a map, in the order their numbers go. */
const cellsOf = ({ cols, rows }: typeof SIZE) => Array.from({ length: cols * rows }, (_, i) => [i % cols, Math.floor(i / cols)] as const);

describe('drawnCentre', () => {
  it('draws every other row half a cell off the ones beside it, the first one to the west', () => {
    expect([0, 1, 2, 3, 4].map(row => drawnCentre(1, row))).toEqual([
      { x: 1.5, y: 0.75 }, { x: 2, y: 1.75 }, { x: 1.5, y: 2.75 }, { x: 2, y: 3.75 }, { x: 1.5, y: 4.75 },
    ]);
    expect([-1, 0, 1, 2].map(standsEast)).toEqual([true, false, true, false]);
  });

  it('keeps cells side by side in the data side by side in the picture', () => {
    for (const [col, row] of cellsOf(SIZE)) {
      const { x, y } = drawnCentre(col, row);
      for (const beside of [[col + 1, row], [col, row + 1]] as const) {
        const other = drawnCentre(...beside);
        const middle = [(other.x - x) / 2, (other.y - y) / 2] as const;
        expect(hexDistance(...middle), `${col},${row} to ${beside.join()}`).toBeCloseTo(0, 3);
      }
    }
  });

  it('keeps every hexagon inside the span of the sheet', () => {
    const { width, height } = sheetSpan(SIZE);
    for (const { x, y } of cellsOf(SIZE).map(cell => drawnCentre(...cell))) {
      expect(Math.min(x - 0.5, width - x - 0.5, y - 2 / 3, height - y - 2 / 3)).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('besides', () => {
  it.each([SIZE, { cols: 1, rows: 1 }, { cols: 1, rows: 4 }])('gives the cells of the map whose hexagons touch: %j', size => {
    const centres = cellsOf(size).map(cell => drawnCentre(...cell));
    centres.forEach(({ x, y }, cell) => {
      const touching = centres.flatMap((other, i) => (i !== cell && hexDistance((other.x - x) / 2, (other.y - y) / 2) < 0.001 ? [i] : []));
      expect([...besides(size, cell)].sort((a, b) => a - b)).toEqual(touching);
    });
  });

  it('goes clockwise from the east', () => {
    expect(besides(SIZE, 7)).toEqual([8, 14, 13, 6, 1, 2]);
  });
});

describe('drawnCellAt', () => {
  it('finds each cell at its centre and just inside its sides and corners', () => {
    const inside = [[0, 0], [0.49, 0], [-0.49, 0], [0, 0.65], [0, -0.65], [0.48, 0.32], [-0.48, -0.32]];
    for (const [number, cell] of cellsOf(SIZE).entries()) {
      const { x, y } = drawnCentre(...cell);
      for (const [dx, dy] of inside) expect(drawnCellAt(SIZE, { x: x + dx, y: y + dy }), `${cell.join()} at ${dx},${dy}`).toBe(number);
    }
  });

  it.each([SIZE, { cols: 1, rows: 1 }, { cols: 5, rows: 1 }, { cols: 1, rows: 4 }])('gives every point of the map, the gaps at its edge included, to the nearest cell: %j', size => {
    const { width, height } = sheetSpan(size);
    const cells = cellsOf(size);
    for (let y = 0.02; y < height; y += 0.04) {
      for (let x = 0.02; x < width; x += 0.04) {
        const far = (cell: typeof cells[number]) => { const centre = drawnCentre(...cell); return hexDistance(x - centre.x, y - centre.y); };
        const at = cells[drawnCellAt(size, { x, y })!];
        expect(far(at), `${x},${y}`).toBeCloseTo(Math.min(...cells.map(far)), 9);
        const [left, top] = [x - at[0], y - at[1]];
        expect(left >= CELL_REACH.west && left <= CELL_REACH.east && top >= CELL_REACH.north && top <= CELL_REACH.south, `${x},${y} in ${at.join()}`).toBe(true);
      }
    }
  });

  it('finds none off the map', () => {
    const { width, height } = sheetSpan(SIZE);
    for (const point of [{ x: -0.01, y: 1 }, { x: 1, y: -0.01 }, { x: width, y: 1 }, { x: 1, y: height }]) expect(drawnCellAt(SIZE, point)).toBeNull();
  });
});
