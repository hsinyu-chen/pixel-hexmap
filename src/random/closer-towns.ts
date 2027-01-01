import { farFrom, type MapPoint } from '../hex-layout.js';
import type { TerrainKind } from '../styles.js';
import { type Grid } from './grid.js';

/** What a cell of a map is; null for one never seen, and for a look that is no kind of terrain. */
export type Kind = TerrainKind | null;
type Kinds = readonly Kind[];

/** A settlement of a map. */
export interface Settlement {
  readonly cells: readonly number[];
  /** Its middle cell, and where that is. */
  readonly heart: number;
  readonly middle: MapPoint;
  /** How far its houses go from there, and how far it goes with its walls. */
  readonly houses: number;
  readonly radius: number;
}

/** Land that is gathered around the middle of a settlement, and of any others that are too close to it to have land of their own between. */
export interface Gathering {
  readonly middle: MapPoint;
  /** How far they go with what is close around them, and from where on nothing of them is felt. */
  readonly inner: number;
  readonly outer: number;
  /** How large they are beside what the map has them as, up to 1. */
  readonly scale: number;
}

export interface Settlements {
  readonly all: readonly Settlement[];
  /** For each cell the place of the settlement in {@link all} that is built there; -1 for none. */
  readonly of: Int32Array;
  /** For each cell that of the settlement whose walls are around it, streets and water too; -1 for none. */
  readonly walledIn: Int32Array;
}

/** What a town can be at. */
export type Water = 'sea' | 'lake' | 'river';
export const WATER: Kinds = ['sea', 'lake'];
/** What stands as one building in land of another kind. */
export const ALONE: Kinds = ['structure', 'manor'];
export const RING: Kinds = ['wall', 'gate', 'fence'];
const BUILT: Kinds = ['town', 'city', 'villas', 'square', 'industry', 'ruins', 'graveyard', ...ALONE];
/** Those that are one settlement across a street or a river. */
const DENSE: Kinds = ['city', 'structure'];
const BETWEEN: Kinds = ['road', 'bridge', 'river'];
const NOT_OPEN: Kinds = [...BUILT, ...RING, ...BETWEEN, 'track'];
/** How far what is close around a settlement goes at most, how far on the land takes to be as the map has it, and how much room two have between them at least, in cells. */
const [CLOSE, ON, APART] = [1.5, 0.5, 1];

/** @param isRiver Whether a river goes through a cell, under a bridge too. */
export function settlementsOf(grid: Grid, kinds: Kinds, isRiver: (cell: number) => boolean): Settlements {
  const { neighbours, centres } = grid;
  // A track goes between two settlements, but not inside the walls of one.
  const inWalls = walledIn(grid, kinds, groupsIn(grid, kinds, cell => BETWEEN.includes(kinds[cell]) || kinds[cell] === 'track'), isRiver);
  const groups = groupsIn(grid, kinds, cell => BETWEEN.includes(kinds[cell]) || kinds[cell] === 'track' && inWalls[cell] >= 0);
  const of = new Int32Array(grid.count).fill(-1);
  groups.forEach((cells, id) => { for (const cell of cells) of[cell] = id; });

  const all = groups.map((cells): Settlement => {
    const ring = [...new Set(cells.flatMap(cell => neighbours[cell]))].filter(cell => RING.includes(kinds[cell]));
    const middle = meanOf([...cells, ...ring].map(cell => centres[cell]));
    const large = cells.filter(cell => kinds[cell] === 'structure');
    const heart = (large.length > 0 ? large : cells).reduce((best, cell) => (farFrom(centres[cell], middle) < farFrom(centres[best], middle) ? cell : best));
    const goes = (all: readonly number[]) => all.reduce((most, cell) => Math.max(most, farFrom(centres[cell], centres[heart])), 0) + 0.5;
    return { cells, heart, middle: centres[heart], houses: goes(cells), radius: goes([...cells, ...ring]) };
  });
  return { all, of, walledIn: walledIn(grid, kinds, groups, isRiver) };
}

