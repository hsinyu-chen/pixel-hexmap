import { describe, expect, it } from 'vitest';
import { centerAt } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import { hexScene, wholeBox, type PixelBox } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { FILTERS, type MapFilter } from './map-filter.js';
import { atNumber, letterMap, numberOf, seenAs, type At } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, firstDifference } from './testing/picture-compare.js';
import { filterSprite, regionPainter } from './tile-filter.js';
import { Land } from './tile-land.js';
import { hash } from './tile-noise.js';
import { mapPainter, paintMap, piecesOf } from './tile-paint.js';
import { emptyPixels, rgbOf, type Pixels, type Rgb } from './tile-pixels.js';
import { CELL_SIDE, readTileRecipe, type TileRecipe } from './tile-recipe.js';
import { drawSprite } from './tile-sprite.js';

const { night, remembered } = FILTERS;
const flat = (base: string, height: number, more: Partial<TileRecipe> = {}): TileRecipe => ({ height, liquid: false, ground: { base, layers: [] }, props: [], ...more });
const square = (letter: string, size = 5) => Array.from({ length: size }, () => letter.repeat(size));

const colorAt = ({ width, data }: Pixels, x: number, y: number) => [...data.subarray((y * width + x) * 4, (y * width + x) * 4 + 3)];
/** The pixel in the middle of a cell. */
const middleOf = ([col, row]: At) => {
  const { x, y } = centerAt(col, row);
  return [Math.floor(x * CELL_SIDE), Math.floor(y * CELL_SIDE)] as const;
};
const over = (under: readonly number[], color: readonly number[], share: number) => under.map((value, k) => value + (color[k] - value) * share);
/** The largest difference between two colours in one of their parts. */
const apart = (a: readonly number[], b: readonly number[]) => Math.max(...a.map((value, k) => Math.abs(value - b[k])));

const LAYERS = ['picture', 'lights', 'shining', 'unseen'] as const;
/** What {@link mapPainter} paints of a layer of `land`, empty where it has nothing. */
function layerPainter(land: Land, layer: typeof LAYERS[number]): (box: PixelBox) => Pixels {
  const paint = mapPainter(land);
  return box => paint(box)[layer] ?? emptyPixels(box.right - box.left, box.bottom - box.top);
}

