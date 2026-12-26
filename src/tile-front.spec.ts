import { describe, expect, it } from 'vitest';
import { hexScene, wholeBox } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { letterMap, seenAs, seenBut, type Seen } from './testing/letter-map.js';
import { differingPieces, wholePicture } from './testing/picture-compare.js';
import { Land } from './tile-land.js';
import { frontPainter, piecesOf } from './tile-paint.js';
import { emptyPixels } from './tile-pixels.js';
import { TILE_SIDE, readTileRecipe, type WrittenRecipe } from './tile-recipe.js';

const recipe = (raw: object): WrittenRecipe => readTileRecipe({ ground: { base: '#ffffff' }, ...raw }).recipe!;
const block = (width: number, height: number) => ({ width, height, shapes: [{ kind: 'pixels', rows: Array<string>(height).fill('o'.repeat(width)), palette: { o: '#804020' } }] });
/** Things that stand each in their own way, in colours far from those of the ground. */
const THINGS = {
  props: { props: [{ ...block(6, 10), amount: 9 }] },
  'one to a cell': { props: [{ ...block(12, 16), amount: 9 }], layout: 'each', land: 'own' },
  'what grows': { props: [{ amount: 9, width: 24, height: 15, grows: true, shapes: [{ kind: 'peak', w: 24, h: 15, color: '#2020c0' }] }] },
  'a wall with towers': { strip: { width: 3, wall: { rises: 8, face: '#804020', tower: block(12, 18) } } },
};
const CLOUDS = { above: { kind: 'puffs', amount: 9, colors: ['#ff0000', '#c00000'] } };
const NAMES = Object.keys(THINGS) as (keyof typeof THINGS)[];
const [NORTH, SOUTH] = [-10_000, 10_000];

const ROWS = ['ggggggggg', 'gggtttggg', 'gggttttgg', 'ggttttggg', 'gggtttggg', 'ggggggggg', 'gttttttgg', 'ggggggggg'];
const landOf = (t: TerrainLook, seen: Seen | null = null) => new Land(hexScene(seenAs(letterMap(ROWS, { g: recipe({}), t }), seen)));
const frontOf = (land: Land, feet: number) => frontPainter(land)(wholeBox(land.scene), feet) ?? emptyPixels(1, 1);
/** The pixels that are hidden at all. */
const hiddenIn = (land: Land, feet: number): number[] => [...frontOf(land, feet).data.entries()].filter(([at, part]) => at % 4 === 3 && part > 0).map(([at]) => at >> 2);

describe('what is in front', () => {
  it.each(NAMES)('is all that stands for feet north of it, and nothing for feet south of it: %s', name => {
    const land = landOf(recipe(THINGS[name]));
    const { width, height, data } = wholePicture(land);
    const colored = Array.from({ length: width * height }, (_, at) => at).filter(at => Math.abs(data[at * 4] - data[at * 4 + 2]) > 50);
    const front = new Set(hiddenIn(land, NORTH));
    expect(colored.length).toBeGreaterThan(200);
    expect(colored.filter(at => !front.has(at))).toEqual([]);
    expect(frontPainter(land)(wholeBox(land.scene), SOUTH)).toBeNull();
  });

  it('is not what has its foot in the same row of pixels', () => {
    const land = landOf(recipe(THINGS['one to a cell']));
    const feet = [...land.scene.terrain.keys()].flatMap(cell => land.propsOf(cell)).map(({ foot }) => Math.round(foot * TILE_SIDE));
    const last = Math.max(...feet);
    expect(feet.length).toBeGreaterThan(5);
    expect(hiddenIn(land, last)).toEqual([]);
    expect(hiddenIn(land, last - 0.5).length).toBeGreaterThan(100);
  });

  it('is always what floats, as strongly as it hides the land', () => {
    const land = landOf(recipe(CLOUDS));
    const { data } = frontOf(land, SOUTH);
    const shares = new Set(data.filter((_, at) => at % 4 === 3));
    expect(shares.size).toBeGreaterThan(2);
    expect(Math.max(...shares)).toBeLessThan(255);
    expect(data).toEqual(frontOf(land, NORTH).data);
  });

  it('is nowhere in the dark of a cell never seen', () => {
    const land = landOf(recipe({ ...THINGS.props, ...CLOUDS }), seenBut(ROWS, [4, 2], [3, 3]));
    const { width } = wholePicture(land);
    const cells = new Set(hiddenIn(land, NORTH).map(at => land.cellAt(at % width, Math.floor(at / width))));
    expect(cells.size).toBeGreaterThan(8);
    expect([2 * 9 + 4, 3 * 9 + 3].filter(cell => cells.has(cell))).toEqual([]);
  });

  it.each(NAMES)('is the same in pieces as at once, clouds over it: %s', name => {
    const land = landOf(recipe({ ...THINGS[name], ...CLOUDS }));
    const whole = wholeBox(land.scene);
    for (const feet of [NORTH, 70]) {
      const paint = frontPainter(land);
      expect(differingPieces(piece => paint(piece, feet) ?? emptyPixels(piece.right - piece.left, piece.bottom - piece.top), piecesOf(whole, () => 48 * 13), paint(whole, feet)!)).toEqual([]);
    }
  });
});
