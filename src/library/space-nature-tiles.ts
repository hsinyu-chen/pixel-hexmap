import type { TileRecipe } from '../tile-recipe.js';
import { pieceProp } from './piece-pictures.js';
import { PIECE_PICTURES } from './pieces.js';
import { HILL_ROWS, REED_ROWS, SMALL_CRATER_ROWS, TUFT_ROWS, drawn, mottled } from './tile-parts.js';

const PINK_CRYSTAL = { o: '#5a2a4c', l: '#ffd9ee', m: '#ec8fc0', d: '#b0588f' };
const RED_CRATER = { o: '#6d4436', l: '#d3a38f', m: '#b98672', d: '#7d5040', k: '#5a372c' };

/** Land and water of a far planet, and the space around it. */
export const SPACE_NATURE_TILES = {
  violetMeadow: {
    height: 5,
    liquid: false,
    ground: { base: '#73729a', layers: mottled('#6a698f', '#7e7da5') },
    props: [
      drawn('tuft', 6, { d: '#4e4c74', l: '#aaa9d2' }, TUFT_ROWS),
      pieceProp({ name: 'glowing mushrooms', amount: 1, part: 'mushrooms' }),
      pieceProp({ name: 'glowing bush', amount: 1, part: 'bush' }),
    ],
  },
  glowForest: {
    height: 7,
    liquid: false,
    ground: { base: '#2d4a63', layers: mottled('#264058', '#365670') },
    props: [
      pieceProp({ name: 'umbrella tree', amount: 7, part: 'umbrella_tree' }),
      pieceProp({ name: 'bulb tree', amount: 7, part: 'bulb_tree' }),
    ],
  },
  violetHills: {
    height: 6,
    liquid: false,
    ground: { base: '#8986b2', layers: mottled('#7f7ca7', '#9593bd') },
    props: [drawn('hill', 7, { o: '#55527f', l: '#bdbbe4', m: '#9f9dca', d: '#7a78a4' }, HILL_ROWS)],
  },
  rustPeaks: {
    height: 8,
    liquid: false,
    ground: { base: '#84625c', layers: mottled('#795852', '#906e67') },
    props: [
      { name: 'peak', amount: 5, width: 20, height: 17, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: 20, h: 17, color: '#b57a66', top: '#f0c9a0' }] },
    ],
  },
  glowSea: {
    height: 0,
    liquid: true,
    ground: { base: '#1b6b7c', layers: [...mottled('#186273', '#207687'), { pattern: 'waves', color: '#5fe0d2', size: 6, amount: 2 }] },
    props: [],
  },
  glowLake: {
    height: 0,
    liquid: true,
    ground: { base: '#218590', layers: [...mottled('#1e7b87', '#28909a'), { pattern: 'waves', color: '#86f2e0', size: 8, amount: 1 }] },
    props: [],
  },
  glowRiver: {
    height: 1,
    liquid: true,
    ground: { base: '#2a98a0', layers: [...mottled('#268e97', '#35a6ad'), { pattern: 'waves', color: '#a4fbea', size: 5, amount: 2 }] },
    props: [],
  },
  lilacShore: {
    height: 2,
    liquid: false,
    ground: { base: '#c3b4cb', layers: [...mottled('#b8a8c1', '#cfc1d6'), { pattern: 'grains', color: '#e4daea', size: 1, amount: 1 }, { pattern: 'dots', color: '#8fe6e6', size: 10, amount: 1 }] },
    props: [],
  },
  crystalDesert: {
    height: 2,
    liquid: false,
    ground: { base: '#d59a7c', layers: [...mottled('#ca8f71', '#dfa78a'), { pattern: 'waves', color: '#b97d60', size: 7, amount: 5 }] },
    props: [
      drawn('tall crystals', 2, PINK_CRYSTAL, PIECE_PICTURES.crystals.rows),
      drawn('leaning crystals', 2, PINK_CRYSTAL, PIECE_PICTURES.leaning_crystals.rows),
    ],
  },
  iceField: {
    height: 6,
    liquid: false,
    ground: { base: '#dfe8ee', layers: [...mottled('#d2dde6', '#edf3f7'), { pattern: 'waves', color: '#bccbd8', size: 8, amount: 3 }] },
    props: [
      pieceProp({ name: 'tall crystals', amount: 3, part: 'crystals' }),
      pieceProp({ name: 'leaning crystals', amount: 3, part: 'leaning_crystals' }),
    ],
  },
  sporeMarsh: {
    height: 4,
    liquid: false,
    ground: {
      base: '#3f5a5c',
      layers: [
        ...mottled('#375052', '#496668'),
        { pattern: 'blotches', color: '#4f9a6a', size: 7, amount: 2 },
        { pattern: 'waves', color: '#a5e88a', size: 7, amount: 1 },
      ],
    },
    props: [
      drawn('reeds', 6, { d: '#274448', l: '#7fd0b8', t: '#ffe08a' }, REED_ROWS),
      pieceProp({ name: 'spore pod', amount: 3, part: 'spore_pod' }),
    ],
  },
  craterField: {
    height: 4,
    liquid: false,
    ground: { base: '#a37260', layers: [...mottled('#976856', '#ae7e6c'), { pattern: 'grains', color: '#8a5c4c', size: 3, amount: 1 }] },
    props: [
      pieceProp({ name: 'crater', amount: 3, part: 'crater' }),
      drawn('small crater', 4, RED_CRATER, SMALL_CRATER_ROWS),
      pieceProp({ name: 'standing rock', amount: 3, part: 'standing_rock' }),
    ],
  },
  deepSpace: {
    height: 0,
    liquid: false,
    ground: {
      base: '#10142e',
      layers: [
        { pattern: 'blotches', color: '#171b3b', size: 9, amount: 3 },
        { pattern: 'blotches', color: '#271f52', size: 15, amount: 2 },
        { pattern: 'dots', color: '#6f7fb8', size: 4, amount: 1 },
      ],
    },
    props: [
      {
        name: 'star',
        amount: 5,
        width: 5,
        height: 5,
        grows: false,
        shapes: [{ kind: 'rect', x: 2, y: 2, w: 1, h: 1, color: '#f4f8ff', glow: true }],
      },
      drawn('asteroid', 3, { o: '#070a18', l: '#a59db4', m: '#77708a', d: '#4b4660' }, [
        '..oooo..',
        '.ollmmo.',
        'olmdmmdo',
        'olmmmddo',
        '.ommddo.',
        '..oooo..',
      ]),
      drawn('ringed planet', 1, { o: '#070a18', l: '#ffd0a0', m: '#e08a6a', d: '#9a4f5f', r: '#e8dcc0' }, [
        '.....ooooo.....',
        '....ollmmmo....',
        '...ollmmmmdo.rr',
        '...olmmmmddrrr.',
        '...ommmmrrrdo..',
        '.rrrrrrrrdddo..',
        'rrrrommdddddo..',
        '....oddddddo...',
        '.....ooooo.....',
      ]),
    ],
  },
} as const satisfies Readonly<Record<string, TileRecipe>>;
