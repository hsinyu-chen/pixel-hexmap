import type { TileRecipe } from '../tile-recipe.js';
import { pieceProp } from './piece-pictures.js';
import { BARE_TREE_ROWS, DRY_GRASS_ROWS, HILL_ROWS, REED_ROWS, ROCK_ROWS, drawn, mottled } from './tile-parts.js';

const DRY_GRASS_COLORS = { d: '#7d6a35', l: '#d8c47a' };

/** Land and water years after the end of the world. */
export const WASTELAND_NATURE_TILES = {
  witheredGrass: {
    height: 5,
    liquid: false,
    ground: { base: '#a89a5c', layers: [...mottled('#9c8e52', '#b3a668'), { pattern: 'blotches', color: '#a58a5a', size: 12, amount: 2 }] },
    props: [
      drawn('dry grass', 6, DRY_GRASS_COLORS, DRY_GRASS_ROWS),
      drawn('withered tree', 1, { o: '#33241a', l: '#b39470', m: '#866850', d: '#5f4735' }, BARE_TREE_ROWS),
    ],
  },
  charredForest: {
    height: 7,
    liquid: false,
    ground: { base: '#6f5f50', layers: [...mottled('#645547', '#7b6b5c'), { pattern: 'blotches', color: '#82766c', size: 9, amount: 2 }] },
    props: [
      drawn('charred pine', 6, { o: '#17110f', l: '#6f5a50', m: '#43352f', d: '#2b211e' }, [
        '.....o.....',
        '....olo....',
        '....omo....',
        '..o.omo.o..',
        '..oolmdoo..',
        '...olmdo...',
        '.o.olmdo.o.',
        '.oollmddoo.',
        '..oolmdoo..',
        'o..olmdo..o',
        'oollmmdddoo',
        '.ooolmdooo.',
        '...olmdo...',
        '...olmdo...',
        '..ooooooo..',
      ]),
      drawn('scorched tree', 6, { o: '#17110f', l: '#b0703f', m: '#82502f', d: '#573522', t: '#58453c' }, [
        '.....ooo.....',
        '...oollmoo...',
        '..ollmmmmdo..',
        '..olmmdmmdo..',
        '...oodoodo.oo',
        '.oo..oto.oomo',
        'olmo.oto.omdo',
        'omdoootoooto.',
        '.oottotottoo.',
        '...oottoo....',
        '....otto.....',
        '....otto.....',
        '...otttto....',
        '..oooooooo...',
      ]),
      pieceProp({ name: 'fallen trunk', amount: 2, part: 'fallen_trunk' }),
    ],
  },
  dryHills: {
    height: 6,
    liquid: false,
    ground: { base: '#b3985f', layers: mottled('#a78c54', '#bfa56c') },
    props: [drawn('hill', 7, { o: '#7a6236', l: '#dcc48c', m: '#c6ab72', d: '#a0854f' }, HILL_ROWS)],
  },
  rustCrags: {
    height: 8,
    liquid: false,
    ground: { base: '#8a6547', layers: mottled('#7e5b3f', '#967052') },
    props: [
      { name: 'peak', amount: 6, width: 24, height: 15, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: 24, h: 15, color: '#ab5c3a', top: '#dc9a58' }] },
    ],
  },
  murkySea: {
    height: 0,
    liquid: true,
    ground: { base: '#4f5a45', layers: [...mottled('#48523f', '#57634c'), { pattern: 'waves', color: '#a3ad7a', size: 6, amount: 2 }] },
    props: [],
  },
  murkyLake: {
    height: 0,
    liquid: true,
    ground: { base: '#7d7c38', layers: [...mottled('#747331', '#888740'), { pattern: 'waves', color: '#cbd06a', size: 8, amount: 1 }] },
    props: [],
  },
  murkyRiver: {
    height: 1,
    liquid: true,
    ground: { base: '#89883f', layers: [...mottled('#807f39', '#959449'), { pattern: 'waves', color: '#d8dc7c', size: 5, amount: 2 }] },
    props: [],
  },
  greyShore: {
    height: 2,
    liquid: false,
    ground: { base: '#b9ab8c', layers: [...mottled('#ad9f80', '#c5b799'), { pattern: 'grains', color: '#8f8266', size: 2, amount: 1 }] },
    props: [],
  },
  ashSnow: {
    height: 6,
    liquid: false,
    ground: { base: '#c4c2bd', layers: [...mottled('#b7b5b0', '#d1cfca'), { pattern: 'waves', color: '#a19e98', size: 8, amount: 3 }] },
    props: [drawn('charred trunk', 3, { o: '#241c1a', l: '#8a7a70', m: '#54463f', d: '#382c28' }, BARE_TREE_ROWS), drawn('rock', 2, { o: '#55504c', l: '#efedea', m: '#8f8a85' }, ROCK_ROWS)],
  },
  dustDesert: {
    height: 2,
    liquid: false,
    ground: { base: '#cda566', layers: [...mottled('#c29a5b', '#d8b175'), { pattern: 'waves', color: '#b38a4e', size: 7, amount: 5 }] },
    props: [
      drawn('fallen pylon', 1, { o: '#33251d', m: '#c58f74', d: '#8d5f4a', i: '#d9d2c2' }, [
        '.ooo............o......',
        'ommmooooo......oio.....',
        'omoommdmmoooo..omo.o...',
        'omo.ododommmmooomoomo..',
        'omo.ododooooomdmmmomoo.',
        'omoodo.odo..odomdommmmo',
        'omodo...odoodoomodmdmmo',
        'omdo.oooododddmddomooo.',
        'omdooddddddooomooomo...',
        'oddddoooooo..oio..o....',
        '.oooo.........o........',
      ]),
      drawn('rock', 2, { o: '#6b4c2a', l: '#e0bf8a', m: '#b48c56' }, ROCK_ROWS),
    ],
  },
  toxicBog: {
    height: 4,
    liquid: false,
    ground: {
      base: '#63603a',
      layers: [
        ...mottled('#595634', '#6e6b43'),
        { pattern: 'blotches', color: '#7f9a36', size: 7, amount: 2 },
        { pattern: 'dots', color: '#b9d35c', size: 6, amount: 1 },
      ],
    },
    props: [
      drawn('dead reeds', 6, { d: '#3f3a20', l: '#b8a862', t: '#7d5a34' }, REED_ROWS),
      drawn('waste pool', 2, { o: '#2d2a1a', g: '#8fae2e', l: '#d3ea62', d: '#5f7a1f', p: '#7d6a5a', P: '#a8937f' }, [
        '...oooooooooooo.',
        '..oggggggggPPPPo',
        '.ogggggglggppppo',
        'ogggllggggllgggo',
        'oggggglgggggdggo',
        '.ogdgggggllgdggo',
        '..ogddgggggdgoo.',
        '...ooogggoooo...',
        '......ooo.......',
      ]),
    ],
  },
  crackedClay: {
    height: 4,
    liquid: false,
    ground: { base: '#bd9c6c', layers: [...mottled('#b18f60', '#c8a97a'), { pattern: 'cracks', color: '#86663f', size: 6, amount: 1 }] },
    props: [
      pieceProp({ name: 'horned skull', amount: 2, part: 'horned_skull' }),
      drawn('rust rock', 3, { o: '#4a2c1c', l: '#dba274', m: '#b5764c', d: '#875233' }, [
        '....ooo...',
        '..oollmo..',
        '.olllmmdo.',
        'ollmmmdddo',
        'olmmdddddo',
        '.oooooooo.',
      ]),
      drawn('dry grass', 3, DRY_GRASS_COLORS, DRY_GRASS_ROWS),
    ],
  },
} as const satisfies Readonly<Record<string, TileRecipe>>;
