import { centreOfCell, type GridSize, type SheetPoint } from './hex-layout.js';
import { distanceTo } from './tile-around.js';
import { cellsIn } from './tile-box.js';

/** How deep inside its land counts as deepest, in cells, and how far around a cell the deepest one is looked for. */
export const MOST_DEEP = 3;
/** How much further than {@link MOST_DEEP} the middle of a cell is from any other land when all of the cell is that deep. */
export const HALF_CELL = 0.56;

/** How far inside a piece of land a point or a cell is, whose cells `lands` numbers alike; `beyond` tells what else counts to any of them, off the map too, where there is no cell. */
export class Depth {
  /** By a cell's row-major index, NaN until it is asked for: how far its middle is from any other land, and the deepest cell of its own around it. */
  private readonly distances: Float64Array;
  private readonly deepest: Float64Array;

  constructor(private readonly size: GridSize, private readonly lands: Int16Array, private readonly beyond: (land: number | undefined) => boolean = () => false) {
    this.distances = new Float64Array(lands.length).fill(NaN);
    this.deepest = new Float64Array(lands.length).fill(NaN);
  }

  /** How far the middle of `cell` is from any other land, in cells, at most a little more than {@link MOST_DEEP}. */
  ofCell(cell: number): number {
    if (Number.isNaN(this.distances[cell])) {
      this.distances[cell] = this.at(this.lands[cell], centreOfCell(this.size, cell), MOST_DEEP + HALF_CELL);
    }
    return this.distances[cell];
  }

  /** How far a point is from any cell that is not of the land `of`, in cells, at most `most`. */
  at(of: number, point: SheetPoint, most: number): number {
    const { size, lands, beyond } = this;
    return distanceTo(size, point, most, cell => {
      const land = cell === null ? undefined : lands[cell];
      return land !== of && !beyond(land);
    });
  }

  /** The depth of the deepest cell of the land of `cell` within {@link MOST_DEEP} cells of it, no more than that. */
  deepestAround(cell: number): number {
    if (Number.isNaN(this.deepest[cell])) {
      const { size, size: { cols }, lands } = this;
      const [col, row] = [cell % cols, Math.floor(cell / cols)];
      let most = 0;
      for (const at of cellsIn(size, { west: col - MOST_DEEP, north: row - MOST_DEEP, east: col + MOST_DEEP, south: row + MOST_DEEP })) {
        if (most >= MOST_DEEP) break;
        if (lands[at] === lands[cell] && (Math.floor(at / cols) - row) ** 2 + (at % cols - col) ** 2 <= MOST_DEEP ** 2 + 1) most = Math.max(most, Math.min(MOST_DEEP, this.ofCell(at)));
      }
      this.deepest[cell] = most;
    }
    return this.deepest[cell];
  }
}
