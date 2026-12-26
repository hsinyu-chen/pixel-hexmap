import { recalled } from './tile-values.js';

/** The side of a page in places. */
const SIDE = 128;
export const PAGE_PLACES = SIDE * SIDE;

/** What was found for the places of a large grid, a square of them at a time: a page is made when one of its places is first asked for, and all are forgotten once there are `most`. For what can be found again. */
export class Pages<T> {
  private readonly page: (key: number) => T;
  private readonly across: number;
  private lastKey = -1;
  private last!: T;

  /** `width` is that of the grid in places. */
  constructor(width: number, most: number, make: () => T) {
    this.across = Math.ceil(width / SIDE);
    this.page = recalled(most, make);
  }

  /** The page of a place; another one can be forgotten for it. */
  at(x: number, y: number): T {
    const key = Math.floor(y / SIDE) * this.across + Math.floor(x / SIDE);
    if (key !== this.lastKey) {
      this.last = this.page(key);
      this.lastKey = key;
    }
    return this.last;
  }
}

/** The index of a place in its page. */
export function indexInPage(x: number, y: number): number {
  return (y % SIDE) * SIDE + x % SIDE;
}
