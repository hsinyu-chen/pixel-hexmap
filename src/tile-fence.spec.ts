import { describe, expect, it } from 'vitest';
import { drawnCentre } from './hex-layout.js';
import type { TerrainLook } from './hex-map.js';
import { Land } from './tile-land.js';
import { tileIn } from './tile-library.js';
import { landPainter, paintMap, piecesOf } from './tile-paint.js';
import { paramsOf } from './tile-params.js';
import { rgbOf, type Pixels } from './tile-pixels.js';
import { TILE_PARAMS, TILE_SIDE, readTileRecipe, type WrittenRecipe } from './tile-recipe.js';
import { hexScene, recipeOf, wholeBox } from './tile-scene.js';
import { TILE_SET_IDS } from './tile-sets.js';
import { letterMap } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, firstDifference, wholePicture } from './testing/picture-compare.js';

const COLORS = { grass: '#ffffff', field: '#c0c000', road: '#808080', own: '#ff0000', post: '#00ff00', rail: '#0000ff', gate: '#ff00ff' } as const;
const recipe = (raw: unknown): WrittenRecipe => {
  const read = readTileRecipe(raw);
  if (!read.recipe || read.problems.length > 0) throw new Error(read.problems.map(({ message }) => message).join());
  return read.recipe;
};
const fence = recipe({ height: 8, ground: { base: COLORS.own }, strip: { width: 3, wall: { rises: 6, face: COLORS.post, edge: COLORS.rail, fence: { posts: 6, rails: 2 } } } });
const gate = (width: number) => recipe({ height: 8, ground: { base: COLORS.own }, gate: { across: { width, height: 8, shapes: [{ kind: 'pixels', rows: Array<string>(8).fill(`o${'.'.repeat(width - 2)}o`), palette: { o: COLORS.gate } }] } } });
const TILES: Record<string, TerrainLook> = {
  g: recipe({ ground: { base: COLORS.grass } }),
  p: recipe({ ground: { base: COLORS.field } }),
  r: recipe({ ground: { base: COLORS.road }, strip: { width: 6 }, edge: 'straight' }),
  f: fence,
  n: gate(16),
  b: gate(24),
  c: 'city',
};
const landWith = (tiles: Record<string, TerrainLook>, ...rows: readonly string[]) => new Land(hexScene(letterMap(rows, { ...TILES, ...tiles })));
const landOf = (...rows: readonly string[]) => landWith({}, ...rows);
const pixelsOf = ({ data, width, height }: Pixels, color: string) => {
  const [r, g, b] = rgbOf(color);
  return Array.from({ length: width * height }, (_, at) => at).filter(at => data[at * 4] === r && data[at * 4 + 1] === g && data[at * 4 + 2] === b).map(at => [at % width, Math.floor(at / width)] as const);
};