describe('paintMap with filters', () => {
  const meadow = letterMap(square('a'), { a: flat('#80a060', 5) });
  const scene = hexScene(meadow);

  it('is as without any for none, for null and for a filter over no cells', () => {
    for (const none of [[], [null], [{ ...remembered, cells: [] }]]) expect(firstDifference(paintMap(scene, none), paintMap(scene))).toBeNull();
  });

  it('paints of a box what the whole picture has there', () => {
    const land = letterMap(['ggtgg', 'gmmwg', 'gftwg', 'ggrrr', 'ggggg'], { g: 'grass', t: 'town', m: 'mountain', w: 'lake', f: 'forest', r: 'road' });
    const box = { left: 31, top: 17, right: 83, bottom: 61 };
    for (const filters of [[], [night, { ...remembered, cells: [7, 8, 12] }]]) {
      const [whole, part] = [paintMap(hexScene(land), filters), paintMap(hexScene(land), filters, box)];
      expect([part.width, part.height]).toEqual([52, 44]);
      const rows = Array.from({ length: 44 }, (_, y) => [...whole.data.subarray(((17 + y) * whole.width + 31) * 4, ((17 + y) * whole.width + 83) * 4)]);
      expect([...part.data]).toEqual(rows.flat());
    }
  });

  it.each([{ left: -1, top: 0, right: 9, bottom: 9 }, { left: 0, top: 0, right: 9, bottom: 9999 }, { left: 0.5, top: 0, right: 9, bottom: 9 }, { left: 9, top: 0, right: 9, bottom: 9 }])('throws for a box that is not in the picture: %o', box => {
    expect(() => paintMap(scene, [], box)).toThrow('not one of whole pixels in the picture');
  });

  it('lays each filter over those before it', () => {
    const [red, blue]: MapFilter[] = [{ color: '#ff0000', opacity: 0.5 }, { color: '#0000ff', opacity: 0.25 }];
    const [first, second] = [[red, blue], [blue, red]].map(filters => colorAt(paintMap(scene, filters), 60, 60));
    const ground = rgbOf('#80a060');
    expect(apart(first, over(over(ground, [255, 0, 0], 0.5), [0, 0, 255], 0.25))).toBeLessThanOrEqual(1);
    expect(apart(second, over(over(ground, [0, 0, 255], 0.25), [255, 0, 0], 0.5))).toBeLessThanOrEqual(1);
  });

  it('hides the lights under a filter over some cells that comes later, and lets them shine through an earlier one', () => {
    const fire = hexScene(letterMap(square('f'), { f: flat('#ff8020', 0, { ground: { base: '#ff8020', layers: [], shines: true } }) }));
    const [col, row] = [2, 2];
    const cells = [numberOf(5, [col, row])];
    const [x, y] = middleOf([col, row]);
    const veil: MapFilter = { color: '#000000', opacity: 0.5, cells };
    expect(apart(colorAt(paintMap(fire, [night]), x, y), rgbOf('#ff8020'))).toBeLessThanOrEqual(1);
    expect(apart(colorAt(paintMap(fire, [night, veil]), x, y), over(rgbOf('#ff8020'), [0, 0, 0], 0.5))).toBeLessThanOrEqual(1);
    expect(apart(colorAt(paintMap(fire, [veil, night]), x, y), rgbOf('#ff8020'))).toBeLessThanOrEqual(1);
  });

  it('says what is wrong with a filter, by the cells of the map', () => {
    expect(() => paintMap(scene, [{ ...remembered, cells: [25] }])).toThrow('from 0 to 24');
  });

  describe('beside cells never seen', () => {
    const seen = new Set([...Array(25).keys()].filter(cell => cell % 5 < 3));
    const lands = [false, true].map(gridLines => ({ gridLines, foggy: hexScene({ ...seenAs(meadow, seen), gridLines }), clear: hexScene({ ...meadow, gridLines }) }));
    const whole: MapFilter = { color: '#ffffff', opacity: 1 };

    it.each<[string, readonly MapFilter[]]>([
      ['the night', [night]],
      ['a white that hides everything', [whole]],
      ['two of them over some cells', [night, { ...remembered, cells: [1, 2, 7, 12] }, { ...remembered, cells: [2, 7] }]],
    ])('looks as if %s lay under the dark, with no bright rim', (_name, filters) => {
      for (const { gridLines, foggy, clear } of lands) {
        const { unseen } = mapPainter(new Land(foggy))(wholeBox(foggy));
        const [shown, under] = [paintMap(foggy, filters), paintMap(clear, filters)];
        const wrong: string[] = [];
        for (let at = 0; at < shown.width * shown.height; at++) {
          const [x, y] = [at % shown.width, Math.floor(at / shown.width)];
          const share = unseen!.data[at * 4 + 3] / 255;
          // A filter over some cells has no part in those that are dark, and so ends before them.
          if (share > 0 && share < 1 && filters.length > 1) continue;
          const goal = over(colorAt(under, x, y), colorAt(unseen!, x, y), share);
          if (apart(colorAt(shown, x, y), goal) > 2) wrong.push(`${x},${y}`);
        }
        expect(wrong, `lines: ${gridLines}`).toEqual([]);
      }
    });

    it('leaves a cell never seen as dark as it is, whatever lies over the map', () => {
      const [plain, veiled] = [[], [whole, { ...remembered, cells: [4, 9] }]].map(filters => paintMap(lands[0].foggy, filters));
      expect(apart(colorAt(veiled, ...middleOf([4, 2])), colorAt(plain, ...middleOf([4, 2])))).toBeLessThanOrEqual(1);
    });
  });

  it('tells nothing of what a cell never seen has in it, its lights included', () => {
    const rows = ['ggggg', 'gg?gg', 'g???g', 'gg?gg', 'ggggg'];
    const sight = new Set([...rows.join('')].flatMap((letter, cell) => (letter === '?' ? [] : [cell])));
    const pictures = ['g', 'c', 'l', 't'].map(hidden => paintMap(hexScene({ ...seenAs(letterMap(rows.map(row => row.replaceAll('?', hidden)), { g: 'grass', c: { kind: 'city', style: 'cyberpunk' }, l: { kind: 'sea', style: 'infernal' }, t: 'town' }), sight) }), [night]));
    for (const picture of pictures.slice(1)) expect(firstDifference(picture, pictures[0])).toBeNull();
  });
});

