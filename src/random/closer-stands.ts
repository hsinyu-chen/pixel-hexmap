import { isFreeFor, TAKEN, type Laid } from './closer-cells.js';
import type { Spot } from './closer-drawn.js';
import type { Water } from './closer-towns.js';
import { farFrom, piecesOf, stepsFrom } from './grid.js';

/** How many cells from the nearest house a place in a town is still among them. */
const AMONG = 2;
/** How far the houses of a town are carried on to the water at most, in cells, and how many of them there are beside the way. */
const [CARRIED, WIDE] = [12, 2];
/** How far the edge of further houses goes in and out, as a share of how far they go, and how many cells an island has at least that anything is put on. */
const [RAGGED, LEAST_LAND] = [0.4, 30];

/** Where something should be in a town. */
export interface Wish {
  readonly at: number;
  readonly by: Water | undefined;
  /** Whether it is in the town and not only near it. */
  readonly isIn: boolean;
}

/** Cells in rows, from one column to another. */
export type Rows = readonly (readonly [row: number, west: number, east: number])[];

/** Finds the places of what is said to be in the settlement `town` of a part of the closer map, -1 for none. */
export class Stands {
  readonly hasHouses: boolean;

  private readonly taken: Uint8Array;
  /** Whether a cell is dry, no wall, and on no small island but one with houses of the town. */
  private readonly isFirm: (cell: number) => boolean;

  constructor(private readonly laid: Laid, private readonly town: number) {
    this.taken = laid.taken;
    const pieces = piecesOf(laid.grid, laid.isDry);
    const sizes = new Map<number, number>();
    for (const piece of pieces) sizes.set(piece, (sizes.get(piece) ?? 0) + 1);
    const settled = new Set(pieces.filter((_, cell) => this.isHouse(cell)));
    this.hasHouses = settled.size > 0;
    this.isFirm = cell => pieces[cell] >= 0 && (sizes.get(pieces[cell])! >= LEAST_LAND || settled.has(pieces[cell])) && !laid.walls.has(cell);
  }

  /** The cell that something without a building is at; null where nothing is dry. One that is to be by water of which there is none is where it would be without. */
  spot(wish: Wish): number | null {
    return this.placeOf(wish) ?? (wish.by ? this.placeOf({ ...wish, by: undefined }) : null);
  }

  /** The cell that a large building stands on, and keeps the next one from; null where it has no room. */
  building(wish: Wish): number | null {
    const cell = this.roomFor(wish) ?? (wish.by ? this.roomFor({ ...wish, by: undefined }) : null);
    if (cell !== null) this.taken[cell] = TAKEN.building;
    return cell;
  }

  /** The cells without houses around `middle` that a part of the town has them on, as far as `far` and as nothing is in between. */
  around(middle: number, far: number): readonly number[] {
    const { grid, off } = this.laid;
    const found = new Set([middle]);
    for (const cell of found) for (const beside of grid.neighbours[cell]) if (this.isGround(beside) && farFrom(grid.centres[beside], grid.centres[middle]) < far * (1 + off[beside] * RAGGED)) found.add(beside);
    return [...found].filter(cell => this.isOpen(cell));
  }

  /** The cells without houses from the town to each water that is close, but none where it is there already. */
  toWater(): readonly number[] {
    const { grid, waterAt } = this.laid;
    const before = new Map(Array.from(this.taken.keys()).filter(cell => this.isHouse(cell)).map(cell => [cell, { from: -1, far: 0 }]));
    const at = new Map<Water, number>();
    for (const [cell, { far }] of before) {
      const beside = grid.neighbours[cell].filter(one => !before.has(one));
      for (const water of beside.map(waterAt)) if (water && !at.has(water)) at.set(water, cell);
      if (far < CARRIED) for (const one of beside) if (this.isGround(one)) before.set(one, { from: cell, far: far + 1 });
    }
    return [...at.values()].filter(cell => !this.isHouse(cell)).flatMap(end => {
      const way: number[] = [];
      for (let cell = end; cell >= 0; cell = before.get(cell)!.from) way.push(cell);
      return way.flatMap(one => this.around(one, WIDE));
    });
  }

  rowsOf(cells: readonly number[]): Rows {
    const rows: [number, number, number][] = [];
    for (const cell of [...cells].sort((a, b) => a - b)) {
      const [col, row]: Spot = this.laid.spotAt(cell);
      const last = rows.at(-1);
      if (last?.[0] === row && last[2] === col - 1) last[2] = col;
      else rows.push([row, col, col]);
    }
    return rows;
  }

  isHouse(cell: number): boolean {
    return this.taken[cell] === TAKEN.houses && this.laid.builtAt(cell) === this.town;
  }

  private placeOf({ at, by, isIn }: Wish): number | null {
    const { grid } = this.laid;
    const isRight = this.isRightFor(by);
    if (by || !isIn || !this.hasHouses) return this.nearest(at, isRight);
    if (isRight(at) && [...stepsFrom(grid, at, AMONG).keys()].some(cell => this.isHouse(cell))) return at;
    return this.nearest(at, cell => this.isFirm(cell) && (this.isHouse(cell) || grid.neighbours[cell].some(beside => this.isHouse(beside))));
  }

  private roomFor({ at, by, isIn }: Wish): number | null {
    const { grid } = this.laid;
    const isRight = this.isRightFor(by);
    const isFree = (cell: number) => isFreeFor(grid, this.taken, cell) && isRight(cell);
    const among = !by && isIn && this.hasHouses
      ? this.nearest(at, cell => this.isHouse(cell) && isFree(cell)) ?? this.nearest(at, cell => isFree(cell) && grid.neighbours[cell].some(beside => this.isHouse(beside))) : null;
    return among ?? this.nearest(at, isFree);
  }

  private isRightFor(by: Water | undefined): (cell: number) => boolean {
    const { grid, waterAt } = this.laid;
    return cell => this.isFirm(cell) && (!by || grid.neighbours[cell].some(beside => waterAt(beside) === by));
  }

  private isGround(cell: number): boolean {
    return this.laid.isInPart(cell) && !this.laid.walls.has(cell) && !this.laid.isBarred(cell) && this.laid.waterAt(cell) === null;
  }

  private isOpen(cell: number): boolean {
    return this.taken[cell] === TAKEN.open || this.taken[cell] === TAKEN.ground;
  }

  /** The nearest cell to `at` on the part itself that `is`. */
  private nearest(at: number, is: (cell: number) => boolean): number | null {
    const { grid, isInPart } = this.laid;
    for (let far = 8; ; far *= 4) {
      const near = stepsFrom(grid, at, far);
      for (const cell of near.keys()) if (isInPart(cell) && is(cell)) return cell;
      if (near.size === grid.count) return null;
    }
  }
}