describe('a fence', () => {
  it('leaves the land beside it to be seen up to its line, and has no ground of its own', () => {
    const land = landOf('ggggggg', 'gfffffg', 'ppppppp', 'ppppppp');
    expect(pixelsOf(wholePicture(land), COLORS.own)).toEqual([]);
    const { x, y } = drawnCentre(3, 1);
    const at = (down: number) => land.terrainAt(Math.floor(x * TILE_SIDE), Math.floor((y + down) * TILE_SIDE));
    expect([at(-0.2), at(0.2)]).toEqual([0, 1]);
  });

  it('is a row of posts with rails between them, evenly apart and with one at either end', () => {
    const picture = wholePicture(landOf('ggggggg', 'gfffffg', 'ggggggg'));
    const posts = [...new Set(pixelsOf(picture, COLORS.post).map(([x]) => x))].sort((a, b) => a - b);
    const rails = pixelsOf(picture, COLORS.rail);
    const inner = posts.filter(x => x % 6 === 0);
    expect(inner.slice(1).map((x, i) => x - inner[i])).toEqual(Array(inner.length - 1).fill(6));
    expect(rails.map(([x]) => x).every(x => x > posts[0] && x < posts[posts.length - 1])).toBe(true);
    expect(new Set(rails.map(([, y]) => y)).size).toBe(2);
    for (const x of posts) expect(pixelsOf(picture, COLORS.post).filter(([at]) => at === x).length, `the post at ${x}`).toBe(6);
  });

  it('is a post where it is one cell', () => {
    const picture = wholePicture(landOf('ggg', 'gfg', 'ggg'));
    expect(pixelsOf(picture, COLORS.rail)).toEqual([]);
    expect(new Set(pixelsOf(picture, COLORS.post).map(([x]) => x)).size).toBe(2);
  });

  it('runs around what many cells of it enclose, where the land around it shows', () => {
    const land = landOf('gggggggg', 'ggffffgg', 'ggfffffg', 'ggffffgg', 'gggggggg');
    const picture = wholePicture(land);
    expect(pixelsOf(picture, COLORS.own)).toEqual([]);
    const { x, y } = drawnCentre(4, 2);
    const around = [...pixelsOf(picture, COLORS.post), ...pixelsOf(picture, COLORS.rail)];
    expect(around.filter(([px, py]) => Math.hypot(px / TILE_SIDE - x, py / TILE_SIDE - y) < 0.6)).toEqual([]);
    expect(land.terrainAt(Math.floor(x * TILE_SIDE), Math.floor(y * TILE_SIDE))).toBe(0);
  });

  it('has its own ground where there is no other land', () => {
    expect(pixelsOf(wholePicture(landOf('fff', 'fff', 'fff')), COLORS.own).length).toBeGreaterThan(0);
  });

  it.each<[string, TerrainLook]>([['water', 'lake'], ['land with straight edges', { kind: 'farmland', edge: 'straight' }], ['a road beside it', 'road']])('lies on what is around it far from any other land too: %s', (_, around) => {
    const land = landWith({ g: around }, 'ggggggg', 'ggfffgg', 'gffffgg', 'ggfffgg', 'ggggggg');
    const own = land.scene.terrain[2 * 7 + 3];
    const shown = Array.from({ length: 7 * 5 }, (_cell, at) => drawnCentre(at % 7, Math.floor(at / 7))).map(({ x, y }) => land.terrainAt(Math.floor(x * TILE_SIDE), Math.floor(y * TILE_SIDE)));
    expect(shown.includes(own)).toBe(around === 'road');
  });

  it('leaves the road of a single cell in the middle of it within that', () => {
    const land = landOf('ggggggg', 'gfffffg', 'gfffffg', 'gffrffg', 'gfffffg', 'gfffffg', 'ggggggg');
    expect(pixelsOf(wholePicture(land), COLORS.road).length).toBeLessThan(TILE_SIDE ** 2 * 0.75);
  });

  it('is painted anew where only the look of the land under it is another', () => {
    const rows = ['gffff', 'gffff', 'gffff', 'gffff'];
    const [before, after] = [{}, { g: recipe({ ground: { base: '#101010' } }) }].map(tiles => landWith(tiles, ...rows));
    expect(differencesOutside(changedBetween(before, after)!, wholePicture(before), wholePicture(after)).outside).toEqual([]);
  });

  const WOODEN: Record<string, TerrainLook> = { w: { kind: 'wall', material: 'wood' }, n: { kind: 'gate', material: 'wood' } };

  it('has the same houses far from the city whose ground goes on under it, whichever part is painted first', () => {
    const rows = ['nww', 'www', 'www', 'www', 'wwc'];
    const land = landWith(WOODEN, ...rows);
    const pieces = [...piecesOf(wholeBox(land.scene), () => 300)].reverse();
    expect(differingPieces(landPainter(land), pieces, wholePicture(landWith(WOODEN, ...rows)))).toEqual([]);
  });

  it('has the houses of a city keep off it', () => {
    const drawn = (land: string) => {
      const picture = wholePicture(landOf(...['.......', '.fffff.', '.......', '.......'].map(row => row.replaceAll('.', land))));
      return pixelsOf(picture, COLORS.post).length + pixelsOf(picture, COLORS.rail).length;
    };
    expect(drawn('c')).toBeGreaterThan(drawn('g') * 0.75);
  });

  it('is drawn the same piece by piece, and after a change of the land around it', () => {
    const rows = ['gggggggg', 'gffffffg', 'gfppfffg', 'gffffffg', 'gggfgggg', 'gggfgggg'];
    const land = landOf(...rows);
    const whole = wholePicture(land);
    expect(differingPieces(landPainter(land), [...piecesOf(wholeBox(land.scene), () => 700)], whole)).toEqual([]);
    for (const [at, to] of [[0, 'p'], [2, 'g'], [3, 'g']] as const) {
      const changed = landOf(...rows.map((row, i) => (i === at ? row.replaceAll(row[3], to) : row)));
      expect(differencesOutside(changedBetween(land, changed)!, whole, wholePicture(changed)).outside, `row ${at} to ${to}`).toEqual([]);
    }
  });

  it('says that a line and teeth do nothing', () => {
    const strip = { width: 3, line: '#101010', wall: { rises: 6, fence: { posts: 6, rails: 2 } } };
    expect(readTileRecipe({ ground: { base: '#101010' }, strip }).problems.map(({ path }) => path)).toEqual([['strip']]);
    expect(readTileRecipe({ ground: { base: '#101010' }, strip: { width: 3, wall: { rises: 6 } } }).recipe?.strip?.wall).not.toHaveProperty('fence');
  });
});

