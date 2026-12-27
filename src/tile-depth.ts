import { centerIn, colIn, numberIn, rowIn, type MapPart, type MapPoint } from './hex-layout.js';
import { distanceTo } from './tile-around.js';

/** How deep inside its land counts as deepest, in cells, and how far around a cell the deepest one is looked for. */
export const MOST_DEEP = 3;
/** How much further than {@link MOST_DEEP} the middle of a cell is from any other land when all of the cell is that deep. */
export const HALF_CELL = 0.56;

/** How many cells around a point how deep it lies goes by at most, and how deep the land around it. */
export const DEPTH_ROOM = 2 * MOST_DEEP + 1;

/** How far inside a piece of land a point or a cell is, whose cells `lands` numbers alike; `beyond` tells what else counts to any of them, off the map too, where there is no cell. */
export class Depth {
  /** By a cell's row-major index, NaN until it is asked for: how far its middle is from any other land, and the deepest cell of its own around it. */
  private readonly distances: Float64Array;
  private readonly deepest: Float64Array;

  constructor(private readonly part: MapPart, private readonly lands: Int16Array, private readonly beyond: (land: number | undefined) => boolean = () => false) {
    this.distances = new Float64Array(lands.length).fill(NaN);
    this.deepest = new Float64Array(lands.length).fill(NaN);
  }

  /** How far the middle of `cell` is from any other land, in cells, at most a little more than {@link MOST_DEEP}. */
  ofCell(cell: number): number {
    if (Number.isNaN(this.distances[cell])) {
      this.distances[cell] = this.at(this.lands[cell], centerIn(this.part, cell), MOST_DEEP + HALF_CELL);
    }
    return this.distances[cell];
  }

  /** How far a point is from any cell that is not of the land `of`, in cells, at most `most`. */
  at(of: number, point: MapPoint, most: number): number {
    const { part, lands, beyond } = this;
    return distanceTo(part, point, most, cell => {
      const land = cell < 0 ? undefined : lands[cell];
      return land !== of && !beyond(land);
    });
  }

  /** The depth of the deepest cell of the land of `cell` within {@link MOST_DEEP} cells of it, no more than that. */
  deepestAround(cell: number): number {
    if (Number.isNaN(this.deepest[cell])) {
      const { part, lands } = this;
      const [col, row] = [colIn(part, cell), rowIn(part, cell)];
      let most = 0;
      for (let down = -MOST_DEEP; down <= MOST_DEEP && most < MOST_DEEP; down++) {
        for (let east = -MOST_DEEP; east <= MOST_DEEP && most < MOST_DEEP; east++) {
          const at = numberIn(part, col + east, row + down);
          if (lands[at] === lands[cell] && down ** 2 + east ** 2 <= MOST_DEEP ** 2 + 1) most = Math.max(most, Math.min(MOST_DEEP, this.ofCell(at)));
        }
      }
      this.deepest[cell] = most;
    }
    return this.deepest[cell];
  }
}
