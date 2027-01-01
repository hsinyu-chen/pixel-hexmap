import { describe, expect, it } from 'vitest';
import { TILE_LIMITS, TILE_PATTERNS, readTileRecipe, type TileRecipe } from './tile-recipe.js';
import { BUILT_IN_LOOKS } from './testing/built-in-looks.js';

const GROUND = { base: '#1b2e1a' };
const BOX = { kind: 'rect', x: 1, y: 2, w: 3, h: 4, color: '#ffffff' };

/** `raw` read, none of whose props names its picture. */
function read(raw: unknown): { recipe: TileRecipe; problems: string[] } {
  const { recipe, problems } = readTileRecipe(raw);
  if (!recipe) throw new Error('no recipe');
  return { recipe: recipe as TileRecipe, problems: problems.map(({ path, message }) => `${path.join('.')}: ${message}`) };
}

/** The one prop, drawn of shapes, of a recipe whose other parts are sound. */
function readProp(prop: object) {
  const { recipe, problems } = read({ ground: GROUND, props: [{ shapes: [BOX], ...prop }] });
  return { prop: recipe.props[0], problems };
}

describe('readTileRecipe', () => {
  it('reads every part of a recipe as written', () => {
    const recipe = {
      height: 7,
      liquid: true,
      ground: { base: '#1b2e1a', layers: [{ pattern: 'blotches', color: '#2d4c2d', size: 6, amount: 4 }] },
      props: [{
        name: 'red mushroom',
        amount: 6,
        width: 14,
        height: 18,
        grows: false,
        shapes: [
          { ...BOX, glow: true },
          { kind: 'line', x: 0, y: 9, w: -5, h: -4, color: '#e0d7c6', glow: false },
          { kind: 'pixels', x: 0, y: 0, rows: ['.o.', 'ooo'], palette: { o: '#b32424' } },
        ],
      }],
    };
    expect(readTileRecipe(recipe)).toEqual({ recipe, problems: [] });
  });

  it('fills in what a recipe leaves out', () => {
    expect(read({ ground: { base: '#ABC', layers: [{ pattern: 'dots', color: '#123456' }] }, props: [{ shapes: [{ kind: 'dome', color: '#fff' }] }] })).toEqual({
      recipe: {
        height: 5,
        liquid: false,
        ground: { base: '#aabbcc', layers: [{ pattern: 'dots', color: '#123456', size: 5, amount: 4 }] },
        props: [{ name: '', amount: 5, width: 24, height: 24, grows: false, shapes: [{ kind: 'dome', x: 0, y: 0, w: 1, h: 1, color: '#ffffff', glow: false }] }],
      },
      problems: [],
    });
  });

  it('reads each built-in look unchanged, without a problem', () => {
    for (const [name, look] of BUILT_IN_LOOKS) expect(readTileRecipe(look), name).toEqual({ recipe: look, problems: [] });
  });

  it.each([
    ['a list', []],
    ['a number', 7],
    ['nothing', null],
    ['no ground', { height: 3 }],
    ['a ground without a colour', { ground: { layers: [] } }],
    ['a ground of a colour that is none', { ground: { base: 'javascript:alert(1)' } }],
  ])('gives no recipe for %s, saying why', (_case, raw) => {
    const { recipe, problems } = readTileRecipe(raw);
    expect(recipe).toBeNull();
    expect(problems.length).toBeGreaterThan(0);
  });

  it('moves a number out of its range to the nearest one in it', () => {
    const { prop, problems } = readProp({ amount: 1e9, width: 1e12, height: -4 });
    expect(prop).toMatchObject({ amount: 9, width: 24, height: 3 });
    expect(problems).toEqual([
      'props.0.amount: `amount` is from 1 to 9; 9 is taken.',
      'props.0.width: `width` is from 3 to 24; 24 is taken.',
      'props.0.height: `height` is from 3 to 24; 3 is taken.',
    ]);
    const shape = readProp({ shapes: [{ ...BOX, x: -99, w: 99, h: -9 }] }).prop.shapes[0];
    expect(shape).toMatchObject({ x: -24, w: 24, h: 1 });
  });

  it('reads a mountain with and without a colour of its top, and a prop that grows', () => {
    const peak = { kind: 'peak', x: 0, y: 1, w: 20, h: 12, color: '#7a2a22' };
    const { prop, problems } = readProp({ grows: true, shapes: [{ ...peak, top: '#FA3' }, peak, BOX] });
    expect(prop).toMatchObject({ grows: true, shapes: [{ ...peak, top: '#ffaa33' }, peak, BOX] });
    expect(prop.shapes[1]).not.toHaveProperty('top');
    expect(problems).toEqual([]);
  });

  it('reads a mound, which has neither a top nor light', () => {
    const mound = { kind: 'mound', x: 0, y: 1, w: 24, h: 7, color: '#7a2a22' };
    const { prop, problems } = readProp({ grows: true, shapes: [mound, { ...mound, top: '#fff', glow: true }] });
    expect(prop).toMatchObject({ grows: true, shapes: [mound, mound] });
    expect(prop.shapes[1]).toEqual(mound);
    expect(problems.map(problem => problem.split(': ')[0]).sort()).toEqual(['glow', 'top'].map(key => `props.0.shapes.1.${key}`));
  });

  it('draws a mountain without a top of a colour that is none, and warns of light it cannot give', () => {
    const { prop, problems } = readProp({ shapes: [{ kind: 'peak', w: NaN, h: '9', color: '#7a2a22', top: 'snow', glow: true }] });
    expect(prop.shapes).toEqual([{ kind: 'peak', x: 0, y: 0, w: 1, h: 1, color: '#7a2a22' }]);
    expect(problems.map(problem => problem.split(': ')[0]).sort()).toEqual(['glow', 'h', 'top', 'w'].map(key => `props.0.shapes.0.${key}`));
  });

  it('spreads a prop with pixels evenly though it asks to grow, and says so', () => {
    const { prop, problems } = readProp({ grows: true, shapes: [BOX, { kind: 'pixels', rows: ['o'], palette: { o: '#fff' } }] });
    expect(prop.grows).toBe(false);
    expect(problems).toEqual(['props.0.grows: A prop with `pixels` cannot be drawn larger, so it is spread evenly instead.']);
  });

  it.each([NaN, 'yes', 1, []])('spreads a prop evenly for %s in place of true', value => {
    const { prop, problems } = readProp({ grows: value });
    expect(prop.grows).toBe(false);
    expect(problems).toEqual(['props.0.grows: `grows` must be true or false.']);
  });

  it.each([NaN, Infinity, -Infinity, '9', [], {}])('takes the default for %s in place of a number', value => {
    const { prop, problems } = readProp({ amount: value });
    expect(prop.amount).toBe(5);
    expect(problems).toEqual(['props.0.amount: `amount` must be a number from 1 to 9; 5 is taken.']);
  });

  it('reads a strip, moves its width into its range, and leaves out what cannot be one', () => {
    const strip = (written: unknown, liquid = false) => {
      const { recipe, problems } = read({ ground: GROUND, liquid, strip: written });
      return [recipe.strip, ...problems.map(problem => problem.split(': ')[0])];
    };
    expect(strip({ width: 4, line: '#ffffff' })).toEqual([{ width: 4, line: '#ffffff' }]);
    expect(strip({ width: 4, planks: '#a0703c' })).toEqual([{ width: 4, planks: '#a0703c' }]);
    expect(strip({ width: 4, planks: '#a0703c', wall: { rises: 5, teeth: 0 } })).toEqual([{ width: 4, planks: '#a0703c', wall: { rises: 5, teeth: 0 } }, 'strip']);
    expect(strip({})).toEqual([{ width: 6 }]);
    expect(strip({ width: 2 })).toEqual([{ width: 2 }]);
    expect(strip({ width: 1 })).toEqual([{ width: 2 }, 'strip.width']);
    expect(strip({ line: 'white', wide: 3 })).toEqual([{ width: 6 }, 'strip.wide', 'strip.line']);
    expect(strip(4)).toEqual([undefined, 'strip']);
    expect(strip({ width: 4 }, true)).toEqual([undefined, 'strip']);
    expect(strip(null)).toEqual([undefined]);
  });

  it('reads a wall with its tower, fills in what it leaves out, and leaves out what stands on it, with a warning', () => {
    const tower = { width: 12, height: 18, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: ['oo'], palette: { o: '#aa0000' } }] };
    const wall = { rises: 9, face: '#111111', edge: '#eeeeee', teeth: 5, tower };
    expect(read({ ground: GROUND, strip: { width: 4, line: '#00ffff', wall } })).toMatchObject({ recipe: { props: [], strip: { width: 4, line: '#00ffff', wall } }, problems: [] });
    expect(read({ ground: GROUND, strip: { wall: {} } })).toMatchObject({ recipe: { strip: { width: 6, wall: { rises: 8, teeth: 0 } } }, problems: [] });
    expect(read({ ground: GROUND, strip: { width: 4 } }).recipe.strip).toEqual({ width: 4 });

    const { recipe, problems } = read({ ground: GROUND, props: [{ shapes: [BOX] }], strip: { wall: { rises: 40, teeth: -1, face: 'red', gate: 2, tower: { shapes: [], amount: 3 } } } });
    expect(recipe.props).toEqual([]);
    expect(recipe.strip?.wall).toEqual({ rises: 12, teeth: 0 });
    expect(problems.map(problem => problem.split(': ')[0])).toEqual(['strip.wall.gate', 'strip.wall.face', 'strip.wall.tower.amount', 'strip.wall.tower.shapes', 'strip.wall.rises', 'strip.wall.teeth', 'props']);
    expect([read({ ground: GROUND, strip: { width: 1, wall: {} } }).recipe.strip?.width, read({ ground: GROUND, strip: { width: 1 } }).recipe.strip?.width]).toEqual([1, 2]);
    expect(read({ ground: GROUND, liquid: true, strip: { wall } }).recipe.strip).toBeUndefined();
  });

  it('reads a gate with a picture for each way the wall runs, and leaves out one without its front and what else stands on it, with a warning', () => {
    const picture = { width: 12, height: 18, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: ['oo'], palette: { o: '#aa0000' } }] };
    const gateOf = (raw: object) => {
      const { recipe, problems } = read({ ground: GROUND, ...raw });
      return [recipe.gate, ...problems.map(problem => problem.split(': ')[0])];
    };
    expect(gateOf({ gate: { across: picture } })).toEqual([{ across: picture }]);
    expect(gateOf({ gate: { across: picture, down: picture, slanted: { ...picture, width: 40 } } })).toEqual([{ across: picture, down: picture, slanted: { ...picture, width: 32 } }, 'gate.slanted.width']);
    expect(gateOf({ gate: { down: picture, up: picture } })).toEqual([undefined, 'gate.up', 'gate.across']);
    const full = { width: 32, height: 32, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: Array<string>(32).fill('o'.repeat(32)), palette: { o: '#808080' } }, { ...BOX, x: 26, y: 26, w: 32, h: 32 }] };
    expect(gateOf({ gate: { across: full } })).toEqual([{ across: { ...full, shapes: [full.shapes[0], expect.objectContaining({ x: 26, y: 26, w: 32, h: 32 })] } }]);
    expect(gateOf({ gate: true })).toEqual([undefined, 'gate']);
    expect(gateOf({ gate: null })).toEqual([undefined]);
    expect(gateOf({ gate: { across: picture }, liquid: true })).toEqual([undefined, 'gate']);
    expect(gateOf({ gate: { across: picture }, strip: { width: 5 } })).toEqual([undefined, 'gate']);
    const { recipe, problems } = read({ ground: GROUND, gate: { across: picture }, props: [{ shapes: [BOX] }] });
    expect([recipe.props, problems.map(problem => problem.split(': ')[0])]).toEqual([[], ['props']]);
  });

  it('leaves out a layer, a shape or a prop it does not know, names an object inherits included', () => {
    const { recipe, problems } = read({
      ground: { base: '#000000', layers: [{ pattern: 'constructor', color: '#ffffff' }, { pattern: 'dots', color: 'red' }, 'dots', { pattern: 'cracks', color: '#ffffff' }] },
      props: [{ shapes: [{ ...BOX, kind: 'toString' }, { ...BOX, kind: '__proto__' }] }, { shapes: [{ ...BOX, color: '#12' }, BOX] }, null],
    });
    expect(recipe.ground.layers.map(({ pattern }) => pattern)).toEqual(['cracks']);
    expect(recipe.props.map(({ shapes }) => shapes.length)).toEqual([1]);
    expect(problems.map(problem => problem.split(': ')[0])).toEqual([
      'ground.layers.0.pattern', 'ground.layers.1.color', 'ground.layers.2', 'props.0.shapes.0.kind', 'props.0.shapes.1.kind', 'props.0.shapes', 'props.1.shapes.0.color', 'props.2',
    ]);
  });

  it('tells what is wrong in the other pictures of a gate without its front', () => {
    const { problems } = read({ ground: GROUND, gate: { down: { shapes: [] }, slanted: { shapes: [BOX], width: 99 } } });
    expect(problems.map(problem => problem.split(':')[0])).toEqual(['gate.down.shapes', 'gate.slanted.width', 'gate.across']);
  });

  it('gives every recipe lists of its own where none are written', () => {
    const [one, other] = [read({ ground: GROUND }), read({ ground: GROUND })].map(({ recipe }) => recipe);
    expect(one.props).not.toBe(other.props);
    expect(one.ground.layers).not.toBe(other.ground.layers);
  });

  it('reads no value of a key it does not know', () => {
    const { recipe, problems } = read({ ground: GROUND, props: [{ shapes: [BOX], get unknown() { throw new Error('read'); } }] });
    expect([recipe.props.length, problems]).toEqual([1, ['props.0.unknown: Unknown key.']]);
  });

  it('never reads a field an object inherits', () => {
    expect(readTileRecipe({ ground: GROUND, props: [Object.assign(Object.create({ part: 'rock' }) as object, { shapes: [BOX] })] }).recipe?.props[0]).not.toHaveProperty('part');
    const raw: unknown = Object.create({ ground: GROUND });
    expect(readTileRecipe(raw).recipe).toBeNull();
  });

  it('keeps no list over its limit, and reports each once', () => {
    const many = <T>(item: T): T[] => Array.from({ length: 100_000 }, () => item);
    const layer = { pattern: 'dots', color: '#ffffff' };
    const { recipe, problems } = read({ ground: { base: '#000000', layers: many(layer) }, props: many({ shapes: many(BOX) }) });
    expect(recipe.ground.layers).toHaveLength(TILE_LIMITS.layers);
    expect(recipe.props).toHaveLength(TILE_LIMITS.props);
    expect(recipe.props[0].shapes).toHaveLength(TILE_LIMITS.shapes);
    expect(problems).toHaveLength(2 + TILE_LIMITS.props);
  });

  it('cuts pixels to the canvas and the palette, and draws nothing for a character without a colour', () => {
    const colors = Object.fromEntries([...'abcdefghijklmnop'].map(key => [key, '#ffffff']));
    const { prop, problems } = readProp({ shapes: [{ kind: 'pixels', rows: ['a'.repeat(1_000_000), 7, 'z.', ...Array.from({ length: 50 }, () => 'a')], palette: { ...colors } }] });
    const [shape] = prop.shapes;
    if (shape.kind !== 'pixels') throw new Error('no pixels');
    expect([shape.rows.length, shape.rows[0].length, shape.rows[1], Object.keys(shape.palette).length]).toEqual([TILE_LIMITS.side, TILE_LIMITS.side, '', TILE_LIMITS.colors]);
    expect(problems).toHaveLength(5);
    expect(problems.at(-1)).toContain('draw nothing: z');
  });

  it('reads how thick, how large and in what tone it is drawn, and adds none that is left out', () => {
    const params = { density: 'dense', size: 'small', tone: 'cold' };
    expect(read({ ground: GROUND, ...params })).toEqual({ recipe: expect.objectContaining(params), problems: [] });
    const { recipe, problems } = read({ ground: GROUND, density: null });
    expect(['density', 'size', 'tone'].some(key => key in recipe)).toBe(false);
    expect(problems).toEqual([]);
  });

  it('reads what shines at night: a ground, a shape, characters of pixels and the windows of buildings', () => {
    const buildings = { form: 'gabled', walls: ['#444444'], roofs: ['#884444'], shines: ['#ffd060'], storeys: 2, width: 9 };
    const pixels = { kind: 'pixels', x: 0, y: 0, rows: ['ab'], palette: { a: '#111111', b: '#222222' }, shines: { b: '#ffd060' } };
    const shapes = [{ ...BOX, glow: false, shines: '#ffd060' }, pixels];
    const recipe = { height: 5, liquid: false, ground: { base: '#c04010', layers: [], shines: true }, props: [{ name: 'lamp', amount: 2, width: 8, height: 8, grows: false, shapes }], buildings };
    expect(readTileRecipe(recipe)).toEqual({ recipe, problems: [] });
  });

  it('leaves out what cannot shine, saying why', () => {
    const { prop, problems } = readProp({ shapes: [{ ...BOX, shines: 'yellow' }, ...[{ a: '#ffd060', z: '#ffffff' }, { z: '#ffffff' }].map(shines => ({ kind: 'pixels', rows: ['a'], palette: { a: '#111111' }, shines }))] });
    expect(prop.shapes.map(shape => ('shines' in shape ? shape.shines : null))).toEqual([null, { a: '#ffd060' }, null]);
    expect(problems).toEqual([
      'props.0.shapes.0.shines: `shines` must be a quoted colour written "#rrggbb".',
      'props.0.shapes.1.shines: Characters without a colour in `palette` do not shine: z',
      'props.0.shapes.2.shines: Characters without a colour in `palette` do not shine: z',
    ]);
    const { recipe, problems: others } = read({ ground: { ...GROUND, shines: 'yes' } });
    expect(recipe.ground.shines).toBe(false);
    expect(others).toEqual(['ground.shines: `shines` must be true or false.']);
  });

  it('reads how wide a strip is, a word of its own beside the number of the strip', () => {
    expect(read({ ground: GROUND, strip: { width: 4 }, width: 'narrow' })).toMatchObject({ recipe: { strip: { width: 4 }, width: 'narrow' }, problems: [] });
    const { recipe, problems } = read({ ground: GROUND, strip: { width: 4 }, width: 3 });
    expect(recipe.width).toBeUndefined();
    expect(problems).toEqual(['width: `width` must be one of narrow, normal, wide, highway; it is left out.']);
  });

  describe('a prop that names its picture', () => {
    const LEFT_OUT = 'Left out: beside `part` a prop takes only color, amount and name.';
    /** The props of a recipe with `props`, and what is wrong in them. */
    const readPieces = (...props: unknown[]) => {
      const { recipe, problems } = readTileRecipe({ ground: GROUND, props });
      return { props: recipe!.props, problems: problems.map(({ path, message }) => [path.slice(1).join('.'), message]) };
    };

    it('is read as written, and with the amount any prop has where it is left out', () => {
      expect(readPieces({ part: 'bare_tree', color: '#F75', amount: 3, name: 'coral' }, { part: 'rock' })).toEqual({
        props: [{ part: 'bare_tree', color: '#ff7755', amount: 3, name: 'coral' }, { part: 'rock', amount: 5, name: '' }],
        problems: [],
      });
    });

    it.each(['oak', 'constructor', '__proto__', 'Rock', '', 7, ['rock']])('is left out alone for the unknown name %j, saying which there are', part => {
      const { props, problems } = readPieces({ part }, { part: 'rock' });
      expect(props).toEqual([{ part: 'rock', amount: 5, name: '' }]);
      expect(problems).toEqual([['0.part', expect.stringMatching(/^`part` must be one of tree, pine, .*, reactor\.$/)]]);
    });

    it('takes none of the keys of a drawn prop, with a warning at each', () => {
      const { props, problems } = readPieces({ part: 'rock', width: 99, height: 6, grows: true, shapes: [{ ...BOX, color: 'red' }] });
      expect(props).toEqual([{ part: 'rock', amount: 5, name: '' }]);
      expect(problems).toEqual(['width', 'height', 'grows', 'shapes'].map(key => [`0.${key}`, LEFT_OUT]));
    });

    it('keeps the colours it is drawn in for a colour that is none, with a warning, and for an empty one', () => {
      const { props, problems } = readPieces({ part: 'rock', color: 'pink', amount: 12 }, { part: 'rock', color: null });
      expect(props).toEqual([{ part: 'rock', amount: 9, name: '' }, { part: 'rock', amount: 5, name: '' }]);
      expect(problems.map(([path]) => path)).toEqual(['0.color', '0.amount']);
    });

    it('is a drawn one where the name is empty', () => {
      expect(readProp({ part: null })).toEqual({ prop: expect.objectContaining({ shapes: [{ ...BOX, glow: false }] }), problems: [] });
    });
  });

  describe('a bridge', () => {
    const COLOR = '#808080';
    const SMALL = { form: 'rope', color: COLOR, trim: COLOR, planks: COLOR };
    const LARGE = { form: 'arches', color: COLOR, trim: COLOR, planks: COLOR, roof: COLOR, lamp: COLOR, inlay: COLOR, ends: 'domes', middle: 'kiosk', piers: 'statues' };
    const readBridge = (bridge: unknown, more: object = {}) => {
      const { recipe, problems } = read({ ground: GROUND, bridge, ...more });
      return { bridge: recipe.bridge, props: recipe.props, problems };
    };

    it('is read as written, by its sizes', () => {
      const bridge = { small: SMALL, normal: { form: 'beams', color: COLOR }, large: LARGE };
      expect(readBridge(bridge)).toEqual({ bridge, props: [], problems: [] });
    });

    it('is a normal one where it says no size', () => {
      expect(readBridge(SMALL)).toEqual({ bridge: { normal: SMALL }, props: [], problems: [] });
      expect(readBridge({ ...SMALL, normal: null, large: undefined })).toEqual({ bridge: { normal: SMALL }, props: [], problems: [] });
      expect(readBridge({ form: 'beams' }).bridge).toBeUndefined();
    });

    it('is left out without any size', () => {
      expect(readBridge({})).toEqual({ bridge: undefined, props: [], problems: ['bridge: A bridge needs `small`, `normal` or `large`, so `bridge` is left out.'] });
    });

    it('has what only a large one has in no other, with a warning', () => {
      for (const written of [{ normal: { ...SMALL, lamp: COLOR } }, { ...SMALL, lamp: COLOR }]) {
        const { bridge, problems } = readBridge(written);
        expect([bridge, problems]).toEqual([{ normal: SMALL }, [expect.stringMatching(/lamp: Left out: only a `large` bridge/)]]);
      }
    });

    it('warns of what does nothing with its form', () => {
      const problemsOf = (large: object) => readBridge({ large: { color: COLOR, ...large } }).problems.map(problem => problem.split(':')[0]);
      expect(problemsOf({ form: 'arches', ends: 'domes', middle: 'pavilion', piers: 'flags' })).toEqual([]);
      expect(problemsOf({ form: 'stays', middle: 'signs', shines: COLOR })).toEqual([]);
      expect(problemsOf({ form: 'cables', ends: 'domes', middle: 'kiosk', piers: 'flags' })).toEqual(['bridge.large.ends', 'bridge.large.middle', 'bridge.large.piers']);
      expect(problemsOf({ form: 'arches', middle: 'signs', shines: COLOR })).toEqual(['bridge.large.shines', 'bridge.large.middle']);
      expect(problemsOf({ form: 'planks', ends: 'posts', piers: 'flags' })).toEqual(['bridge.large.piers']);
      expect(['arches', 'truss', 'cables', 'stays'].flatMap(form => problemsOf({ form, inlay: COLOR }))).toEqual([]);
      expect(['planks', 'rope', 'boats', 'beams'].map(form => problemsOf({ form, inlay: COLOR, ends: 'gates' }))).toEqual(Array(4).fill(['bridge.large.inlay']));
      expect(problemsOf({ form: 'beams', inlay: COLOR, ends: 'clocks' })).toEqual([]);
    });

    it('is left out of a liquid, a strip, a gate, a city and plots, with a warning', () => {
      const picture = { width: 8, height: 8, shapes: [BOX] };
      const props = [{ name: '', amount: 5, width: 12, height: 14, grows: false, shapes: [{ ...BOX, glow: false }] }];
      for (const other of [{ liquid: true }, { strip: { width: 6 } }, { gate: { across: picture } }, { buildings: { form: 'flat', walls: [COLOR], roofs: [COLOR] }, props }, { plots: [{ ...picture, name: 'home' }] }]) {
        const { bridge, problems } = readBridge(SMALL, other);
        expect([bridge, problems.filter(problem => problem.startsWith('bridge:')).length], JSON.stringify(other)).toEqual([undefined, 1]);
      }
    });

    it('has nothing standing on it, with a warning', () => {
      expect(readBridge(SMALL, { props: [{ shapes: [BOX] }] })).toEqual({ bridge: { normal: SMALL }, props: [], problems: ['props: Nothing stands on a bridge, so `props` is left out.'] });
    });
  });

  describe('plots', () => {
    const PLOT = { name: 'home', amount: 5, width: 24, height: 24, shapes: [{ ...BOX, glow: false }] };
    const readPlots = (plots: unknown, more: object = {}) => {
      const { recipe, problems } = read({ ground: GROUND, plots, ...more });
      return { plots: recipe.plots, problems };
    };

    it('are read as written, and are as common as each other where that is left out', () => {
      expect(readPlots([PLOT])).toEqual({ plots: [PLOT], problems: [] });
      expect(readPlots([{ shapes: [BOX] }]).plots).toEqual([expect.objectContaining({ amount: 5 })]);
    });

    it('are left out where there are none, with a warning', () => {
      expect(readPlots([])).toEqual({ plots: undefined, problems: ['plots: `plots` has none, so it is left out.'] });
    });

    it('are left out of a liquid, a strip, a gate, a city and among props that grow, with a warning', () => {
      const picture = { width: 8, height: 8, shapes: [BOX] };
      const city = { buildings: { form: 'flat', walls: ['#808080'], roofs: ['#808080'] } };
      for (const other of [{ liquid: true }, { strip: { width: 6 } }, { gate: { across: picture } }, city, { props: [{ ...picture, grows: true }] }]) {
        const { plots, problems } = readPlots([PLOT], other);
        expect([plots, problems.filter(problem => problem.startsWith('plots:')).length], JSON.stringify(other)).toEqual([undefined, 1]);
      }
    });
  });

  describe('a ferry', () => {
    const COLOR = '#808080';
    const FERRY = { form: 'sail', color: COLOR, trim: COLOR, roof: COLOR, sail: COLOR, lamp: COLOR, glass: COLOR, jetty: COLOR };
    const readFerry = (ferry: unknown, more: object = { liquid: true }) => {
      const { recipe, problems } = read({ ground: GROUND, ferry, ...more });
      return { ferry: recipe.ferry, props: recipe.props, problems };
    };

    it('is read as written, and needs no more than what its boat is and the colour of that', () => {
      expect(readFerry(FERRY)).toEqual({ ferry: FERRY, props: [], problems: [] });
      expect(readFerry({ form: 'pod', color: COLOR })).toEqual({ ferry: { form: 'pod', color: COLOR }, props: [], problems: [] });
      expect(readFerry({ form: 'pod' }).ferry).toBeUndefined();
    });

    it('is left out where it is in no liquid, with a warning', () => {
      expect(readFerry(FERRY, {})).toEqual({ ferry: undefined, props: [], problems: ['ferry: Only a liquid can be a ferry, so `ferry` is left out.'] });
    });

    it('has nothing standing in its water, with a warning', () => {
      expect(readFerry(FERRY, { liquid: true, props: [{ shapes: [BOX] }] })).toEqual({ ferry: FERRY, props: [], problems: ['props: Nothing stands in the water of a ferry, so `props` is left out.'] });
    });
  });

  it('warns of a key it does not know', () => {
    expect(read({ ground: GROUND, colour: 'red' }).problems).toEqual(['colour: Unknown key.']);
  });
});

describe('TILE_PATTERNS', () => {
  it('has the eight patterns of the recipe format', () => {
    expect(TILE_PATTERNS).toEqual(['grains', 'blotches', 'waves', 'cracks', 'bricks', 'plates', 'stripes', 'dots']);
  });
});
