import { describe, expect, it } from 'vitest';
import { drawnCentre } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import { changedBetween, differencesOutside, differingPieces, wholePicture } from './testing/picture-compare.js';
import { letterMap, seenAs, seenBut, type At } from './testing/letter-map.js';
import { ABOVE } from './tile-above.js';
import { Land } from './tile-land.js';
import { landPainter, paintSample, piecesOf } from './tile-paint.js';
import { rgbOf, type Pixels } from './tile-pixels.js';
import { ABOVE_WORDS, TILE_PARAMS, TILE_SIDE, readTileRecipe, type AboveKind, type TileAbove, type WrittenRecipe } from './tile-recipe.js';
import { hexScene, recipeOf, wholeBox } from './tile-scene.js';
import { BUILTIN_TILE_IDS, TILE_SET_IDS, type TileStyle } from './tile-sets.js';
import { boxOfFloating, type Floating } from './tile-sky.js';

const KINDS = Object.keys(ABOVE) as AboveKind[];
const above = (kind: AboveKind, amount = 9): TileAbove => ({ kind, amount, colors: ['#ff0000', '#c00000'] });
const HOUSE = '#0000ff';
const house = { width: 14, height: 14, amount: 9, shapes: [{ kind: 'pixels', rows: Array<string>(14).fill('o'.repeat(14)), palette: { o: HOUSE } }] };
const looks = (over?: WrittenRecipe['above']) => {
  const recipe = (raw: object): WrittenRecipe => readTileRecipe(raw).recipe!;
  return {
    g: recipe({ ground: { base: '#ffffff' } }),
    m: recipe({ ground: { base: '#00ff00' }, above: over }),
    n: recipe({ ground: { base: '#00ff00' } }),
    h: recipe({ ground: { base: '#00ff00' }, props: [house], layout: 'each', land: 'own', above: over }),
    s: recipe({ ground: { base: '#00ff00' }, above: over && above('snow') }),
  };
};
const ROWS = ['ggggggggggggggggg', 'ggggggggggggggggg', 'ggggggggggggggggg', 'ggggggggggggggggg', 'gggggggmmmggggggg', 'ggggggmmmmggggggg', 'gggggggmmmggggggg', 'ggggggggggggggggg', 'ggggggggggggggggg', 'ggggggggggggggggg', 'ggggggggggggggggg'];
const mapOf = (rows: readonly string[], over?: WrittenRecipe['above'], keepClear: readonly At[] = []): HexMap => letterMap(rows, looks(over), keepClear);
const landOf = (map: HexMap) => new Land(hexScene(map));
const floatingIn = (land: Land): readonly Floating[] => [...land.scene.terrain.keys()].flatMap(cell => land.sky?.over(cell) ?? []);
const changedPixels = (a: Pixels, b: Pixels): number[] => Array.from({ length: a.width * a.height }, (_, at) => at).filter(at => [0, 1, 2, 3].some(k => a.data[at * 4 + k] !== b.data[at * 4 + k]));
const isIn = (floating: Floating, at: number, width: number): boolean => {
  const { left, top, right, bottom } = boxOfFloating(floating, TILE_SIDE);
  const [x, y] = [(at % width) / TILE_SIDE, Math.floor(at / width) / TILE_SIDE];
  return x >= left && x < right && y >= top && y < bottom;
};

