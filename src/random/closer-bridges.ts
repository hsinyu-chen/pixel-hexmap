import { farFrom } from '../hex-layout.js';
import type { Laid } from './closer-cells.js';
import { TAKEN } from './closer-taken.js';
import type { Crossing } from './closer-crossings.js';
import { makeThin, type Spot } from './closer-drawn.js';
import { piecesOf, type Grid } from './grid.js';
import { reach, wayBack } from './reach.js';

/** How many bridges a town has at most without a word, and how many houses there are at least on a bank that gets any. */
const [MOST, LEAST_HOUSES] = [6, 25];
/** How many bridges a stretch of river has that has houses on both sides for as many cells. */
const WANTED = [{ from: 16, bridges: 3 }, { from: 8, bridges: 2 }, { from: 0, bridges: 1 }];
/** How many cells of river a bridge goes over at most, and how many there are at least from one bridge to the next. */
export const [WIDEST, APART] = [6, 4];
/** How many cells from the last houses a road over the river still counts as one in the town. */
const AROUND = 5;

export interface Crossings {
  /** The cells of bridges and of the streets to them, and those of the river that no road goes over. */
  readonly bridges: readonly Spot[];
  readonly unbridged: readonly Spot[];
  /** The bridges that are new. */
  readonly ways: readonly Crossing[];
  /** The cells over the river of the roads that were there and are none of the `named` ones. */
  readonly roads: ReadonlySet<number>;
  /** The number of the bank of the town that a cell is on, which are one where a street goes around the end of the river; null where there are not as many houses as a bridge is for. */
  readonly bankAt: (cell: number) => number | null;
}

/** Some of a river with one bank on one side of it and another on the other. */
interface Stretch {
  readonly banks: readonly [number, number];
  readonly ways: Crossing[];
}

/**
 * The bridges in the settlement `town` of a part of the closer map: as many as `asked` where there is room for them, else by how long its banks are, with the roads that join them already. From each of `ends` there is a street to the rest of the town. No street goes through what is `shut`.
 * The `named` ones, which are roads there already, count among those that it has by its banks, but not among those `asked` for. They have streets to both ends.
 */
