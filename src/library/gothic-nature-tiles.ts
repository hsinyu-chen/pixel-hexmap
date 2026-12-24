import type { TileRecipe } from '../tile-recipe.js';
import { pieceProp } from './piece-pictures.js';
import { BARE_TREE_ROWS, HILL_ROWS, REED_ROWS, ROCK_ROWS, TUFT_ROWS, drawn, mottled } from './tile-parts.js';

/** Land and water where the sun seldom shines. */
export const GOTHIC_NATURE_TILES = {
  graveMeadow: {
    height: 5,
    liquid: false,
    ground: { base: '#6b7a6c', layers: mottled('#617061', '#768577') },
    props: [
      drawn('tuft', 6, { d: '#495a4c', l: '#9dae98' }, TUFT_ROWS),
      pieceProp({ name: 'bare tree', amount: 1, part: 'bare_tree' }),
    ],
  },
  gnarledWoods: {
    height: 7,
    liquid: false,
    ground: { base: '#56656a', layers: [...mottled('#4d5b60', '#607075'), { pattern: 'waves', color: '#7d9096', size: 8, amount: 3 }] },
    props: [
      drawn('crooked tree', 8, { o: '#0f0e17', l: '#5d5c7c', m: '#3a3950', d: '#262536', t: '#4d4355' }, [
        '....oooo.....',
        '..oolllmoo...',
        '.ollmllmmmoo.',
        'ollmmmmmdmmdo',
        'olmmdmmmmdddo',
        '.oomddmddddo.',
        'olmmoooodddoo',
        '.ooo.otoo.ooo',
        '.....otto....',
        '....otto.....',
        '....oto......',
        '....otto.....',
        '...oooooo....',
      ]),
      pieceProp({ name: 'twisted tree', amount: 5, part: 'twisted_tree' }),
    ],
  },
  moorHills: {
    height: 6,
    liquid: false,
    ground: { base: '#7a6a7c', layers: mottled('#6f6071', '#867688') },
    props: [drawn('hill', 7, { o: '#42364a', l: '#b39fb6', m: '#947f98', d: '#6a5970' }, HILL_ROWS)],
  },
  darkSpires: {
    height: 8,
    liquid: false,
    ground: { base: '#5d5b68', layers: mottled('#54525f', '#686673') },
    props: [
      { name: 'peak', amount: 6, width: 17, height: 19, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: 17, h: 19, color: '#5c5b6e', top: '#acbad6' }] },
    ],
  },
  moonlitSea: {
    height: 0,
    liquid: true,
    ground: { base: '#2d3c5e', layers: [...mottled('#293756', '#334368'), { pattern: 'waves', color: '#8fa6d6', size: 6, amount: 2 }] },
    props: [],
  },
  moonlitLake: {
    height: 0,
    liquid: true,
    ground: { base: '#394c70', layers: [...mottled('#344668', '#40547a'), { pattern: 'waves', color: '#b3c6ec', size: 8, amount: 1 }] },
    props: [],
  },
  moonlitRiver: {
    height: 1,
    liquid: true,
    ground: { base: '#455a80', layers: [...mottled('#3f5377', '#4e648b'), { pattern: 'waves', color: '#c2d3f2', size: 5, amount: 2 }] },
    props: [],
  },
  paleShore: {
    height: 2,
    liquid: false,
    ground: { base: '#a59d92', layers: [...mottled('#9a9287', '#b0a89d'), { pattern: 'grains', color: '#c2bbb0', size: 1, amount: 1 }] },
    props: [],
  },
  bleakSnow: {
    height: 6,
    liquid: false,
    ground: { base: '#bcc6d6', layers: [...mottled('#afbaca', '#cad3e1'), { pattern: 'waves', color: '#98a6ba', size: 8, amount: 3 }] },
    props: [drawn('bare tree', 3, { o: '#191620', l: '#dfe8f5', m: '#5a5266', d: '#3b3446' }, BARE_TREE_ROWS), drawn('rock', 2, { o: '#4c5668', l: '#f4f8ff', m: '#8f9bb0' }, ROCK_ROWS)],
  },
  ashDunes: {
    height: 2,
    liquid: false,
    ground: { base: '#a08f88', layers: [...mottled('#95847d', '#ab9a93'), { pattern: 'waves', color: '#837069', size: 7, amount: 5 }] },
    props: [
      pieceProp({ name: 'standing stones', amount: 1, part: 'standing_stones' }),
      pieceProp({ name: 'rock', amount: 2, part: 'rock' }),
    ],
  },
  mistMarsh: {
    height: 4,
    liquid: false,
    ground: {
      base: '#5b6962',
      layers: [
        ...mottled('#525f58', '#66746d'),
        { pattern: 'blotches', color: '#465761', size: 7, amount: 3 },
      ],
    },
    props: [
      drawn('withered reeds', 6, { d: '#38403a', l: '#b3ab8a', t: '#7a6250' }, REED_ROWS),
      {
        name: 'mist',
        amount: 5,
        width: 22,
        height: 6,
        grows: false,
        shapes: [
          { kind: 'line', x: 3, y: 2, w: 10, h: 0, color: '#a3b3b6', glow: true },
          { kind: 'line', x: 8, y: 3, w: 11, h: 0, color: '#8b9da1', glow: true },
        ],
      },
    ],
  },
  scorchedEarth: {
    height: 4,
    liquid: false,
    ground: { base: '#6b5f5f', layers: [...mottled('#605454', '#776b6b'), { pattern: 'cracks', color: '#4b4043', size: 8, amount: 1 }] },
    props: [
      drawn('upright stone', 2, { o: '#221e24', l: '#a09aa4', m: '#77717c', d: '#544e5a' }, [
        '..ooo..',
        '.olmmo.',
        '.olmmdo',
        'olmmmdo',
        'olmmldo',
        'olmmmdo',
        'olmdmdo',
        'olmdmdo',
        'olmmmdo',
        'oldmmdo',
        'olmmmdo',
        'olmmmdo',
        '.ooooo.',
      ]),
      drawn('burnt stump', 3, { o: '#1e181d', l: '#8d7d84', m: '#5f5158', d: '#40353c', w: '#b9a08c' }, [
        '..ooooo...',
        '.owwwwwo..',
        '.olooooo..',
        '.ollmmdo..',
        '.olmlmdo..',
        'oolmmddoo.',
        'olmmmmddmo',
        '.ooo.ooooo',
      ]),
      drawn('dark rock', 3, { o: '#241e24', l: '#a89ca2', m: '#7b6f77', d: '#554b54' }, [
        '...oo.....',
        '..olmoo...',
        '.ollmmdo..',
        'ollmmmddo.',
        'olmmmddddo',
        '.oooooooo.',
      ]),
    ],
  },
} as const satisfies Readonly<Record<string, TileRecipe>>;
