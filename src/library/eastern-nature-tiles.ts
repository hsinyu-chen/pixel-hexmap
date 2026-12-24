import type { TileRecipe } from '../tile-recipe.js';
import { pieceProp } from './piece-pictures.js';
import { REED_ROWS, ROCK_ROWS, TUFT, drawn, mottled } from './tile-parts.js';

const BAMBOO = { o: '#17331a', l: '#8dbd52', m: '#5b943d', d: '#3b7034', s: '#25502a', c: '#b7c96e', n: '#64823a' };

/** Land of the old East that nobody built on or plants. */
export const EASTERN_NATURE_TILES = {
  blossomMeadow: {
    height: 5,
    liquid: false,
    ground: { base: '#77a552', layers: mottled('#6b984b', '#83b15d') },
    props: [
      TUFT,
      pieceProp({ name: 'blossom tree', amount: 2, part: 'blossom_tree' }),
    ],
  },
  bambooGrove: {
    height: 7,
    liquid: false,
    ground: { base: '#38692f', layers: [...mottled('#2c5a2d', '#4a8038'), { pattern: 'grains', color: '#5b943d', size: 1, amount: 2 }] },
    props: [
      pieceProp({ name: 'bamboo clump', amount: 9, part: 'bamboo' }),
      drawn('young bamboo', 9, BAMBOO, [
        '......o......',
        '.....olo.....',
        '....olllo....',
        '...olscsloo..',
        '...osmcmsomo.',
        '..ommmnmmmmmo',
        '.olosscsmcmo.',
        'olllsmcmmcsso',
        '.oscmmmmmcmo.',
        '.omnsmnssnmmo',
        'ommcmmcmcsoo.',
        '.oomcmmdcdoo.',
        '.omomocdddddo',
        '..oonononodo.',
        '...ocococoo..',
        '...ocococo...',
        '....oocoo....',
        '......o......',
      ]),
    ],
  },
  jadePeaks: {
    height: 8,
    liquid: false,
    ground: { base: '#a39a72', layers: mottled('#958c66', '#b0a781') },
    props: [
      { name: 'slender peak', amount: 5, width: 15, height: 24, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: 15, h: 24, color: '#86b09a', top: '#4f86a2' }] },
      { name: 'broad peak', amount: 5, width: 22, height: 20, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: 22, h: 20, color: '#8fae8c', top: '#5f9a8c' }] },
    ],
  },
  lotusMarsh: {
    height: 3,
    liquid: false,
    ground: {
      base: '#4f7f78',
      layers: [
        ...mottled('#477570', '#5a8b82'),
        { pattern: 'blotches', color: '#6b8a4a', size: 7, amount: 2 },
        { pattern: 'waves', color: '#86b3a4', size: 7, amount: 1 },
      ],
    },
    props: [
      pieceProp({ name: 'lotus leaves', amount: 7, part: 'lotus' }),
      drawn('lotus flower', 4, { o: '#8a3b5a', l: '#ffe3ea', m: '#f2a0b8', g: '#3f7a3c' }, [
        '...o...',
        '.oolo..',
        'olmlmo.',
        '.omlmmo',
        '..ooo..',
        '...g...',
        '..gg...',
      ]),
      drawn('rushes', 4, { d: '#3a5a36', l: '#a9b463', t: '#8a5a32' }, REED_ROWS),
    ],
  },
  poplarDesert: {
    height: 2,
    liquid: false,
    ground: { base: '#d3a866', layers: [...mottled('#c99c5a', '#ddb575'), { pattern: 'waves', color: '#b98c4d', size: 7, amount: 5 }] },
    props: [
      drawn('golden poplar', 2, { o: '#6b3f16', l: '#ffdf6e', m: '#eda92f', d: '#b9741e', t: '#5a3a22' }, [
        '..oo...',
        '.olmo..',
        '.ollmo.',
        'ollmmo.',
        'olmmdmo',
        'ommlmdo',
        '.omtmdo',
        'olmtddo',
        '.oddto.',
        '..oto..',
        '...t...',
        '..tt...',
      ]),
      drawn('rock', 2, { o: '#6b4c2a', l: '#e0bf8a', m: '#b48c56' }, ROCK_ROWS),
    ],
  },
} as const satisfies Readonly<Record<string, TileRecipe>>;
