import { grouped } from './place-parts.js';
import { drawn, pixelPicture } from './tile-parts.js';
import { FLOWERBED_ROWS, GARDEN_TREE_ROWS, KITCHEN_BED_ROWS, LARGE_TREE_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';
import { ADOBE, LAMPLIGHT, TIMBER, WEATHERBOARD } from './western-tiles.js';

const FENCED: Frame = {
  top: '#f4e4c0', face: '#9a6638', side: '#9a6638', posts: 4, pillar: '#6a3f24', ground: '#a8b45c', dark: '#9aa650', light: '#b8c26c', way: '#d2aa70',
  lane: ['#b98a54', '#cfa468', '#c0945a'], marks: [5, '#b08250'],
};

const LIT = { g: LAMPLIGHT };
const CHIMNEY = pixelPicture({ o: TIMBER.o, c: '#c8785a', e: '#8a4634' }, ['oooo', 'oceo', 'oceo', 'oceo', 'oceo']);
/** A white house of two storeys with a porch along its front. */
const WHITE_HOUSE = grouped([pixelPicture({ ...WEATHERBOARD, g: '#8cc0cc' }, [
  '..oooooooooooo..',
  '.ohhhhhhhrrrrdo.',
  'ohrrdrrrdrrrdddo',
  'oooooooooooooooo',
  '.owggwwggwwggvo.',
  '.owggwwggwwggvo.',
  'oooooooooooooooo',
  'ohhhhhhhhhhhhhdo',
  'oooooooooooooooo',
  'pwggwpwkkwpwggwp',
  'pwggwpwkkwpwggwp',
  'oooooooooooooooo',
], LIT), 0, 3], [CHIMNEY, 2, 0], [CHIMNEY, 10, 0]);
/** A white hacienda with an arcade. */
const WHITE_HACIENDA = grouped([pixelPicture(ADOBE, [
  '.......oooo......',
  '.......owvo......',
  '.......oyyo......',
  'oooooooowvooooooo',
  'ohrhrhrowvohrhrdo',
  'orrdrrdowvorrdrdo',
  'ooooooooooooooooo',
  'owwwwwwwwwwwwvvvo',
  'owkkwkkwkkwkkwkvo',
  'owkkwkkwkkwkkwkvo',
  'owkkwkkwkkwkkwkvo',
  'ooooooooooooooooo',
], { k: LAMPLIGHT }), 0, 1], [CHIMNEY, 12, 0]);
const LOG_RANCH = grouped([pixelPicture({ ...TIMBER, h: '#a98a6a', r: '#86684c', e: '#664c36', g: '#8cc0cc', k: '#3a2216' }, [
  '..oooooooooooo..',
  '.ohhhhhhhhhrrro.',
  'ohrrerrrrerrreeo',
  'orrrrrerrrrreeeo',
  'oooooooooooooooo',
  '.ollllllllllmmo.',
  '.omggmmkkmmggdo.',
  '.olggllkkllggmo.',
  '.ommmmmkkmmmmdo.',
  '.oooooooooooooo.',
], LIT), 0, 2], [pixelPicture({ o: TIMBER.o, c: '#cfc8ba', e: '#8f887c' }, ['oooo', 'oceo', 'ocee', 'oceo', 'ocee', 'oceo']), 11, 0]);
const STABLE = pixelPicture({ o: TIMBER.o, r: '#b8402c', d: '#842a20', w: '#f6ecd6', k: '#3a2216', h: '#86684c' }, [
  '...oooo...',
  '..ohhhho..',
  '.ohrrrrho.',
  'ohrrwwrrho',
  'orrrrrrrdo',
  'orwwwwwwdo',
  'orwkwwkwdo',
  'orwwkkwwdo',
  'oooooooooo',
]);
const HORSE = pixelPicture({ o: TIMBER.o, b: '#b4643a', d: '#6e3722' }, ['......ooo.', '.....obbbo', '.....obboo', 'o.oooobbo.', 'obbbbbbbo.', '.obbbbbbo.', '.obo.obo..', '.odo.odo..']);
const CORRAL = pixelPicture({ l: '#f4e4c0', m: '#c89a60', e: '#d2aa70', o: TIMBER.o, b: '#a85a34', w: '#f6ecd6', d: '#6e3722' }, [
  'lmmlmmlmmlm',
  'eeeeeeeeooe',
  'eoeeeeeobbo',
  'eeobbbbboee',
  'eeobwwbbeee',
  'eebedebedee',
  'lmmlmmlmmlm',
]);
const WIND_PUMP = pixelPicture({ o: TIMBER.o, w: '#f0ece0', r: '#c8432c', m: '#8a8276', s: '#9a938a', b: '#6fb0c8' }, ['..w.w..', '.wwrww.', '..wrw..', '.wwrww.', '..wow..', '..mom..', '..mom..', '.m.o.m.', '.mmomm.', 'm..o..m', 'sssssss', 'sbbbbbs', 'sssssss']);
const COTTONWOOD = { o: '#3a4a20', l: '#c8d070', m: '#93a848', d: '#66793a', t: '#5a3a22' };
const LARGE_TREE = pixelPicture({ ...COTTONWOOD, s: '#8a9648' }, LARGE_TREE_ROWS);
const FLOWERBED = pixelPicture({ g: '#6f8438', p: '#f2a03c', w: '#fbf4e4', y: '#f6d860' }, FLOWERBED_ROWS);
const VEGETABLES = pixelPicture({ g: '#6f8438', h: '#b8c860', p: '#f08a3c', e: '#8a6038' }, KITCHEN_BED_ROWS);

/** Houses of ranchers who did well, with a stable, a corral or a wind pump beside them. */
export const WESTERN_VILLAS = gardenQuarter(FENCED, '#fbf4e4', [
  plot('white house with a stable', FENCED, [[7, 2, 15], [16, 3, 17]], [WHITE_HOUSE, 0, 1], [STABLE, 13, 9], [FLOWERBED, 1, 17]),
  plot('hacienda with a corral', FENCED, [[5, 2, 14]], [WHITE_HACIENDA, 2, 2], [CORRAL, 11, 13]),
  plot('log house with a wind pump', FENCED, [[10, 2, 15]], [LOG_RANCH, 2, 3], [WIND_PUMP, 16, 6], [VEGETABLES, 1, 15]),
  plot('white house under a cottonwood', FENCED, [[14, 2, 16]], [WHITE_HOUSE, 7, 1], [LARGE_TREE, 1, 9], [FLOWERBED, 16, 17]),
  plot('hacienda with a horse in the yard', FENCED, [[13, 2, 14]], [WHITE_HACIENDA, 5, 2], [HORSE, 2, 11], [LARGE_TREE, 0, 3]),
  plot('log house with a stable', FENCED, [[14, 2, 15]], [LOG_RANCH, 6, 3], [STABLE, 1, 9]),
], [
  drawn('cottonwood', 6, COTTONWOOD, GARDEN_TREE_ROWS),
  drawn('sage bush', 5, { l: '#c8d8b0', m: '#8fa884', o: '#4f6048' }, ['..oo..', '.olmo.', 'olmlmo', '.oooo.']),
  drawn('tall cactus', 3, { o: '#1f4a2c', l: '#8cc46c', m: '#4f8f4a' }, ['..oo...', '..olo..', 'oo.olmo', 'olololo', 'ommlmmo', '.oolmo.', '..olmo.', '..olmo.']),
]);
