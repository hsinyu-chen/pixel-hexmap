import type { GridSize, MapPoint } from '../hex-layout.js';
import { gridOf, type First, type Grid } from './grid.js';
import { frameOf } from './world-land.js';
import type { World, WorldFrame } from './world.js';

/** A frame that a map had, or has: what was made in it stays when the next one is made around it. */
export interface Stage {
  readonly grid: Grid;
  /** Its cells on the whole map, and the other way. */
  readonly up: (cell: number) => number;
  readonly down: (cell: number) => number;
  /** Whether a cell of the whole map is in it. */
  readonly has: (cell: number) => boolean;
}

/** How far a length can be off a whole number of cells by counting alone, in cells. */
const COUNTED_OFF = 1e-6;
/** The rows of a map stand half a cell apart by turns, so that it grows northward by two. */
const ROWS = 2;

const stepsTo = (far: number, step = 1) => Math.max(0, Math.ceil(far / step - COUNTED_OFF) * step);

/** The frames in a setting that takes one or all of them. Throws where one makes no sense. */
export function framesIn(frame: WorldFrame | readonly WorldFrame[]): readonly WorldFrame[] {
  const frames = 'left' in frame ? [frame] : frame;
  if (frames.length === 0) throw new Error('`frame` is []; it takes the frame of a map, or all that it had.');
  for (const one of frames) {
    const { left, top, right, bottom } = one;
    if (!(right - left > 0 && right - left < Infinity && bottom - top > 0 && bottom - top < Infinity)) throw new Error(`\`frame\` is ${JSON.stringify(one)}; it takes that of a map, with \`right\` past \`left\` and \`bottom\` past \`top\`.`);
  }
  return frames;
}

/** The size of a map in each of its `frames`, all with the first and with those before in them, and how much of it is before the first. */
export function sizesOf([first, ...later]: readonly WorldFrame[], cellSize: number): readonly First[] {
  const inCells = (far: number) => far / cellSize;
  const [cols, rows] = [Math.ceil(inCells(first.right - first.left)), Math.ceil(inCells(first.bottom - first.top))];
  const sizes: First[] = [{ cols, rows, left: 0, top: 0 }];
  let [left, top, right, bottom] = [0, 0, 0, 0];
  for (const frame of later) {
    left = Math.max(left, stepsTo(inCells(first.left - frame.left)));
    top = Math.max(top, stepsTo(inCells(first.top - frame.top), ROWS));
    right = Math.max(right, stepsTo(inCells(frame.right - first.left) - cols));
    bottom = Math.max(bottom, stepsTo(inCells(frame.bottom - first.top) - rows));
    const last = sizes[sizes.length - 1];
    const size = { cols: left + cols + right, rows: top + rows + bottom, left, top };
    if (size.cols > last.cols || size.rows > last.rows) sizes.push(size);
  }
  return sizes;
}

/** The last of `sizes` as a frame, on the cells of the `first` one. */
export function frameIn(first: WorldFrame, sizes: readonly First[], cellSize: number): WorldFrame {
  if (sizes.length === 1) return first;
  const { cols, rows, left, top } = sizes[sizes.length - 1];
  const [west, north] = [first.left - left * cellSize, first.top - top * cellSize];
  return { left: west, top: north, right: west + cols * cellSize, bottom: north + rows * cellSize };
}

export function stagesOf(sizes: readonly First[]): readonly Stage[] {
  const [first, whole] = [sizes[0], sizes[sizes.length - 1]];
  return sizes.map((size): Stage => {
    const { cols, rows } = size;
    const [left, top] = [whole.left - size.left, whole.top - size.top];
    return {
      grid: gridOf(size, { cols: first.cols, rows: first.rows, left: size.left, top: size.top }),
      ...(size === whole ? { up: cell => cell, down: cell => cell, has: () => true } : {
        up: cell => (Math.floor(cell / cols) + top) * whole.cols + cell % cols + left,
        down: cell => (Math.floor(cell / whole.cols) - top) * cols + cell % whole.cols - left,
        has: cell => {
          const [col, row] = [cell % whole.cols - left, Math.floor(cell / whole.cols) - top];
          return col >= 0 && row >= 0 && col < cols && row < rows;
        },
      }),
    };
  });
}

/**
 * The frame for a map of `world` that shows `shown` now, and is to have all of the world on it: `shown` itself where it has, or as many whole cells more as are missing.
 * Put it at the end of the frames that the map had, and `worldMap` with all of them leaves what is on the map where it is.
 * Without `shown` it is the frame that `worldMap` takes by itself: how large a map will be with cells of some size can be told from that before it is made.
 */
export function frameFor(world: World, cellSize: number, shown?: WorldFrame): WorldFrame {
  const wanted = frameOf(world, cellSize);
  if (!shown) return wanted;
  if (wanted.left >= shown.left && wanted.top >= shown.top && wanted.right <= shown.right && wanted.bottom <= shown.bottom) return shown;
  const left = shown.left - stepsTo((shown.left - wanted.left) / cellSize) * cellSize;
  const top = shown.top - stepsTo((shown.top - wanted.top) / cellSize, ROWS) * cellSize;
  return {
    left, top,
    right: left + stepsTo((Math.max(shown.right, wanted.right) - left) / cellSize) * cellSize,
    bottom: top + stepsTo((Math.max(shown.bottom, wanted.bottom) - top) / cellSize) * cellSize,
  };
}

/** How many columns and rows the last of `frames` has before the first, by the size of its `map`: the unit of the frames can be another than that of the map. Throws where the last is not that of the map. */
export function grownIn(frames: readonly WorldFrame[], { cols, rows }: GridSize): MapPoint {
  const [first, last] = [frames[0], frames[frames.length - 1]];
  const [wide, high] = [last.right - last.left, last.bottom - last.top];
  // The cells at the right and at the bottom of a map that has not grown can go past its frame.
  const isOfSize = Math.max(wide / cols, high / rows) < Math.min(wide / (cols - 1), high / (rows - 1)) * (1 + COUNTED_OFF);
  const [x, y] = [first.left - last.left, first.top - last.top].map(far => far * cols / wide);
  const isWhole = (far: number) => far > -COUNTED_OFF && Math.abs(far - Math.round(far)) < COUNTED_OFF * cols;
  if (!isOfSize || !isWhole(x) || !isWhole(y) || Math.round(y) % ROWS !== 0) throw new Error(`The last \`frame\` is ${JSON.stringify(last)}, which is not that of the \`map\` of ${cols} × ${rows} cells; it takes the \`frame\` that \`worldMap\` told with it, after those before.`);
  return { x: Math.round(x), y: Math.round(y) };
}
