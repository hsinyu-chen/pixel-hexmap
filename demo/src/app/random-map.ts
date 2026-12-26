import { InjectionToken } from '@angular/core';
import { CLIMATES, DEFAULT_BIOMES, LANDS, randomMap, type Climate, type ClimateName, type Land } from 'pixel-hexmap/random';
import type { NewMap } from './map-state';

/** The sizes of random maps, by what they are called, each with the most towns there can be. */
export const MAP_SIZES = {
  '36 × 22': { cols: 36, rows: 22, mostTowns: 10 },
  '100 × 70': { cols: 100, rows: 70, mostTowns: 30 },
  '180 × 120': { cols: 180, rows: 120, mostTowns: 60 },
  '300 × 300': { cols: 300, rows: 300, mostTowns: 100 },
  '1000 × 1000': { cols: 1000, rows: 1000, mostTowns: 300 },
} as const;
export type MapSize = keyof typeof MAP_SIZES;
export const MAP_SIZE_NAMES = Object.keys(MAP_SIZES) as readonly MapSize[];
/** How many cells a map has at most for a link to carry each of them where it could do with the settings of a random map, which another version of the package may make another map of. */
export const MOST_CARRIED = 1000;
/** How many cells a random map has at most for the page to wait for it: about half a second. */
const MOST_AT_ONCE = 100_000;
/** The size of the maps that a model describes. */
export const MAP_SIZE = { cols: 36, rows: 22 } as const;

/** What a random map is made with. */
export interface RandomSettings extends Climate {
  readonly size: MapSize;
  readonly land: Land;
  /** The one of the package that the numbers are those of; `own` for any others. */
  readonly climate: ClimateName | 'own';
  readonly towns: number;
  readonly seed: string;
}

/** What the page opens with, beside a seed that is another one each time. */
export const FIRST_RANDOM: Omit<RandomSettings, 'seed'> = { size: '36 × 22', land: 'continent', climate: 'temperate', ...CLIMATES.temperate, towns: 3 };

export const CLIMATE_NAMES = Object.keys(CLIMATES) as readonly ClimateName[];
const AMOUNTS = ['temperature', 'moisture', 'mountains'] as const;
export const LONGEST_SEED = 24;

/** Without those that look alike. */
const SEED_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

export function freshSeed(): string {
  return Array.from({ length: 4 }, () => SEED_LETTERS[Math.floor(Math.random() * SEED_LETTERS.length)]).join('');
}

/** Gives the seed of every map that nobody typed one for. */
export const FRESH_SEED = new InjectionToken<() => string>('FRESH_SEED', { factory: () => freshSeed });

/** `settings` for another size, with as many towns for its room as before. */
export function resized({ size, towns }: RandomSettings, to: MapSize): Partial<RandomSettings> {
  return { size: to, towns: Math.round(towns * MAP_SIZES[to].mostTowns / MAP_SIZES[size].mostTowns) };
}

/** The settings `raw` is, which anybody can have written; null where a map cannot be made with them. */
export function readRandom(raw: unknown): RandomSettings | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { size, land, climate, temperature, moisture, mountains, towns, seed } = raw as Readonly<Record<string, unknown>>;
  const [known, ground] = [MAP_SIZE_NAMES.find(name => name === size), LANDS.find(name => name === land)];
  if (!known || !ground || typeof seed !== 'string' || seed.length > LONGEST_SEED || !isAmount(towns, MAP_SIZES[known].mostTowns) || !Number.isInteger(towns)) return null;
  if (!isAmount(temperature, 1) || !isAmount(moisture, 1) || !isAmount(mountains, 1)) return null;
  const numbers = { temperature, moisture, mountains };
  const named = CLIMATE_NAMES.find(name => name === climate && AMOUNTS.every(key => CLIMATES[name][key] === numbers[key]));
  return { size: known, land: ground, climate: named ?? 'own', ...numbers, towns, seed };
}

function isAmount(value: unknown, most: number): value is number {
  return typeof value === 'number' && value >= 0 && value <= most;
}

/** The random map of `settings`, walked from its first town, or from a cell of land where it has none. */
export function randomMapOf({ size, land, temperature, moisture, mountains, towns: most, seed }: RandomSettings): Omit<NewMap, 'style'> {
  const { cols, rows } = MAP_SIZES[size];
  const { map: { cells, looks }, towns } = randomMap({ cols, rows, land, temperature, moisture, mountains, towns: most, seed });
  const dry = cells.flatMap((look, cell) => (look < DEFAULT_BIOMES.length ? [cell] : []));
  return { cols, rows, cells, looks, walked: [towns[0] ?? dry[Math.floor(dry.length / 2)]] };
}

const made = new WeakMap<RandomSettings, ReturnType<typeof randomMapOf>>();

/** {@link randomMapOf}, made once for the same object: a large one takes most of a second. */
export function madeOf(settings: RandomSettings): ReturnType<typeof randomMapOf> {
  const map = made.get(settings) ?? randomMapOf(settings);
  made.set(settings, map);
  return map;
}

/** Has {@link madeOf} ready for `settings` without holding up the page, and then calls `onMade`. Gives what stops that; null where the page can as well make the map at once. */
export function makeAside(settings: RandomSettings, onMade: () => void): (() => void) | null {
  const { cols, rows } = MAP_SIZES[settings.size];
  if (cols * rows <= MOST_AT_ONCE || typeof Worker === 'undefined') return null;
  const worker = new Worker(new URL('./random-map.worker', import.meta.url), { type: 'module' });
  const end = () => {
    worker.terminate();
    onMade();
  };
  worker.onmessage = ({ data }: MessageEvent<ReturnType<typeof randomMapOf>>) => {
    made.set(settings, data);
    end();
  };
  worker.onerror = end;
  worker.postMessage(settings);
  return () => worker.terminate();
}

/** Waits until {@link madeOf} has the map of `settings` at once, or as good as. */
export function whenMade(settings: RandomSettings): Promise<void> {
  return new Promise(resolve => {
    if (!makeAside(settings, resolve)) resolve();
  });
}

/** The code that makes the map of {@link randomMapOf}. */
export function codeOf({ size, land, climate, temperature, moisture, mountains, towns, seed }: RandomSettings): string {
  const { cols, rows } = MAP_SIZES[size];
  const isOwn = climate === 'own';
  return [
    `import { ${isOwn ? '' : 'CLIMATES, '}randomMap }`,
    "  from 'pixel-hexmap/random';",
    '',
    'const { map } = randomMap({',
    `  cols: ${cols}, rows: ${rows},`,
    `  land: '${land}',`,
    ...(isOwn ? Object.entries({ temperature, moisture, mountains }).map(([key, value]) => `  ${key}: ${value},`) : [`  ...CLIMATES.${climate},`]),
    `  towns: ${towns},`,
    `  seed: '${seed.replace(/[\\']/g, '\\$&')}',`,
    '});',
  ].join('\n');
}
