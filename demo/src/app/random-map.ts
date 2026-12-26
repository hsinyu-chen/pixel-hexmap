import { InjectionToken } from '@angular/core';
import { CLIMATES, DEFAULT_BIOMES, randomMap, type Climate, type ClimateName, type Land } from 'pixel-hexmap/random';
import type { NewMap } from './map-state';

/** The size of the maps that are made here. */
export const MAP_SIZE = { cols: 36, rows: 22 } as const;

/** What a random map is made with. */
export interface RandomSettings extends Climate {
  readonly land: Land;
  /** The one of the package that the numbers are those of; `own` for any others. */
  readonly climate: ClimateName | 'own';
  readonly towns: number;
  readonly seed: string;
}

/** What the page opens with, beside a seed that is another one each time. */
export const FIRST_RANDOM: Omit<RandomSettings, 'seed'> = { land: 'continent', climate: 'temperate', ...CLIMATES.temperate, towns: 3 };

/** Without those that look alike. */
const SEED_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

export function freshSeed(): string {
  return Array.from({ length: 4 }, () => SEED_LETTERS[Math.floor(Math.random() * SEED_LETTERS.length)]).join('');
}

/** Gives the seed of every map that nobody typed one for. */
export const FRESH_SEED = new InjectionToken<() => string>('FRESH_SEED', { factory: () => freshSeed });

/** The random map of `settings`, walked from its first town, or from a cell of land where it has none. */
export function randomMapOf({ land, temperature, moisture, mountains, towns: most, seed }: RandomSettings): Omit<NewMap, 'style'> {
  const { map: { cols, rows, cells, looks }, towns } = randomMap({ ...MAP_SIZE, land, temperature, moisture, mountains, towns: most, seed });
  const dry = cells.flatMap((look, cell) => (look < DEFAULT_BIOMES.length ? [cell] : []));
  return { cols, rows, cells, looks, walked: [towns[0] ?? dry[Math.floor(dry.length / 2)]] };
}

/** The code that makes the map of {@link randomMapOf}. */
export function codeOf({ land, climate, temperature, moisture, mountains, towns, seed }: RandomSettings): string {
  const isOwn = climate === 'own';
  return [
    `import { ${isOwn ? '' : 'CLIMATES, '}randomMap }`,
    "  from 'pixel-hexmap/random';",
    '',
    'const { map } = randomMap({',
    `  cols: ${MAP_SIZE.cols}, rows: ${MAP_SIZE.rows},`,
    `  land: '${land}',`,
    ...(isOwn ? Object.entries({ temperature, moisture, mountains }).map(([key, value]) => `  ${key}: ${value},`) : [`  ...CLIMATES.${climate},`]),
    `  towns: ${towns},`,
    `  seed: '${seed.replace(/[\\']/g, '\\$&')}',`,
    '});',
  ].join('\n');
}
