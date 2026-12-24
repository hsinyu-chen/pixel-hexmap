import type { TileRecipe } from '../tile-recipe.js';
import { pieceProp } from './piece-pictures.js';
import { HILL_ROWS, LEAF_TREE_ROWS, PINE_ROWS, ROCK_ROWS, TUFT, drawn, mottled } from './tile-parts.js';

const LEAF_TREE_COLORS = { o: '#1b3d20', d: '#2b6233', m: '#40854a', l: '#74b267', t: '#4a2f1d' };

/** Land and water as they are anywhere. */
export const NATURE_TILES = {
  grass: {
    height: 5,
    liquid: false,
    ground: { base: '#6fa04a', layers: mottled('#649345', '#7aac54') },
    props: [TUFT, drawn('tree', 2, LEAF_TREE_COLORS, LEAF_TREE_ROWS)],
  },
  forest: {
    height: 7,
    liquid: false,
    ground: { base: '#3c7340', layers: mottled('#356839', '#457e49') },
    props: [
      pieceProp({ name: 'pine', amount: 8, part: 'pine' }),
      pieceProp({ name: 'tree', amount: 7, part: 'tree' }),
    ],
  },
  hills: {
    height: 6,
    liquid: false,
    ground: { base: '#8aa84c', layers: mottled('#7f9c45', '#96b558') },
    props: [
      drawn('hill', 7, { o: '#5b7430', l: '#b6d071', m: '#9cba58', d: '#7c9741' }, HILL_ROWS),
    ],
  },
  mountain: {
    height: 8,
    liquid: false,
    ground: { base: '#7c766f', layers: mottled('#716b64', '#878179') },
    props: [
      { name: 'peak', amount: 6, width: 24, height: 15, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: 24, h: 15, color: '#9c958c', top: '#f0f3f5' }] },
    ],
  },
  sea: {
    height: 0,
    liquid: true,
    ground: { base: '#2f6f9f', layers: [...mottled('#2b6896', '#3477a7'), { pattern: 'waves', color: '#5a9dc4', size: 6, amount: 2 }] },
    props: [],
  },
  lake: {
    height: 0,
    liquid: true,
    ground: { base: '#3d86ad', layers: [...mottled('#387da3', '#458fb6'), { pattern: 'waves', color: '#7cbdd6', size: 8, amount: 1 }] },
    props: [],
  },
  river: {
    height: 1,
    liquid: true,
    ground: { base: '#4a97c0', layers: [...mottled('#438eb8', '#58a5cc'), { pattern: 'waves', color: '#a5d6e8', size: 5, amount: 2 }] },
    props: [],
  },
  beach: {
    height: 2,
    liquid: false,
    ground: { base: '#d9c489', layers: [...mottled('#cfb97c', '#e3d19c'), { pattern: 'grains', color: '#efe0b0', size: 1, amount: 1 }] },
    props: [],
  },
  desert: {
    height: 2,
    liquid: false,
    ground: { base: '#d3a866', layers: [...mottled('#c99c5a', '#ddb575'), { pattern: 'waves', color: '#b98c4d', size: 7, amount: 5 }] },
    props: [
      pieceProp({ name: 'cactus', amount: 3, part: 'cactus' }),
      drawn('rock', 2, { o: '#6b4c2a', l: '#e0bf8a', m: '#b48c56' }, ROCK_ROWS),
    ],
  },
  snow: {
    height: 6,
    liquid: false,
    ground: { base: '#dfe8ee', layers: [...mottled('#d2dde6', '#edf3f7'), { pattern: 'waves', color: '#bccbd8', size: 8, amount: 3 }] },
    props: [
      drawn('snowy pine', 5, { o: '#2a4350', d: '#5f8090', m: '#c3d5df', l: '#ffffff', t: '#4a3a30' }, PINE_ROWS),
      drawn('rock', 2, { o: '#5c6b78', l: '#ffffff', m: '#a9b8c5' }, ROCK_ROWS),
    ],
  },
  swamp: {
    height: 4,
    liquid: false,
    ground: {
      base: '#5d6b41',
      layers: [
        ...mottled('#54613a', '#69784a'),
        { pattern: 'blotches', color: '#33503f', size: 5, amount: 3 },
        { pattern: 'dots', color: '#4b7462', size: 5, amount: 1 },
      ],
    },
    props: [
      pieceProp({ name: 'reeds', amount: 7, part: 'reeds' }),
      drawn('dead tree', 2, { o: '#2c241c', m: '#6e5c48' }, [
        'o...o..o.',
        'oo.oo.oo.',
        '.omo.oo..',
        '..ommo...',
        '...omo...',
        '...omo...',
        '...omo...',
        '..ommmo..',
      ]),
    ],
  },
  barren: {
    height: 4,
    liquid: false,
    ground: {
      base: '#94836c',
      layers: [
        ...mottled('#877660', '#a1907a'),
        { pattern: 'cracks', color: '#5f4f40', size: 8, amount: 1 },
      ],
    },
    props: [
      pieceProp({ name: 'boulder', amount: 4, part: 'boulder' }),
      pieceProp({ name: 'dry grass', amount: 5, part: 'tuft' }),
      drawn('dead bush', 3, { o: '#4a3626', m: '#7d6045' }, [
        'o..o...o.',
        '.o.mo.oo.',
        '.oo.moo.o',
        'o..omo.o.',
        '.oo.moo..',
        '...omo...',
        '....o....',
      ]),
    ],
  },
  void: {
    height: 0,
    liquid: false,
    ground: {
      base: '#231c3a',
      layers: [
        { pattern: 'grains', color: '#2e2550', size: 1, amount: 3 },
        { pattern: 'blotches', color: '#191329', size: 7, amount: 3 },
        { pattern: 'waves', color: '#43376a', size: 6, amount: 3 },
      ],
    },
    props: [
      {
        name: 'rift',
        amount: 3,
        width: 24,
        height: 14,
        grows: false,
        shapes: [
          { kind: 'line', x: 1, y: 2, w: 5, h: 4, color: '#a06cf0', glow: true },
          { kind: 'line', x: 1, y: 4, w: 5, h: 4, color: '#7a40cc', glow: true },
          { kind: 'line', x: 6, y: 6, w: 4, h: -3, color: '#a06cf0', glow: true },
          { kind: 'line', x: 6, y: 8, w: 4, h: -3, color: '#7a40cc', glow: true },
          { kind: 'line', x: 10, y: 3, w: 4, h: 5, color: '#c79bff', glow: true },
          { kind: 'line', x: 10, y: 5, w: 4, h: 5, color: '#7a40cc', glow: true },
          { kind: 'line', x: 14, y: 8, w: 8, h: 2, color: '#a06cf0', glow: true },
          { kind: 'line', x: 14, y: 10, w: 8, h: 2, color: '#7a40cc', glow: true },
          { kind: 'line', x: 3, y: 5, w: 3, h: 2, color: '#07040d', glow: true },
          { kind: 'line', x: 6, y: 7, w: 4, h: -3, color: '#07040d', glow: true },
          { kind: 'line', x: 10, y: 4, w: 4, h: 5, color: '#07040d', glow: true },
          { kind: 'line', x: 14, y: 9, w: 6, h: 2, color: '#07040d', glow: true },
        ],
      },
      {
        name: 'mist',
        amount: 5,
        width: 20,
        height: 5,
        grows: false,
        shapes: [
          { kind: 'line', x: 2, y: 2, w: 9, h: 0, color: '#62548e', glow: true },
          { kind: 'line', x: 7, y: 3, w: 10, h: 0, color: '#524579', glow: true },
        ],
      },
      pieceProp({ name: 'drifting rock', amount: 3, part: 'drifting_rock' }),
    ],
  },
} as const satisfies Readonly<Record<string, TileRecipe>>;
