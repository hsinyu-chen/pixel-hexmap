import { drawn, pixelPicture } from './tile-parts.js';
import { BAMBOO_ROWS, BUSH_ROWS, GARDEN_TREE_ROWS, LARGE_TREE_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';
import { LAMPLIGHT, SPIRIT_LIGHT } from './xianxia-tiles.js';

const JADE_WALL: Frame = {
  top: '#ffffff', face: '#8fc4b6', side: '#cfeae0', pillar: '#ffd76a', ground: '#a9d8b2', dark: '#9acca5', light: '#bfe6c6', way: '#f2f6f0',
  lane: ['#b4cac8', '#eef3ee', '#d3e0dc'], marks: [6, '#ffe7a0'],
};

/** Letters of the houses: `r` and `q` roof, `y` gold, `w` and `v` walls, `k` doors, `l` lamps. */
const PALACE = { o: '#20343c', y: '#ffd76a', r: '#5fc4b8', q: '#2f8a88', w: '#ffffff', v: '#cfdfe4', k: '#3a4a58', l: '#ffd76a' };
const VIOLET = { ...PALACE, r: '#a79be0', q: '#6a5cae' };
const LIT = { l: LAMPLIGHT };
const greatHall = (palette: typeof PALACE) => pixelPicture(palette, [
  '......yyyy......',
  '....oorrqqoo....',
  'y..orrrrqqqqo..y',
  'oooorrrrqqqqoooo',
  '.oooooooooooooo.',
  'y..owlwkklwlo..y',
  'orrrrrrrqqqqqqqo',
  '.orrrrrrqqqqqqo.',
  '..oooooooooooo..',
  '..owlwlkklwlvo..',
  '..owlwlkklwlvo..',
  '.ovvvvvvvvvvvvo.',
  '.oooooooooooooo.',
], LIT);
const roundPavilion = (palette: typeof PALACE) => pixelPicture(palette, [
  '.....y.....',
  '....oyo....',
  '...orrqo...',
  '..orrrqqo..',
  '.orrrrqqqo.',
  'ooooooooooo',
  '.owlwkwlvo.',
  '.owlwkwlvo.',
  'ovvvvvvvvvo',
  '.ooooooooo.',
], LIT);
const PAGODA = pixelPicture(PALACE, [
  '....y....',
  '...oyo...',
  '..orrqo..',
  '.ooooooo.',
  '..owlvo..',
  '.orrrqqo.',
  'ooooooooo',
  '..owlvo..',
  'orrrrqqqo',
  'ooooooooo',
  '.owlkkvo.',
  '.owlkkvo.',
  '.ooooooo.',
], LIT);

const PEACH = { o: '#7a3a5c', l: '#ffe3ee', m: '#ffb0cc', d: '#dd7aa4', t: '#6a4a3e' };
const PEACH_TREE = pixelPicture({ ...PEACH, s: '#8cc49a' }, LARGE_TREE_ROWS);
const WORLD_TREE = pixelPicture({ o: '#1f5a50', l: '#c8ffe0', m: '#6cd0a8', d: '#3f9482', t: '#8a5a44', p: '#ff7a8c' }, ['...oooooo...', '.oollllmmoo.', 'ollplmmmpmdo', 'olllmmpmmmdo', 'olpmmmmmdpdo', '.ommmpmdddo.', '..ooottoo...', '....ottto...', '...otttto...']);
const WATER = { s: '#f4fffa', w: '#7fdce0', l: '#eaffff', d: '#4fb4c4' };
const LOTUS_POND = pixelPicture({ ...WATER, g: '#4fae78', p: '#ff8cb8', q: '#ffffff' }, ['..ssssssss..', '.swwwlwwwws.', 'swgggwwwwwws', 'swgpgwwgggws', 'swwqwwwgpgws', 'sdlwwwwwqwds', '.sddwwwwdds.', '..ssssssss..']);
const CLOUDS = pixelPicture({ c: '#ffffff', e: '#cfe0ee' }, ['...ccc....', '.cccccccc.', 'cceccceccc', '.ee.eeee..']);
const WATERFALL = pixelPicture({ ...WATER, o: '#4a5a5c', m: '#a8b4ac', g: '#5fae7c' }, ['.ooo.ooo..', 'ogmolommgo', 'ommlwlmmmo', 'omolwlommo', '.oowwloo..', '.swlwlws..', 'swwwwwwws.', '.sdwwwds..', '..sssss...']);
const SWORD_IN_STONE = pixelPicture({ o: '#2a3a44', c: '#d8ffff', b: '#8feaf6', y: '#ffd76a', m: '#a8b4ac', d: '#77857f' }, ['....y....', '....o....', '..yyyyy..', '....c....', '...bcb...', '....c....', '...bcb...', '..ooco...', '.ommommo.', 'ommdmmddo', '.ooooooo.'], { c: SPIRIT_LIGHT, b: SPIRIT_LIGHT });
const FURNACE = pixelPicture({ o: '#2a2420', y: '#ffd76a', g: '#b8863c', f: '#ff9440', h: '#fff0a8', s: '#e8e0f4' }, ['...s.....', '..s.ss...', '...s.....', '..ooooo..', '.oyyyggo.', 'ooyhhhgoo', 'oyyfhfggo', '.oyyyggo.', '..ooooo..', '.oo...oo.'], { f: '#ff9440', h: '#ffe08e' });
const STAR_ARRAY = pixelPicture({ s: '#e8f2f0', c: '#4fd8ec', y: '#ffd76a', q: '#ffffff' }, ['...sssss...', '.ssccccsss.', '.scsyssscs.', 'sccssyssccs', 'scyssqssycs', 'sccssyssccs', '.scsssyscs.', '.sssccccss.', '...sssss...'], { c: SPIRIT_LIGHT, y: LAMPLIGHT });
const CRANE = pixelPicture({ o: '#2a3a44', w: '#ffffff', r: '#e8503c', y: '#ffd76a' }, ['..oo.....', '.orro....', 'yowwo....', '..owo....', '..owwooo.', '..owwwwoo', '...owwooo', '....ooo..', '....o.o..', '....o.o..']);
const SPIRIT_STONES = pixelPicture({ o: '#2f7f94', c: '#d8ffff', d: '#7ce8f4' }, ['...o....', '..oco...', '..odo.o.', 'o.cdooco', 'cooddodo', 'dooddodo', '.oooooo.'], { c: SPIRIT_LIGHT, d: SPIRIT_LIGHT });
const JADE_BAMBOO = pixelPicture({ o: '#3f9482', l: '#d8ffe8', m: '#3fb08c' }, BAMBOO_ROWS);
const FLOATING_ROCK = pixelPicture({ o: '#3a4a4c', g: '#6cc088', l: '#b8f0c8', m: '#b0a890', d: '#7a7262', e: '#8cc49a', p: '#ffb0cc' }, ['...pp.....', '.oopplooo.', 'olllggglgo', 'ogggggggmo', '.ommmmddo.', '..omdddo..', '...oddo...', '....oo....', '..........', '..eeeeee..']);

/** Residences of immortals behind walls of jade, each with a marvel of its own in the garden. */
export const XIANXIA_VILLAS = gardenQuarter(JADE_WALL, '#ffc8dc', [
  plot('great hall by a lotus pond', JADE_WALL, [[17, 2, 15]], [greatHall(PALACE), 6, 2], [LOTUS_POND, 1, 11], [CLOUDS, 0, 3]),
  plot('round pavilion under a tree of peaches', JADE_WALL, [[16, 2, 13]], [roundPavilion(PALACE), 11, 5], [WORLD_TREE, 1, 7], [CLOUDS, 2, 2]),
  plot('violet hall before a circle of stars', JADE_WALL, [[17, 2, 13]], [greatHall(VIOLET), 7, 1], [STAR_ARRAY, 2, 10]),
  plot('pagoda by a waterfall', JADE_WALL, [[6, 2, 14]], [PAGODA, 2, 3], [WATERFALL, 12, 4], [PEACH_TREE, 13, 12]),
  plot('hall with a furnace for elixirs', JADE_WALL, [[9, 2, 13]], [greatHall(PALACE), 2, 2], [FURNACE, 13, 9], [PEACH_TREE, 1, 11]),
  plot('pavilion before a sword in a stone', JADE_WALL, [[6, 2, 12]], [roundPavilion(VIOLET), 2, 4], [SWORD_IN_STONE, 13, 6], [CLOUDS, 11, 2], [CLOUDS, 9, 15]),
  plot('pagoda with a crane', JADE_WALL, [[16, 2, 14]], [PAGODA, 12, 2], [CRANE, 2, 9], [PEACH_TREE, 2, 2], [CLOUDS, 13, 15]),
  plot('two pavilions with jade bamboo', JADE_WALL, [[16, 2, 15]], [roundPavilion(PALACE), 1, 2], [roundPavilion(VIOLET), 11, 7], [JADE_BAMBOO, 13, 2], [SPIRIT_STONES, 2, 12]),
  plot('hall under a floating rock', JADE_WALL, [[9, 2, 15]], [greatHall(PALACE), 2, 4], [FLOATING_ROCK, 13, 9]),
], [
  drawn('peach tree', 5, PEACH, GARDEN_TREE_ROWS),
  drawn('jade tree', 4, { o: '#1f5a50', l: '#b8f0d0', m: '#6cc4a4', d: '#3f9482', t: '#6a4a3e' }, GARDEN_TREE_ROWS),
  drawn('spirit bush', 4, { o: '#3f8a7a', m: '#8fd8b8', p: '#d8ffff' }, BUSH_ROWS, { p: SPIRIT_LIGHT }),
]);
