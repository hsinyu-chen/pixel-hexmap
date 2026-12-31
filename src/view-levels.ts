import { FAR_VIEWS, type FarView } from './far-view.js';
import { PAD, mapSpan, type CellRect, type GridSize } from './hex-layout.js';
import type { PixelBox } from './hex-scene.js';
import type { PictureSize } from './map-canvases.js';
import type { Box } from './tile-box.js';
import { CELL_SIDE } from './tile-recipe.js';

/** How a map is drawn for somebody that far away. */
export interface ViewLevel {
  /** The side of a cell in pixels, even. */
  readonly side: number;
  readonly view: FarView;
  /** Which of the sources of the map its cells are from, the closest being 0, and how many that has. */
  readonly source: number;
  readonly size: GridSize;
  /** How many cells of the closest source one of its cells is across. */
  readonly across: number;
  /** How many chunks across and down are painted from one land: what each goes by around it takes up to twice as long to make ready as the chunk itself. */
  readonly block: number;
  /** It is painted roughly, in almost no time, to lie under the others until those are there. */
  readonly isRough: boolean;
}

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

/** Tells a chunk from all others. */
export function keyOf({ level, x, y }: ChunkSpot): string {
  return `${level} ${x} ${y}`;
}

/** The chunks of a level that `box`, in its pixels, has a part of, row by row. */
export function chunksIn({ left, top, right, bottom }: PixelBox, level: number): ChunkSpot[] {
  const spots: ChunkSpot[] = [];
  for (let y = Math.floor(top / CHUNK_SIDE); y * CHUNK_SIDE < bottom; y++) {
    for (let x = Math.floor(left / CHUNK_SIDE); x * CHUNK_SIDE < right; x++) spots.push({ level, x, y });
  }
  return spots;
}

/** The levels of one map, by their index: those that somebody looks at from close by to the farthest, then what else only lies under them. */
export class ViewLevels {
  private constructor(readonly all: readonly ViewLevel[], private readonly farthest: number) {}

  /** Of a map that is there as a whole. Under all others lies a rough picture of what is seen from the farthest. */
  static ofMap(size: GridSize): ViewLevels {
    const seen = FAR_VIEWS.map((from): ViewLevel => ({ ...from, source: 0, size, across: 1, block: from.side >= MOVING_SIDE ? 4 : 2, isRough: false }));
    return new ViewLevels([...seen, { ...seen[seen.length - 1], isRough: true }], seen.length - 1);
  }

  /**
   * Of the same land in cells of several sizes, from close up and then from farther and farther away: of each those that are farther than the last of the one before. There are no pictures over towns, whose
   * middle nobody knows from a part. Throws where a size does not follow from the one before.
   */
  static ofSources(sizes: readonly GridSize[]): ViewLevels {
    const all: ViewLevel[] = [];
    let across = 1;
    sizes.forEach((size, source) => {
      if (source > 0) across *= timesFarther(sizes[source - 1], size, source);
      const last = all[all.length - 1];
      for (const { side, view } of FAR_VIEWS) {
        // The cells of a larger block come from more parts, which all have to be there first.
        const block = side >= MOVING_SIDE ? 4 : side > 2 ? 2 : 1;
        if (!last || side / across < last.side / last.across) all.push({ side, view: { ...view, marks: false }, source, size, across, block, isRough: false });
      }
    });
    return new ViewLevels(all, all.length - 1);
  }

  /** The level for a map whose closest cells are `side` pixels of the screen wide: the closest that {@link isSharpAt} it, or the farthest. */
  levelFor(side: number): number {
    const level = this.all.findIndex((_, at) => this.isSharpAt(at, side));
    return level < 0 || level > this.farthest ? this.farthest : level;
  }

  /** Whether no pixel of a level is smaller than one of the screen where a cell of the closest is `side` of those wide. Browsers round the size of an element. */
  isSharpAt(level: number, side: number): boolean {
    return this.all[level].side / this.all[level].across <= side * 1.01;
  }

  /** Whether water moves on a level. */
  hasWaves(level: number): boolean {
    return this.all[level].side >= MOVING_SIDE;
  }

