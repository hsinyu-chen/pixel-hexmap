/** Makes maps: from a seed and a few settings, islands and continents with mountains, climates, rivers, towns and roads; or from what is known of a world, with all that is left open made up. */
export { CLIMATES, DEFAULT_BIOMES, type Biome, type BiomeRange, type Climate, type ClimateName } from './biomes.js';
export { closerBend } from './closer-bend.js';
export { closerCells, type CloserCells } from './closer-cells.js';
export type { CloserBend, CloserJob } from './closer-job.js';
export type { TownPainting } from './closer-painting.js';
export { closerTown, type CloserTownJob, type TownPlan, type TownThing } from './closer-town.js';
export { CLOSER_CELL, closerWorld, type CloserTown, type CloserWorld, type CloserWorldSettings, type CrossingLook, type TownLife, type TownPlace } from './closer-world.js';
export { LANDS, type Land } from './land.js';
export { randomMap, type RandomMap } from './random-map.js';
export type { RandomMapSettings } from './settings.js';
export { worldMap, type WorldMap, type WorldMapSettings } from './world-map.js';
export { frameFor } from './stages.js';
export { sentenceOf, type MapProblem, type ThingKind } from './world-problem.js';
export { BETWEENS, DIRECTIONS, WAYS, WORLD_PLACE_KINDS, type Between, type Direction, type Ways, type World, type WorldFrame, type WorldGround, type WorldLake, type WorldPlace, type WorldPlaceKind, type WorldRiver } from './world.js';