export function crossingsIn({ grid, spotAt, isInPart, taken, isBarred, rivers, walls, builtAt }: Laid, town: number, ends: readonly number[], named: readonly Crossing[], shut: ReadonlySet<number>, asked?: number): Crossings {
  const { neighbours, centres } = grid;
  const isOver = (cell: number) => taken[cell] === TAKEN.road && rivers.has(cell) && !isBarred(cell);
  const isRiver = (cell: number) => taken[cell] === TAKEN.river || isOver(cell);
  const isDry = (cell: number) => isInPart(cell) && !isBarred(cell) && !isRiver(cell) && !walls.has(cell);

  // The banks: what of the town hangs together without going over a river.
  const bankOf = piecesOf(grid, cell => isDry(cell) && builtAt(cell) === town);
  const houses: number[] = [];
  bankOf.forEach((bank, cell) => { if (bank >= 0) houses[bank] = (houses[bank] ?? 0) + (taken[cell] === TAKEN.houses ? 1 : 0); });
  const isLarge = (bank: number) => bank >= 0 && houses[bank] >= LEAST_HOUSES;
  /** For each cell in a bank or close to one that bank. */
  const near = Int32Array.from(bankOf);
  let edge = cellsOf(near, bank => bank >= 0);
  for (let far = 0; far < AROUND; far++) {
    const next: number[] = [];
    for (const cell of edge) for (const beside of neighbours[cell]) if (near[beside] < 0 && isDry(beside)) { near[beside] = near[cell]; next.push(beside); }
    edge = next;
  }

  const riverOf = piecesOf(grid, cell => isInPart(cell) && isRiver(cell));
  const stretches = stretchesOf();
  const roadOf = piecesOf(grid, cell => isInPart(cell) && isOver(cell));
  const roads = Array.from(new Set(roadOf.filter(road => road >= 0)), road => {
    const cells = cellsOf(roadOf, one => one === road);
    const banks = new Set(cells.flatMap(cell => neighbours[cell].map(beside => near[beside])).filter(bank => bank >= 0));
    return { cells, banks, stretch: stretches.find(({ banks: [a, b], ways }) => banks.has(a) && banks.has(b) && riverOf[ways[0].over[0]] === riverOf[cells[0]]) };
  }).filter(({ banks }) => banks.size > 0);

  const overNamed = new Set(named.flatMap(({ over }) => over));
  const isNamed = ({ cells }: typeof roads[number]) => cells.some(cell => overNamed.has(cell));
  // A road that joins no two large banks is no bridge of the town, but is gone too where there are to be none.
  const joining = roads.filter(road => road.stretch && !(asked !== undefined && isNamed(road)));
  const kept = asked === 0 ? [] : [...joining.slice(0, asked), ...roads.filter(({ stretch }) => !stretch)];
  const unbridged = roads.filter(road => !kept.includes(road) && !isNamed(road)).flatMap(({ cells }) => cells);
  const plans = stretches.map(stretch => {
    const along = alongRiver(stretch);
    const own = kept.filter(road => road.stretch === stretch).map(({ cells }) => along.far[middleOf(cells)]);
    return { stretch, along, own, most: asked === undefined ? WANTED.find(({ from }) => along.length >= from)!.bridges : Math.max(1, Math.floor(along.length / APART)) };
  });
  let built = builtNow();
  // What one stretch has no room for another may have.
  while (built.some(({ ways, wanted }) => ways.length < wanted)) {
    built.forEach(({ ways, wanted }, i) => { if (ways.length < wanted) plans[i].most = plans[i].own.length + ways.length; });
    built = builtNow();
  }
  const ways = built.flatMap(one => one.ways);
  const bridgeheads = [...ways, ...named].flatMap(way => way.ends);
  const gone = new Set(unbridged);
  const paved = new Set(ways.flatMap(({ over }) => over));
  for (const way of [...ways, ...named]) for (const end of way.ends) for (const cell of bankOf[end] >= 0 ? streetFrom(end) : [end, ...streetOutOf(end, way)]) paved.add(cell);
  for (const end of ends) for (const cell of streetOutOf(end)) paved.add(cell);
  const streets = new Map([...taken.keys()].filter(cell => taken[cell] === TAKEN.road && !gone.has(cell) || paved.has(cell)).map(cell => [cell, null]));
  makeThin(grid, streets, cell => taken[cell] === TAKEN.road || isRiver(cell));
  return {
    bridges: [...streets.keys()].filter(cell => taken[cell] !== TAKEN.road).map(spotAt), unbridged: unbridged.map(spotAt),
    ways, roads: new Set(kept.filter(road => !isNamed(road)).flatMap(({ cells }) => cells)), bankAt: cell => (isLarge(bankOf[cell]) ? bankOf[cell] : null),
  };

  /** For each stretch how many new bridges it is to have, one before any has a second one, and those that it has room for. */
  function builtNow(): readonly { readonly ways: readonly Crossing[]; readonly wanted: number }[] {
    const counts = plans.map(({ own }) => own.length);
    let left = (asked ?? Math.max(MOST, joining.length)) - Math.min(joining.length, asked ?? Infinity);
    for (let round = 1; left > 0 && plans.some(({ most }) => most >= round); round++) {
      plans.forEach(({ most }, i) => { if (left > 0 && counts[i] < Math.min(round, most)) { counts[i]++; left--; } });
    }
    const over = [...kept.flatMap(({ cells }) => cells), ...overNamed];
    return plans.map(({ stretch, along, own }, i) => {
      const places = Array.from({ length: counts[i] }, (_, k) => (k + 0.5) / counts[i] * along.length);
      for (const far of own) places.splice(places.reduce((best, place, k) => (Math.abs(place - far) < Math.abs(places[best] - far) ? k : best), 0), 1);
      const costOf = (way: Crossing, place: number) => way.over.length * 4 + Math.abs(along.far[middleOf(way.over)] - place) + (way.over.some(cell => neighbours[cell].some(beside => walls.has(beside))) ? APART : 0);
      const found = places.flatMap(place => {
        const free = stretch.ways.filter(way => way.over.every(cell => over.every(bridge => farFrom(centres[bridge], centres[cell]) >= APART)));
        const best = free.slice(0, 1).map(first => free.reduce((least, way) => (costOf(way, place) < costOf(least, place) ? way : least), first));
        over.push(...best.flatMap(way => way.over));
        return best;
      });
      return { ways: found, wanted: places.length };
    });
  }

  /** All ways over the river from one large bank to another, by the banks and the river, those of the larger banks first. */
  function stretchesOf(): readonly Stretch[] {
    const found = new Map<string, Stretch>();
    bankOf.forEach((bank, start) => {
      if (!isLarge(bank)) return;
      const there = new Set<number>();
      for (const way of waysFrom(grid, start, cell => riverOf[cell] >= 0)) {
        const other = bankOf[way.ends[1]];
        if (other <= bank || !isLarge(other) || there.has(other)) continue;
        there.add(other);
        const key = `${bank} ${other} ${riverOf[way.over[0]]}`;
        const stretch = found.get(key) ?? { banks: [bank, other], ways: [] };
        stretch.ways.push(way);
        found.set(key, stretch);
      }
    });
    const sizeOf = ({ banks: [a, b] }: Stretch) => Math.min(houses[a], houses[b]);
    return [...found.values()].sort((a, b) => sizeOf(b) - sizeOf(a));
  }

  /** How far each cell of the river is from one end of a stretch, and how long that is. */
  function alongRiver({ ways }: Stretch): { readonly far: Float64Array; readonly length: number } {
    const middles = ways.map(({ over }) => middleOf(over));
    const from = (start: number) => reach(grid, [start], (far, next) => (riverOf[next] >= 0 ? far + 1 : Infinity)).far;
    const last = (far: Float64Array) => middles.reduce((best, cell) => (far[cell] > far[best] ? cell : best));
    const far = from(last(from(middles[0])));
    return { far, length: far[last(far)] + 1 };
  }

  /** The street from the end of a bridge to the nearest one on the same bank. Where there is none it is itself where the next bridge has its street to, or without another bridge goes to the middle of the houses. */
  function streetFrom(end: number): readonly number[] {
    const bank = bankOf[end];
    const isStreet = (cell: number) => bankOf[cell] === bank && (taken[cell] === TAKEN.road || paved.has(cell));
    const reached = reach(grid, [end], (far, next) => (near[next] === bank && !shut.has(next) ? far + (bankOf[next] === bank ? 1 : AROUND) : Infinity));
    const street = reached.order.find(isStreet);
    if (street !== undefined) return wayBack(reached, street);
    if (bridgeheads.some(other => other !== end && bankOf[other] === bank)) return [end];
    const cells = reached.order.filter(cell => taken[cell] === TAKEN.houses);
    const middle = { x: cells.reduce((sum, cell) => sum + centres[cell].x, 0) / cells.length, y: cells.reduce((sum, cell) => sum + centres[cell].y, 0) / cells.length };
    return wayBack(reached, cells.reduce((best, cell) => (farFrom(centres[cell], middle) < farFrom(centres[best], middle) ? cell : best), end));
  }

  /** The street from a cell to the nearest one there is, through gates and over bridges, but not over the one that it is the end of, or without any to the largest bank. */
  function streetOutOf(end: number, bridge?: Crossing): readonly number[] {
    const isStreet = (cell: number) => isInPart(cell) && (taken[cell] === TAKEN.road && !gone.has(cell) || paved.has(cell)) && !bridge?.over.includes(cell);
    const main = houses.reduce((best, many, bank) => (many > (houses[best] ?? 0) ? bank : best), -1);
    return streetFor(grid, end, { isStreet, isDry: cell => isDry(cell) && !shut.has(cell), isBuilt: cell => bankOf[cell] >= 0, isHome: cell => bankOf[cell] === main });
  }
}

