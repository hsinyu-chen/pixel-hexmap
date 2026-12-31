import type { FerryTerrain } from './bridge-ground.js';
import { ALL_SIDES, SIDES, besideIn, colIn, rowIn, runsOf, standsEast, type MapPart } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { hash } from './tile-noise.js';
import { bridgeBuildOf, isWay } from './tile-params.js';
import type { TileRecipe } from './tile-recipe.js';
import { decided, remembered } from './tile-values.js';

/** What a terrain is to a bridge: another cell of one, water, a way that it can go on in, a wall or a fence, or any other land. */
export type Beside = 'bridge' | 'water' | 'way' | 'wall' | 'land';

/** Which way the bridge in a cell goes on by one of its sides. */
export interface BridgeWay {
  readonly side: number;
  /** How many cells further on the next hold is, or the last cell of the bridge where that comes first: 0 for that one itself. */
  readonly cells: number;
  /** What is there: the hold, or past the last cell the shore, water, or what nobody sees. */
  readonly to: 'hold' | 'shore' | 'water' | 'open';
}

/** The bridge or the ferry in one cell. */
export interface BridgeCell {
  /** The row-major index of the cell. */
  readonly cell: number;
  /** The index of its look: that of the cell itself is of the water in the one of a ferry. */
  readonly of: number;
  /** Whether it is one of the holds, the places that part a long bridge into stretches, each built as a bridge of its own. */
  readonly isHold: boolean;
  /** Of a bridge the two sides it comes in and leaves by, the one with the lower number first. Of a ferry the one of each shore that has a jetty, the first of them that where its boat lies. */
  readonly ways: readonly BridgeWay[];
}

/** What is past a side of a cell. */
type Beyond = Beside | 'open';
/** How much a bridge wants to end at each, and how much less for each sixth of a turn it takes for that. */
const WANTED: Readonly<Record<Beyond, number>> = { way: 4, land: 2, wall: 2, open: 1, water: 0, bridge: 0 };
const TURNING = 1.5;
/** How much less it wants to come back to the bank it comes from. */
const SAME_BANK = 3;

/** How much a ferry wants to land at each. */
const LANDS_AT: Readonly<Partial<Record<Beyond, number>>> = { way: 3, land: 2, wall: 1 };

/** What the terrain of `recipe` is to a ferry. */
export function ferryTerrainOf({ height, liquid, ferry }: TileRecipe): FerryTerrain {
  return { height, isWater: liquid, isFerry: ferry !== undefined };
}

/** The holds of a bridge: how many cells they are off its ends at least, how many cells on either side of one come after it, every how many cells of a straight way in any direction one comes first, and how often more are picked among the cells no nearer than that to one. */
const HOLDS = { clear: 6, beside: 5, every: 7, rounds: 3 } as const;
const SALT = 173;
/** How many cells past a hold the way the bridge goes on there counts for the stretch that ends at it. */
export const HOLD_ROOM = HOLDS.beside;

/** The most cells from one hold to the next, or to an end, that thousands of bridges turning at random had. */
export const LONGEST_STRETCH = 17;

/** The side of a cell across from another, and of the cell past it the same one. */
export const oppositeOf = (side: number): number => (side + SIDES.length / 2) % SIDES.length;
/** How many sixths of a turn it takes to come in by one side and leave by the other: 0 straight on, 3 back. */
const turnBetween = (a: number, b: number) => 3 - Math.min((a - b + SIDES.length) % SIDES.length, (b - a + SIDES.length) % SIDES.length);

export function besideOf(recipe: TileRecipe): Beside {
  if (bridgeBuildOf(recipe)) return 'bridge';
  if (recipe.liquid) return 'water';
  if (recipe.gate || isWay(recipe)) return 'way';
  return recipe.strip ? 'wall' : 'land';
}

/** What goes first as a hold, by nothing but where on the map it is: with columns that lean, of which a row stands three on from the one before it, every seventh cell each way. */
function rankOf(col: number, row: number): number {
  const leaning = col - (row - (standsEast(row) ? 1 : 0)) / 2;
  return ((leaning + 3 * row) % HOLDS.every === 0 ? 1 : 0) + hash(col, row, SALT);
}

