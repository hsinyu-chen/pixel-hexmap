import { assertWhole } from '../tile-values.js';
import { BIOME_RANGES, DEFAULT_BIOMES, type Biome, type Climate } from './biomes.js';
import { LANDS, type Land } from './land.js';

/** What to make a map from; all of it can be left out. The same settings give the same map every time, in every browser, with the same version of the package. */
export interface RandomMapSettings {
  /** How many cells the map has from west to east; 40 without it. */
  readonly cols?: number;
  /** How many cells the map has from north to south; 25 without it. */
  readonly rows?: number;
  /** Any text or number, each with a map of its own; `5` and `'5'` are the same. 0 without it. */
  readonly seed?: string | number;
  /** One of `LANDS`; an island without it. */
  readonly land?: Land;
  /** From 0, all cold, to 1; 0.5 without it. Half of the land is colder than this. */
  readonly temperature?: number;
  /** From 0, all dry, to 1; 0.5 without it. Half of the land is drier than this. */
  readonly moisture?: number;
  /** From 0, all low, to 1; 0.5 without it. Half of the land is lower than this. */
  readonly mountains?: number;
  /** The most towns there are; fewer where they do not fit. More on a larger map without it, at least 1. */
  readonly towns?: number;
  /** The most rivers there are; fewer where they do not fit. More on a larger map without it, at least 1. */
  readonly rivers?: number;
  /** The kinds of land; each cell is the first that suits it. The last one is for all that is left and has nothing but a look. `DEFAULT_BIOMES` without it. */
  readonly biomes?: readonly Biome[];
}

/** The shorter side of a map is this many cells for each town and each river it has. */
const CELLS_PER = { town: 8, river: 10 } as const;

/** `settings` with what they leave out; throws where they make no sense, saying what is wrong. */
export function completed({ cols = 40, rows = 25, seed = 0, land = 'island', temperature = 0.5, moisture = 0.5, mountains = 0.5, towns, rivers, biomes = DEFAULT_BIOMES }: RandomMapSettings): Required<RandomMapSettings> {
  assertWhole({ cols, rows }, 1);
  const span = Math.min(cols, rows);
  const settings = {
    cols, rows, seed, land, temperature, moisture, mountains, biomes,
    towns: towns ?? Math.max(1, Math.round(span / CELLS_PER.town)),
    rivers: rivers ?? Math.max(1, Math.round(span / CELLS_PER.river)),
  };
  assertWhole({ towns: settings.towns, rivers: settings.rivers }, 0);
  assertSeed(seed);
  if (!LANDS.includes(land)) throw new Error(`\`land\` is "${String(land)}"; it takes one of ${LANDS.join(', ')}.`);
  assertClimate({ temperature, moisture, mountains });
  assertBiomes(biomes);
  return settings;
}

export function assertSeed(seed: string | number): void {
  if (typeof seed !== 'string' && !Number.isFinite(seed)) throw new Error(`\`seed\` is ${String(seed)}; it takes text or a number.`);
}

/** Throws where one of `climate` is no share; `path` stands before its name in the message. */
export function assertClimate({ temperature, moisture, mountains }: Climate, path = ''): void {
  for (const [name, value] of Object.entries({ temperature, moisture, mountains })) {
    if (!isShare(value)) throw new Error(`\`${path}${name}\` is ${String(value)}; it takes a number from 0 to 1.`);
  }
}

export function assertBiomes(biomes: readonly Biome[]): void {
  if (biomes.length === 0) throw new Error('`biomes` is empty; it takes at least one, for all land.');
  biomes.forEach((biome, i) => {
    for (const key of BIOME_RANGES) {
      const range = biome[key];
      if (range !== undefined && !(Array.isArray(range) && range.length === 2 && range.every(isShare) && range[0] <= range[1])) {
        throw new Error(`\`biomes[${i}].${key}\` is ${JSON.stringify(range)}; it takes two numbers from 0 to 1, the lower one first.`);
      }
    }
  });
  const last = biomes[biomes.length - 1];
  const limits = [...BIOME_RANGES, 'coast' as const].filter(key => last[key] !== undefined);
  if (limits.length > 0) throw new Error(`The last of the \`biomes\` has \`${limits.join('` and `')}\`; it takes only a \`look\`, for the land that none of the others suits.`);
}

function isShare(value: unknown): boolean {
  return typeof value === 'number' && value >= 0 && value <= 1;
}
