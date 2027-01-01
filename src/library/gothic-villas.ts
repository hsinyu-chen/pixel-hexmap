import { CANDLELIGHT } from './gothic-tiles.js';
import { pond } from './manor-parts.js';
import { grouped } from './place-parts.js';
import { drawn, pixelPicture } from './tile-parts.js';
import { BUSH_ROWS, CYPRESS_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';

const RAILED: Frame = {
  top: '#8a84a0', face: '#1d1a26', side: '#2a2636', posts: 2, pillar: '#b4adb4', ground: '#5c6b55', dark: '#515f4b', light: '#697861', way: '#8d868c',
  lane: ['#77707a', '#5a5560', '#4c4852'], marks: [5, '#68626e'],
};

/** Letters of the houses: `r` and `q` slate, `w`, `v` and `d` stone from light to dark, `f` and `g` windows, `k` doors. */
const HOUSE = { o: '#17151f', r: '#7d7899', q: '#524d6b', w: '#aba4a8', v: '#837c85', d: '#5f5864', k: '#241f2b', f: '#ffc65c', g: '#ffc65c' };
const LIT = { f: CANDLELIGHT.bright, g: CANDLELIGHT.dim };
const CHIMNEYS = pixelPicture({ o: '#17151f', c: '#b08a8c', e: '#74565e' }, ['ooooo', 'oceco', 'oceco', 'oceco', 'oceco', 'oceco']);
const SPIRED_MANOR = grouped([pixelPicture(HOUSE, [
  '...o............',
  '..oro...........',
  '..orqo..........',
  '.orrqo..........',
  '.orrqqo.ooooooo.',
  'orrrqqqorrrrqqqo',
  'ooooooorrrrrqqqo',
  '.owffdooooooooo.',
  '.owggdowfvwwfvo.',
  '.owwvdowgvwwgvo.',
  '.owffdowwvkkvdo.',
  '.owggdowfvkkvdo.',
  '.oooooooookkooo.',
], LIT), 0, 0], [CHIMNEYS, 10, 1]);
const TWIN_GABLES = grouped([pixelPicture(HOUSE, [
  '...oo.....oo....',
  '..orqo...orqo...',
  '..orqo...orqo...',
  '.orrqqo.orrqqo..',
  '.orfqqooorfqqo..',
  'orrgrqqorrgrqqo.',
  'ooooooooooooooo.',
  '.owffvwffwvffdo.',
  '.owggvwggwvggdo.',
  '.owwwwkkkwvvvdo.',
  '.owffvkkkwvffdo.',
  '.ooooookkoooooo.',
], LIT), 0, 1], [CHIMNEYS, 6, 0]);
const DEAD_TREE = pixelPicture({ o: '#17151f', l: '#8a7c84', m: '#5f545e' }, ['o...o...o.', '.o.olo.o..', 'oloolooolo', '.olololoo.', '..ollmoo..', '...olmo...', '...olmo...', '...olmo...', '..oolmoo..', '..oooooo..']);
const CRYPT = pixelPicture({ o: '#17151f', w: '#c8c2c8', v: '#8f8894', r: '#7d7899', k: '#241f2b', y: '#8ff0c0', g: '#d9b45a' }, ['....g....', '...ggg...', '....g....', '...oro...', '..orrro..', '.orrrrro.', 'ooooooooo', '.owokovo.', '.owkykvo.', '.owkykvo.', 'ooooooooo'], { y: '#8ff0c0' });
const ANGEL = pixelPicture({ o: '#2a2636', w: '#dcd8e0', v: '#9a94a2' }, ['...oo....', 'o.owwo.o.', 'wowwwvow.', 'wwwwvvww.', '.wowvovo.', '..owvo...', '..owvo...', '.owwvvo..', '.oooooo..']);
const BLACK_POND = pond({ s: '#8d868c', o: '#241f2b', l: '#8fa0c0', w: '#34405c', d: '#232c44' });
const GRAVES = pixelPicture({ o: '#17151f', w: '#c8c2c8', v: '#8f8894', g: '#697861' }, ['.oo...oo..', 'owvo.owvo.', 'owvo.owvo.', 'owvo.owvo.', 'gggg.gggg.']);
const ROSE_MAZE = pixelPicture({ l: '#22332a', p: '#e0507a', c: '#b4adb4' }, ['lllllllllll', 'lcccccccccl', 'lclplllplcl', 'lclccccclcl', 'lcpclplcpcl', 'lclcccccccl', 'lclplllplcl', 'llllcccllll']);

/** Houses of old families behind iron railings, with tall chimneys and little joy in the garden. */
export const GOTHIC_VILLAS = gardenQuarter(RAILED, '#8a4a5a', [
  plot('spired manor by a dead tree', RAILED, [[11, 2, 16]], [SPIRED_MANOR, 1, 3], [DEAD_TREE, 13, 8]),
  plot('twin gables with a crypt', RAILED, [[7, 2, 15]], [TWIN_GABLES, 0, 2], [CRYPT, 14, 8]),
  plot('spired manor with a maze of roses', RAILED, [[17, 2, 15]], [SPIRED_MANOR, 7, 2], [ROSE_MAZE, 2, 11]),
  plot('twin gables by a black pond', RAILED, [[15, 2, 14]], [TWIN_GABLES, 8, 1], [BLACK_POND, 2, 13], [DEAD_TREE, 0, 3]),
  plot('spired manor with an angel of stone', RAILED, [[12, 2, 15]], [SPIRED_MANOR, 2, 2], [ANGEL, 15, 10]),
  plot('twin gables with graves', RAILED, [[15, 2, 15]], [TWIN_GABLES, 8, 2], [GRAVES, 2, 13]),
], [
  drawn('dark cypress', 7, { o: '#17201c', l: '#5f7a5c', m: '#3a5240', t: '#3a3038' }, CYPRESS_ROWS),
  drawn('bare tree', 4, { o: '#17151f', l: '#8a7c84', m: '#5f545e' }, ['o..o..o', '.oolo.o', 'oloolol', '.ollmo.', '..olo..', '..olo..', '..ooo..']),
  drawn('dark roses', 4, { o: '#1f2c26', m: '#40583f', p: '#c83c5c' }, BUSH_ROWS),
]);
