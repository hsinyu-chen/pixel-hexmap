import { BONE, BRASS, CLOTH, DARK, FIRE, FIRELIGHT, IRON, LAMP, LAMPLIGHT, ROSELIGHT, SMOKE } from './ironfaith-paint.js';
import { grouped } from './place-parts.js';
import { drawn, pixelPicture } from './tile-parts.js';
import { BUSH_ROWS, CYPRESS_ROWS, LARGE_TREE_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';

const BASTION: Frame = {
  top: '#d8b25c', face: IRON.d, side: '#66727f', pillar: BONE.b, ground: '#83866a', dark: '#787b60', light: '#90947a', way: '#c8bda0',
  lane: ['#6a665e', '#98938a', '#857f76'], marks: [5, '#aaa498'],
};

/** Letters of the houses: `h`, `l`, `m` and `d` stone from light to dark, `g` and `G` brass, `b` bone, `r` red glass, `y` lamps, `k` doors. */
const HOUSE = { ...IRON, ...BRASS, ...LAMP, b: BONE.b, r: CLOTH.r, k: DARK };
const LIT = { ...LAMPLIGHT, r: ROSELIGHT.r };
const DOMED_SEAT = pixelPicture(HOUSE, [
  '.......g........',
  '......ogo.......',
  '....oogggGoo....',
  '...ogggggGGGo...',
  '...ogggggGGGo...',
  '.oooooooooooooo.',
  'obbbbbbbbbbbbbbo',
  'ohyylmyrrymlyydo',
  'ohnnlmrrrrmlnndo',
  'ogggggggggggggGo',
  'ohlrldmkkmdlrldo',
  'ohlrldmkkmdlrldo',
  'oooooookkooooooo',
], LIT);
const SPIRED_HALL = pixelPicture(HOUSE, [
  '..y.............',
  '..o.............',
  '..o.......b.....',
  '.omo.....obo....',
  '.omo....obbbo...',
  '.omo..oobrrbboo.',
  'oollooobbrrbbbbo',
  'ohlmdohllllmmmdo',
  'ohymdohylymymydo',
  'ohymdohylymymydo',
  'oggggoggggggggGo',
  'ohlmdohrlkkmrmdo',
  'ohlmdohrlkkmrmdo',
  'oooooooookkooooo',
], LIT);
const CHIMNEYED_HALL = grouped([pixelPicture(HOUSE, [
  '.oooooooooooooo.',
  'ohllllllmmmmmmdo',
  'ogggggggggggGGGo',
  'ohyylhyyhmyymddo',
  'ohyylhyyhmyymddo',
  'obbbbbbbbbbbbbbo',
  'ohrlkkklhlrmrmdo',
  'ohrlkkklhlrmrmdo',
  'oooookkooooooooo',
], LIT), 0, 5], [pixelPicture({ o: IRON.o, l: IRON.l, d: IRON.d, g: BRASS.g, ...SMOKE }, [
  '..s......',
  '.st...s..',
  'ooo..st..',
  'ogo.ooo..',
  'olo.ogo..',
  'old.old..',
]), 4, 0]);
const KNIGHT_STATUE = pixelPicture({ o: IRON.o, g: '#e0bc68', G: BRASS.G, b: BONE.b, B: BONE.B }, ['...ooo...', '..ogggo..', '..oogoo..', '.oogggoo.', 'ogggbgGGo', 'oggbbbGGo', 'ogogbgoGo', '.oggbgGo.', '.ogGbgGo.', 'oobbbbboo', 'obbbBBBBo', 'ooooooooo']);
const RED_TREE = pixelPicture({ o: '#2a1014', l: '#e0685c', m: CLOTH.r, d: CLOTH.R, s: '#6b6e54' }, LARGE_TREE_ROWS);
const REFLECTING_POOL = pixelPicture({ b: BONE.b, B: BONE.B, g: BRASS.g, w: '#6f98a0', l: '#c3d8d4', d: '#4a6c78' }, ['bbbbbbbbbbbb', 'bglwwwwwwdgB', 'bwwlwwwwwwwB', 'bgdwwwwlwwgB', 'bBBBBBBBBBBB']);
const SHRINE = pixelPicture({ o: IRON.o, g: BRASS.g, b: BONE.b, B: BONE.B, f: FIRE.f, F: FIRE.F, r: CLOTH.r }, ['....g....', '...ogo...', '..obbBo..', '.obbbBBo.', 'ooooooooo', '.obFfFBo.', '.obfFfBo.', '.obrrrBo.', 'ooooooooo'], FIRELIGHT);
const BANNERS = pixelPicture({ o: IRON.o, g: BRASS.g, r: CLOTH.r, R: CLOTH.R, b: BONE.b }, ['g....g....g', 'ooooooooooo', 'rrR.rrR.rrR', 'rbR.rbR.rbR', 'rrR.rrR.rrR', 'rR..rR..rR.', 'o....o....o']);

/** Seats of noble houses, half palace and half shrine, where the air is washed for those who can pay. */
export const IRONFAITH_VILLAS = gardenQuarter(BASTION, '#b0323a', [
  plot('domed seat by a pool', BASTION, [[16, 2, 14]], [DOMED_SEAT, 7, 1], [REFLECTING_POOL, 2, 14]),
  plot('spired hall with a knight of brass', BASTION, [[12, 2, 15]], [SPIRED_HALL, 1, 2], [KNIGHT_STATUE, 14, 8]),
  plot('hall with a shrine', BASTION, [[8, 2, 15]], [CHIMNEYED_HALL, 2, 2], [SHRINE, 14, 10]),
  plot('domed seat under a red tree', BASTION, [[9, 2, 16]], [DOMED_SEAT, 2, 4], [RED_TREE, 15, 11]),
  plot('spired hall with banners', BASTION, [[17, 2, 14]], [SPIRED_HALL, 7, 1], [BANNERS, 2, 12]),
  plot('hall by a pool', BASTION, [[16, 2, 13]], [CHIMNEYED_HALL, 7, 0], [REFLECTING_POOL, 2, 14]),
], [
  drawn('dark cypress', 7, { o: IRON.o, l: '#7f8a70', m: '#4c5a4a', t: '#4a4038' }, CYPRESS_ROWS),
  drawn('blood roses', 4, { o: '#2a2e28', m: '#5f6656', p: '#d03c44' }, BUSH_ROWS),
  drawn('lamp of iron', 3, { o: IRON.o, F: FIRE.F, y: LAMP.y }, ['.o.', 'oFo', 'oyo', '.o.', '.o.', '.o.', 'ooo'], { F: LAMPLIGHT.y, y: LAMPLIGHT.y }),
]);