  /** The levels that lie under one that is looked at, for where nothing of it is there yet, from the lowest up: as each source farther away looks from the farthest. */
  under(level: number): readonly number[] {
    const { all } = this;
    const lasts = all.flatMap(({ source }, at) => (at === all.length - 1 || (source > all[level].source && all[at + 1].source > source) ? [at] : []));
    return lasts.reverse();
  }

  sizeOf(level: number): PictureSize {
    const { side, size } = this.all[level];
    const { width, height } = mapSpan(size);
    return { width: width * side, height: height * side };
  }

  /** What the picture of the closest level takes in the pixels of another one, whose own can go on a little past it. */
  spanOf(level: number): PictureSize {
    const { side, across } = this.all[level];
    const { width, height } = mapSpan(this.all[0].size);
    return { width: width * side / across, height: height * side / across };
  }

  /** How far to the west and to the north the picture of a level begins off that of the closest, in its pixels: it has as many cells of its own size around its grid, and the grids begin at the same place. */
  startOf(level: number): number {
    const { side, across } = this.all[level];
    return PAD * side * (1 - 1 / across);
  }

  /** `part` of the map, as shares of its width and height, in the pixels of a level. */
  pixelsOf({ left, top, right, bottom }: Box, level: number): PixelBox {
    const { width, height } = this.spanOf(level);
    const start = this.startOf(level);
    return { left: left * width + start, top: top * height + start, right: right * width + start, bottom: bottom * height + start };
  }

  /** The part of `box`, in the pixels of a level, that is in its picture. */
  inside({ left, top, right, bottom }: PixelBox, level: number): PixelBox {
    const { width, height } = this.sizeOf(level);
    return { left: Math.max(0, left), top: Math.max(0, top), right: Math.min(width, right), bottom: Math.min(height, bottom) };
  }

  /** `box` made larger to all of the chunks it has a part of. */
  wholeChunks({ left, top, right, bottom }: PixelBox, level: number): PixelBox {
    const [down, up] = [Math.floor, Math.ceil].map(round => (at: number) => round(at / CHUNK_SIDE) * CHUNK_SIDE);
    return this.inside({ left: down(left), top: down(top), right: up(right), bottom: up(bottom) }, level);
  }

  /** The pixels of a chunk in the picture of its level. */
  boxOfChunk({ level, x, y }: ChunkSpot): PixelBox {
    const { width, height } = this.sizeOf(level);
    return { left: x * CHUNK_SIDE, top: y * CHUNK_SIDE, right: Math.min(width, (x + 1) * CHUNK_SIDE), bottom: Math.min(height, (y + 1) * CHUNK_SIDE) };
  }

  /** Tells the chunks that are painted from one land from all others. */
  blockOf({ level, x, y }: ChunkSpot): string {
    const { block } = this.all[level];
    return keyOf({ level, x: Math.floor(x / block), y: Math.floor(y / block) });
  }

  /** The cells of a chunk with up to `room` around them, those off the map too. */
  cellsOfChunk(spot: ChunkSpot, room: number): CellRect {
    return this.cellsAround(spot, room, 1);
  }

  /** The same for all the chunks of the {@link blockOf} a chunk. */
  cellsOfBlock(spot: ChunkSpot, room: number): CellRect {
    return this.cellsAround(spot, room, this.all[spot.level].block);
  }

  private cellsAround({ level, x, y }: ChunkSpot, room: number, chunks: number): CellRect {
    const { side } = this.all[level];
    const along = chunks * CHUNK_SIDE;
    const [left, top] = [x, y].map(at => Math.floor(at / chunks) * along);
    return { west: Math.floor(left / side) - room, north: Math.floor(top / side) - room, east: Math.ceil((left + along) / side) + room, south: Math.ceil((top + along) / side) + room };
  }
}

/** How many cells of `size` one of `far`, the size of the source with the index `source`, is across. */
function timesFarther(size: GridSize, far: GridSize, source: number): number {
  // The rows of other numbers do not stand as those of the closer one do.
  for (let by = 3; by <= Math.max(3, size.cols, size.rows); by += 2) {
    if (Math.ceil(size.cols / by) === far.cols && Math.ceil(size.rows / by) === far.rows) return by;
  }
  throw new Error(`Level ${source} has ${far.cols} × ${far.rows} cells; one of them is to be 3, 5, 7 or so on across of the ${size.cols} × ${size.rows} of the level before, as \`fartherSource\` makes them.`);
}
