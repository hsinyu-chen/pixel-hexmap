import { pond } from './manor-parts.js';
import { LIGHT } from './space-tiles.js';
import { drawn, HULL, pixelPicture } from './tile-parts.js';
import { LARGE_TREE_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';

/** A field of light between small posts. */
const LIGHT_FIELD: Frame = {
  top: '#e6ffff', face: '#7ff0ee', side: '#7ff0ee', posts: 4, shines: LIGHT.strip, pillar: '#e3eaf3', ground: '#5fa39a', dark: '#549389', light: '#70b3a8', way: '#c3cfdc',
  lane: ['#9fb0c6', '#d3dce8', '#b3c0d2'], marks: [6, '#6ff2ff'],
};

/** Letters of the houses: `q`, `l`, `m` and `d` hull from light to dark, `a` and `e` glass, `g` and `h` leaves behind it, `c` light, `k` doors. */
const HOUSE = { ...HULL, q: '#ffffff', c: '#6ff2ff', a: '#d8f6fb', e: '#84bfd2', g: '#8df5ae', h: '#2f9f7a', k: '#27324a' };
const LIT = { c: LIGHT.strip, g: LIGHT.leaf };
const GLASS_DOME = pixelPicture(HOUSE, [
  '.....ooooo......',
  '...ooaaaeeoo....',
  '..oaaaaeaeeeo...',
  '..oaagaehaeeo...',
  '.oaaghgahgheeo..',
  '.oaghhggghhgeo..',
  'oooooooooooooooo',
  'oqqllllllmmmmmdo',
  'olccmccmkkmccmdo',
  'occccccckkccccco',
  'oooooooooooooooo',
], LIT);
const SAUCER_HOUSE = pixelPicture(HOUSE, [
  '......c......',
  '......o......',
  '....ooooo....',
  '..ooaaaeeoo..',
  '.oaaaaaeeeeo.',
  'ooooooooooooo',
  'oqqllllmmmmdo',
  'olccmccmccmdo',
  '.ooooooooooo.',
  '....olmdo....',
  '....okkdo....',
  '...ooooooo...',
], LIT);
const TWIN_PODS = pixelPicture(HOUSE, [
  '..oooo....oooo..',
  '.oqqlmo..oqqlmo.',
  'oqllmmdooqllmmdo',
  'olccmmdoolccmmdo',
  'olccmmdcclccmmdo',
  'olllmmdkkolllmdo',
  'occcccckkoccccco',
  '.ooooookkoooooo.',
], LIT);
const GREENHOUSE = pixelPicture({ o: '#2f5f6c', a: '#e6fbff', e: '#9fd4e0', g: '#8df5ae', h: '#2f9f7a', p: '#ffb0e4' }, ['...ooooo...', '.ooaaeaeoo.', 'oaagaegaeeo', 'oaghpghgheo', 'oaghhghhpeo', 'oghpghhghho', 'ooooooooooo'], { g: LIGHT.leaf, p: LIGHT.petal });
const LANDING_PAD = pixelPicture({ o: '#1c2536', s: '#c3cfdc', d: '#8391a9', c: '#6ff2ff', q: '#ffffff', l: '#b9c5d6', b: '#3fc6d6' }, ['..csssssc..', '.ssdddddss.', 'ssdddodddss', 'sdddoqoddds', 'sddooqloodd', 'sdoqqbllodd', 'sddoqlloddd', 'ssddoloddss', '.ssdddddss.', '..csssssc..'], { c: LIGHT.strip });
const GLOWING_POND = pond({ s: '#c3cfdc', o: '#2f7f94', l: '#e6ffff', w: '#6ff2ff', d: '#3fc6d6' }, { l: '#c8ffff', w: LIGHT.strip, d: LIGHT.band });
const VIOLET_LEAVES = { o: '#3a2a5c', l: '#e0c8ff', m: '#a884e0', d: '#7454b4', t: '#4a3f6c' };
const LARGE_TREE = pixelPicture({ ...VIOLET_LEAVES, s: '#4a857e' }, LARGE_TREE_ROWS);
const MUSHROOMS = pixelPicture({ o: '#5a2a4c', p: '#ffa8dc', q: '#ffe4f4', w: '#f4e8ff' }, ['..ooo.....', '.opqpo.oo.', 'opqppoopqo', 'oooooooooo', '..www..ww.', '..www..ww.'], { p: LIGHT.petal });
const SPHERES = pixelPicture({ o: '#1c2536', q: '#ffffff', l: '#b9c5d6', d: '#8391a9', c: '#6ff2ff' }, ['...ccc...', '..c...c..', '.c.ooo.c.', 'c.oqlo..c', 'c.olddo.c', '.c.oo..c.', '..c...c..', '...ccc...'], { c: LIGHT.strip });

/** Houses under glass in gardens that a field of light keeps in, some with a pad for a ship of their own. */
export const SPACE_VILLAS = gardenQuarter(LIGHT_FIELD, '#ffb0e4', [
  plot('garden dome by a glowing pond', LIGHT_FIELD, [[16, 2, 13]], [GLASS_DOME, 4, 2], [GLOWING_POND, 1, 13]),
  plot('saucer house with a landing pad', LIGHT_FIELD, [[6, 2, 14]], [SAUCER_HOUSE, 1, 3], [LANDING_PAD, 12, 8]),
  plot('twin pods with a greenhouse', LIGHT_FIELD, [[14, 2, 12]], [TWIN_PODS, 6, 4], [GREENHOUSE, 1, 11]),
  plot('garden dome by a violet tree', LIGHT_FIELD, [[9, 2, 15]], [GLASS_DOME, 1, 4], [LARGE_TREE, 15, 1], [MUSHROOMS, 13, 13]),
  plot('saucer house with a greenhouse', LIGHT_FIELD, [[16, 2, 13]], [SAUCER_HOUSE, 10, 2], [GREENHOUSE, 1, 10], [LARGE_TREE, 2, 1]),
  plot('twin pods with hanging spheres', LIGHT_FIELD, [[9, 2, 11]], [TWIN_PODS, 2, 3], [SPHERES, 13, 10], [LARGE_TREE, 1, 10]),
], [
  drawn('violet tree', 6, VIOLET_LEAVES, ['..ooo..', '.ollmo.', 'olmmmdo', 'ommmddo', '.odddo.', '...t...', '...t...', '..ttt..']),
  drawn('glowing mushroom', 4, { o: '#5a2a4c', p: '#ffa8dc', q: '#ffe4f4', w: '#f4e8ff' }, ['.ooo.', 'opqpo', 'ooooo', '..w..', '..w..'], { p: LIGHT.petal }),
  drawn('light plant', 4, { o: '#2f7f94', c: '#c8ffff', m: '#4fc8b0' }, ['.c..', 'cm.c', '.mcm', 'ommo'], { c: LIGHT.strip }),
]);