describe('what floats over a terrain', () => {
  it.each(KINDS)('is drawn over it, a little past it and nowhere else: %s', kind => {
    const land = landOf(mapOf(ROWS, above(kind)));
    const [picture, bare] = [wholePicture(land), wholePicture(landOf(mapOf(ROWS)))];
    const changed = changedPixels(picture, bare);
    const floating = floatingIn(land);
    expect(changed.length).toBeGreaterThan(100);
    expect(changed.filter(at => !floating.some(thing => isIn(thing, at, picture.width)))).toEqual([]);
    const [west, east] = [6, 11].map((col, i) => (col + (i ? 1 : -1) * (ABOVE[kind].spreads + floating[0].prop.width / 2 + 0.5)) * TILE_SIDE);
    expect(changed.filter(at => at % picture.width < west || at % picture.width > east)).toEqual([]);
  });

  it.each(KINDS)('is there for more or fewer places: %s', kind => {
    const count = (amount: number) => floatingIn(landOf(mapOf(Array<string>(16).fill('m'.repeat(16)), above(kind, amount)))).length;
    expect(count(9)).toBeGreaterThan(count(3) * 2);
    expect(count(3)).toBeGreaterThan(0);
  });

  it('shows over nearly any single cell: smoke', () => {
    const cells = Array.from({ length: 40 }, (_, n): At => [1 + n % 8, 1 + Math.floor(n / 8)]);
    const seen = cells.filter(([col, row]) => {
      const rows = Array.from({ length: 7 }, (_, r) => Array.from({ length: 10 }, (_, c) => (c === col && r === row ? 'm' : 'g')).join(''));
      return floatingIn(landOf(mapOf(rows, 'smoke'))).length > 0;
    });
    expect(seen.length).toBeGreaterThan(35);
  });

  it('thins out past the terrain', () => {
    const land = landOf(mapOf(Array<string>(20).fill(`${'m'.repeat(8)}${'g'.repeat(8)}`), above('ribbons')));
    const [over, beside] = [floatingIn(land).filter(({ x }) => x < 8), floatingIn(land).filter(({ x }) => x > 9)];
    expect(over.every(({ share }) => share === 1)).toBe(true);
    expect(beside.length).toBeGreaterThan(5);
    expect(beside.length).toBeLessThan(over.length / 2);
    expect(beside.every(({ x, share }) => x < 8.5 + ABOVE.ribbons.spreads + 0.5 && share < 1)).toBe(true);
  });

  it('goes over part of a land that stays one, and over terrains with the same as over one', () => {
    const split = landOf(mapOf(ROWS.map(row => row.replace('mm', 'nm')), above('ribbons')));
    expect(split.scene.land).toEqual(landOf(mapOf(ROWS)).scene.land);
    expect(floatingIn(split).length).toBeGreaterThan(0);
    const [two, one] = ['mmmhhhmmm', 'mmmmmmmmm'].map(row => floatingIn(landOf(mapOf(Array<string>(9).fill(row), above('ribbons')))).map(({ x, foot, share }) => [x, foot, share]));
    expect(two).toEqual(one);
  });

  it('goes behind what stands there or before it', () => {
    const rows = Array<string>(12).fill('h'.repeat(12));
    const land = landOf(mapOf(rows, above('ribbons')));
    const [picture, bare] = [wholePicture(land), wholePicture(landOf(mapOf(rows)))];
    const floating = floatingIn(land);
    const onHouses = changedPixels(picture, bare).filter(at => rgbOf(HOUSE).every((part, k) => bare.data[at * 4 + k] === part));
    expect(floating.some(({ isBehind }) => isBehind)).toBe(true);
    expect(onHouses.length).toBeGreaterThan(100);
    expect(onHouses.filter(at => !floating.some(thing => !thing.isBehind && isIn(thing, at, picture.width)))).toEqual([]);
  });

  it('leaves the middle of a cell with a marker clear, and only that', () => {
    const rows = Array<string>(9).fill('m'.repeat(9));
    const marked: At = [4, 4];
    const [picture, bare] = [above('ribbons'), undefined].map(over => wholePicture(landOf(mapOf(rows, over, [marked]))));
    const { x, y } = drawnCentre(...marked);
    const near = (at: number) => Math.hypot(at % picture.width + 0.5 - x * TILE_SIDE, Math.floor(at / picture.width) + 0.5 - y * TILE_SIDE);
    const changed = changedPixels(picture, bare);
    expect(changed.filter(at => near(at) < 4)).toEqual([]);
    expect(changed.filter(at => near(at) < 20).length).toBeGreaterThan(0);
  });

  it('is neither drawn in a cell never seen nor tells of one', () => {
    const hidden: At[] = [[7, 5], [8, 5], [9, 6], [3, 5]];
    const pictureOf = (letter: string) => {
      const rows = ROWS.map((row, r) => [...row].map((own, c) => (hidden.some(([col, at]) => col === c && at === r) ? letter : own)).join(''));
      return wholePicture(landOf(seenAs(mapOf(rows, above('ribbons')), seenBut(rows, ...hidden))));
    };
    expect(pictureOf('m').data).toEqual(pictureOf('g').data);
    const bare = wholePicture(landOf(seenAs(mapOf(ROWS), seenBut(ROWS, ...hidden))));
    const { x, y } = drawnCentre(3, 5);
    const at = (Math.floor(y * TILE_SIDE) * bare.width + Math.floor(x * TILE_SIDE)) * 4;
    expect(pictureOf('m').data.slice(at, at + 4)).toEqual(bare.data.slice(at, at + 4));
  });

  it.each(Array.from({ length: 18 }, (_, n) => n))('is painted the same in pieces as at once, and repainted wherever a change shows: map %i', n => {
    let seed = (n + 1) * 7919;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < 5; i++) next();
    const rows = Array.from({ length: 9 }, () => Array.from({ length: 11 }, () => (next() < 0.6 ? 'g' : 'gmnhs?'[Math.floor(next() * 6)])).join(''));
    const changed = rows.map((row, r) => (r === 4 ? row.slice(0, 5) + 'mgn?s'[n % 5] + row.slice(6) : row));
    const over = above(KINDS[n % KINDS.length]);
    const [before, after] = [rows, changed].map(cells => landOf(mapOf(cells, over, [[n % 11, 3]])));
    const picture = wholePicture(before);
    expect(differingPieces(landPainter(before), piecesOf(wholeBox(before.scene), () => 40 * 60), picture)).toEqual([]);
    expect(differencesOutside(changedBetween(before, after)!, picture, wholePicture(after)).outside).toEqual([]);
  });

  it('is left out of a sample', () => {
    const [plain, clouded] = [undefined, above('ribbons')].map(over => paintSample({ ...recipeOf('mountain'), above: over }));
    expect(clouded).toEqual(plain);
  });

  it('is repainted where it alone changes, with one cell of a range or with all of it', () => {
    const rows = Array<string>(30).fill('m'.repeat(30));
    const cleared = rows.map((row, r) => (r === 15 ? `${row.slice(0, 15)}n${row.slice(16)}` : row));
    const [whole, one, none] = [mapOf(rows, above('ribbons')), mapOf(cleared, above('ribbons')), mapOf(rows)].map(landOf);
    const box = changedBetween(whole, one)!;
    expect(differencesOutside(box, wholePicture(whole), wholePicture(one)).outside).toEqual([]);
    expect(box.right - box.left).toBeLessThan(12 * TILE_SIDE);
    expect(differencesOutside(changedBetween(whole, none)!, wholePicture(whole), wholePicture(none)).outside).toEqual([]);
  });
});

