import { meadow } from './grounds.js';
import { estate } from './manor-parts.js';
import { GARDEN_FOUNTAIN, MEDIEVAL_TILES } from './medieval-tiles.js';
import { BOULDER_ROWS, FIRELIGHT, LAMPLIGHT, ROCK_ROWS, drawn, mottled, pixelPicture } from './tile-parts.js';
import { gabledHouse, roundTree, tieredFir, type Village } from './village-parts.js';

const WALLS = { o: '#33201c', w: '#ead9b8', v: '#cdb892', b: '#6b4a30', k: '#7a5230', g: '#8fc4dc', s: '#a39b90', t: '#857d73' };
const TILED = { ...WALLS, h: '#d9805c', l: '#c25f45', m: '#a94c37', d: '#873827' };
const THATCHED = { ...WALLS, h: '#ecd58e', l: '#d3b464', m: '#bb9a4e', d: '#94773a' };
const SLATED = { ...WALLS, h: '#93a3b4', l: '#71828f', m: '#5d6d7c', d: '#45525f' };

const LIT = { g: LAMPLIGHT };

const LEAVES = { o: '#1e3a22', h: '#86c25a', l: '#6bad4c', m: '#4c8c3e', d: '#357035', t: '#8a5c38', u: '#5f3d25' };
const SNOWY = { o: '#2a4350', h: '#ffffff', l: '#9fc0c6', m: '#6b959f', d: '#456e7c', t: '#5a4636' };
const WOOD = { o: '#33221a', l: '#c08f58', m: '#9c6d3e', d: '#734d2b' };
const STONE = { o: '#2f2d2c', l: '#cbc7be', m: '#a19c93', d: '#77726b' };
const MANOR_ROWS = [
  '........oooo..........',
  '...o....osto......o...',
  '..omo..oooooooo..omo..',
  '..omo.ohhhhhhhho.omo..',
  '.ohwmoldllmdmmmdohwmo.',
  'olwwwmollllmmmdolwwwmo',
  'olwbwmoldllmdmmolwbwmo',
  'obbbbboooooooooobbbbbo',
  'owogovobbbbbbbbowogovo',
  'owogovowboggobvowogovo',
  'owwwvvowboggobvowwwvvo',
  'obbbbbowbwwwwbvobbbbbo',
  'owogovobbbbbbbbowogovo',
  'owogovowwokkovvowogovo',
  'osssstowwokkovvossssto',
  'oooooooooossoooooooooo',
];

