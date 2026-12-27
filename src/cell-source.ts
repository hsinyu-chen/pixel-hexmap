import type { GridSize, MapPart } from './hex-layout.js';
import type { TerrainLook } from './looks.js';
import type { StyleAndScale } from './styles.js';

/** A map that gives its cells a part at a time: made when they are asked for, or read from a file, a database or a server. */
export interface CellSource extends GridSize {
  readonly looks: readonly TerrainLook[];
  /** For each cell of `part`, `row * cols + col` from its own corner, the index of its terrain in {@link looks}, or `UNSEEN`. */
  cellsIn(part: MapPart): ArrayLike<number> | Promise<ArrayLike<number>>;
}

/** The same land in cells of several sizes, for a map that is too large to be made whole. */
export interface MapOfLevels extends StyleAndScale {
  /** From close up to the farthest away; a cell of each is 3, 5, 7 or so on cells of the one before across, as `fartherSource` makes them. */
  readonly levels: readonly CellSource[];
}
