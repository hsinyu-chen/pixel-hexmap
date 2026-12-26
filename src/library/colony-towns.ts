import { COLONY_TILES } from './colony-tiles.js';
import { grouped, standing, type Places } from './place-parts.js';

export const SEALED_BASE = standing(COLONY_TILES.structure, 'sealed base');
export const LIVING_MODULES = standing(COLONY_TILES.town, 'living modules');

export const COLONY_TOWNS = {
  village: grouped([standing(COLONY_TILES.town, 'solar field'), 8, 0], [LIVING_MODULES, -1, 8], [LIVING_MODULES, 12, 14]),
  castle: SEALED_BASE,
} satisfies Places;
