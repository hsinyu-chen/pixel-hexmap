import { grouped, piece, standing, type Places } from './place-parts.js';
import { WASTELAND_TILES } from './wasteland-tiles.js';

export const TIN_SHACK = standing(WASTELAND_TILES.town, 'tin shack');

export const WASTELAND_TOWNS = {
  village: grouped([piece('burning_drum'), 23, 1], [TIN_SHACK, 7, 0], [TIN_SHACK, 0, 10], [TIN_SHACK, 16, 12]),
  castle: standing(WASTELAND_TILES.structure, 'bunker'),
} satisfies Places;