/** The cells of each settlement, those of a city on both sides of what `isBetween` together. */
function groupsIn({ neighbours, count }: Grid, kinds: Kinds, isBetween: (cell: number) => boolean): readonly (readonly number[])[] {
  const known = new Uint8Array(count);
  /** At the edge of a settlement; what is across it stands by itself. */
  const isAtEdge = (cell: number) => neighbours[cell].filter(beside => !NOT_OPEN.includes(kinds[beside])).length > 1;
  return kinds.flatMap((kind, start) => {
    if (!BUILT.includes(kind) || known[start]) return [];
    const group: number[] = [];
    const add = (cell: number) => {
      if (known[cell]) return;
      known[cell] = 1;
      group.push(cell);
    };
    add(start);
    for (const cell of group) {
      for (const beside of neighbours[cell]) {
        if (BUILT.includes(kinds[beside])) add(beside);
        else if (DENSE.includes(kinds[cell]) && isBetween(beside) && !isAtEdge(beside)) neighbours[beside].filter(past => DENSE.includes(kinds[past])).forEach(add);
      }
    }
    return [group];
  });
}

/** The land around `settlements` that is gathered with them. `said` has the scale of some by their places among them, and the first of these that is in a gathering is the one of all of it; `usual` is that of any other. */
export function gatheringsOf(settlements: readonly Settlement[], usual: number, said: ReadonlyMap<number, number>): Gathering[] {
  let groups = settlements.map(({ middle, radius }, town) => ({ middle, radius, towns: [town] })).sort((a, b) => b.radius - a.radius);
  for (let count = Infinity; groups.length < count;) {
    count = groups.length;
    const apart: { middle: MapPoint; radius: number; towns: number[] }[] = [];
    for (const { middle, radius, towns } of groups) {
      const larger = apart.find(other => farFrom(middle, other.middle) < radius + other.radius + APART);
      if (larger) {
        larger.radius = Math.max(larger.radius, farFrom(middle, larger.middle) + radius);
        larger.towns.push(...towns);
      } else apart.push({ middle, radius, towns: [...towns] });
    }
    groups = apart.sort((a, b) => b.radius - a.radius);
  }
  return groups.map(({ middle, radius, towns }, i) => {
    // Halfway between two that are close, by how large they are.
    const room = groups.reduce((least, other, k) => (k === i ? least : Math.min(least, farFrom(middle, other.middle) * radius / (radius + other.radius))), Infinity);
    const inner = radius + Math.min(CLOSE, radius);
    const outer = Math.min(inner + Math.min(CLOSE, radius) + ON, room);
    const sized = [...said.keys()].find(town => towns.includes(town));
    return { middle, inner: Math.min(inner, (radius + outer) / 2), outer, scale: sized === undefined ? usual : said.get(sized)! };
  });
}

function walledIn({ count, neighbours }: Grid, kinds: Kinds, groups: readonly (readonly number[])[], isRiver: (cell: number) => boolean): Int32Array {
  const walled = new Int32Array(count).fill(-1);
  const isByRing = (cell: number) => neighbours[cell].some(beside => RING.includes(kinds[beside]));
  /** All that is around `cells` up to the walls; nothing if that is so much more than is built that it is the country, for a wall that is not all around. */
  const insideOf = (cells: readonly number[], isEnd: (cell: number) => boolean): readonly number[] => {
    const inside = new Set(cells);
    const most = cells.length * 4 + 6;
    for (const cell of inside) if (inside.size <= most && !isEnd(cell)) for (const beside of neighbours[cell]) if (!RING.includes(kinds[beside])) inside.add(beside);
    return inside.size <= most ? [...inside] : [];
  };
  groups.forEach((cells, id) => {
    if (!cells.some(isByRing)) return;
    // Where a river goes out there is no wall to stop at, and it can be in the place of some of the wall.
    const inside = insideOf(cells, cell => kinds[cell] === 'river' && isByRing(cell));
    for (const cell of inside.length > 0 ? inside : insideOf(cells, isRiver)) walled[cell] = id;
  });
  return walled;
}

function meanOf(points: readonly MapPoint[]): MapPoint {
  return { x: points.reduce((sum, { x }) => sum + x, 0) / points.length, y: points.reduce((sum, { y }) => sum + y, 0) / points.length };
}