describe('a filter over some cells', () => {
  const COLS = 6;
  const land = new Land(hexScene(letterMap(square('a', COLS), { a: flat('#80a060', 5) })));
  const alphaIn = (picture: Pixels | null, cell: At) => {
    const [x, y] = middleOf(cell);
    return picture ? picture.data[(y * picture.width + x) * 4 + 3] : 0;
  };
  const paint = (cells: readonly number[], on = land) => regionPainter(on, { color: '#000000', opacity: 1, cells })(wholeBox(on.scene));
  const cells = [[2, 2], [3, 2], [2, 3]].map(cell => numberOf(COLS, cell as unknown as At));

  it('is whole in its cells, whichever are given twice and in any order, and fades out into those beside them', () => {
    const region = paint(cells)!;
    for (let cell = 0; cell < COLS * COLS; cell++) {
      const share = alphaIn(region, atNumber(COLS, cell));
      if (cells.includes(cell)) expect(share).toBe(255);
      else expect(share, `cell ${cell}`).toBeLessThan(100);
    }
    const parts = Array.from({ length: region.data.length / 4 }, (_, at) => region.data[at * 4 + 3]);
    expect(parts.filter(share => share > 20 && share < 235).length).toBeGreaterThan(300);
    expect(firstDifference(paint([...cells].reverse().concat(cells))!, region)).toBeNull();
  });

  it('is nowhere for cells never seen, and does not fade towards them or off the map', () => {
    const corner = [0, 1, COLS];
    const scene = (dark: readonly number[]) => new Land(hexScene(seenAs(letterMap(square('a', COLS), { a: flat('#80a060', 5) }), new Set([...Array(COLS * COLS).keys()].filter(cell => !dark.includes(cell))))));
    expect(paint(corner, scene(corner))).toBeNull();
    const all = [...Array(COLS * COLS).keys()];
    expect(paint(all)!.data.every((value, i) => i % 4 !== 3 || value === 255)).toBe(true);
    const beside = scene([1]);
    const region = paint(all.filter(cell => cell !== 1), beside)!;
    const partly = Array.from({ length: region.data.length / 4 }, (_, at) => region.data[at * 4 + 3]).filter(share => share > 0 && share < 255);
    expect(partly).toEqual([]);
  });

  it('counts a cell the map does not have for nothing', () => {
    expect(firstDifference(paint([...cells, 99])!, paint(cells)!)).toBeNull();
    expect(paint([99])).toBeNull();
  });

  it('paints the same in pieces as at once', () => {
    const region = paint(cells)!;
    const pieces = piecesOf(wholeBox(land.scene), () => 1_300);
    const painter = regionPainter(land, { color: '#000000', opacity: 1, cells });
    expect(differingPieces(box => painter(box) ?? emptyPixels(box.right - box.left, box.bottom - box.top), pieces, region)).toEqual([]);
  });
});