/** The street from the cell `end` to the nearest one there is, over dry land and rather where the town is built, or without any to the nearest cell that `isHome`; empty where there is no way to either. */
export function streetFor(grid: Grid, end: number, { isStreet, isDry, isBuilt, isHome }: Readonly<Record<'isStreet' | 'isDry' | 'isBuilt' | 'isHome', (cell: number) => boolean>>): readonly number[] {
  let nearest = Infinity;
  const reached = reach(grid, [end], (far, next) => {
    const isOn = isStreet(next);
    const at = isOn || isDry(next) ? far + (isBuilt(next) ? 1 : 2) : Infinity;
    if (isOn) nearest = Math.min(nearest, at);
    return at <= nearest ? at : Infinity;
  });
  const to = reached.order.find(isStreet) ?? reached.order.find(isHome);
  return to === undefined ? [] : wayBack(reached, to);
}

/** The ways from the cell `start` over a river to each other cell that is none of it, the shortest of them first, and the cells of each from there on back. */
export function waysFrom({ neighbours }: Grid, start: number, isRiver: (cell: number) => boolean): readonly Crossing[] {
  const found: Crossing[] = [];
  const before = new Map([[start, -1]]);
  let last = [start];
  for (let far = 0; far <= WIDEST; far++) {
    const next: number[] = [];
    for (const cell of last) {
      for (const beside of neighbours[cell]) {
        if (before.has(beside) || !isRiver(beside) && far === 0) continue;
        before.set(beside, cell);
        if (isRiver(beside)) {
          next.push(beside);
          continue;
        }
        const over: number[] = [];
        for (let at = cell; at !== start; at = before.get(at)!) over.push(at);
        found.push({ ends: [start, beside], over });
      }
    }
    last = next;
  }
  return found;
}

export function middleOf(cells: readonly number[]): number {
  return cells[cells.length >> 1];
}

/** The cells whose entry in `list` `is`. */
function cellsOf(list: Int32Array, is: (entry: number) => boolean): number[] {
  return Array.from(list.keys()).filter(cell => is(list[cell]));
}
