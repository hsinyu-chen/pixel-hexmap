import { FAR_VIEWS, type FarView } from './far-view.js';
import { mapSpan, type GridSize } from './hex-layout.js';
import type { PixelBox } from './hex-scene.js';
import type { PictureSize } from './map-canvases.js';
import { CELL_SIDE } from './tile-recipe.js';

/** How a map is drawn for somebody that far away. */
export interface ViewLevel {
  /** The side of a cell in pixels, even. */
  readonly side: number;
  readonly view: FarView;
}

/** The last of those that somebody looks at, from close by to the farthest. */
export const FARTHEST = FAR_VIEWS.length - 1;
/** The one under all others, for where nothing of them is there yet: as from the farthest but without the pictures over towns, which would be as large as a village from close by. */
export const COARSEST = FARTHEST + 1;
export const LEVELS: readonly ViewLevel[] = [...FAR_VIEWS, { ...FAR_VIEWS[FARTHEST], view: { ...FAR_VIEWS[FARTHEST].view, marks: false } }];
/** The least side of a cell at which somebody can see water move. */
const MOVING_SIDE = CELL_SIDE / 2;

/** The side of a chunk, a square piece of the picture of a level, in pixels; those at the east and the south end of it are smaller. */
export const CHUNK_SIDE = 256;

/** A chunk by its level and its column and row there. */
export interface ChunkSpot {
  readonly level: number;
  readonly x: number;
  readonly y: number;
}

/** How many chunks across and down are painted from one land, by level: what each goes by around it takes up to twice as long to make ready as the chunk itself. */
const BLOCKS = [4, 4, 2, 2, 1, 1];

/** Tells the chunks that are painted from one land from all others. */
export function blockOf({ level, x, y }: ChunkSpot): string {
  return keyOf({ level, x: Math.floor(x / BLOCKS[level]), y: Math.floor(y / BLOCKS[level]) });
}

/** The pixels of all the chunks of the {@link blockOf} a chunk, in the picture of its level, those off the map too. */
export function boxOfBlock({ level, x, y }: ChunkSpot): PixelBox {
  const along = BLOCKS[level] * CHUNK_SIDE;
  const [left, top] = [x, y].map(at => Math.floor(at / BLOCKS[level]) * along);
  return { left, top, right: left + along, bottom: top + along };
}

/** Tells a chunk from all others. */
export function keyOf({ level, x, y }: ChunkSpot): string {
  return `${level} ${x} ${y}`;
}

/** Whether no pixel of a level is smaller than one of the screen where a cell is `side` of those wide. Browsers round the size of an element. */
export function isSharpAt(level: number, side: number): boolean {
  return LEVELS[level].side <= side * 1.01;
}

/** Whether water moves on a level. */
export function hasWaves(level: number): boolean {
  return LEVELS[level].side >= MOVING_SIDE;
}

/** The level for a map whose cells are `side` pixels of the screen wide: the closest that {@link isSharpAt} it, or the farthest. */
export function levelFor(side: number): number {
  const level = LEVELS.findIndex((_, at) => isSharpAt(at, side));
  return level < 0 ? FARTHEST : level;
}

export function levelSize(size: GridSize, level: number): PictureSize {
  const { width, height } = mapSpan(size);
  return { width: width * LEVELS[level].side, height: height * LEVELS[level].side };
}

/** The pixels of a chunk in the picture of its level, of a map of `size`. */
export function boxOfChunk({ level, x, y }: ChunkSpot, size: GridSize): PixelBox {
  const { width, height } = levelSize(size, level);
  return { left: x * CHUNK_SIDE, top: y * CHUNK_SIDE, right: Math.min(width, (x + 1) * CHUNK_SIDE), bottom: Math.min(height, (y + 1) * CHUNK_SIDE) };
}

/** The chunks of a level that `box`, in its pixels, has a part of, row by row. */
export function chunksIn({ left, top, right, bottom }: PixelBox, level: number): ChunkSpot[] {
  const spots: ChunkSpot[] = [];
  for (let y = Math.floor(top / CHUNK_SIDE); y * CHUNK_SIDE < bottom; y++) {
    for (let x = Math.floor(left / CHUNK_SIDE); x * CHUNK_SIDE < right; x++) spots.push({ level, x, y });
  }
  return spots;
}

/** `box` in the pixels of a level of a map of `size`, but for what is off that. */
export function insideLevel({ left, top, right, bottom }: PixelBox, level: number, size: GridSize): PixelBox {
  const { width, height } = levelSize(size, level);
  return { left: Math.max(0, left), top: Math.max(0, top), right: Math.min(width, right), bottom: Math.min(height, bottom) };
}

/** `box` made larger to all of the chunks it has a part of. */
export function wholeChunks({ left, top, right, bottom }: PixelBox, level: number, size: GridSize): PixelBox {
  const [down, up] = [Math.floor, Math.ceil].map(round => (at: number) => round(at / CHUNK_SIDE) * CHUNK_SIDE);
  return insideLevel({ left: down(left), top: down(top), right: up(right), bottom: up(bottom) }, level, size);
}