/** The bridges and the ferries in the `cells` of `part`, from north to south: `terrain` has the water in those of ferries, and `lands` those of its terrains that are one where they touch. */
export function crossingsOf(part: MapPart, cells: Int16Array, terrain: Int16Array, lands: readonly number[], recipes: readonly TileRecipe[]): readonly BridgeCell[] {
  const besides = recipes.map(besideOf);
  const bridges = besides.includes('bridge') ? bridgeCellsOf(part, terrain, lands, besides) : [];
  const ferries = recipes.some(({ ferry }) => ferry) ? ferryCellsOf(part, cells, terrain, recipes.map(({ ferry }) => ferry !== undefined), besides) : [];
  return ferries.length > 0 ? [...bridges, ...ferries].sort((a, b) => a.cell - b.cell) : bridges;
}

/** The ferries in the `cells` that have one, each with a jetty at every stretch of shore around it: where a way comes to that, else in its middle, or right to the west of that. */
function ferryCellsOf(part: MapPart, cells: Int16Array, terrain: Int16Array, isFerry: readonly boolean[], besides: readonly Beside[]): readonly BridgeCell[] {
  return Array.from(cells.keys()).filter(cell => cells[cell] !== UNSEEN && isFerry[cells[cell]]).map(cell => {
    const worth = besideIn(part, cell).map(at => (at < 0 || terrain[at] === UNSEEN ? 0 : LANDS_AT[besides[terrain[at]]] ?? 0));
    const sides = runsOf(ALL_SIDES.filter(side => worth[side] > 0)).map(shore => {
      const offMiddle = (side: number) => Math.abs(shore.indexOf(side) - (shore.length - 1) / 2);
      return shore.reduce((best, side) => ((worth[side] - worth[best] || offMiddle(best) - offMiddle(side) || SIDES[best][0] - SIDES[side][0]) > 0 ? side : best));
    });
    const ways = sides.sort((a, b) => Number(worth[b] === LANDS_AT.way) - Number(worth[a] === LANDS_AT.way) || SIDES[a][1] - SIDES[b][1] || a - b);
    return { cell, of: cells[cell], isHold: false, ways: ways.map(side => ({ side, cells: 0, to: 'shore' as const })) };
  });
}

/**
 * The bridges in the cells of `part` whose `terrain`, of `lands` that are one where they touch, is `besides` a bridge one itself, cell by cell. What there is of one goes by the cells around it and
 * never by all of the bridge, so that a part of a map has the same as all of it.
 */