describe('what shines at night', () => {
  const YELLOW = '#ffe080';
  const nightOver = (color: string) => over(rgbOf(color), rgbOf(night.color), night.opacity);
  /** A lamp of one lit pixel in the middle of a dark square, one to a cell with a marker. */
  const lamp = (more: Partial<TileRecipe['props'][number]> = {}): TileRecipe['props'][number] => ({ name: 'lamp', amount: 1, width: 9, height: 9, grows: false, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: ['kkkkkkkkk', 'kkkkkkkkk', 'kkkkkkkkk', 'kkkkkkkkk', 'kkkklkkkk', 'kkkkkkkkk', 'kkkkkkkkk', 'kkkkkkkkk', 'kkkkkkkkk'], palette: { k: '#303030', l: '#608090' }, shines: { l: YELLOW } }], ...more });

  /** The pixels of `picture` close to `color`. */
  const near = (picture: Pixels, color: readonly number[], room = 2) => Array.from({ length: picture.width * picture.height }, (_, at) => [at % picture.width, Math.floor(at / picture.width)] as const).filter(([x, y]) => apart(colorAt(picture, x, y), color) <= room);

  it('keeps its colour by day, and has that of its light at night, with a glow that fades around it', () => {
    const scene = hexScene(letterMap(square('a', 4), { a: flat('#80a060', 5, { props: [lamp()] }) }));
    const [day, dark] = [paintMap(scene), paintMap(scene, [night])];
    expect(near(day, rgbOf(YELLOW))).toEqual([]);
    const lit = near(dark, rgbOf(YELLOW));
    expect(lit.length).toBeGreaterThan(0);
    for (const [x, y] of lit) {
      expect(apart(colorAt(day, x, y), rgbOf('#608090'))).toBeLessThanOrEqual(1);
      const brightness = [1, 2, 3, 4].map(away => colorAt(dark, x + away, y)[0]);
      expect(brightness).toEqual([...brightness].sort((a, b) => b - a));
      expect(brightness[0]).toBeGreaterThan(nightOver('#303030')[0] + 30);
      expect(brightness[3]).toBeGreaterThan(nightOver('#303030')[0]);
    }
  });

  it('shines as brightly as the filter says, and not at all under one without lights', () => {
    const scene = hexScene(letterMap(square('a', 4), { a: flat('#80a060', 5, { props: [lamp()] }) }));
    const [[x, y]] = near(paintMap(scene, [night]), rgbOf(YELLOW));
    for (const lights of [0, 0.5]) {
      const goal = over(over(rgbOf('#608090'), rgbOf(night.color), night.opacity * (1 - lights) ** 3), rgbOf(YELLOW), lights);
      expect(apart(colorAt(paintMap(scene, [{ ...night, lights }]), x, y), goal)).toBeLessThanOrEqual(1);
    }
    const dull = { color: night.color, opacity: night.opacity };
    expect(firstDifference(paintMap(scene, [dull]), paintMap(scene, [{ ...night, lights: 0 }]))).toBeNull();
  });

  it('brings the colours around it back from under the night, and does not add up where lights are close', () => {
    const scene = hexScene(letterMap(square('a', 4), { a: flat('#80a060', 5, { props: [lamp({ amount: 9, width: 5, height: 5, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: ['l....', '.....', '.....', '.....', '....l'], palette: { l: '#608090' }, shines: { l: YELLOW } }] })] }) }));
    const [day, dark] = [paintMap(scene), paintMap(scene, [night])];
    const { lights } = mapPainter(new Land(scene))(wholeBox(scene));
    const glows = [...near(dark, rgbOf(YELLOW), 0)].map(([x, y]) => [x + 2, y] as const).filter(([x, y]) => lights!.data[(y * lights!.width + x) * 4 + 3] < 100);
    expect(glows.length).toBeGreaterThan(20);
    for (const [x, y] of glows) {
      const alpha = lights!.data[(y * lights!.width + x) * 4 + 3] / 255;
      expect(alpha).toBeLessThanOrEqual(0.31);
      expect(apart(colorAt(dark, x, y), over(over(colorAt(day, x, y), rgbOf(night.color), night.opacity * (1 - alpha) ** 3), rgbOf(YELLOW), alpha))).toBeLessThanOrEqual(2);
    }
  });

  it('clears the fog that lies under the night away around it, and not the fog over the night', () => {
    const scene = hexScene(letterMap(square('a', 4), { a: flat('#80a060', 5, { props: [lamp()] }) }));
    const [[x, y]] = near(paintMap(scene, [night]), rgbOf(YELLOW));
    const fog: MapFilter = { color: '#ffffff', opacity: 0.5, cells: [...Array(16).keys()] };
    const [clear, under, above] = [[night], [fog, night], [night, fog]].map(filters => colorAt(paintMap(scene, filters), x + 1, y));
    expect(apart(under, clear)).toBeLessThan(30);
    expect(apart(above, over(clear, [255, 255, 255], 0.5))).toBeLessThanOrEqual(1);
  });

  it('takes the tone of its look', () => {
    const grey = hexScene(letterMap(square('a', 4), { a: flat('#80a060', 5, { props: [lamp()], tone: 'dark' }) }));
    expect(near(paintMap(grey, [night]), rgbOf(YELLOW))).toEqual([]);
  });

  it('is hidden by what stands before it, wholly or by half', () => {
    const cover = (opacity: number) => {
      const light = flat('#202020', 5, { ground: { base: '#202020', layers: [], shines: true }, props: [{ name: 'wall', amount: 9, width: 20, height: 20, grows: false, shapes: [{ kind: 'rect', x: 0, y: 0, w: 20, h: 20, color: '#404040', glow: false }] }] });
      return paintMap(hexScene(letterMap(square('a', 4), { a: light })), [{ ...night, opacity }]);
    };
    const picture = cover(1);
    // Behind a wall no light comes through; beside it the ground is as bright as by day.
    expect(near(picture, rgbOf(night.color)).length).toBeGreaterThan(200);
    expect(near(picture, rgbOf('#202020')).length).toBeGreaterThan(20);
  });

  it('lets lava move and glow as by day, and lights the earth of its bank', () => {
    const lava = flat('#e06020', 0, { liquid: true, ground: { base: '#e06020', layers: [], shines: true } });
    const rows = ['aaaaa', 'aaaaa', 'lllll', 'aaaaa', 'aaaaa'];
    const map = (look: TerrainLook) => hexScene(letterMap(rows, { a: flat('#404040', 5), l: look }));
    const [shining, dull] = [map(lava), map({ ...lava, ground: { base: '#e06020', layers: [] } })];
    const [x, y] = middleOf([2, 2]);
    expect(apart(colorAt(paintMap(shining, [night]), x, y), rgbOf('#e06020'))).toBeLessThanOrEqual(1);
    expect(apart(colorAt(paintMap(dull, [night]), x, y), nightOver('#e06020'))).toBeLessThanOrEqual(1);
    const { shining: guide } = mapPainter(new Land(shining))(wholeBox(shining));
    const strengths = new Set(Array.from({ length: guide!.data.length / 4 }, (_, at) => guide!.data[at * 4 + 3]));
    expect([...strengths].filter(value => value > 0 && value < 255).length).toBeGreaterThan(2);
  });

  it.each<[string, TerrainLook]>([
    ['the towers of a city', { kind: 'city', style: 'cyberpunk' }],
    ['the windows of one', { kind: 'city', style: 'gothic' }],
    ['the houses of a town', 'town'],
    ['a castle', 'structure'],
    ['a river of fire', { kind: 'river', style: 'infernal' }],
    ['fireflies', { kind: 'grass', above: 'lights' }],
  ])('is brighter at night than what is around it: %s', (_name, look) => {
    const scene = hexScene(letterMap(['ggggg', 'gxxxg', 'gxxxg', 'ggggg'], { g: 'grass', x: look }));
    const dull = { color: night.color, opacity: night.opacity };
    const [lit, dark] = [night, dull].map(filter => paintMap(scene, [filter]));
    const brighter = lit.data.filter((value, i) => value > dark.data[i] + 40).length;
    expect(brighter).toBeGreaterThan(20);
  });
});

