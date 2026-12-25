import type { TerrainLook } from '../hex-map.js';

/** From one value to another, both in it, each from 0 to 1. */
export type BiomeRange = readonly [from: number, to: number];

/** A kind of land and where it lies. What is left out does not matter. */
export interface Biome {
  readonly look: TerrainLook;
  /** From the coldest, 0, to the hottest. */
  readonly temperature?: BiomeRange;
  /** From the driest, 0, to the wettest. */
  readonly moisture?: BiomeRange;
  /** From the lowest land, 0, to the highest. */
  readonly height?: BiomeRange;
  /** It lies only by the sea. */
  readonly coast?: true;
}

/** What {@link Biome} has ranges of. */
export const BIOME_RANGES = ['temperature', 'moisture', 'height'] as const;

/** The biomes of a map that names none. */
export const DEFAULT_BIOMES: readonly Biome[] = [
  { look: 'mountain', height: [0.88, 1] },
  { look: 'snow', temperature: [0, 0.2] },
  { look: 'beach', coast: true, height: [0, 0.3] },
  { look: 'desert', temperature: [0.55, 1], moisture: [0, 0.35] },
  { look: 'barren', moisture: [0, 0.15] },
  { look: 'hills', height: [0.72, 1] },
  { look: 'swamp', temperature: [0.3, 1], moisture: [0.8, 1], height: [0, 0.45] },
  { look: 'forest', moisture: [0.55, 1] },
  { look: 'grass' },
];

/** How cold, wet and high the land of a map is on the whole, each from 0 to 1. */
export interface Climate {
  readonly temperature: number;
  readonly moisture: number;
  readonly mountains: number;
}

/**
 * Climates by name, to take instead of numbers: `randomMap({ ...CLIMATES.arctic })`. In the three warm ones, `desert`, `tropical` and `swampy`,
 * all land has the temperature 1: of biomes of one's own, those whose range of it ends below 1 do not come up there.
 */
export const CLIMATES = {
  temperate: { temperature: 0.55, moisture: 0.65, mountains: 0.4 },
  arctic: { temperature: 0.06, moisture: 0.5, mountains: 0.5 },
  desert: { temperature: 1, moisture: 0.12, mountains: 0.4 },
  tropical: { temperature: 1, moisture: 0.8, mountains: 0.5 },
  swampy: { temperature: 1, moisture: 0.95, mountains: 0.12 },
  alpine: { temperature: 0.35, moisture: 0.5, mountains: 0.85 },
} as const satisfies Readonly<Record<string, Climate>>;
export type ClimateName = keyof typeof CLIMATES;

/** What the land of a cell is like, each from 0 to 1. */
export interface Ground {
  readonly temperature: number;
  readonly moisture: number;
  readonly height: number;
  readonly isCoast: boolean;
}

/** The index of the first of `biomes` that `ground` suits; the last one suits all. */
export function biomeAt(biomes: readonly Biome[], ground: Ground): number {
  return biomes.findIndex(biome => (!biome.coast || ground.isCoast) && BIOME_RANGES.every(key => {
    const range = biome[key];
    return !range || (ground[key] >= range[0] && ground[key] <= range[1]);
  }));
}
