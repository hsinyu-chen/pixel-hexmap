import { drawn, pixelPicture } from './tile-parts.js';
import { BUSH_ROWS, GARDEN_TREE_ROWS, LARGE_TREE_ROWS, gardenQuarter, plot, type Frame } from './villa-parts.js';

/** Neon, which shines at night as it looks by day. */
const NEON = { c: '#4ff0f0', p: '#ff4fa8', w: '#ffe08a' };

const LIT_WALL: Frame = {
  top: '#4ff0f0', face: '#262a48', side: '#4a5290', shines: NEON.c, pillar: '#ff4fa8', ground: '#2c5660', dark: '#274c56', light: '#35646c', way: '#6b76a8',
  lane: ['#565e8c', '#1c1f36', '#1c1f36'], marks: [6, '#ff4fa8'],
};

/** Letters of the houses: `l`, `m` and `d` panels from light to dark, `B` and `b` dark glass, and the letters of the neon. */
const HOUSE = { o: '#0b0d1c', l: '#8d96c8', m: '#4d5588', d: '#30365e', b: '#1f3d63', B: '#5aa6d0', k: '#121428', ...NEON };
const TERRACES = pixelPicture(HOUSE, [
  '.......ooooooooo',
  '.......occccccco',
  '.......olmmmmmdo',
  '.......oBbwwbbdo',
  'oooooooooooooooo',
  'oppppppppppppppo',
  'olmmmmmmmmmmmmdo',
  'oBbwwboBwwbkkbdo',
  'oBbwwboBwwbkkbdo',
  'oooooooooooooooo',
], NEON);
const WEDGE_HOUSE = pixelPicture(HOUSE, [
  'oooo............',
  'opllooo.........',
  'oplmmmlooo......',
  '.opmmmmmmlooo...',
  '.oopppmmmmmmloo.',
  '.oBbwbpppmmmmmdo',
  '.oBbwbbBwppppppo',
  '.oBbwbbBwwbkkbdo',
  '.oooooooooooooo.',
], NEON);
const ROUND_TOWER = pixelPicture(HOUSE, [
  '....c....',
  '...ooo...',
  '.oollmoo.',
  'ollmmmmdo',
  'occccccco',
  'oBwwbwbdo',
  'opppppppo',
  'oBbwwbbdo',
  'occccccco',
  'oBwbkkbdo',
  'oBwbkkbdo',
  '.ooooooo.',
], NEON);
const LAP_POOL = pixelPicture({ s: '#aab2dc', c: '#4ff0f0', q: '#d8ffff', d: '#22a8c8' }, ['ssssssssssss', 'sccqcccccdds', 'scccccqcccds', 'sdcccccccdds', 'ssssssssssss'], { c: NEON.c, q: '#d8ffff', d: '#22a8c8' });
const LANDING_PAD = pixelPicture({ o: '#0b0d1c', s: '#6b76a8', d: '#434b7c', y: '#ffe08a', r: '#e8eeff', p: '#ff4fa8', b: '#5aa6d0' }, ['..yssssy..', '.ssddddss.', 'ssdprrpdss', 'sddrbbrdds', 'sdrrbbrrds', 'sdrrrrrrds', 'sddroordds', 'ssdpddpdss', '.ssddddss.', '..yssssy..'], { y: NEON.w, p: NEON.p });
const HOLOGRAM = pixelPicture({ o: '#0b0d1c', c: '#8ffcff', p: '#ff8fd0', s: '#6b76a8' }, ['...c.p...', '..cpcpc..', '.pcpcpcp.', 'cpcpcpcpc', '.pcpcpcp.', '..c.c.c..', '....c....', '..ossso..', '...ooo...'], { c: NEON.c, p: NEON.p });
const ZEN_GARDEN = pixelPicture({ s: '#8d96c8', g: '#5a649c', c: '#4ff0f0', o: '#0b0d1c', m: '#2fa394' }, ['ssssssssss', 'sggoogggcs', 'sgommogcgs', 'sggoogcggs', 'sgggcccoos', 'scccggommo', 'sgggggcoos', 'ssssssssss'], { c: NEON.c });
const HOVER_CAR = pixelPicture({ r: '#ff4fa8', h: '#ffb0dc', b: '#1f3d63', c: '#4ff0f0' }, ['.rr.', 'rhhr', 'rbbr', 'rhhr', 'rbbr', '.cc.'], { c: NEON.c });
const GLOW_LEAVES = { o: '#0c1a24', l: '#8ff5d8', m: '#2fa394', d: '#1c6a6e', t: '#7a6a8c' };
const LARGE_TREE = pixelPicture({ ...GLOW_LEAVES, s: '#234650' }, LARGE_TREE_ROWS, { l: '#74dcc2' });

/** Villas of dark glass behind walls with a line of light, far from the crowd below the towers. */
export const CYBERPUNK_VILLAS = gardenQuarter(LIT_WALL, '#ff6fc0', [
  plot('terraces over a lit pool', LIT_WALL, [[16, 2, 13]], [TERRACES, 5, 3], [LAP_POOL, 2, 13], [LARGE_TREE, 1, 3]),
  plot('round tower with a landing pad', LIT_WALL, [[6, 2, 15]], [ROUND_TOWER, 2, 3], [LANDING_PAD, 12, 7]),
  plot('sloping house with a garden of stones', LIT_WALL, [[16, 5, 13]], [WEDGE_HOUSE, 5, 4], [ZEN_GARDEN, 4, 12], [HOVER_CAR, 17, 14]),
  plot('terraces with a hologram', LIT_WALL, [[15, 2, 12]], [TERRACES, 3, 2], [HOLOGRAM, 3, 11]),
  plot('round tower in a garden of stones', LIT_WALL, [[16, 2, 15]], [ROUND_TOWER, 12, 3], [ZEN_GARDEN, 1, 10], [LARGE_TREE, 2, 2]),
  plot('sloping house by a lit pool', LIT_WALL, [[13, 2, 12]], [WEDGE_HOUSE, 1, 3], [LAP_POOL, 1, 13], [LARGE_TREE, 15, 9]),
], [
  drawn('lit tree', 7, GLOW_LEAVES, GARDEN_TREE_ROWS, { l: '#74dcc2', m: '#2a8f84' }),
  drawn('light post', 2, { o: '#0b0d1c', p: '#ff4fa8' }, ['.p.', 'ppp', '.o.', '.o.', '.o.', '.o.'], { p: NEON.p }),
  drawn('lit bush', 4, { o: '#0c1a24', m: '#2fa394', p: '#ff6fc0' }, BUSH_ROWS, { p: NEON.p }),
]);
