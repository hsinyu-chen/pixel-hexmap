import { grouped, standing, type Places } from './place-parts.js';
import { pixelPicture } from './tile-parts.js';
import { LAMPLIGHT, WESTERN_TILES } from './western-tiles.js';

const CABIN = pixelPicture({ o: '#2e1d13', h: '#c39a6c', l: '#a3774c', d: '#66452a', m: '#8a623c', b: '#7a5a3c', w: '#efe6d2', v: '#cdbfa4', g: '#7fb0bc', k: '#5a3520' }, [
  '...ooooooooo...',
  '..ohhhhhhhhho..',
  '..olldllmmdmo..',
  '.oldlllldmmmmo.',
  '.odddddddddddo.',
  'olldlllldmmmmdo',
  'ooooooooooooooo',
  '.obbbbbbbbbbbo.',
  '.owwwoooowwvvo.',
  '.owogokkogovvo.',
  '.owogokkogovvo.',
  '.oooookkoooooo.',
], { g: LAMPLIGHT });

export const WESTERN_TOWNS = {
  village: grouped([standing(WESTERN_TILES.farmland, 'wind pump'), 18, 0], [CABIN, 5, 5], [CABIN, 0, 14], [CABIN, 16, 15]),
  castle: standing(WESTERN_TILES.structure, 'fort'),
} satisfies Places;