export const MEDIEVAL_VILLAGE = {
  grass: meadow(['#6fa04a', '#649345', '#7aac54'], [
    drawn('tuft', 8, { d: '#4a7a36', l: '#9ccb68' }, ['l..l.', 'd.ld.', '.dd..']),
    drawn('flowers', 3, { r: '#e8c34a', w: '#f6f0e0', s: '#4c7f35' }, ['r..w.', 's.rs.', '..s..']),
    drawn('bush', 1, LEAVES, roundTree(10, 8, 0)),
  ]),
  farmland: {
    height: 5,
    liquid: false,
    ground: { base: '#a5905a', layers: [...mottled('#99844f', '#b19c66'), { pattern: 'stripes', color: '#8c7646', size: 5, amount: 4 }] },
    layout: 'rows',
    props: [
      drawn('wheat', 8, { o: '#7a5a22', l: '#f0d37a', m: '#d9b24e', d: '#b08a38' }, [
        '.l..l..l..l.',
        'lml.lm.lml.l',
        'mdmlmdlmdmlm',
        '.mdmmdmmdmd.',
        '.dodd.dodod.',
        '..o.o.o.o...',
      ]),
    ],
  },
  garden: {
    height: 4,
    liquid: false,
    ground: { base: '#7d5f3f', layers: [...mottled('#715436', '#8a6b4a'), { pattern: 'stripes', color: '#644a2e', size: 6, amount: 4 }] },
    layout: 'rows',
    props: [
      drawn('cabbages', 8, { o: '#2f5f2c', l: '#a6d47a', m: '#74b050', d: '#4f8a3c' }, ['.ooo...ooo..', 'olmlo.olmlo.', 'ommdo.ommdo.', '.ooo...ooo..']),
      drawn('pumpkins', 2, { o: '#6e3414', l: '#f6b25a', m: '#e0812e', d: '#b85e1e', g: '#4f8a3c' }, ['..g.....g..', '.ooo...ooo.', 'olmdo.olmdo', 'ommdo.ommdo', '.ooo...ooo.']),
    ],
  },
  forest: {
    ...MEDIEVAL_TILES.forest,
    ground: { base: '#4c8a3c', layers: mottled('#427c35', '#589746') },
    props: [
      drawn('tree', 5, LEAVES, roundTree(20, 18, 5)),
      drawn('small tree', 3, LEAVES, roundTree(15, 14, 4)),
      drawn('bush', 3, LEAVES, roundTree(10, 8, 0)),
    ],
  },
  mountain: {
    ...MEDIEVAL_TILES.mountain,
    ground: { base: '#7c766f', layers: [...mottled('#716b64', '#878179'), { pattern: 'cracks', color: '#59534d', size: 9, amount: 2 }] },
    props: [
      drawn('crag', 5, STONE, [
        '.......oooo........',
        '.....oollmmo.......',
        '....ollllmmdo.oo...',
        '...ollllmmmddollo..',
        '..olllllmmmddolmdo.',
        '..ollllmmmmdddmmdo.',
        '.olllllmmmmdddmmddo',
        '.ollllmmmmmdddmdddo',
        'olllllmmmmddddmdddo',
        'ollllmmmmmdddddddo.',
        '.oollmmmmdddddooo..',
        '...oooooooooooo....',
      ]),
      drawn('boulder', 5, STONE, BOULDER_ROWS),
      drawn('stones', 5, STONE, ROCK_ROWS),
    ],
  },
  road: { ...MEDIEVAL_TILES.road, strip: { width: 4 } },
  square: {
    height: 7,
    liquid: false,
    ground: { base: '#b3a68e', layers: [...mottled('#a69981', '#c0b39b'), { pattern: 'plates', color: '#95886f', size: 8, amount: 5 }] },
    props: [
      drawn('stall', 4, { ...WOOD, r: '#c8503c', w: '#f0e4cc', a: '#7fae58', b: '#e0a040' }, [
        '.oooooooooo.',
        'orrwwrrwwrro',
        'orrwwrrwwrro',
        'oooooooooooo',
        '.o........o.',
        '.oabaabbabo.',
        'ollllllllmmo',
        'oooooooooooo',
        '.od......do.',
      ]),
      drawn('well', 1, { ...WOOD, w: '#4d93c4', s: '#b9b3a8', t: '#8b857b' }, [
        '..oooooo..',
        '.olllllmo.',
        'ollmmmmmdo',
        '.oooooooo.',
        '..o.oo.o..',
        '.oswwwwso.',
        '.ossoosto.',
        '.osstsstto',
        '..ooooooo.',
      ]),
      drawn('barrels', 2, { ...WOOD, k: '#4a4f55' }, ['..ooo...', '.olmdo..', '.okkkoo.', '.olmolmo', 'olmokkko', 'okkolmdo', 'olmokkko', '.ooooooo']),
    ],
  },
  town: {
    ...MEDIEVAL_TILES.town,
    layout: 'each',
    props: [
      drawn('tiled house', 4, TILED, gabledHouse({ width: 20, roof: 9, wall: 6, chimney: true }), LIT),
      drawn('thatched house', 3, THATCHED, gabledHouse({ width: 19, roof: 10, wall: 6 }), LIT),
      drawn('slated house', 2, SLATED, gabledHouse({ width: 20, roof: 9, wall: 6, chimney: true }), LIT),
    ],
  },
  structure: { ...MEDIEVAL_TILES.structure, layout: 'each' },
  manor: {
    ...MEDIEVAL_TILES.manor,
    layout: 'each',
    props: [
      drawn('tiled manor house', 1, TILED, MANOR_ROWS, LIT),
      drawn('slated manor house', 1, SLATED, MANOR_ROWS, LIT),
      estate('tiled manor house with a fountain', [pixelPicture(TILED, MANOR_ROWS, LIT), 0, 0], [GARDEN_FOUNTAIN, 0, 15]),
    ],
  },
  fence: {
    height: 6,
    liquid: false,
    ground: { base: '#b98a4f', layers: [] },
    props: [],
    strip: { width: 3, wall: { rises: 6, face: '#70432a', edge: '#cf9d60', teeth: 0, fence: { posts: 6, rails: 2 } } },
  },
  graveyard: {
    height: 5,
    liquid: false,
    land: 'around',
    layout: 'rows',
    ground: { base: '#6f8a58', layers: mottled('#64804e', '#7d9865') },
    props: [
      drawn('gravestone', 7, { ...STONE, g: '#4c6a3c' }, ['..oooo..', '.ollmmo.', '.olmmdo.', '.oldddo.', '.olmmdo.', '.olmddo.', '.ommddo.', 'goooooog']),
      drawn('cross', 4, { ...STONE, g: '#4c6a3c' }, ['...oo...', '...lm...', '.oolmoo.', '.ollmdo.', '.oolmoo.', '..olmo..', '..olmo..', '.goooog.']),
    ],
  },
  industry: {
    ...MEDIEVAL_TILES.industry,
    layout: 'each',
    props: [
      drawn('smithy', 4, { ...WALLS, h: '#8d8a86', l: '#716e6b', m: '#5b5856', d: '#454341', w: '#b59a78', v: '#94795b', k: '#ff9a3c' }, gabledHouse({ width: 20, roof: 8, wall: 7, chimney: true }), { ...LIT, k: FIRELIGHT.flame }),
      drawn('timber shed', 3, { ...WALLS, h: '#b98a4f', l: '#9c6d3e', m: '#865a31', d: '#5f3f22', w: '#a98255', v: '#8a6640', g: '#3a2c20' }, gabledHouse({ width: 20, roof: 7, wall: 8 })),
      drawn('log pile', 2, { ...WOOD, c: '#e0b987' }, [
        '......ooooooo.....',
        '.....occolllmo....',
        '.....occolmmdo....',
        '..oooooooooooooo..',
        '.occolllooccolllo.',
        '.occolmmdoccolmmdo',
        'oooooooooooooooooo',
        'occolllooccolllmmo',
        'occolmmdoccolmmddo',
        '.oooooooooooooooo.',
      ]),
    ],
  },
  ruins: {
    ...MEDIEVAL_TILES.ruins,
    layout: 'each',
    props: [
      drawn('house without a roof', 4, { ...STONE, k: '#3b3733', g: '#6f8a4a' }, [
        '..oo................',
        '.ollo......oo.......',
        '.olmo.....ollo...oo.',
        '.olmmo....olmo..olmo',
        '.olmmmo..olmmo.olmmo',
        '.olmkmmoolmmmmolmmdo',
        '.olmkkmlmmmkkmlmmddo',
        '.olmkkmmmmmkkmmmmddo',
        '.olmmmmmmmmkkmmmddgo',
        '.ommmmmmmmmkkmmdddgg',
        'goooooooooooooooooog',
      ]),
      drawn('lone wall', 3, { ...STONE, g: '#6f8a4a' }, [
        '....ooo.........',
        '...ollmo..oo....',
        '...olmmo.ollo...',
        '..olmmmmoolmmo..',
        '..olmmmmmmmmdo..',
        '.gommmmmmmmmddo.',
        'ggoooooooooooogg',
      ]),
      drawn('rubble', 3, { ...STONE, g: '#6f8a4a' }, ['.....oo.......', '...oollo..oo..', '..olllmmoollo.', '.ollommmolmmdo', 'golmmoddommddo', '.oooooooooooo.']),
    ],
  },
  snow: {
    ...MEDIEVAL_TILES.snow,
    props: [
      drawn('snowy fir', 4, SNOWY, tieredFir(15, 22, 4)),
      drawn('small fir', 3, SNOWY, tieredFir(11, 15, 3)),
      drawn('snowy stones', 2, { o: '#5c6b78', l: '#ffffff', m: '#a9b8c5', d: '#8495a4' }, ['...oooo...', '.oolllloo.', 'olllllllmo', 'olmmllmmdo', '.ommmmddo.', '..oooooo..']),
    ],
  },
  swamp: {
    ...MEDIEVAL_TILES.swamp,
    props: [
      drawn('bulrushes', 7, { b: '#7a4a26', d: '#4d5e2c', m: '#7d9142', l: '#a9bb5e' }, [
        '..b....b...',
        '..b.b..b.b.',
        '..b.b..m.b.',
        '..m.b..m.m.',
        'l.m.m.lm.m.',
        '.lm.ml.mlm.',
        '.dmldm.dmd.',
        '..dmdmdmd..',
        '...ddddd...',
      ]),
      drawn('dead tree', 2, { o: '#2c241c', l: '#94806a', m: '#6e5c48' }, [
        '..o.....o.....o.',
        '..oo...oo....oo.',
        '...oo..oo...oo..',
        'o...olooo..olo..',
        'oo...olmo.olo.o.',
        '.oolo.olmolo.oo.',
        '...oloolmmoloo..',
        '.....oollmmo....',
        '.......olmo.....',
        '.......olmo.....',
        '.......olmo.....',
        '.......olmo.....',
        '......ollmmo....',
        '.....ollommmo...',
        '.....oo.oo.oo...',
      ]),
    ],
  },
} as const satisfies Village;
