import { LAMPLIGHT } from './modern-tiles.js';
import { drawn, pixelPicture } from './tile-parts.js';
import { BUSH_ROWS, CYPRESS_ROWS, FLOWERBED_ROWS, GARDEN_TREE_ROWS, LARGE_TREE_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';

const HEDGED: Frame = {
  top: '#5fa04a', face: '#35702f', side: '#3f7f38', ground: '#84c25a', dark: '#78b34f', light: '#93cf6a', way: '#cfd0ca',
  lane: ['#c9cac4', '#62666c', '#565a60'], marks: [6, '#e6e2c8'],
};

const WALLS = { o: '#2b3036', q: '#ffffff', l: '#e6e9e8', m: '#b4bcc0', b: '#6fb8d6', c: '#d2f0f9', t: '#c08a56', k: '#4a3226' };
const LIT = { b: LAMPLIGHT, c: '#ffe9bd' };
/** A house of two storeys under a hipped roof, with a garage beside it. */
const hipped = (r: string, h: string, d: string) => pixelPicture({ o: WALLS.o, q: '#f4efe4', m: '#cfc6b4', b: WALLS.b, c: WALLS.c, k: WALLS.k, x: '#d9dcda', y: '#b4b9b9', r, h, d }, [
  '..oooooooo......',
  '.ohhhhhhrro.....',
  'ohrrrrrrrddo....',
  'ohrrrrrrrddooooo',
  'orrrrrrrdddrrrdo',
  'oooooooooooooooo',
  '.oqbcqqqbcoqqqmo',
  '.oqbbqkqbboxxxmo',
  '.oqqqqkqqqoyyymo',
  '.ooooooooooxxxoo',
], LIT);
const GLASS_HOUSE = pixelPicture(WALLS, [
  '.....oooooooooo.',
  '.....oqqqqqqqmo.',
  '.....olbcbbttmo.',
  '.....olbbcbttmo.',
  'ooooooooooooooo.',
  'oqqqqqqqqqqqqmo.',
  'olmmmlbcbbcbbto.',
  'ollllobbcbbkbto.',
  'olmmmobcbbbkbto.',
  'ollllooooooooooo',
], LIT);
const car = (r: string, h: string) => pixelPicture({ r, h, b: '#35424e' }, ['.rr.', 'rhhr', 'rbbr', 'rhhr', 'rbbr', '.rr.']);
const POOL = pixelPicture({ s: '#f2efe6', e: '#d8d2c2', l: '#c8f6ff', w: '#4fc4e4', d: '#36a3cc', r: '#e8604c', q: '#ffffff' }, [
  'sssssssssse',
  'swwwwwwwlse',
  'swlwwwlwwse',
  'sddwwwwwwse',
  'ssssssssssr',
  'e.qr.qr.eee',
]);
const LEAVES = { o: '#1f4a28', d: '#357a3b', m: '#4f9d4b', l: '#8cc96a', t: '#5d4030' };
const LARGE_TREE = pixelPicture({ ...LEAVES, s: '#5f9a42' }, LARGE_TREE_ROWS);
const BEDS = pixelPicture({ g: '#4f9a40', p: '#f08ab0', y: '#ffe07a', w: '#ffffff' }, FLOWERBED_ROWS);
const TENNIS_COURT = pixelPicture({ e: '#2f7f5a', c: '#c8643c', w: '#ffffff' }, ['eeeeeeeeeee', 'ewwwwwwwwwe', 'ewcccwcccwe', 'ewwwwwwwwwe', 'ewcccwcccwe', 'ewwwwwwwwwe', 'eeeeeeeeeee']);
const ROUND_POOL = pixelPicture({ s: '#f2efe6', l: '#c8f6ff', w: '#4fc4e4', d: '#36a3cc' }, ['..sssss..', '.swwwlws.', 'swlwwwwws', 'swwwwlwds', '.sddwwds.', '..sssss..']);
const CLIPPED_GARDEN = pixelPicture({ h: '#35702f', l: '#5fa04a', p: '#f08ab0', c: '#dcd8cc', w: '#8fdcf0' }, ['lllllcclllll', 'lpphhcchhppl', 'lphhccccchpl', 'ccccccwwcccc', 'lphhccccchpl', 'lpphhcchhppl', 'lllllcclllll']);

/** Villas with a garage, a driveway and what the owners like: a pool, a tennis court, a clipped garden or a large tree. */
export const MODERN_VILLAS = gardenQuarter(HEDGED, '#f6e9f0', [
  plot('villa with a pool', HEDGED, [[16, 5, 13], [8, 2, 13]], [hipped('#a9553f', '#c67258', '#8a4333'), 4, 7], [POOL, 3, 2], [car('#d84a3c', '#f07a68'), 16, 15], [BEDS, 2, 17]),
  plot('glass house', HEDGED, [[3, 5, 15], [14, 2, 15]], [GLASS_HOUSE, 3, 6], [LARGE_TREE, 14, 1], [car('#f4f4f0', '#ffffff'), 3, 15], [BEDS, 16, 17]),
  plot('villa with a large tree', HEDGED, [[16, 5, 12], [8, 2, 12]], [hipped('#6b7784', '#8a97a4', '#4f5a66'), 4, 5], [LARGE_TREE, 1, 11], [BEDS, 9, 2]),
  plot('villa with a clipped garden', HEDGED, [[1, 4, 12], [11, 2, 15]], [hipped('#7e6a55', '#9d876d', '#625140'), 5, 2], [CLIPPED_GARDEN, 6, 12], [car('#3f74c4', '#6d9ae0'), 1, 13]),
  plot('villa with a tennis court', HEDGED, [[17, 5, 11], [9, 2, 11]], [hipped('#a9553f', '#c67258', '#8a4333'), 6, 2], [TENNIS_COURT, 2, 12], [car('#f0c040', '#ffe07a'), 17, 14]),
  plot('glass house by a round pool', HEDGED, [[3, 5, 11], [18, 2, 13]], [GLASS_HOUSE, 3, 2], [ROUND_POOL, 10, 13], [car('#3a3f48', '#6b727c'), 3, 14]),
], [
  drawn('garden tree', 7, LEAVES, GARDEN_TREE_ROWS),
  drawn('cypress', 4, LEAVES, CYPRESS_ROWS),
  drawn('flowering bush', 5, { o: '#2f6a30', m: '#5aa048', p: '#f4a0c0' }, BUSH_ROWS),
]);
