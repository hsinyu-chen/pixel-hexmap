import { drawn, pixelPicture } from './tile-parts.js';
import { FLOWERBED_ROWS, KITCHEN_BED_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';
import { LAMPLIGHT } from './wasteland-tiles.js';

const SCRAP_WALL: Frame = {
  top: '#d09a68', face: '#7a4a2c', side: '#8f6444', pillar: '#c8c4b8', ground: '#8f9a50', dark: '#838d48', light: '#9ea95e', way: '#b8a070',
  lane: ['#8a744e', '#a68e62', '#98815a'], marks: [5, '#b89e70'],
};

/** Letters of the houses: `w` and `v` walls that somebody still paints, `h` and `d` roof, `R` and `r` rusty sheets, `y` windows, `k` doors, `s` and `t` steel. */
const HOUSE = { o: '#2b1f18', w: '#ece2c8', v: '#b8ac8a', h: '#8a7863', d: '#655545', R: '#d08a58', r: '#a85c38', y: '#ffcf80', k: '#3a2a20', s: '#a8a49a', t: '#77736b' };
const LIT = { y: LAMPLIGHT };
const PATCHED_MANSION = pixelPicture(HOUSE, [
  '...........ooo..',
  '..ooooooooooso..',
  '.ohhhRRhhhhhsdo.',
  'ohhhRrrhhhhhhddo',
  'ohhhhhhhhRRhdddo',
  'oooooooooooooooo',
  '.owyywwyywwyyvo.',
  '.owyywwyywwyyvo.',
  '.osssssssssssto.',
  '.owyywkkwwRrrvo.',
  '.owwwwkkwwrRrvo.',
  '.oooookkooooooo.',
], LIT);
const LOOKOUT_HOUSE = pixelPicture(HOUSE, [
  '..oooooo........',
  '..oRRrro........',
  '..oyyyyo........',
  '..osttso........',
  '..okttko........',
  'ooooooooooooooo.',
  'ohhhhhhhhhhhhddo',
  'ohhRRhhhhhhhdddo',
  'oooooooooooooooo',
  '.owyywwkkwyywvo.',
  '.owyywwkkwyywvo.',
  '.owwwwwkkwwwvvo.',
  '.ooooookkoooooo.',
], LIT);
const BUNKER_VILLA = pixelPicture(HOUSE, [
  '....oooooooo....',
  '..oosssssstoo...',
  '.ossssssssttto..',
  'osssyyssyysstto.',
  'osssyyssyysstto.',
  'ottttttttttttto.',
  'osswwwkkwwwwtto.',
  'osswyykkwyywtto.',
  'osswwwkkwwwwtto.',
  'oooookkoooooooo.',
], LIT);
const GREENHOUSE = pixelPicture({ o: '#4a4030', n: '#f0f4e4', e: '#b8ccb8', g: '#6fa84a', p: '#e0583c' }, ['..oooooo..', '.onnneeeo.', 'onnoneoeeo', 'ongogpogeo', 'ogpoggopgo', 'oooooooooo']);
const WATER_TANK = pixelPicture({ o: '#2b1a14', R: '#d08a58', r: '#a85c38', d: '#743c26', b: '#6fb0c0' }, ['..oooo..', '.oRRrdo.', 'oooooooo', 'oRRrrddo', 'oRbbrddo', 'oRRrrddo', 'oooooooo', '.o.oo.o.', '.oo..oo.', '.o....o.']);
const TRUCK = pixelPicture({ o: '#2b1f18', s: '#a8a49a', t: '#77736b', b: '#6fa0b0', y: '#e0b03c', k: '#3a302a' }, ['.ooo.', 'obbbo', 'kyyyk', '.sss.', 'ostso', 'ostso', 'kstsk', '.ooo.']);
const POOL = pixelPicture({ s: '#d8d0b8', t: '#a89c80', w: '#6fb0b8', l: '#b8dcd8', d: '#4f8c94' }, ['ssstssssst', 'swwwwlwwws', 'twlwwwwdds', 'swwwwwddds', 'sstssssstt']);
const SOLAR_PANELS = pixelPicture({ o: '#22242c', l: '#8fa8d0', b: '#3f5a90', d: '#2c3f68', k: '#5a4a3a' }, ['oooooooo', 'olbolbko', 'obdobdko', 'oooooooo', '.k....k.']);
const KITCHEN_BED = pixelPicture({ g: '#6f9a3c', h: '#a8c058', p: '#e8883c', e: '#6b4a30' }, KITCHEN_BED_ROWS);
const SUNFLOWERS = pixelPicture({ g: '#6f8a3c', p: '#f0c030', w: '#f0c030', y: '#8a5a28' }, FLOWERBED_ROWS);
const GUN_POST = pixelPicture({ o: '#2b1f18', b: '#c8b080', d: '#94805a', s: '#77736b' }, ['....ss.', '.ooosso', 'obbdbbo', 'odbbdbo', '.ooooo.']);
const DRY_LEAVES = { o: '#3a3018', l: '#c8c868', m: '#98a048', d: '#6c7438', t: '#5a4028' };

/** The few who have clean water, glass and paint, and a wall of scrap around it. */
export const WASTELAND_VILLAS = gardenQuarter(SCRAP_WALL, '#e8d070', [
  plot('patched mansion with a pool', SCRAP_WALL, [[8, 2, 13]], [PATCHED_MANSION, 2, 2], [POOL, 12, 13], [SUNFLOWERS, 1, 15]),
  plot('lookout house with a greenhouse', SCRAP_WALL, [[16, 2, 15]], [LOOKOUT_HOUSE, 8, 2], [GREENHOUSE, 2, 12]),
  plot('bunker villa with a water tank', SCRAP_WALL, [[7, 2, 12]], [BUNKER_VILLA, 1, 4], [WATER_TANK, 15, 8], [SUNFLOWERS, 1, 16]),
  plot('patched mansion with an armoured truck', SCRAP_WALL, [[11, 2, 15], [17, 5, 12]], [PATCHED_MANSION, 5, 3], [TRUCK, 17, 11], [KITCHEN_BED, 2, 15]),
  plot('lookout house with solar panels', SCRAP_WALL, [[9, 2, 15]], [LOOKOUT_HOUSE, 1, 2], [SOLAR_PANELS, 14, 2], [GUN_POST, 15, 13]),
  plot('bunker villa with kitchen beds', SCRAP_WALL, [[15, 2, 12]], [BUNKER_VILLA, 8, 3], [KITCHEN_BED, 2, 13], [WATER_TANK, 0, 2]),
], [
  drawn('dry tree', 6, DRY_LEAVES, ['..oo.o.', '.olmomo', 'olmmmdo', 'ommoddo', '.odtoo.', '...t...', '...t...', '..tt...']),
  drawn('thorn bush', 4, { o: '#3a3018', m: '#8a8a48', p: '#c8a058' }, ['.o.o.', 'ompmo', 'opmpo', '.ooo.']),
  drawn('barrel', 2, { o: '#2b1a14', R: '#d08a58', r: '#a85c38', y: '#e0b03c' }, ['.oo.', 'oRro', 'oyyo', 'oRro', '.oo.']),
]);
