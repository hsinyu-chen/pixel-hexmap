import { farFrom } from '../hex-layout.js';
import { APART, middleOf, waysFrom } from './closer-bridges.js';
import type { Laid } from './closer-cells.js';
import { TAKEN } from './closer-taken.js';
import { isAcross, type Crossing } from './closer-crossings.js';
import { cellsWhere } from './grid.js';

/** How many cells nearer another place has to be for a bridge that is a cell longer. */
const LONGER = 2;

/** Where a bridge is to be: near the cell `at`, with its middle on one that `isClose`. */
export interface BridgeWish {
  readonly at: number;
  readonly isClose: (cell: number) => boolean;
}

/**
 * For each of `wishes` a bridge over a river from one cell that `isFirm` to another: one that a road goes over there already, if none before has that and it is within {@link APART} or nothing else is nearer, with what a long bridge or one at a wall costs, or else a new one, with room between it and
 * every other. Null where there is none.
 */
export function bridgesFor({ grid, taken, isBarred, isInPart, rivers, walls, crossings }: Laid, wishes: readonly BridgeWish[], isFirm: (cell: number) => boolean): readonly (Crossing | null)[] {
  if (wishes.length === 0) return [];
  const { neighbours, centres } = grid;
  const isRiver = (cell: number) => taken[cell] === TAKEN.river;
  const isEnd = (cell: number) => isInPart(cell) && isFirm(cell);
  const old = new Set(crossings().filter(({ over, ends }) => [...over, ...ends].every(isInPart)));
  const ways = cellsWhere(grid, cell => isEnd(cell) && neighbours[cell].some(isRiver)).flatMap(start => waysFrom(grid, start, isRiver))
    .filter(({ ends: [one, other], over }) => other > one && isEnd(other) && over.every(isInPart) && isAcross(grid, over, cell => over.includes(cell) || cell === one || cell === other, isRiver));
  const others = [...rivers.keys()].filter(cell => taken[cell] === TAKEN.road && !isBarred(cell));

  return wishes.map(({ at, isClose }) => {
    const farOf = ({ over }: Crossing) => Math.min(...over.map(cell => farFrom(centres[cell], centres[at])));
    const isFree = ({ over }: Crossing) => over.every(cell => others.every(other => farFrom(centres[cell], centres[other]) >= APART));
    const costs = new Map<Crossing, number>();
    for (const way of old) costs.set(way, farOf(way) < APART ? farOf(way) - APART : farOf(way));
    for (const way of ways) if (isFree(way)) costs.set(way, farOf(way) + (way.over.length - 1) * LONGER + (way.over.some(cell => neighbours[cell].some(beside => walls.has(beside))) ? APART : 0));
    const [best] = [...costs].filter(([{ over }]) => isClose(middleOf(over))).reduce<readonly [Crossing | null, number]>((least, one) => (one[1] < least[1] ? one : least), [null, Infinity]);
    if (best && !old.delete(best)) others.push(...best.over);
    return best;
  });
}
