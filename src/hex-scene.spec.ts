import { describe, expect, it } from 'vitest';
import { UNSEEN, type HexMap } from './hex-map.js';
import { hexScene, litScene, pictureKey, recipeOf, scenesOf } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { partOf } from './scene-part.js';
import { letterMap } from './testing/letter-map.js';
import { firstDifference } from './testing/picture-compare.js';
import { paintMap } from './tile-paint.js';

describe('hexScene', () => {
  const looksOf = (cols: number, ...looks: TerrainLook[]) => hexScene({ cols, rows: 1, cells: Array<number>(cols).fill(0), looks }).looks;

  it('makes a look ready once for each recipe and size of a cell', () => {
    const own = { ...recipeOf('forest'), height: 3 };
    const [forest, mine] = looksOf(1, 'forest', own);
    expect(looksOf(2, 'grass', 'forest', own).slice(1)).toEqual([forest, mine]);
    expect(looksOf(2, 'forest')[0]).toBe(forest);
    expect(looksOf(2, own)[0]).toBe(mine);
    expect(looksOf(1000, 'forest')[0]).not.toBe(forest);
    expect(looksOf(1, { ...own })[0]).not.toBe(mine);
  });
});

describe('litScene', () => {
  const [near, far]: TerrainLook[] = [{ kind: 'sea', style: 'cyberpunk' }, { kind: 'sea', style: 'cyberpunk', density: 'dense' }];

  it('is the scene itself where no pattern has another colour', () => {
    const scene = hexScene({ cols: 2, rows: 1, cells: [0, 1], looks: ['sea', 'grass'] });
    expect(litScene(scene)).toBe(scene);
  });

  it('is told from the scene by the terrains with such a pattern alone, and keeps those together that are one land', () => {
    const scene = hexScene({ cols: 3, rows: 1, cells: [0, 1, 2], looks: ['grass', near, far] });
    const lit = litScene(scene);
    for (const keys of ['keys', 'groundKeys'] as const) {
      expect(lit[keys].map((key, i) => key === scene[keys][i])).toEqual([true, false, false]);
      expect(lit[keys].map(key => lit[keys].indexOf(key))).toEqual(scene[keys].map(key => scene[keys].indexOf(key)));
    }
    expect(litScene(lit)).toBe(lit);
  });
});

