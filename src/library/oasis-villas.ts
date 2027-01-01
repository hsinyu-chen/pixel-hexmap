import { pool } from './manor-parts.js';
import { LAMPLIGHT } from './oasis-tiles.js';
import { drawn, pixelPicture } from './tile-parts.js';
import { BUSH_ROWS, CYPRESS_ROWS, FLOWERBED_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';

const CLAY_WALL: Frame = {
  top: '#f6dfae', face: '#b98a50', side: '#d9b377', pillar: '#3aa4b4', ground: '#93b95a', dark: '#86ac50', light: '#a4c86c', way: '#f0dcb0',
  lane: ['#c9a66c', '#e2c48a', '#d4b47a'], marks: [7, '#efd8a6'],
};

/** Letters of the houses: `l`, `m` and `d` clay from light to dark, `k` what opens in it, `b`, `c` and `y` tiles and gold. */
const CLAY = { o: '#4a2f1c', l: '#fbe8c0', m: '#e2c08a', d: '#b48a58', k: '#5a3a26', b: '#4fb0c0', c: '#a2e4e8', y: '#ffd76a' };
const LIT = { k: LAMPLIGHT };
const DOMED_VILLA = pixelPicture(CLAY, [
  '.....oyo........',
  '....ocbbo.......',
  '...ocbbbbo......',
  '...oooooooooooo.',
  'oooollllllllmmdo',
  'olllllllllmmmmdo',
  'oooooooooooooooo',
  'olkllkllkkmkmkdo',
  'olkllkllkkmkmkdo',
  'oooooooookkooooo',
], LIT);
const COURT_HOUSE = pixelPicture({ ...CLAY, w: '#54bcc8', g: '#4f9a44', s: '#f4e3bd' }, [
  'ooooooooooooooooo',
  'ollllllllllllmmdo',
  'ollllllllllllmmdo',
  'olloooooooooommdo',
  'ollokkdkkdkkommdo',
  'ollossgssssgommdo',
  'olloswwwwwwsommdo',
  'ollosbwwwwwsommdo',
  'ollossssssssommdo',
  'olloooooooooommdo',
  'olllllllllllmmmdo',
  'ooooooooooooooooo',
  'olkllkllkkmmkmkdo',
  'olllllllkkmmmmmdo',
  'ooooooookkooooooo',
], LIT);
const WIND_TOWER_HOUSE = pixelPicture(CLAY, [
  '.ooooo.........',
  '.olmdo.........',
  '.okkko.........',
  '.olmdoooooooooo',
  '.olmdolllllmmdo',
  'oolmdollllmmmdo',
  'ooooooooooooooo',
  'olkllbbbllkmkdo',
  'olkllbkbllkmkdo',
  'ollllbkbllmmmdo',
  'ooooookoooooooo',
], LIT);
const PALMS = { o: '#1f3a20', l: '#a8d068', m: '#5f9a44', d: '#3a6e34', t: '#9a6a3e' };
const PALM_ROWS = ['.oo.oo...', 'olmommmo.', 'omooomolo', 'mo.ot.omo', '...ot...o', '...ot....', '...ot....', '..oot....'];
const PALM = pixelPicture(PALMS, PALM_ROWS);
const TILED_POOL = pool({ s: '#fff4d8', l: '#c4f4f0', w: '#54bcc8', d: '#2f93a8' });
const FLOWERBED = pixelPicture({ g: '#4f8a3c', p: '#e8745a', w: '#fff4dc', y: '#ffd76a' }, FLOWERBED_ROWS);
/** Four beds between channels that meet in a basin. */
const FOUR_GARDENS = pixelPicture({ s: '#fff4d8', w: '#54bcc8', l: '#c4f4f0', g: '#4f9a44', h: '#8fc85c', p: '#f0906c' }, ['ggggswsgggg', 'gphgswsghpg', 'ghpgswsgphg', 'sssswwwssss', 'wwwwwlwwwww', 'sssswwwssss', 'ghpgswsgphg', 'gphgswsghpg']);
const STAR_FOUNTAIN = pixelPicture({ s: '#fff4d8', b: '#2f93a8', w: '#7fd4dc', q: '#ffffff' }, ['...sss...', '.sssbsss.', '.sbbwbbs.', 'ssbwqwbss', 'sbbqqqbbs', 'ssbwqwbss', '.sbbwbbs.', '.sssbsss.', '...sss...']);
const CARPET_TENT = pixelPicture({ o: '#4a2f1c', r: '#c8432c', w: '#fff4dc', y: '#f0b84a', b: '#2f7f98' }, ['....o....', '..oorwo..', '.orwrwrwo', 'orwrwrwro', 'ooooooooo', '.bybybyb.', '.yrryrry.', '.bybybyb.']);
const CAMEL = pixelPicture({ o: '#5a3a1e', m: '#c8945a', l: '#e8bc84', r: '#c8432c' }, ['oo...o...', 'olo.ormo.', '.omorrrmo', '.ommmmmmo', '..omoomo.', '..o.o.oo.']);

/** Clay villas inside high walls, with water and shade in their gardens. */
export const OASIS_VILLAS = gardenQuarter(CLAY_WALL, '#f0906c', [
  plot('domed villa with a pool', CLAY_WALL, [[13, 2, 13]], [DOMED_VILLA, 4, 3], [TILED_POOL, 1, 13], [PALM, 15, 10], [FLOWERBED, 15, 2]),
  plot('house around a court', CLAY_WALL, [[11, 2, 17]], [COURT_HOUSE, 3, 3], [PALM, 15, 10], [FLOWERBED, 2, 17]),
  plot('house with a wind tower', CLAY_WALL, [[13, 2, 14]], [WIND_TOWER_HOUSE, 7, 3], [STAR_FOUNTAIN, 2, 11], [PALM, 15, 11]),
  plot('domed villa with four gardens', CLAY_WALL, [[11, 2, 11]], [DOMED_VILLA, 2, 1], [FOUR_GARDENS, 7, 11], [PALM, 15, 2]),
  plot('house with a tent of carpets', CLAY_WALL, [[9, 2, 13]], [WIND_TOWER_HOUSE, 3, 2], [CARPET_TENT, 13, 12], [PALM, 1, 11]),
  plot('domed villa with a camel', CLAY_WALL, [[15, 2, 13]], [DOMED_VILLA, 6, 3], [CAMEL, 3, 13], [PALM, 1, 3]),
], [
  drawn('palm', 6, PALMS, PALM_ROWS),
  drawn('cypress', 4, { o: '#1f3a20', l: '#86b85c', m: '#4f8a44', t: '#9a6a3e' }, CYPRESS_ROWS),
  drawn('oleander', 4, { o: '#2f5a2c', m: '#6a9e48', p: '#f0906c' }, BUSH_ROWS),
]);