describe('the layers of a map', () => {
  const kinds: readonly TerrainLook[] = [
    'grass', 'forest', 'town', 'structure', 'mountain',
    { kind: 'city', style: 'cyberpunk' }, { kind: 'city', style: 'gothic' }, { kind: 'river', style: 'infernal' }, { kind: 'sea', style: 'infernal' }, { kind: 'mountain', style: 'infernal' },
    { kind: 'forest', above: 'lights' }, { kind: 'grass', above: 'smoke' }, 'road', 'wall',
    readTileRecipe({ ground: { base: '#404860' }, props: [{ width: 14, height: 16, grows: true, amount: 5, shapes: [{ kind: 'triangle', w: 14, h: 16, color: '#607080', shines: '#80ffe0' }] }] }).recipe as TileRecipe,
  ];
  const [COLS, ROWS] = [11, 9];
  const count = COLS * ROWS;

  /** A made-up map of patches of five of the `kinds`, some of its cells never seen, and one like it with a cell or a look changed. */
  function madeUp(seed: number): readonly [HexMap, HexMap] {
    let drawn = 0;
    const below = (limit: number) => Math.floor(hash(seed, drawn++, 5) * limit);
    const looks = Array.from({ length: 5 }, () => kinds[below(kinds.length)]);
    const middles = Array.from({ length: 9 }, () => ({ at: atNumber(COLS, below(count)), look: below(looks.length) }));
    const farFrom = ([col, row]: At, cell: number) => Math.hypot(col - cell % COLS, row - Math.floor(cell / COLS));
    const dark = new Set(Array.from({ length: seed % 3 * 6 }, () => below(count)));
    const cells = Array.from({ length: count }, (_, cell) => (dark.has(cell) ? -1 : middles.reduce((a, b) => (farFrom(b.at, cell) < farFrom(a.at, cell) ? b : a)).look));
    const map: HexMap = { cols: COLS, rows: ROWS, cells, looks, keepClear: [below(count)], gridLines: seed % 2 === 1 };
    const [cell, look] = [below(count), below(looks.length)];
    const changed = seed % 4 === 0 ? { looks: looks.map((same, i) => (i === look ? kinds[below(kinds.length)] : same)) } : { cells: cells.map((same, i) => (i === cell ? (seed % 4 === 1 && same >= 0 ? -1 : look) : same)) };
    return [map, { ...map, ...changed }];
  }

  it.each(Array.from({ length: 16 }, (_, seed) => seed))('are the same in pieces as at once, and differ only where a change is looked for: map %i', seed => {
    const [before, next] = madeUp(seed).map(map => new Land(hexScene(map)));
    const box = changedBetween(before, next) ?? { left: 0, top: 0, right: 0, bottom: 0 };
    for (const layer of LAYERS) {
      const [was, now] = [before, next].map(land => layerPainter(land, layer)(wholeBox(land.scene)));
      expect(differingPieces(layerPainter(before, layer), piecesOf(wholeBox(before.scene), () => 2_300), was), layer).toEqual([]);
      expect(differencesOutside(box, was, now).outside, layer).toEqual([]);
    }
  });

  it('are none on a map where nothing shines and everything was seen', () => {
    const scene = hexScene(letterMap(square('g'), { g: 'grass' }));
    expect(mapPainter(new Land(scene))(wholeBox(scene))).toMatchObject({ lights: null, shining: null, unseen: null });
  });
});

