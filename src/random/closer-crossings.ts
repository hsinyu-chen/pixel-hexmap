import type { Grid } from './grid.js';

/** How many cells of a river a bridge goes over at most: a road in more of them goes along it. It is far less than what is known around a part of the map, so that each part has the same bridges. */
const LONGEST = 8;

/** Where a road goes over a river on a bridge: the cells of that, and the one of the road on either shore, both row by row. */
export interface Crossing {
  readonly over: readonly number[];
  readonly ends: readonly [number, number];
}

/**
 * The bridges among the cells `over` a river that a road is in. One goes from shore to shore without a fork, has water beside each of its cells, and some on both sides of it.
 * Any other road there ends in the river, goes along it or cuts a corner of it.
 */
export function crossingsOf({ neighbours }: Grid, over: ReadonlySet<number>, isRoad: (cell: number) => boolean, isWater: (cell: number) => boolean): readonly Crossing[] {
  const found: Crossing[] = [];
  const byRow = (a: number, b: number) => a - b;
  const known = new Set<number>();
  for (const start of over) {
    if (known.has(start)) continue;
    const cells = pieceFrom(start, cell => over.has(cell));
    for (const cell of cells) known.add(cell);
    if (cells.size > LONGEST || ![...cells].every(cell => neighbours[cell].filter(isRoad).length === 2 && neighbours[cell].some(isWater))) continue;
    const ends = [...cells].flatMap(cell => neighbours[cell].filter(beside => isRoad(beside) && !cells.has(beside))).sort(byRow);
    if (ends.length === 2 && ends[0] !== ends[1] && hasWaterOnBothSides(cells)) found.push({ over: [...cells].sort(byRow), ends: [ends[0], ends[1]] });
  }
  return found;

  function hasWaterOnBothSides(cells: ReadonlySet<number>): boolean {
    const around = new Set([...cells].flatMap(cell => neighbours[cell]).filter(cell => !isRoad(cell)));
    const [first] = [...around].filter(isWater);
    const side = pieceFrom(first, cell => around.has(cell));
    return [...around].some(cell => isWater(cell) && !side.has(cell));
  }

  /** The cells that `isIn` holds for and that hang together with `start`. */
  function pieceFrom(start: number, isIn: (cell: number) => boolean): ReadonlySet<number> {
    const piece = new Set([start]);
    for (const cell of piece) for (const beside of neighbours[cell]) if (isIn(beside)) piece.add(beside);
    return piece;
  }
}
