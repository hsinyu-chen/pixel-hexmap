import { LAMPLIGHT } from './steampunk-tiles.js';
import { drawn, pixelPicture } from './tile-parts.js';
import { BUSH_ROWS, CYPRESS_ROWS, FLOWERBED_ROWS, GARDEN_TREE_ROWS, LARGE_TREE_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';

const RAILED: Frame = {
  top: '#e0b060', face: '#3a2c26', side: '#4a382e', posts: 3, pillar: '#a8583e', ground: '#98a758', dark: '#8c9b4e', light: '#a5b468', way: '#c8b89c',
  lane: ['#a8998a', '#6d5f58', '#5f524c'], marks: [4, '#7f7068'],
};

/** Letters of the houses: `h`, `l` and `m` slate from light to dark, `r` and `q` brick, `d` cornices, `w` windows, `k` doors, `c` and `e` chimneys, `L`, `M` and `D` brass, `s` and `t` smoke. */
const HOUSE = { o: '#24170f', h: '#8d8494', l: '#6d6470', m: '#4a444e', r: '#b4634a', q: '#86402e', d: '#dab284', w: '#ffd98a', k: '#2c2220' };
const CHIMNEYS = { o: '#24170f', c: '#d8805e', e: '#94483a', s: '#dcd6cc', t: '#aaa298' };
const LIT = { w: LAMPLIGHT };
const MANSION = [pixelPicture(HOUSE, [
  '..oooooooooooo..',
  '.ohlllllmmmmmmo.',
  '.ohlwwllmmwwmmo.',
  'ohllwwllmmwwmmmo',
  'oddddddddddddddo',
  'orwwrwwrqwwqwwqo',
  'orwwrwwrqwwqwwqo',
  'orrrrrddddqqqqqo',
  'orwwrrdkkdqqwwqo',
  'orwwrrdkkdqqwwqo',
  'oooooookkooooooo',
], LIT), pixelPicture(CHIMNEYS, [
  '..s.........s.',
  '.st.........st',
  'oooo.......ooo',
  'oceo.......oce',
  'oceo.......oce',
  'oceo.......oce',
])] as const;
const TURRET_HOUSE = [pixelPicture({ ...HOUSE, L: '#f0c878', M: '#c08c40' }, [
  '...o............',
  '..oLo...........',
  '.oLLMo..........',
  'oLLMMMo.ooooooo.',
  'ooooooohllllmmmo',
  '.orwqohlllllmmmo',
  '.orwqoddddddddd.',
  '.orrqorwwrwwqqo.',
  '.orwqorwwrwwqqo.',
  '.orwqorrrrqqqqo.',
  '.orrqorwwdkkdqo.',
  '.orrqorwwdkkdqo.',
  '.ooooooooookkoo.',
], LIT), pixelPicture(CHIMNEYS, ['.s..', 'st..', 'oooo', 'oceo', 'oceo', 'oceo'])] as const;
const CONSERVATORY = pixelPicture({ o: '#5a3c1c', M: '#c08c40', l: '#e8fbf4', c: '#a8dcd0', g: '#5f9a48', p: '#f08a9c' }, [
  '....oo.....',
  '..ooMMoo...',
  '.ollMcMco..',
  'ollcMcMcco.',
  'oMMMMMMMMMo',
  'olgcMgcMgco',
  'olggMpgMggo',
  'oMMMMMMMMMo',
]);
const BOILER = pixelPicture({ o: '#24170f', L: '#f0c878', M: '#c08c40', D: '#80562a', f: '#ff9440', s: '#dcd6cc', t: '#aaa298' }, [
  '..ss....',
  '.stt....',
  '..oo....',
  '..oLooo.',
  '.oLLMMDo',
  'oLLMMMDo',
  'oMoofMDo',
  'oLLMMMDo',
  'oooooooo',
], { f: '#ff9440' });
const STEAM_CAR = pixelPicture({ o: '#24170f', L: '#f0c878', M: '#c08c40', r: '#8c2f2a', s: '#dcd6cc', k: '#3a2c26' }, ['.s...', '..oo.', 'oLLMo', 'kLMMk', 'orrro', 'orrro', 'krrrk', '.ooo.']);
const FOUNTAIN = pixelPicture({ s: '#d8c8a8', o: '#8a7658', w: '#9fd8d8', q: '#f4ffff', M: '#c08c40' }, ['..sssss..', '.swwqwws.', 'swwqMqwws', 'swqMMMqws', 'swwqMqwws', '.swwwwws.', '..ooooo..']);
const AIRSHIP_MAST = pixelPicture({ o: '#24170f', r: '#b04a38', R: '#e08a64', L: '#f0c878', k: '#4a3a32' }, ['..oooooo..', '.oRRrrrro.', 'oRRLrrLrro', 'orrLrrLrro', '.orrrrrroo', '..oooooo..', '...okko...', '....k.....', '....k.....', '....k.....', '...kkk....']);
const AUTUMN = { o: '#33220f', l: '#e6b45c', m: '#b87e34', d: '#835522', t: '#4a3020' };
const AUTUMN_TREE = pixelPicture({ ...AUTUMN, s: '#7f8c46' }, LARGE_TREE_ROWS);
const FLOWERBED = pixelPicture({ g: '#66772f', p: '#c8503c', w: '#fff0c4', y: '#f0c878' }, FLOWERBED_ROWS);

/** Brick mansions with slate roofs and smoking chimneys, and what brass and steam do for the garden. */
export const STEAMPUNK_VILLAS = gardenQuarter(RAILED, '#f0d890', [
  plot('mansion with a conservatory', RAILED, [[10, 2, 15]], [MANSION[0], 2, 5], [MANSION[1], 3, 2], [CONSERVATORY, 12, 11]),
  plot('turret house with a steam car', RAILED, [[12, 2, 15], [17, 5, 12]], [TURRET_HOUSE[0], 2, 3], [TURRET_HOUSE[1], 12, 1], [STEAM_CAR, 17, 12], [FLOWERBED, 3, 17]),
  plot('mansion with a fountain', RAILED, [[11, 2, 12]], [MANSION[0], 4, 3], [MANSION[1], 5, 0], [FOUNTAIN, 8, 12], [AUTUMN_TREE, 0, 11]),
  plot('turret house with a boiler', RAILED, [[17, 2, 16]], [TURRET_HOUSE[0], 7, 4], [TURRET_HOUSE[1], 17, 2], [BOILER, 2, 9], [FLOWERBED, 2, 3]),
  plot('mansion with an airship at its mast', RAILED, [[9, 2, 16]], [MANSION[0], 1, 6], [MANSION[1], 2, 3], [AIRSHIP_MAST, 13, 8], [FLOWERBED, 1, 17]),
], [
  drawn('autumn tree', 7, AUTUMN, GARDEN_TREE_ROWS),
  drawn('cypress', 4, { o: '#2c3a1c', l: '#8ba04a', m: '#5f7434', t: '#4a3020' }, CYPRESS_ROWS),
  drawn('rose bush', 4, { o: '#2c3a1c', m: '#66772f', p: '#c8503c' }, BUSH_ROWS),
]);
