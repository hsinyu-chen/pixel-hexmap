/** Makes maps: from a seed and a few settings, islands and continents with mountains, climates, rivers, towns and roads; or from what is known of a world, with all that is left open made up. */
export { CLIMATES, DEFAULT_BIOMES, type Biome, type BiomeRange, type Climate, type ClimateName } from './biomes.js';
export { CLOSER_CELL, closerMap, type CloserMap, type CloserMapSettings, type CloserTown } from './closer-map.js';
export { LANDS, type Land } from './land.js';
export { randomMap, type RandomMap } from './random-map.js';
export type { RandomMapSettings } from './settings.js';
export { worldMap, type WorldMap, type WorldMapSettings } from './world-map.js';
export { DIRECTIONS, WAYS, WORLD_PLACE_KINDS, type Direction, type Ways, type World, type WorldGround, type WorldLake, type WorldPlace, type WorldPlaceKind, type WorldRiver } from './world.js';
