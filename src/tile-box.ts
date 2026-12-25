import { CELL_REACH, type GridSize } from './hex-layout.js';

/** A part of the picture, in cells or in pixels, `right` and `bottom` just past the last. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** How far things are drawn from where they stand at most, to either side, up and down, in cells. */
export interface Reach {
  readonly side: number;
  readonly up: number;
  readonly down: number;
}

/** A rectangle of cells by their columns and rows, counted from 0, `east` and `south` the last. */
export interface CellRect {
  readonly west: number;
  readonly north: number;
  readonly east: number;
  readonly south: number;
}

/** The farthest of `reaches` each way; 0 without any. */
export function farthest(reaches: readonly Reach[]): Reach {
  const most = (of: keyof Reach) => Math.max(0, ...reaches.map(reach => reach[of]));
  return { side: most('side'), up: most('up'), down: most('down') };
}

/** `box` with all that stands in it and is drawn as far as `reach` past it. */
export function widened({ left, top, right, bottom }: Box, { side, up, down }: Reach): Box {
  return { left: left - side, top: top - up, right: right + side, bottom: bottom + down };
}

/** Whether two boxes touch or lie over each other. */
export function meet(a: Box, b: Box): boolean {
  return a.left <= b.right && b.left <= a.right && a.top <= b.bottom && b.top <= a.bottom;
}

/** The smallest box around `boxes`. */
export function around(boxes: readonly Box[]): Box {
  return {
    left: Math.min(...boxes.map(({ left }) => left)),
    top: Math.min(...boxes.map(({ top }) => top)),
    right: Math.max(...boxes.map(({ right }) => right)),
    bottom: Math.max(...boxes.map(({ bottom }) => bottom)),
  };
}

/** What the pixels of the cells of `rect` lie in, in cells. */
export function boxOfCells({ west, north, east, south }: CellRect): Box {
  return { left: west + CELL_REACH.west, top: north + CELL_REACH.north, right: east + CELL_REACH.east, bottom: south + CELL_REACH.south };
}

/** The numbers of the cells of a map that are in `rect`, row by row; `rect` can end between two cells and go past the map. */
export function cellsIn({ cols, rows }: GridSize, { west, north, east, south }: CellRect): number[] {
  const cells: number[] = [];
  for (let row = Math.max(0, Math.floor(north)); row <= Math.min(rows - 1, south); row++) {
    for (let col = Math.max(0, Math.floor(west)); col <= Math.min(cols - 1, east); col++) cells.push(row * cols + col);
  }
  return cells;
}

/** The cells of a map that `box`, in cells, may show something of: their own pixels, or what stands in them and is drawn as far as `reach` past those. */
export function cellsReaching(size: GridSize, { left, top, right, bottom }: Box, { side, up, down }: Reach): number[] {
  // What reaches down comes from the cells to the north, what reaches up from those to the south.
  return cellsIn(size, { west: left - side - CELL_REACH.east, north: top - down - CELL_REACH.south, east: right + side - CELL_REACH.west, south: bottom + up - CELL_REACH.north });
}