describe('pictureKey', () => {
  const [GRASS, FOREST, SEA, PLAIN, TOWN] = [0, 1, 2, 3, 4];
  const MAP: HexMap & { readonly cells: readonly number[] } = {
    cols: 6,
    rows: 4,
    looks: ['grass', 'forest', 'sea', undefined, 'town'],
    cells: [
      GRASS, GRASS, FOREST, FOREST, SEA, SEA,
      GRASS, TOWN, FOREST, PLAIN, SEA, UNSEEN,
      GRASS, GRASS, GRASS, PLAIN, PLAIN, UNSEEN,
      GRASS, GRASS, GRASS, GRASS, GRASS, GRASS,
    ],
    keepClear: [2],
  };
  const withLook = (at: number, look: TerrainLook) => ({ looks: MAP.looks.map((same, i) => (i === at ? look : same)) });
  const at = <T>(list: ArrayLike<T>, cell: number, value: T) => Array.from(list, (same, i) => (i === cell ? value : same));
  const striped = (...looks: TerrainLook[]): HexMap => ({ cols: 4, rows: 4, looks, cells: Array.from({ length: 16 }, (_, cell) => cell % looks.length) });
  const plain = recipeOf(undefined);
  const moss = { ...plain, ground: { ...plain.ground, base: '#5d8a7c' } };

  /** Whether two maps have the same key, which is to say whether they have the same picture. */
  function haveSameKey(...maps: readonly [HexMap, HexMap]): boolean {
    const scenes = maps.map(map => hexScene(map));
    const [a, b] = scenes.map(scene => paintMap(scene));
    const isSame = pictureKey(scenes[0]) === pictureKey(scenes[1]);
    expect(firstDifference(a, b) === null).toBe(isSame);
    return isSame;
  }

  it.each<[string, HexMap, HexMap]>([
    ['the style', MAP, { ...MAP, style: 'gothic' }],
    ['the scale', MAP, { ...MAP, scale: 'village' }],
    ['the columns and the rows, with the same cells', MAP, { ...MAP, cols: 4, rows: 6 }],
    ['the pixels of a cell', { cols: 160, rows: 100, looks: ['sea'], cells: Array(16_000).fill(0) }, { cols: 100, rows: 160, looks: ['sea'], cells: Array(16_000).fill(0) }],
    ['the lines', MAP, { ...MAP, gridLines: true }],
    ['a cell', MAP, { ...MAP, cells: at(MAP.cells, 7, GRASS) }],
    ['a cell that is no longer seen', MAP, { ...MAP, cells: at(MAP.cells, 0, UNSEEN) }],
    ['a cell to keep clear', MAP, { ...MAP, keepClear: [2, 3] }],
    ['a setting of a look', MAP, { ...MAP, ...withLook(FOREST, { kind: 'forest', density: 'sparse' }) }],
    ['the style of a look', MAP, { ...MAP, ...withLook(FOREST, { kind: 'forest', style: 'gothic' }) }],
    ['what floats over a look', { ...MAP, ...withLook(GRASS, { kind: 'grass', above: 'clouds' }) }, { ...MAP, ...withLook(GRASS, { kind: 'grass', above: 'birds' }) }],
    ['which of two looks as high lies over the other', striped(plain, moss), { ...striped(moss, plain), cells: Array.from(striped(moss, plain).cells, look => 1 - look) }],
    ['a border between a terrain without a look and a recipe that is the same', striped(undefined, plain), striped(plain, plain)],
  ])('is another for another picture: %s', (_case, before, after) => {
    expect(haveSameKey(before, after)).toBe(false);
  });

  it('is another where something else shines or has another colour at night, though the pictures by day are the same', () => {
    const { ground } = plain;
    const keys = [ground, { ...ground, shines: true }, { ...ground, layers: ground.layers.map(layer => ({ ...layer, lit: '#ff00c0' })) }].map(same => pictureKey(hexScene({ ...MAP, ...withLook(PLAIN, { ...plain, ground: same }) })));
    expect(new Set(keys).size).toBe(3);
  });

  it('is another where a bridge goes on another way past the part of the map', () => {
    const map = (row: string) => scenesOf(letterMap(['wwwwwwwwwwww', row, 'wwwwwwwwwwww'], { w: 'sea', b: 'bridge' }))(24);
    const [long, short, same] = ['bbbbbbbbbbbb', 'bbbbbbbbwwww', 'bbbbbbbbbbbb'].map(row => partOf(map(row), { west: 0, north: 0, east: 5, south: 2 }));
    expect([...long.ground]).toEqual([...short.ground]);
    expect([pictureKey(long) === pictureKey(short), pictureKey(long) === pictureKey(same)]).toEqual([false, true]);
  });

  it.each<[string, HexMap, HexMap]>([
    ['the same map read anew', MAP, structuredClone(MAP)],
    ['a look that no cell has', MAP, { ...MAP, looks: [...MAP.looks, 'mountain'] }],
    ['a cell never seen to keep clear, and the order of those', { ...MAP, keepClear: [2, 3] }, { ...MAP, keepClear: [3, 11, 2, 3] }],
    ['a look written out', MAP, { ...MAP, ...withLook(FOREST, recipeOf('forest')) }],
    ['a setting that is the usual one', MAP, { ...MAP, ...withLook(FOREST, { kind: 'forest', density: 'normal' }) }],
    ['no cells to keep clear', { ...MAP, keepClear: [] }, { ...MAP, keepClear: undefined, gridLines: false }],
  ])('is the same for the same picture: %s', (_case, before, after) => {
    expect(haveSameKey(before, after)).toBe(true);
  });
});
