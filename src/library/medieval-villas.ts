import { GARDEN_FOUNTAIN } from './medieval-tiles.js';
import { grouped } from './place-parts.js';
import { drawn, LAMPLIGHT, pixelPicture } from './tile-parts.js';
import { BUSH_ROWS, FLOWERBED_ROWS, FRUIT_TREE_ROWS, GARDEN_TREE_ROWS, KITCHEN_BED_ROWS, LARGE_TREE_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';

const WALLED: Frame = {
  top: '#c2baab', face: '#877e72', side: '#a39a8c', pillar: '#ded8cb', ground: '#7db352', dark: '#70a548', light: '#8cc061', way: '#c9b88f',
  lane: ['#9c8c6c', '#b5a582', '#a39372'], marks: [7, '#c9bb9a'],
};

/** Letters of the houses: `h`, `r` and `d` roof, `w` and `v` plaster, `b` timber, `s` and `t` stone, `g` windows, `k` doors, `c` and `e` chimneys. */
const PLASTER = { o: '#2b1c18', w: '#efe0bf', v: '#cdb68e', b: '#6b4529', g: '#9fd0dc', k: '#4a2c1c', s: '#a8a196', t: '#7d766c' };
const TILED = { h: '#d98e62', r: '#b25a3e', d: '#7f3b2b', c: '#e4dccb', e: '#a39a8c' };
const SLATED = { h: '#8fa0b8', r: '#647590', d: '#45536b', c: '#d8805e', e: '#9c4a34' };
const palette = ({ c, e, ...roof }: typeof TILED) => [{ ...PLASTER, ...roof }, { o: PLASTER.o, c, e }] as const;
const LIT = { g: LAMPLIGHT };
const CHIMNEY_ROWS = ['oooo', 'oceo', 'oceo', 'oceo', 'oceo'];
/** A long house with a chimney at both gables. */
const longHouse = (roof: typeof TILED) => grouped([pixelPicture(palette(roof)[0], [
  '..oooooooooooo..',
  '.ohhhhhhhhhhhdo.',
  'ohrrdrrrrdrrrrdo',
  'orrrrrdrrrrdrddo',
  'oooooooooooooooo',
  '.owgwbwgbgwbgvo.',
  '.obbbbbbbbbbbbo.',
  '.osgssskksssgto.',
  '.osgssskksssgto.',
  '.oooooookkooooo.',
], LIT), 0, 3], [pixelPicture(palette(roof)[1], CHIMNEY_ROWS), 2, 0], [pixelPicture(palette(roof)[1], CHIMNEY_ROWS), 10, 0]);
/** A house with a gabled wing, and one chimney on the ridge. */
const wingedHouse = (roof: typeof TILED) => grouped([pixelPicture(palette(roof)[0], [
  '....oo..........',
  '...ohdo.oooooo..',
  '..ohrrdohhhhhro.',
  '.ohrwvrdohrrrrdo',
  'ohrwbbvrdrrdrrdo',
  'orwbwwbvdorrrddo',
  'obbbbbbbbooooooo',
  'owgwbwgvowgkkvo.',
  'owgwbwgvowgkkvo.',
  'osssssstossskko.',
  'ooooooooooookko.',
], LIT), 0, 2], [pixelPicture(palette(roof)[1], CHIMNEY_ROWS), 10, 0]);
/** A tower with a hall beside it, a chimney up its gable and one on the tower. */
const towerHouse = (roof: typeof TILED) => grouped([pixelPicture(palette(roof)[0], [
  '...oo...........',
  '..ohdo..........',
  '.ohrrdo.........',
  'ohrrrrdoooooooo.',
  'ooooooohhhhhhrdo',
  '.osgstorrdrrrddo',
  '.osssooooooooooo',
  '.osgstowgwbwgvo.',
  '.osssobbbbbbbbo.',
  '.osgstosgskksto.',
  '.ossstosgskksto.',
  '.oooooooookkooo.',
], LIT), 0, 1], [pixelPicture(palette(roof)[1], ['oooo', 'oceo', 'oceo', 'oceo', 'oceo', 'oceo', 'oceo']), 12, 0], [pixelPicture(palette(roof)[1], CHIMNEY_ROWS.slice(0, 4)), 5, 0]);
const SMOKE = pixelPicture({ s: '#e6e4da', t: '#c9c8bc' }, ['.ss', 'st.', '.t.']);
const FRUIT = { o: '#245026', l: '#86c060', m: '#5a9c44', d: '#3a7834', p: '#e0503c', t: '#5a3a22' };
const ORCHARD_TREE = pixelPicture(FRUIT, FRUIT_TREE_ROWS);
const KITCHEN_BED = pixelPicture({ g: '#5f9a3c', h: '#a8cc58', p: '#f08a3c', e: '#7a5a38' }, KITCHEN_BED_ROWS);
const FLOWERBED = pixelPicture({ g: '#3f7a34', p: '#e8607c', w: '#ffffff', y: '#ffd862' }, FLOWERBED_ROWS);
const LEAVES = { o: '#1b3d20', d: '#2b6233', m: '#40854a', l: '#74b267', t: '#4a2f1d' };
const LARGE_TREE = pixelPicture({ ...LEAVES, s: '#5f9440' }, LARGE_TREE_ROWS);
const WELL = pixelPicture({ o: '#2b1c18', r: '#b25a3e', s: '#c2baab', d: '#5f8ca0' }, ['.oro.', 'orrro', '.o.o.', 'ossso', 'osdso', '.ooo.']);
const KNOT_GARDEN = pixelPicture({ h: '#3f7a34', l: '#6fae4a', p: '#e8607c', y: '#ffd862', c: '#c9b88f' }, ['lllllllll', 'lpchhhcpl', 'lchcycchl', 'lhcyyychl', 'lchcycchl', 'lpchhhcpl', 'lllllllll']);
const DUCK_POND = pixelPicture({ e: '#5f9440', w: '#5aa8c8', l: '#c4ecf6', d: '#ffffff', y: '#f0a030' }, ['..eeeeee..', '.ewwwllwe.', 'ewdywwwwwe', 'ewwwwwdywe', '.eewwwwee.', '...eeee...']);
const BEEHIVES = pixelPicture({ o: '#4a3018', y: '#f0c860', m: '#c8943c' }, ['.oo..oo.', 'oymooymo', 'oymooymo', 'oooooooo']);

/** Houses of merchants and knights in walled gardens, all with their chimneys. */
export const MEDIEVAL_VILLAS = gardenQuarter(WALLED, '#f4e4ec', [
  plot('house with a kitchen garden', WALLED, [[10, 2, 15]], [longHouse(TILED), 2, 3], [SMOKE, 6, 1], [KITCHEN_BED, 14, 14], [ORCHARD_TREE, 18, 3], [FLOWERBED, 2, 17]),
  plot('house in an orchard', WALLED, [[15, 2, 16]], [wingedHouse(TILED), 3, 4], [ORCHARD_TREE, 2, 2], [ORCHARD_TREE, 18, 2], [ORCHARD_TREE, 2, 14], [ORCHARD_TREE, 8, 14], [ORCHARD_TREE, 18, 13]),
  plot('house with a fountain', WALLED, [[12, 2, 12]], [longHouse(SLATED), 4, 1], [GARDEN_FOUNTAIN, 1, 13]),
  plot('tower house by a large tree', WALLED, [[12, 2, 15]], [towerHouse(SLATED), 2, 3], [LARGE_TREE, 15, 11], [WELL, 3, 13], [FLOWERBED, 15, 2]),
  plot('tower house with a knot garden', WALLED, [[17, 2, 14]], [towerHouse(TILED), 7, 2], [SMOKE, 20, 0], [KNOT_GARDEN, 3, 12], [ORCHARD_TREE, 1, 5]),
  plot('house by a duck pond', WALLED, [[17, 2, 12]], [wingedHouse(SLATED), 5, 1], [DUCK_POND, 3, 13], [BEEHIVES, 1, 3]),
], [
  drawn('garden tree', 7, LEAVES, GARDEN_TREE_ROWS),
  drawn('fruit tree', 5, FRUIT, FRUIT_TREE_ROWS),
  drawn('rose bush', 4, { o: '#245026', m: '#4f8c3c', p: '#e8607c' }, BUSH_ROWS),
]);
