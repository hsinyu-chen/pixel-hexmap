import { farFrom } from '../hex-layout.js';
import { waysFrom } from './closer-bridges.js';
import type { Laid } from './closer-cells.js';
import { isAcross, type Crossing } from './closer-crossings.js';
import type { BridgeWish } from './closer-named.js';
import { leastOf } from './closer-life.js';
import { TAKEN } from './closer-taken.js';
import type { Water } from './closer-towns.js';
import { cellsWhere, piecesOf } from './grid.js';
import { reach } from './reach.js';

/** How many cells there are at least from the water of one ferry to that of another, and to a bridge, and how many nearer any other place has to be than one where a road ends on both banks. */
const [APART, AT_ROAD] = [2, 8];
/** How many metres the way from one bank to the other is at least, on foot over the nearest bridge, for a ferry that comes of itself, and how lively both banks are if neither is a harbour. */
const [LONG_WAY, LIVELY] = [1800, 0.4];
/** How many metres such a ferry is at least from a bridge and from another ferry. */
const [FROM_BRIDGE, FROM_FERRY] = [600, 3000];

/** Where a ferry lands: the cells of the water that it does so in, the one it was put at before the one on the far bank of a wide river, and the cells of land that these are beside. */
export interface Ferry {
  readonly over: readonly number[];
  readonly ends: readonly number[];
}

/** Where a ferry is to be: in the water that it is `by`, if there is some close by. */
export interface FerryWish extends BridgeWish {
  readonly by: Water | undefined;
}

/** Finds where ferries land in a part of a closer map: in water beside a cell that `isFirm`, away from every bridge and every other one, and rather where a road went over the river before, in the cells of `gaps`. */
export class Ferries {
  /** The cells of water that bridges are in, and ferries. */
  private readonly bridges: readonly number[];
  private readonly ferries: number[] = [];
  private readonly landings: readonly number[];

  constructor(private readonly laid: Laid, private readonly isFirm: (cell: number) => boolean, private readonly gaps: ReadonlySet<number>) {
    const { grid, taken, isInPart, waterAt } = laid;
    this.landings = cellsWhere(grid, cell => isInPart(cell) && waterAt(cell) !== null && taken[cell] !== TAKEN.road && grid.neighbours[cell].some(this.isShore));
    this.bridges = cellsWhere(grid, cell => waterAt(cell) !== null && taken[cell] === TAKEN.road);
  }

  /** The one that is the nearest to what is wished; null where there is none. */
  near({ at, isClose, by }: FerryWish): Ferry | null {
    const { waterAt, grid: { centres } } = this.laid;
    const open = this.landings.filter(one => isClose(one) && this.isFree(one));
    const farOf = (cell: number) => farFrom(centres[cell], centres[at]);
    const costOf = (one: number) => farOf(one) - (this.gaps.has(one) ? AT_ROAD : 0);
    const right = open.filter(one => waterAt(one) === by);
    return open.length === 0 ? null : this.add(this.from(leastOf(right.length > 0 ? right : open, costOf), farOf));
  }

  /**
   * Those that come of themselves, over a river between two banks of the town, which `bankAt` has: where the way over the nearest bridge is long, and where both banks are lively or one of them is a harbour. There is one at most from one bridge to the next, and none where there is one already.
   */
  further(bankAt: (cell: number) => number | null, meters: number): readonly Ferry[] {
    const { grid, taken, isInPart, isDry, walls, waterAt, lifeAt, quarterKindAt } = this.laid;
    const isStreet = (cell: number) => taken[cell] === TAKEN.road && waterAt(cell) === null;
    const bridgeheads = this.bridges.filter(cell => waterAt(cell) === 'river').flatMap(cell => grid.neighbours[cell].filter(isStreet));
    const { far } = reach(grid, bridgeheads, (before, next) => (
      isInPart(next) && (isStreet(next) || isDry(next) && !walls.has(next) && taken[next] !== TAKEN.building) ? before + 1 : Infinity));
    const stretchOf = piecesOf(grid, this.isRiver);
    const served = new Set(this.ferries.map(cell => stretchOf[cell]));
    const lengthOf = ({ over, ends: [one, other] }: Ferry) => (far[one] + far[other] + over.length) * meters;
    const isHarbour = (cell: number) => quarterKindAt(cell) === 'harbour';
    const isLively = (cell: number) => lifeAt(cell)!.bustle >= LIVELY;
    const livelinessOf = ({ ends }: Ferry) => ends.reduce((sum, end) => sum + (isHarbour(end) ? 1 : lifeAt(end)!.bustle), 0);
    const isFarFrom = (others: readonly number[], least: number) => ({ over }: Ferry) => over.every(cell => this.isApart(cell, others, least / meters));
    const isBetweenBanks = ({ ends }: Ferry) => ends.every(end => bankAt(end) !== null) && new Set(ends.map(bankAt)).size === 2;
    const found = this.landings.filter(cell => this.isRiver(cell) && grid.neighbours[cell].some(beside => bankAt(beside) !== null) && !served.has(stretchOf[cell])).map(cell => this.from(cell, () => 0))
      .filter(ferry => isBetweenBanks(ferry) && isFarFrom(this.bridges, FROM_BRIDGE)(ferry) && lengthOf(ferry) >= LONG_WAY && (ferry.ends.some(isHarbour) || ferry.ends.every(isLively)))
      .sort((a, b) => livelinessOf(b) - livelinessOf(a) || lengthOf(b) - lengthOf(a));
    return found.filter(ferry => {
      if (served.has(stretchOf[ferry.over[0]]) || !isFarFrom(this.ferries, FROM_FERRY)(ferry)) return false;
      served.add(stretchOf[ferry.over[0]]);
      this.add(ferry);
      return true;
    });
  }

  private add(ferry: Ferry): Ferry {
    this.ferries.push(...ferry.over);
    return ferry;
  }

  /** The one that lands in a cell of water, at the shore there that is the least far, and on the far bank of a river. */
  private from(cell: number, farOf: (cell: number) => number): Ferry {
    const { grid, taken } = this.laid;
    const isStreet = (one: number) => taken[one] === TAKEN.road;
    const shore = leastOf(grid.neighbours[cell].filter(this.isShore), one => farOf(one) - (isStreet(one) ? AT_ROAD : 0));
    const ways = this.isRiver(cell) ? waysFrom(grid, shore, this.isRiver).filter(way => way.over.at(-1) === cell && this.isShore(way.ends[1])) : [];
    const isOpen = (way: Crossing) => this.isFree(way.over[0]) && isAcross(grid, way.over, one => way.over.includes(one) || way.ends.includes(one), this.isRiver);
    const shortest = ways.find(isOpen);
    const over = ways.find(way => way.over.length === shortest?.over.length && isStreet(way.ends[1]) && isOpen(way)) ?? shortest;
    return over ? { over: [...new Set([cell, over.over[0]])], ends: over.ends } : { over: [cell], ends: [shore] };
  }

  private readonly isShore = (cell: number): boolean => this.laid.isInPart(cell) && this.isFirm(cell);
  private readonly isRiver = (cell: number): boolean => this.laid.waterAt(cell) === 'river' && this.laid.taken[cell] !== TAKEN.road;

  private isFree(cell: number): boolean {
    return this.isApart(cell, this.bridges, APART) && this.isApart(cell, this.ferries, APART);
  }

  private isApart(cell: number, others: readonly number[], far: number): boolean {
    const { centres } = this.laid.grid;
    return others.every(other => farFrom(centres[cell], centres[other]) >= far);
  }
}
