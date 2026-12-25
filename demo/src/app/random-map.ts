import { BUILTIN_TILE_IDS, drawnCentre, standsEast, type BuiltinTileId } from 'pixel-hexmap';
import type { NewMap } from './map-state';

const COLS = 36;
const ROWS = 22;
const SEA_LEVEL = 0.36;

const lookOf = (kind: BuiltinTileId) => BUILTIN_TILE_IDS.indexOf(kind);

/** Even values from 0 to 1, the same for the same `seed`: mulberry32 by Tommy Ettinger, in the public domain. */
function randomFrom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A field of hills and hollows from 0 to 1, `size` cells across each. */
function field(random: () => number, size: number): (x: number, y: number) => number {
  const across = Math.ceil(COLS / size) + 2;
  const values = Array.from({ length: across * (Math.ceil(ROWS / size) + 2) }, random);
  const at = (i: number, j: number) => values[j * across + i];
  const smooth = (t: number) => t * t * (3 - 2 * t);
  return (x, y) => {
    const [i, j] = [Math.floor(x / size), Math.floor(y / size)];
    const [u, v] = [smooth(x / size - i), smooth(y / size - j)];
    return (at(i, j) * (1 - u) + at(i + 1, j) * u) * (1 - v) + (at(i, j + 1) * (1 - u) + at(i + 1, j + 1) * u) * v;
  };
}

/** The cells beside `cell`, in no order. */
export function besides(cell: number): number[] {
  const [col, row] = [cell % COLS, Math.floor(cell / COLS)];
  const shift = standsEast(row) ? 0 : -1;
  return [[col - 1, row], [col + 1, row], [col + shift, row - 1], [col + shift + 1, row - 1], [col + shift, row + 1], [col + shift + 1, row + 1]]
    .filter(([c, r]) => c >= 0 && r >= 0 && c < COLS && r < ROWS)
    .map(([c, r]) => r * COLS + c);
}

/** The shortest way from `from` to `to` that keeps to cells `cost` gives a number for, both ends in it; null without one. */
function wayBetween(from: number, to: number, cost: (cell: number) => number): number[] | null {
  const reached = new Map([[from, 0]]);
  const before = new Map<number, number>();
  const open = new Set([from]);
  while (open.size > 0) {
    const at = [...open].reduce((best, cell) => (reached.get(cell)! < reached.get(best)! ? cell : best));
    if (at === to) {
      const way = [at];
      for (let cell = before.get(at); cell !== undefined; cell = before.get(cell)) way.push(cell);
      return way.reverse();
    }
    open.delete(at);
    for (const next of besides(at)) {
      const far = reached.get(at)! + cost(next);
      if (far >= (reached.get(next) ?? Infinity)) continue;
      reached.set(next, far);
      before.set(next, at);
      open.add(next);
    }
  }
  return null;
}

/** An island of its own for each `seed`, with rivers down to the sea and roads between its towns. */
export function randomMap(seed: number): NewMap & { readonly cells: readonly number[] } {
  const random = randomFrom(seed);
  const [large, small, wet, warm] = [field(random, 8), field(random, 3), field(random, 6), field(random, 9)];
  const all = Array.from({ length: COLS * ROWS }, (_, cell) => cell);
  const heights = all.map(cell => {
    const { x, y } = drawnCentre(cell % COLS, Math.floor(cell / COLS));
    const off = Math.hypot((x / (COLS + 0.5) - 0.5) * 2, (y / (ROWS + 0.5) - 0.5) * 2);
    return large(x, y) * 0.55 + small(x, y) * 0.3 + 0.35 - off ** 2 * 0.62;
  });
  const isLand = (cell: number) => heights[cell] > SEA_LEVEL;
  const kinds = all.map((cell): BuiltinTileId => {
    const height = heights[cell];
    if (!isLand(cell)) return 'sea';
    const { x, y } = drawnCentre(cell % COLS, Math.floor(cell / COLS));
    if (height > 0.8) return 'mountain';
    if (height > 0.72) return 'hills';
    if (besides(cell).some(beside => !isLand(beside)) && height < 0.5) return 'beach';
    if (y < ROWS * 0.24 && warm(x, y) < 0.6) return 'snow';
    if (wet(x, y) < 0.3) return warm(x, y) > 0.5 ? 'desert' : 'grass';
    if (wet(x, y) > 0.6) return height < 0.5 ? 'swamp' : 'forest';
    return 'grass';
  });

  const springs = all.filter(cell => kinds[cell] === 'hills').sort((a, b) => heights[b] - heights[a]);
  for (const spring of springs.filter((_, i) => i % Math.ceil(springs.length / 2) === 0)) {
    const mouth = all.filter(cell => kinds[cell] === 'sea' && besides(cell).some(isLand))
      .reduce((best, cell) => (Math.hypot(cell % COLS - spring % COLS, (cell - spring) / COLS) < Math.hypot(best % COLS - spring % COLS, (best - spring) / COLS) ? cell : best));
    const way = wayBetween(spring, mouth, cell => (kinds[cell] === 'mountain' ? 9 : 1 + 6 * Math.max(0, heights[cell] - SEA_LEVEL)));
    for (const cell of way ?? []) {
      if (kinds[cell] === 'sea' || kinds[cell] === 'river') break;
      kinds[cell] = 'river';
    }
  }

  const towns: number[] = [];
  const sites = all.filter(cell => kinds[cell] === 'grass').map(cell => ({ cell, worth: besides(cell).filter(isLand).length + random() }));
  for (const { cell: site } of sites.sort((a, b) => b.worth - a.worth)) {
    if (towns.length === 3) break;
    if (towns.every(town => Math.hypot(town % COLS - site % COLS, (town - site) / COLS) > 8)) towns.push(site);
  }
  towns.slice(1).forEach((town, i) => {
    const way = wayBetween(towns[i], town, cell => ({ sea: Infinity, mountain: 14, river: 5, hills: 4, swamp: 4, forest: 2, road: 0.5 } as Partial<Record<BuiltinTileId, number>>)[kinds[cell]] ?? 1);
    for (const cell of way ?? []) if (kinds[cell] !== 'town') kinds[cell] = 'road';
  });
  for (const town of towns) {
    kinds[town] = 'structure';
    for (const beside of besides(town)) if (['grass', 'forest', 'beach', 'desert', 'swamp'].includes(kinds[beside])) kinds[beside] = random() < 0.7 ? 'town' : 'farmland';
  }
  return { cols: COLS, rows: ROWS, cells: kinds.map(lookOf), looks: BUILTIN_TILE_IDS, walked: towns.length > 0 ? towns : [Math.floor(COLS * ROWS / 2)] };
}