describe('`above` of a look', () => {
  it('can be a word or be written out', () => {
    const written = { ground: { base: '#ffffff' }, above: { kind: 'puffs', colors: ['#FFF'] } };
    expect(readTileRecipe(written)).toMatchObject({ recipe: { above: { kind: 'puffs', amount: 5, colors: ['#ffffff'] } }, problems: [] });
    expect(readTileRecipe({ ...written, above: 'rain' })).toMatchObject({ recipe: { above: 'rain' }, problems: [] });
  });

  it.each([
    ['hail', ['above'], 'must be one of'],
    [{ kind: 'hail', colors: ['#fff'] }, ['above', 'kind'], 'must be one of'],
    [{ kind: 'puffs', colors: [] }, ['above', 'colors'], 'It needs a colour, so `above` is left out.'],
    [{ kind: 'puffs' }, ['above', 'colors'], 'It needs a colour, so `above` is left out.'],
  ])('is left out where it cannot be read: %j', (raw, path, message) => {
    const { recipe, problems } = readTileRecipe({ ground: { base: '#ffffff' }, above: raw });
    expect(recipe).not.toHaveProperty('above');
    expect(problems).toEqual([{ path, message: expect.stringContaining(message) }]);
  });

  it('becomes how it is drawn, a word too, and is the same object each time then', () => {
    const own = { ...looks('clouds').m };
    expect(recipeOf(own).above).toEqual(recipeOf({ kind: 'grass', above: 'clouds' }).above);
    expect(recipeOf(own)).toBe(recipeOf(own));
    expect(recipeOf('grass', { set: { grass: own } })).toBe(recipeOf(own));
    expect(recipeOf(looks('none').m).above).toBeUndefined();
  });

  it('is changed by the word of a tile, but keeps what it is where that is the word for it', () => {
    const set = { grass: looks(above('puffs', 2)).m };
    expect(recipeOf({ kind: 'grass', above: 'clouds' }, { set })).toBe(recipeOf('grass', { set }));
    expect(recipeOf({ kind: 'grass', above: 'rain' }, { set }).above?.kind).toBe('rain');
    expect(recipeOf({ kind: 'grass', above: 'none' }, { set }).above).toBeUndefined();
  });

  it.each(TILE_SET_IDS)('has a drawing for every word in every style, which goes by that word: %s', set => {
    const words = TILE_PARAMS.above.filter(word => word !== 'none');
    expect(words.map(word => ABOVE_WORDS[recipeOf({ kind: 'grass', above: word }, { set }).above!.kind])).toEqual(words);
  });

  it('is drawn as the style of the map has it, of the tile before that, and in a style of its own as in the medieval one', () => {
    const cloudsIn = (style?: TileStyle['set'], set?: TileStyle['set']) => recipeOf({ kind: 'grass', above: 'clouds', ...(typeof set === 'string' && { set }) }, { set: style }).above;
    expect(cloudsIn('xianxia')).toMatchObject({ kind: 'ribbons' });
    expect(cloudsIn('cyberpunk', 'xianxia')).toBe(cloudsIn('xianxia'));
    expect(cloudsIn({ grass: looks().m })).toBe(cloudsIn('medieval'));
    expect(recipeOf(looks('clouds').m, { set: 'xianxia' }).above).toBe(cloudsIn('xianxia'));
    expect(recipeOf(looks('clouds').m, { set: 'gothic' }).above).toBe(cloudsIn('gothic'));
    const scenes = (['xianxia', 'gothic'] as const).map(set => landOf({ ...mapOf(ROWS, 'clouds'), set }));
    expect(changedBetween(scenes[0], scenes[1])).not.toBeNull();
  });

  it('is there from the start for a few tiles of a few styles, and can be taken away', () => {
    const [found, taken] = [undefined, 'none' as const].map(word => TILE_SET_IDS.flatMap(set => BUILTIN_TILE_IDS.flatMap(kind => {
      const over = recipeOf({ kind, above: word }, { set, scale: 'village' }).above;
      return over ? [`${set} ${kind}: ${over.kind} ${over.amount}`] : [];
    })));
    expect(found).toEqual(['xianxia mountain: ribbons 9', 'xianxia structure: ribbons 4', 'cyberpunk structure: drones 6', 'gothic ruins: ribbons 4', 'gothic swamp: ribbons 4', 'infernal mountain: lights 7', 'ironfaith industry: smoke 3', 'ironfaith swamp: ribbons 4']);
    expect(taken).toEqual([]);
  });

  it('is drawn in the tone of the terrain', () => {
    const inkOver = (tone: 'normal' | 'dark') => {
      const floating = floatingIn(landOf(letterMap(ROWS, { ...looks(), m: { ...looks(above('lights')).m, tone } })));
      return Math.max(...floating.flatMap(({ prop }) => [...prop.sprite.pixels.data].filter((_, i) => i % 4 === 0)));
    };
    expect(inkOver('normal')).toBe(255);
    expect(inkOver('dark')).toBeLessThan(255);
  });
});
