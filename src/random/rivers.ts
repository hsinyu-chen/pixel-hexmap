import { cellsWhere, isAtOpen, offEdge, type Grid } from './grid.js';
import { Queue, reach, type Reach } from './reach.js';

/** The water on the land. */
export interface Waters {
  /** By cell, whether it is a lake. */
  readonly isLake: Uint8Array;
  /** Each from its spring to its mouth, the lakes on its way in it. */
  readonly rivers: readonly (readonly number[])[];
}

/** The most of the land that is under lakes, and how deep a hollow is at least to be one. */
const MOST_LAKES = 0.04;
const LEAST_DEPTH = 0.06;
/** How much of its length counts for a river that joins another, when the longest are chosen. */
const JOINING = 0.7;

/**
 * How the water runs off land whose height is `heights`. It rises from the sea, and from the land at the edge of the map, always over the
 * lowest land beside it: each cell flows to the one it was reached from, and what lies under the way out is a hollow.
 */
export function flowOf(grid: Grid, isLand: Uint8Array, heights: Float64Array): Reach {
  const outlets = cellsWhere(grid, cell => !isLand[cell] || offEdge(grid, cell) === 0);
  return reach(grid, outlets, (_, next) => heights[next], cell => (isLand[cell] ? heights[cell] : -Infinity));
}

/**
 * The water of a map: the cells `lakes` and what sea the land shuts in, the rivers `laid`, and at most `many` more along `flow`. Each of those
 * laid goes from its spring to the cell of the water it flows into, or to the edge of the map. None of the others comes through a cell that `isShut`, but in a river laid.
 */
export function watersOf(grid: Grid, isLand: Uint8Array, lakes: readonly number[], flow: Reach, laid: Waters['rivers'], many: number, isShut: (cell: number) => boolean = () => false): Waters {
  const isLake = pondsOf(grid, isLand);
  for (const cell of lakes) isLake[cell] = 1;
  return { isLake, rivers: riversOf(grid, isLand, isLake, flow, laid, many, isShut) };
}

/** By cell, whether it is sea shut in by land. */
function pondsOf(grid: Grid, isLand: Uint8Array): Uint8Array {
  const open = reach(grid, cellsWhere(grid, cell => !isLand[cell] && isAtOpen(grid, cell)), (far, next) => (isLand[next] ? Infinity : far));
  return open.far.reduce((isPond, far, cell) => {
    if (!isLand[cell] && far > 0) isPond[cell] = 1;
    return isPond;
  }, new Uint8Array(grid.count));
}

/** The deepest cells of the hollows of `heights`, off the sea and not alone. */
export function hollowsOf({ count, neighbours }: Grid, isLand: Uint8Array, heights: Float64Array, { order, before }: Reach): number[] {
  const levels = new Float64Array(count).fill(-Infinity);
  const land = order.filter(cell => isLand[cell]);
  for (const cell of land) levels[cell] = Math.max(heights[cell], before[cell] < 0 ? -Infinity : levels[before[cell]]);
  const depthOf = (cell: number) => levels[cell] - heights[cell];
  const depths = land.map(depthOf).sort((a, b) => b - a);
  const least = Math.max(LEAST_DEPTH, depths[Math.floor(land.length * MOST_LAKES)] ?? 0);
  const isDeep = (cell: number) => isLand[cell] && depthOf(cell) > least && neighbours[cell].every(beside => isLand[beside]);
  return land.filter(cell => isDeep(cell) && neighbours[cell].filter(isDeep).length > 1);
}

/** The rivers `laid` and at most `many` more along the flow, the longest first; one that comes beside another goes into it. */
function riversOf({ count, span, neighbours }: Grid, isLand: Uint8Array, isLake: Uint8Array, { order, before }: Reach, laid: Waters['rivers'], many: number, isShut: (cell: number) => boolean): number[][] {
  const land = order.filter(cell => isLand[cell]);
  const place = new Int32Array(count);
  order.forEach((cell, i) => {
    place[cell] = i;
  });
  const isRiver = new Uint8Array(count);
  const isBeside = new Uint8Array(count);
  const next = before.slice();
  const rivers: number[][] = [];
  const add = (river: number[]) => {
    for (const cell of river) {
      isRiver[cell] = 1;
      for (const beside of neighbours[cell]) isBeside[beside] = 1;
    }
    rivers.push(river);
  };
  for (const river of laid) {
    river.forEach((cell, i) => {
      if (!isRiver[cell]) next[cell] = river[i + 1] ?? -1;
    });
    add(river.filter(cell => isLand[cell]));
  }
  /** The cell of another river that one in this cell goes on in, the nearest to the mouth; -1 for none. */
  const joinedBy = (cell: number) => neighbours[cell].reduce((best, beside) => (isRiver[beside] && (best < 0 || place[beside] < place[best]) ? beside : best), -1);
  const leastLength = Math.max(3, Math.round(span / 8));

  /** How far it is from `spring` to the sea or to the first river it comes beside, lakes not counted; what counts of that is less where it joins one. */
  const lengthFrom = (spring: number) => {
    let length = 0;
    for (let cell = spring; cell >= 0 && isLand[cell]; cell = next[cell]) {
      if (!isLake[cell]) length++;
      if (isBeside[cell]) return { length, worth: length * JOINING };
    }
    return { length, worth: length };
  };
  // By their places in `order`, the longest first: of two alike the one nearer to the sea.
  const springs = new Queue();
  const lengths = new Int32Array(count);
  /** By cell, whether what flows from it comes to its mouth or to a river laid without one that `isShut`. */
  const isFree = new Uint8Array(count);
  for (const cell of land) {
    lengths[cell] = (isLake[cell] ? 0 : 1) + (next[cell] < 0 ? 0 : lengths[next[cell]]);
    if (!isShut(cell) && (next[cell] < 0 || isBeside[cell] || !isLand[next[cell]] || isFree[next[cell]])) isFree[cell] = 1;
    if (isFree[cell] && !isLake[cell] && lengths[cell] >= leastLength) springs.add(place[cell], -lengths[cell]);
  }
  const longestSpring = (): number => {
    for (let first = springs.first(); first !== null; first = springs.first()) {
      springs.next();
      const spring = order[first.cell];
      if (isRiver[spring]) continue;
      const { length, worth } = lengthFrom(spring);
      if (worth === -first.value) return spring;
      // A river that came since made it shorter, and never makes one longer.
      if (length >= leastLength) springs.add(first.cell, -worth);
    }
    return -1;
  };

  while (rivers.length < laid.length + many) {
    const spring = longestSpring();
    if (spring < 0) break;
    const river: number[] = [];
    for (let cell = spring; cell >= 0 && isLand[cell]; cell = next[cell]) {
      const other = isRiver[cell] ? -1 : joinedBy(cell);
      if (other >= 0) next[cell] = other;
      river.push(cell);
    }
    add(river);
  }
  return rivers;
}