describe('filterSprite', () => {
  const lantern = { width: 6, height: 6, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: ['oooooo', 'oyyyyo', 'oyyyyo', 'oyyyyo', 'oyyyyo', 'oooooo'], palette: { o: '#202020', y: '#506070' }, shines: { y: '#ffd060' } }] } as const;
  const sprite = drawSprite(lantern, [0, 0, 0], CELL_SIDE);

  it('darkens the picture, lights its windows with a glow around it, and leaves the rest empty', () => {
    const { pixels, rim } = filterSprite(sprite, [night]);
    const room = rim - sprite.rim;
    expect(room).toBe(8);
    expect([pixels.width, pixels.height]).toEqual([sprite.pixels.width + 16, sprite.pixels.height + 16]);
    const at = (x: number, y: number) => [...pixels.data.subarray(((y + rim) * pixels.width + x + rim) * 4, ((y + rim) * pixels.width + x + rim) * 4 + 4)];
    expect(apart(at(2, 2).slice(0, 3), rgbOf('#ffd060'))).toBeLessThanOrEqual(1);
    expect(at(-3, 2)[3]).toBeGreaterThan(0);
    expect(at(-3, 2)[3]).toBeLessThan(128);
    expect(pixels.data[3]).toBe(0);
  });

  it('keeps its size under filters without lights and without any, and is itself not changed', () => {
    const before = sprite.pixels.data.slice();
    expect(firstDifference(filterSprite(sprite, []).pixels, sprite.pixels)).toBeNull();
    const dull = filterSprite(sprite, [{ color: '#000000', opacity: 1 }, null]);
    expect([dull.rim, dull.pixels.width]).toEqual([sprite.rim, sprite.pixels.width]);
    expect(dull.pixels.data.filter((_, i) => i % 4 === 3)).toEqual(sprite.pixels.data.filter((_, i) => i % 4 === 3));
    expect(sprite.pixels.data).toEqual(before);
  });

  it('is on its own as it is on a map: the same colours', () => {
    const color: Rgb = [80, 96, 112];
    const plain = drawSprite({ width: 2, height: 2, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: ['yy', 'yy'], palette: { y: '#506070' } }] }, [0, 0, 0], CELL_SIDE);
    const { pixels, rim } = filterSprite(plain, [FILTERS.dusk, night]);
    const at = (rim * pixels.width + rim) * 4;
    const goal = [FILTERS.dusk, night].reduce<readonly number[]>((under, filter) => over(under, rgbOf(filter.color), filter.opacity), color);
    expect(apart([...pixels.data.subarray(at, at + 3)], goal)).toBeLessThanOrEqual(1);
  });

  it.each<[string, readonly MapFilter[]]>([['the night', [night]], ['dusk', [FILTERS.dusk]], ['two filters', [FILTERS.dusk, { ...night, lights: 0.4 }]]])('is lit as it is on a map: %s', (_name, filters) => {
    const scene = hexScene(letterMap(square('a', 5), { a: flat('#80a060', 5, { props: [{ name: 'lantern', amount: 1, grows: false, ...lantern }] }) }));
    const alone = drawSprite(lantern, rgbOf('#80a060'), CELL_SIDE);
    const [day, dark] = [paintMap(scene), paintMap(scene, filters)];
    const { pixels, rim } = filterSprite(alone, filters);
    const light = alone.light!;
    // Where its first window is on the map.
    const at = Array.from({ length: day.width * day.height }, (_, i) => i).find(i => apart(colorAt(day, i % day.width, Math.floor(i / day.width)), rgbOf('#506070')) === 0)!;
    const [left, top] = [at % day.width - 1, Math.floor(at / day.width) - 1];
    for (let y = 0; y < 6; y++) for (let x = 0; x < 6; x++) expect(apart(colorAt(dark, left + x, top + y), colorAt(pixels, x + rim, y + rim)), `${x},${y}`).toBeLessThanOrEqual(1);
    // Beside it nothing but the light is left of the filters: how much, each before the last cleared away by those after it.
    const glow = light.data[((2 + rim) * light.width + rim + 9) * 4 + 3] / 255;
    const alpha = filters.reduce((sum, { lights = 0 }) => sum * (1 - glow * lights) ** 4 + glow * lights, 0);
    expect(alpha).toBeGreaterThan(0.02);
    expect(Math.abs(pixels.data[((2 + rim) * pixels.width + rim + 9) * 4 + 3] - alpha * 255)).toBeLessThanOrEqual(1);
  });

  it('takes no filter over some cells', () => {
    expect(() => filterSprite(sprite, [{ ...remembered, cells: [0] }])).toThrow('without `cells`');
  });
});
