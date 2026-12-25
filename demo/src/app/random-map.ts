import { CLIMATES, DEFAULT_BIOMES, randomMap, type Climate, type ClimateName, type Land } from 'pixel-hexmap/random';
import type { NewMap } from './map-state';

const SIZE = { cols: 36, rows: 22 } as const;

/** What a random map is made with. */
export interface RandomSettings extends Climate {
  readonly land: Land;
  /** The one of the package that the numbers are those of; `own` for any others. */
  readonly climate: ClimateName | 'own';
  readonly towns: number;
  readonly seed: string;
}

export const FIRST_RANDOM: RandomSettings = { land: 'island', climate: 'temperate', ...CLIMATES.temperate, towns: 3, seed: 'k7f3' };

/** Without those that look alike. */
const SEED_LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789';

export function freshSeed(): string {
  return Array.from({ length: 4 }, () => SEED_LETTERS[Math.floor(Math.random() * SEED_LETTERS.length)]).join('');
}

/** The random map of `settings`, walked from its first town, or from a cell of land where it has none. */
export function randomMapOf({ land, temperature, moisture, mountains, towns: most, seed }: RandomSettings): NewMap {
  const { map, towns } = randomMap({ ...SIZE, land, temperature, moisture, mountains, towns: most, seed });
  const dry = map.cells.flatMap((look, cell) => (look < DEFAULT_BIOMES.length ? [cell] : []));
  return { ...map, walked: [towns[0] ?? dry[Math.floor(dry.length / 2)]] };
}

/** The code that makes the map of {@link randomMapOf}. */
export function codeOf({ land, climate, temperature, moisture, mountains, towns, seed }: RandomSettings): string {
  const isOwn = climate === 'own';
  return [
    `import { ${isOwn ? '' : 'CLIMATES, '}randomMap }`,
    "  from 'pixel-hexmap/random';",
    '',
    'const { map } = randomMap({',
    `  cols: ${SIZE.cols}, rows: ${SIZE.rows},`,
    `  land: '${land}',`,
    ...(isOwn ? Object.entries({ temperature, moisture, mountains }).map(([key, value]) => `  ${key}: ${value},`) : [`  ...CLIMATES.${climate},`]),
    `  towns: ${towns},`,
    `  seed: '${seed.replace(/[\\']/g, '\\$&')}',`,
    '});',
  ].join('\n');
}
