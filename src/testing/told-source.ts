import type { CellSource } from '../cell-source.js';
import { numberIn, wholeOf, type MapPart } from '../hex-layout.js';
import type { HexMap } from '../hex-map.js';
import type { TerrainLook } from '../looks.js';

/** A map that gives its cells a part at a time, in the way it is told to. */
export class ToldSource implements CellSource {
  readonly cols: number;
  readonly rows: number;
  readonly looks: readonly TerrainLook[];
  /** What it was asked for, in order. */
  readonly asked: MapPart[] = [];
  /** What `answer` gives comes in place of the cells of a part. */
  answer: (part: MapPart, cells: Int16Array) => ArrayLike<number> | Promise<ArrayLike<number>> = (_, cells) => cells;

  constructor(public map: HexMap) {
    ({ cols: this.cols, rows: this.rows, looks: this.looks } = map);
  }

  cellsIn(part: MapPart): ArrayLike<number> | Promise<ArrayLike<number>> {
    this.asked.push(part);
    const { map } = this;
    const cells = Int16Array.from({ length: part.cols * part.rows }, (_, cell) => map.cells[numberIn(wholeOf(map), part.west + cell % part.cols, part.north + Math.floor(cell / part.cols))]);
    return this.answer(part, cells);
  }
}
