import { INFERNAL_TILES } from './infernal-tiles.js';
import { grouped, standing, type Places } from './place-parts.js';

export const HORNED_HUT = standing(INFERNAL_TILES.town, 'horned hut');

export const INFERNAL_TOWNS = {
  village: grouped([HORNED_HUT, 9, 0], [HORNED_HUT, 0, 7], [HORNED_HUT, 18, 7]),
  castle: standing(INFERNAL_TILES.structure, 'demon castle'),
} satisfies Places;