export function bridgeCellsOf(part: MapPart, terrain: Int16Array, lands: readonly number[], besides: readonly Beside[]): readonly BridgeCell[] {
  const beside = remembered(cell => besideIn(part, cell));
  const isBridge = (cell: number) => cell >= 0 && terrain[cell] !== UNSEEN && besides[terrain[cell]] === 'bridge';
  const beyond = (cell: number, side: number): Beyond => {
    const at = beside(cell)[side];
    return at < 0 || terrain[at] === UNSEEN ? 'open' : besides[terrain[at]];
  };

  /** The sides past which there is more of the bridge of a cell. */
  const ownSides = remembered((cell): readonly number[] => ALL_SIDES.filter(side => isBridge(beside(cell)[side]) && lands[terrain[beside(cell)[side]]] === lands[terrain[cell]]));
  /** How far a way that leaves a cell by `side` has to turn at least in the next one to go on. */
  const turnPast = (cell: number, side: number) => Math.min(...ownSides(beside(cell)[side]).filter(on => on !== oppositeOf(side)).map(on => turnBetween(oppositeOf(side), on)));
  /** The sides by which the bridge of a cell would go on: two that lie about across from each other, or the one from where it goes on the straightest, which is not over to another bridge beside it. */
  const wished = remembered((cell): readonly number[] => {
    const own = ownSides(cell);
    const pairs = own.flatMap(a => own.filter(b => b > a && turnBetween(a, b) < 2).map(b => [a, b]));
    const least = (some: readonly (readonly number[])[], turnOf: (sides: readonly number[]) => number) => some.reduce((best, sides) => (turnOf(sides) < turnOf(best) ? sides : best));
    if (pairs.length > 0) return least(pairs, ([a, b]) => turnBetween(a, b));
    return own.length > 0 ? least(own.map(side => [side]), ([side]) => turnPast(cell, side)) : own;
  });
  /** Whether it does go on by a side: where the cell there would as well. */
  const goesOn = (cell: number, side: number) => wished(cell).includes(side) && wished(beside(cell)[side]).includes(oppositeOf(side));
  /** The side by which a bridge that comes in by `from` ends. */
  const endFrom = (cell: number, from: number) => ALL_SIDES.filter(side => side !== from)
    .map(side => ({ side, worth: WANTED[beyond(cell, side)] - TURNING * turnBetween(from, side) }))
    .reduce((most, one) => (one.worth > most.worth ? one : most)).side;
  /** The two sides by which the bridge of a cell comes in and leaves. */
  const sidesOf = remembered((cell): readonly number[] => {
    const [a, b = a === undefined ? undefined : endFrom(cell, a)] = ALL_SIDES.filter(side => goesOn(cell, side));
    return a === undefined || b === undefined ? sidesAlone(ALL_SIDES.map(side => beyond(cell, side))) : [Math.min(a, b), Math.max(a, b)];
  });

  /** The cells of the bridge that come one after the other from one by a side of it, up to `most`. */
  const cellsFrom = (cell: number, side: number, most: number): readonly number[] => {
    const cells: number[] = [];
    for (let [at, by] = [cell, side]; cells.length < most && goesOn(at, by);) {
      const next = beside(at)[by];
      cells.push(next);
      [at, by] = [next, otherSide(next, oppositeOf(by))];
    }
    return cells;
  };
  const otherSide = (cell: number, side: number) => sidesOf(cell).find(other => other !== side)!;
  const near = (cell: number, most: number) => sidesOf(cell).flatMap(side => cellsFrom(cell, side, most));
  const rankIn = (cell: number) => rankOf(colIn(part, cell), rowIn(part, cell));
  let isFree = decided(cell => near(cell, HOLDS.clear).length === 2 * HOLDS.clear);
  const picks: ((cell: number) => boolean)[] = [];
  for (let round = 0; round < HOLDS.rounds; round++) {
    const isLeft = isFree;
    const isPicked = decided(cell => isLeft(cell) && near(cell, HOLDS.beside).every(other => !isLeft(other) || rankIn(other) <= rankIn(cell)));
    isFree = decided(cell => isLeft(cell) && !isPicked(cell) && !near(cell, HOLDS.every - 1).some(isPicked));
    picks.push(isPicked);
  }
  const isHold = (cell: number) => picks.some(isPicked => isPicked(cell));

  const wayFrom = (cell: number, side: number): BridgeWay => {
    let [at, by, cells] = [cell, side, 0];
    for (; goesOn(at, by); cells++) {
      if (cells > 0 && isHold(at)) return { side, cells, to: 'hold' };
      const next = beside(at)[by];
      [at, by] = [next, otherSide(next, oppositeOf(by))];
    }
    const past = beyond(at, by);
    return { side, cells, to: past === 'open' ? past : past === 'water' || past === 'bridge' ? 'water' : 'shore' };
  };
  return Array.from(terrain.keys()).filter(isBridge).map(cell => {
    const [a, b] = sidesOf(cell);
    return { cell, of: terrain[cell], isHold: isHold(cell), ways: [wayFrom(cell, a), wayFrom(cell, b)] };
  });
}

/** The two sides that a bridge of a single cell goes between, by what is past each of its sides. */
function sidesAlone(what: readonly Beyond[]): readonly number[] {
  const isWater = (side: number) => what[side] === 'water' || what[side] === 'bridge';
  const isOneBank = (a: number, b: number) => [[a, b], [b, a]].some(([from, to]) => {
    for (let side = from; side !== to; side = (side + 1) % SIDES.length) if (isWater(side)) return false;
    return !isWater(to);
  });
  const pairs = ALL_SIDES.flatMap(a => ALL_SIDES.filter(b => b > a).map(b => ({
    sides: [a, b], worth: WANTED[what[a]] + WANTED[what[b]] - TURNING * turnBetween(a, b) - (isOneBank(a, b) ? SAME_BANK : 0),
  })));
  return pairs.reduce((best, pair) => (pair.worth > best.worth ? pair : best)).sides;
}

/** Where the bridges and the jetties of a part of a map come to the shore: the cell there that is not theirs any more, and the side by which they come to it. */
export function shoresOf(part: MapPart, bridges: readonly BridgeCell[]): readonly { readonly cell: number; readonly side: number }[] {
  return bridges.flatMap(({ cell, ways }) => ways.filter(({ cells, to }) => cells === 0 && to === 'shore').map(({ side }) => ({ cell: besideIn(part, cell)[side], side: oppositeOf(side) }))).filter(({ cell }) => cell >= 0);
}
