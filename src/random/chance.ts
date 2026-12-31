import type { MapPoint } from '../hex-layout.js';
import { hash } from '../tile-noise.js';
import { isInFirst, type Grid } from './grid.js';

const WHOLE = 4294967296;
/** What takes a point to the grid of triangles that {@link rolling} is made on, and back. */
const SKEW = 0.3660254037844386;
const UNSKEW = 0.21132486540518713;
/** Twelve ways to slope, evenly around. */
const HALF_ROOT_3 = 0.8660254037844386;
const SLOPES = [
  [1, 0], [HALF_ROOT_3, 0.5], [0.5, HALF_ROOT_3], [0, 1], [-0.5, HALF_ROOT_3], [-HALF_ROOT_3, 0.5],
  [-1, 0], [-HALF_ROOT_3, -0.5], [-0.5, -HALF_ROOT_3], [0, -1], [0.5, -HALF_ROOT_3], [HALF_ROOT_3, -0.5],
] as const;
/** The finest hills of a field are more than this many cells across. */
const FINEST = 2.5;

/** All that is left to chance on a map, the same each time for the same seed. Each call gives values apart from those of the ones before. */
export class Chance {
  private readonly salt: number;
  private calls = 0;

  /** @param corner Where the corner of the map was before it grew: hills and hollows are counted from there. */
  constructor(seed: string | number, private readonly corner: MapPoint = { x: 0, y: 0 }) {
    let salt = 0;
    [...String(seed)].forEach((letter, i) => {
      salt = hash(letter.codePointAt(0)!, i + 1, salt) * WHOLE;
    });
    this.salt = salt;
  }

  /** An even value from 0 to 1 for each cell. */
  rolls(): (cell: number) => number {
    const salt = this.nextSalt();
    return cell => hash(cell, 0, salt);
  }

  /** The same for a column and a row, counted on so that a map that grew has what it had. */
  rollsAt(): (col: number, row: number) => number {
    const [salt, { x, y }] = [this.nextSalt(), this.corner];
    return (col, row) => hash(col - x, row - y, salt);
  }

  /** Hills and hollows around 0, by cell: the largest `size` cells across and seldom over 1 high, then ever smaller ones, each half as large as those before and `rough` times as high. */
  field({ centres }: Grid, size: number, rough: number): Float64Array {
    const at = this.hills(size, rough);
    const field = new Float64Array(centres.length);
    for (let cell = 0; cell < centres.length; cell++) field[cell] = at(centres[cell]);
    return field;
  }

  /** What {@link field} has by cell, at any point. */
  hills(size: number, rough: number): (at: MapPoint) => number {
    const layers: { readonly across: number; readonly share: number; readonly salt: number }[] = [];
    let share = 1;
    for (let across = size; across === size || across > FINEST; across /= 2) {
      layers.push({ across, share, salt: this.nextSalt() });
      share *= rough;
    }
    const { corner } = this;
    return at => {
      const [x, y] = [at.x - corner.x, at.y - corner.y];
      let height = 0;
      for (const layer of layers) height += rolling(x / layer.across, y / layer.across, layer.salt) * layer.share;
      return height;
    };
  }

  private nextSalt(): number {
    return hash(++this.calls, 0, this.salt) * WHOLE;
  }
}

/** Smooth hills and hollows from -1 to 1, about one to a step of 1, that show nothing of a grid: the simplex noise of Ken Perlin. */
function rolling(x: number, y: number, salt: number): number {
  const skew = (x + y) * SKEW;
  const i = Math.floor(x + skew);
  const j = Math.floor(y + skew);
  const back = (i + j) * UNSKEW;
  const dx = x - i + back;
  const dy = y - j + back;
  const stepI = dx > dy ? 1 : 0;
  const stepJ = 1 - stepI;
  return 70 * (
    slope(dx, dy, i, j, salt)
    + slope(dx - stepI + UNSKEW, dy - stepJ + UNSKEW, i + stepI, j + stepJ, salt)
    + slope(dx - 1 + 2 * UNSKEW, dy - 1 + 2 * UNSKEW, i + 1, j + 1, salt)
  );
}

/** What the corner `i`, `j` of the grid of triangles gives to a point `dx`, `dy` off it. */
function slope(dx: number, dy: number, i: number, j: number, salt: number): number {
  const near = 0.5 - dx * dx - dy * dy;
  if (near <= 0) return 0;
  const way = SLOPES[Math.floor(hash(i, j, salt) * SLOPES.length)];
  return near * near * near * near * (way[0] * dx + way[1] * dy);
}

/**
 * By cell, how `values` of `cells` compare, from 0 to 1: spread out by their order alone, and then so that half of them lie under `middle`.
 * With a `middle` of 0 all are 0, with 1 all are 1. Other cells have 0. One that came when the map grew has that of the nearest above it of those before.
 */
export function sharesOf(grid: Grid, cells: readonly number[], values: Float64Array, middle: number): Float64Array {
  const shares = new Float64Array(grid.count);
  const before = cells.filter(cell => isInFirst(grid, cell));
  const compared = (before.length > 0 ? before : [...cells]).sort((a, b) => values[a] - values[b] || a - b);
  const shareAt = (place: number) => {
    // Never 0 or 1, where one of the ends of `middle` would divide by 0.
    const even = (place + 0.5) / compared.length;
    const under = even * middle;
    return under / (under + (1 - even) * (1 - middle));
  };
  compared.forEach((cell, i) => {
    shares[cell] = shareAt(i);
  });
  if (compared.length === cells.length) return shares;
  for (const cell of cells) if (!isInFirst(grid, cell)) shares[cell] = shareAt(Math.min(placeIn(compared, values, values[cell]), compared.length - 1));
  return shares;
}

/** How many of `sorted` have less than `value`. */
function placeIn(sorted: readonly number[], values: Float64Array, value: number): number {
  let [low, high] = [0, sorted.length];
  while (low < high) {
    const middle = (low + high) >> 1;
    if (values[sorted[middle]] < value) low = middle + 1;
    else high = middle;
  }
  return low;
}