describe('a gate narrower than its cell', () => {
  it('shows the way through under it, which a wide one covers with its ground', () => {
    const ownIn = (letter: string) => pixelsOf(wholePicture(landOf('ggrgg', 'ggrgg', `ff${letter}ff`, 'ggrgg', 'ggrgg')), COLORS.own).length;
    expect(ownIn('n')).toBe(0);
    expect(ownIn('b')).toBeGreaterThan(0);
  });

  it.each([['across the map', ['ggrgg', 'ggrgg', 'wwnww', 'ggrgg', 'ggrgg']], ['down it', ['ggwgg', 'gwggg', 'rrnrr', 'gwggg', 'ggwgg']]] as const)('has a wall %s leave the way through free', (_, rows) => {
    const land = landWith({ w: recipe({ height: 8, ground: { base: COLORS.own }, strip: { width: 3, wall: { rises: 5, face: COLORS.post } } }), n: gate(20) }, ...rows);
    const { x, y } = drawnCentre(2, 2);
    const isInside = ([px, py]: readonly [number, number]) => Math.abs(px / TILE_SIDE - x) < 0.12 && Math.abs(py / TILE_SIDE - y) < 0.12;
    expect(land.wallsOf(12).flatMap(({ pixels, left, top }) => Array.from({ length: pixels.width * pixels.height }, (_, at) => at)
      .filter(at => pixels.data[at * 4 + 3] > 0).map(at => [left + at % pixels.width, top + Math.floor(at / pixels.width)] as const)).filter(isInside)).toEqual([]);
  });

  it('has a wall that runs down the map go on up to it', () => {
    const [x, y] = [drawnCentre(2, 2).x, drawnCentre(2, 2).y];
    const near = pixelsOf(wholePicture(landOf('gggfg', 'ggfgg', 'rrnrr', 'ggfgg', 'gggfg')), COLORS.rail).filter(([px, py]) => Math.hypot(px / TILE_SIDE - x, py / TILE_SIDE - y) < 0.75);
    expect(near.length).toBeGreaterThan(0);
  });
});

describe('the material of a wall', () => {
  const materials = TILE_PARAMS.material.filter(name => name !== 'normal');
  const pictureOf = (wall: TerrainLook, way: TerrainLook) => paintMap(hexScene(letterMap(['ggggrg', 'gwwwjw', 'gwggrg', 'ggwwrg'], { g: 'grass', w: wall, j: way, r: 'road' })));

  it.each(materials)('%s is told by its recipe, which written out draws the same', material => {
    const [wall, way] = (['wall', 'gate'] as const).map(kind => recipeOf({ kind, material }));
    expect([paramsOf(wall).material, paramsOf(way).material]).toEqual([material, material]);
    const [again, wayAgain] = [wall, way].map(built => recipe(JSON.parse(JSON.stringify(built))));
    expect(firstDifference(pictureOf({ kind: 'wall', material }, { kind: 'gate', material }), pictureOf(again, wayAgain))).toBeNull();
  });

  it.each(materials)('%s takes the place of what a wall of its own has, and is the same in every style', material => {
    expect(recipeOf({ ...fence, material }).strip).toEqual(recipeOf({ kind: 'wall', material }).strip);
    expect(new Set(TILE_SET_IDS.map(set => JSON.stringify(recipeOf({ kind: 'wall', material }, { set }).strip))).size).toBe(1);
  });

  it('leaves every wall and gate as it is where it is `normal`, and does nothing to what is neither', () => {
    for (const set of TILE_SET_IDS) for (const kind of ['wall', 'gate'] as const) expect(recipeOf({ kind, material: 'normal' }, { set })).toBe(tileIn({ set }, kind));
    expect(recipeOf({ kind: 'grass', material: 'wood' })).toEqual(tileIn({}, 'grass'));
  });
});
