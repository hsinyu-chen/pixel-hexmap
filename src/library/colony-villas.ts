import { LIGHT, PANEL } from './colony-tiles.js';
import { drawn, pixelPicture } from './tile-parts.js';
import { KITCHEN_BED_ROWS, LARGE_TREE_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';

const BARRIER: Frame = {
  top: '#ffffff', face: '#f08a2c', side: '#d8d4ca', pillar: '#f2c83c', ground: '#96b060', dark: '#89a355', light: '#a5be70', way: '#d5d0c8',
  lane: ['#8f8a82', '#c4beb4', '#b2aca2'], marks: [6, '#f0a050'],
};

/** Letters of the houses: `l`, `m` and `d` panels from light to dark, `y` marks, `c` windows, `k` doors, `n` and `e` glass over the plants `g` and `h`. */
const HOUSE = { ...PANEL, y: '#f08a2c', c: '#8fe0f0', k: '#2f3540', n: '#eaf8f6', e: '#a8d4d2', g: '#86cf6a', h: '#4f9a52' };
const LIT = { c: LIGHT.window, g: LIGHT.leaf };
const ROUND_HALLS = pixelPicture(HOUSE, [
  '...oooooo.......',
  '..ollllmmo......',
  '.olllllmmmoooo..',
  'ollccllccmdllmo.',
  'ollccllccmdllmdo',
  'oyyyyyyyyyydccdo',
  'olllkkllmmddccdo',
  'olllkkllmmddmmdo',
  'oooookkooooooooo',
], LIT);
const GARDEN_DOME = pixelPicture(HOUSE, [
  '....oooooo......',
  '..oonnneeeoo....',
  '.onnnneneeeeo...',
  '.onngnhegeeeo...',
  'onnghggghgheeo..',
  'ongghhgghhggeo..',
  'oooooooooooooooo',
  'olllyllllmymmmdo',
  'olccycckkmyccmdo',
  'olccycckkmyccmdo',
  'ooooooookkoooooo',
], LIT);
const TOWER_HABITAT = pixelPicture({ ...HOUSE, r: '#ff5a4a' }, [
  '....r.......',
  '....o.......',
  '..ooooo.....',
  '.ollmmdo....',
  'occccccco...',
  'olllmmmdo...',
  '.oyyyyyo....',
  '.ollmmdooooo',
  '.occccdollmo',
  '.ollmmdolcdo',
  '.olkkmdolcdo',
  '.olkkmdolldo',
  '.ookkooooooo',
], { c: LIGHT.window, r: LIGHT.beacon });
const SOLAR_PANELS = pixelPicture({ o: '#1c2234', l: '#8fb4f4', b: '#3a5aa8', d: '#283c70' }, ['oooooooooo', 'olbolbolbo', 'obdobdobdo', 'oooooooooo', '..o.o.o...', 'oooooooooo', 'olbolbolbo', 'obdobdobdo', 'oooooooooo']);
const ROVER = pixelPicture({ o: '#22262e', l: '#f2f0ea', c: '#8fe0f0', y: '#f08a2c', k: '#3a3f48' }, ['.occo.', 'kollok', 'kollok', '.oyyo.', 'kollok', 'kollok', '.oooo.']);
const LANDING_PAD = pixelPicture({ o: '#22262e', s: '#e4e0d6', d: '#8f8a82', y: '#f08a2c', r: '#ff5a4a', l: '#f2f0ea', c: '#8fe0f0' }, ['r.sssss.r', '.sddydds.', 'sdddoddds', 'sddolodds', 'syoclcoys', 'sdolllods', 'sdooooood', '.sdydyds.', 'r.sssss.r'], { r: LIGHT.beacon });
const VEGETABLE_BED = pixelPicture({ g: '#8fd06a', h: '#4a9a56', p: '#f06a4c', e: '#6b4f3a' }, KITCHEN_BED_ROWS);
const CLEAR_POOL = pixelPicture({ s: '#f2f0ea', y: '#f08a2c', l: '#d8fbff', w: '#6fd0e4', d: '#45a8c4' }, ['.ssssssss.', 'sywwlwwwys', 'swlwwwwwds', 'swwwwlwdds', 'sywwwwddys', '.ssssssss.']);
const LEAVES = { o: '#22452c', d: '#3a7a42', m: '#5fa858', l: '#a4d87c', t: '#6a5040' };
const LARGE_TREE = pixelPicture({ ...LEAVES, s: '#7c944e' }, LARGE_TREE_ROWS);

/** Homes of the first families under domes, with green that costs a fortune where nothing grows outside. */
export const COLONY_VILLAS = gardenQuarter(BARRIER, '#f0a050', [
  plot('garden dome with a pool', BARRIER, [[11, 2, 13]], [GARDEN_DOME, 3, 2], [CLEAR_POOL, 1, 13], [LARGE_TREE, 15, 10]),
  plot('round halls with solar panels', BARRIER, [[6, 2, 15]], [ROUND_HALLS, 1, 7], [SOLAR_PANELS, 13, 2], [LARGE_TREE, 2, 1]),
  plot('tower habitat with a landing pad', BARRIER, [[5, 2, 15]], [TOWER_HABITAT, 2, 3], [LANDING_PAD, 14, 9], [LARGE_TREE, 14, 1]),
  plot('garden dome with a rover', BARRIER, [[11, 2, 14], [17, 5, 12]], [GARDEN_DOME, 3, 4], [ROVER, 16, 12], [VEGETABLE_BED, 2, 15]),
  plot('round halls by a pool', BARRIER, [[11, 2, 11]], [ROUND_HALLS, 6, 3], [CLEAR_POOL, 1, 13], [LARGE_TREE, 15, 11]),
  plot('tower habitat with vegetable beds', BARRIER, [[15, 2, 16]], [TOWER_HABITAT, 11, 3], [VEGETABLE_BED, 2, 3], [VEGETABLE_BED, 2, 10]),
], [
  drawn('garden tree', 6, LEAVES, ['..ooo..', '.ollmo.', 'olmmmdo', 'ommmddo', '.odddo.', '...t...', '.ooooo.', '.o...o.']),
  drawn('plant dome', 3, { o: '#26343a', n: '#eaf8f6', e: '#a8d4d2', g: '#86cf6a', h: '#4f9a52', w: '#c9ccc8' }, ['..ooo..', '.onneo.', 'onghgeo', 'oghghgo', 'owwwwwo', '.ooooo.'], { g: LIGHT.leaf }),
  drawn('lamp', 2, { o: '#22262e', y: '#ffdc8a', m: '#97948e' }, ['ooo', 'oyo', '.m.', '.m.', '.m.', '.o.'], { y: LIGHT.window }),
]);
