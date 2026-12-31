import { farFrom } from '../hex-layout.js';
import { waysFrom } from './closer-bridges.js';
import type { Laid } from './closer-cells.js';
import { isAcross } from './closer-crossings.js';
import type { BridgeWish } from './closer-named.js';
import { TAKEN } from './closer-taken.js';
import type { Water } from './closer-towns.js';
import { cellsWhere } from './grid.js';

/** How many cells there are at least from the water of one ferry to that of another, and to a bridge, and how many nearer any other place has to be than one where a road ends on both banks. */
const [APART, AT_ROAD] = [2, 8];

/** Where a ferry lands: the cells of the water that it does so in, the one it was put at before the one on the far bank of a wide river, and the cells of land that these are beside. */
export interface Ferry {
  readonly over: readonly number[];
  readonly ends: readonly number[];
}

/** Where a ferry is to be: in the water that it is `by`, if there is some close by. */
export interface FerryWish extends BridgeWish {
  readonly by: Water | undefined;
}

/** For each of `wishes` a ferry in the water nearest to it that is beside a cell that `isFirm`, away from every bridge and every other one, and rather where a road went over the river before, in the cells of `gaps`; null where there is none. */
export function ferriesFor({ grid, taken, isInPart, waterAt }: Laid, wishes: readonly FerryWish[], isFirm: (cell: number) => boolean, gaps: ReadonlySet<number>): readonly (Ferry | null)[] {
  if (wishes.length === 0) return [];
  const { neighbours, centres } = grid;
  const isShore = (cell: number) => isInPart(cell) && isFirm(cell);
  const isStreet = (cell: number) => taken[cell] === TAKEN.road;
  const isWater = (cell: number) => waterAt(cell) !== null && taken[cell] !== TAKEN.road;
  const isRiver = (cell: number) => waterAt(cell) === 'river' && taken[cell] !== TAKEN.road;
  const landings = cellsWhere(grid, cell => isInPart(cell) && isWater(cell) && neighbours[cell].some(isShore));
  const others = cellsWhere(grid, cell => waterAt(cell) !== null && taken[cell] === TAKEN.road);

  return wishes.map(({ at, isClose, by }) => {
    const farOf = (cell: number) => farFrom(centres[cell], centres[at]);
    const least = (cells: readonly number[], costOf: (cell: number) => number) => cells.reduce<number | null>((best, cell) => (best === null || costOf(cell) < costOf(best) ? cell : best), null);
    const isFree = (cell: number) => others.every(other => farFrom(centres[cell], centres[other]) >= APART);
    const open = landings.filter(one => isClose(one) && isFree(one));
    const costOf = (one: number) => farOf(one) - (gaps.has(one) ? AT_ROAD : 0);
    const cell = least(open.filter(one => waterAt(one) === by), costOf) ?? least(open, costOf);
    if (cell === null) return null;
    const shore = least(neighbours[cell].filter(isShore), one => farOf(one) - (isStreet(one) ? AT_ROAD : 0))!;
    const ways = !isRiver(cell) ? [] : waysFrom(grid, shore, isRiver).filter(way => way.over.at(-1) === cell && isShore(way.ends[1]) && isFree(way.over[0])
      && isAcross(grid, way.over, one => way.over.includes(one) || way.ends.includes(one), isRiver));
    const over = ways.find(way => way.over.length === ways[0].over.length && isStreet(way.ends[1])) ?? ways.at(0);
    const ferry = over ? { over: [...new Set([cell, over.over[0]])], ends: over.ends } : { over: [cell], ends: [shore] };
    others.push(...ferry.over);
    return ferry;
  });
}
