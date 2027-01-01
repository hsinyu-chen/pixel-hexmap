import { LIGHT } from './infernal-tiles.js';
import { pond } from './manor-parts.js';
import { drawn, pixelPicture } from './tile-parts.js';
import { BUSH_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';

const BASALT_WALL: Frame = {
  top: '#9a8494', face: '#2c1e2c', side: '#5f4a5c', pillar: '#f0e0c4', ground: '#5c3a48', dark: '#50303e', light: '#6a4554', way: '#8a6a70',
  lane: ['#7a4438', '#3f2a30', '#35232a'], marks: [5, '#e8602c'],
};

/** Letters of the houses: `b` horn and bone, `r` and `q` roof, `l`, `m` and `d` basalt from light to dark, `f`, `g` and `h` fire, `k` doors. */
const HOUSE = { o: '#120a12', l: '#9a8494', m: '#6a5464', d: '#443244', k: '#1c121e', r: '#c04840', q: '#842c38', b: '#f0e0c4', f: '#ffe08a', g: '#ff8a2c', h: '#d8402c' };
const FIRELIGHT = { f: LIGHT.hot, g: LIGHT.flame };
const HORNED_HOUSE = pixelPicture(HOUSE, [
  'b..............b',
  'bb....oooo....bb',
  '.bb.oorrqqoo.bb.',
  '..boorrrqqqoob..',
  '.oorrrrrqqqqqoo.',
  'oooooooooooooooo',
  '.olfgmmffmdfgdo.',
  '.olfgmfggfdfgdo.',
  '.olmmmfggfmmddo.',
  '.olmmmkffkmmddo.',
  '.ooooookkoooooo.',
], FIRELIGHT);
const SPIKED_KEEP = pixelPicture(HOUSE, [
  '...b.........',
  '..obo....b...',
  '..oro...obo..',
  '.orrqo..oro..',
  '.orrqo.orrqo.',
  'orrrqqoorrqo.',
  'ooooooorrrqqo',
  '.olfmdooooooo',
  '.olfmdolffdo.',
  '.olgmdolggdo.',
  '.olmmmmkkmdo.',
  '.olfmfmkkddo.',
  '.olgmgmkkddo.',
  '.ooooookkooo.',
], FIRELIGHT);
const DRAGON_HALL = pixelPicture(HOUSE, [
  '.b..b..b..b..b..',
  '.oooooooooooooo.',
  'orrrrrrrqqqqqqqo',
  'orhrrhrrqhqqhqqo',
  'oooooooooooooooo',
  'bolfglmkkmmfgdob',
  'bolfglmkkmmfgdob',
  'bolmmmgffgmmddob',
  '.oooooofgoooooo.',
], FIRELIGHT);
const LAVA_POOL = pond({ s: '#8a7484', o: '#7a1f1a', l: '#ffe08a', w: '#ff8a2c', d: '#e0521f' }, { l: LIGHT.hot, w: LIGHT.flame, d: LIGHT.edge });
const LAVA_FALL = pixelPicture({ o: '#120a12', m: '#6a5464', l: '#9a8494', w: '#ff8a2c', f: '#ffe08a', d: '#d8402c' }, ['.ooo..ooo.', 'olmmoommmo', 'ommofwommo', 'olmowfommo', '.omowfomo.', '..ofwfwo..', '.dwfwwfwd.', 'dwwwfwwwwd', '.dddwwddd.'], { w: LIGHT.flame, f: LIGHT.hot, d: LIGHT.edge });
const GREAT_SKULL = pixelPicture({ o: '#2c1e2c', b: '#f0e0c4', B: '#b8a488', k: '#1c121e', f: '#ff8a2c' }, ['..oooooo..', '.obbbbbBo.', 'obbbbbbBBo', 'obkkbbkkBo', 'obkfbbkfBo', 'obbbkkbBBo', '.obbbbbBo.', '.obobobBo.', '..oooooo..'], { f: LIGHT.flame });
const THORN_TREE = pixelPicture({ o: '#1c0c14', l: '#c878a0', m: '#8a4468', d: '#5c2a48' }, ['.o.o..o.o.', 'oloolooolo', '.olmloomo.', 'oolmmlmoo.', '.ommmdmdoo', 'oloommdoo.', '.o.omdo.o.', '...omdo...', '..oommoo..', '..oooooo..']);
const BRAZIER = pixelPicture({ o: '#120a12', m: '#6a5464', f: '#ffe08a', g: '#ff8a2c', h: '#d8402c' }, ['..g..', '.gfh.', 'hgffg', 'ooooo', '.omo.', '.omo.', 'ooooo'], { f: LIGHT.hot, g: LIGHT.flame, h: LIGHT.edge });
const FIRE_MAZE = pixelPicture({ s: '#8a7484', g: '#ff8a2c', f: '#ffe08a', k: '#2c1e2c' }, ['kkkkkkkkkk', 'kggggggggk', 'kgkkkkkkgk', 'kgkgffgkgk', 'kgkgkkgkgk', 'kgkkkkggkk', 'kggggkkkkk', 'kkkkkkkkkk'], { g: LIGHT.flame, f: LIGHT.hot });

/** Seats of demon lords behind basalt, with fire where others have water. */
export const INFERNAL_VILLAS = gardenQuarter(BASALT_WALL, '#ff8a2c', [
  plot('horned house by a pool of lava', BASALT_WALL, [[15, 2, 12]], [HORNED_HOUSE, 7, 2], [LAVA_POOL, 2, 13]),
  plot('spiked keep by a fall of lava', BASALT_WALL, [[8, 2, 15]], [SPIKED_KEEP, 1, 2], [LAVA_FALL, 13, 8]),
  plot('dragon hall with a thorn tree', BASALT_WALL, [[9, 2, 13]], [DRAGON_HALL, 2, 5], [THORN_TREE, 13, 9]),
  plot('horned house with a great skull', BASALT_WALL, [[9, 2, 13]], [HORNED_HOUSE, 2, 2], [GREAT_SKULL, 13, 10], [BRAZIER, 2, 12]),
  plot('spiked keep with a maze of fire', BASALT_WALL, [[17, 2, 15]], [SPIKED_KEEP, 10, 2], [FIRE_MAZE, 1, 10]),
  plot('dragon hall with braziers', BASALT_WALL, [[13, 2, 11]], [DRAGON_HALL, 6, 2], [BRAZIER, 2, 12], [BRAZIER, 7, 12], [BRAZIER, 18, 12]),
], [
  drawn('thorn tree', 6, { o: '#1c0c14', l: '#c878a0', m: '#8a4468', d: '#5c2a48' }, ['o.o.o.o', 'oloolo.', '.olmomo', 'oommdo.', '..omo.o', '..omo..', '..omo..', '.ooooo.']),
  drawn('fire bloom', 5, { o: '#2c1420', m: '#6e3654', p: '#ff8a2c' }, BUSH_ROWS, { p: LIGHT.flame }),
  drawn('horn', 2, { o: '#2c1e2c', b: '#f0e0c4', B: '#b8a488' }, ['..ob', '.obb', '.obB', 'obB.', 'obB.', 'oooo']),
]);
