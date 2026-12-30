import { describe, expect, it } from 'vitest';
import { centerAt, centerIn } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { Look, TerrainLook } from './looks.js';
import { Land } from './tile-land.js';
import { landPainter, piecesOf } from './tile-paint.js';
import { CELL_SIDE, TILE_PARAMS, readTileRecipe, type TileParamValues } from './tile-recipe.js';
import { TERRAIN_PALETTE, hexScene, recipeOf, scenesOf, wholeBox } from './hex-scene.js';
import { TERRAIN_KINDS } from './styles.js';
import { hash } from './tile-noise.js';
import { isRecord } from './tile-values.js';
import { letterMap, numberOf, seenAs, type At, type Seen } from './testing/letter-map.js';
import { MOUNTAIN_LOOKS, wildMountains } from './testing/mountain-ways.js';
import { changedBetween, differencesOutside, differingPieces, firstDifference, wholePicture } from './testing/picture-compare.js';

/** A palace as wide as a cell, so few of them that most cells have none by their even spread. */
const PALACE = readTileRecipe({ ground: { base: '#806040' }, land: 'around', props: [{ amount: 1, shapes: [{ kind: 'rect', w: 24, h: 22, color: '#c04040' }] }] }).recipe!;
const TILES: Readonly<Record<string, Look>> = { g: { kind: 'grass' }, w: { kind: 'sea' }, p: PALACE };
const COLS = 12;

const landOf = (rows: readonly string[], places: readonly At[] = [], sight: Seen | null = null) => new Land(hexScene(seenAs(letterMap(rows, TILES, places), sight)));
/** Grass with a palace in every third cell of every other row. */
const apart = Array.from({ length: COLS }, (_, r) => Array.from({ length: COLS }, (_, c) => (r % 2 === 1 && c % 3 === 1 ? 'p' : 'g')).join(''));
const cellsOf = (rows: readonly string[], letters = 'p'): At[] => rows.flatMap((row, r) => [...row].flatMap((letter, c): At[] => (letters.includes(letter) ? [[c, r]] : [])));
const standingAt = (land: Land, at: At) => land.propsOf(numberOf(land.scene.cols, at));

describe('what stands on a piece of land', () => {
  it('is at least one thing where it is a single cell', () => {
    const land = landOf(apart);
    expect(cellsOf(apart).map(cell => standingAt(land, cell).length)).toEqual(cellsOf(apart).map(() => 1));
  });

  it('is above a marker there', () => {
    const cells = cellsOf(apart);
    const land = landOf(apart, cells);
    for (const cell of cells) {
      const [{ x, foot }, ...others] = standingAt(land, cell);
      expect(others).toEqual([]);
      expect(x).toBe(centerAt(...cell).x);
      expect(foot).toBeLessThan(centerAt(...cell).y - 0.1);
      expect(foot).toBeGreaterThan(centerAt(...cell).y - 0.25);
    }
  });

  it('is under the marker where it has no land to stand on above it', () => {
    const land = landOf(['wwwww', 'ggpgg', 'ggggg'], [[2, 1]]);
    expect(standingAt(land, [2, 1]).map(({ x, foot }) => [x, foot > centerAt(2, 1).y])).toEqual([[centerAt(2, 1).x, true]]);
  });

  it('is one thing in the first cell where a piece would be bare all over, and tells nothing of the cells never seen', () => {
    const rows = ['ggggggg', 'gpppppg', 'ggggggg'];
    const places: At[] = [[1, 1], [2, 1], [3, 1], [4, 1], [5, 1]];
    const land = landOf(rows, places);
    expect(places.map(cell => standingAt(land, cell).length)).toEqual([1, 0, 0, 0, 0]);
    const inSight = new Set([...Array(21).keys()].filter(at => at !== 8));
    const partly = landOf(rows, places, inSight);
    expect(partly.scene.terrain[8]).toBe(UNSEEN);
    expect(places.slice(1).map(cell => standingAt(partly, cell).length)).toEqual([1, 0, 0, 0]);
  });

  it('is repainted where a cell beside it or a marker changes it', () => {
    const places = cellsOf(apart).filter((_, i) => i % 2 === 0);
    const before = landOf(apart, places);
    const picture = wholePicture(before);
    const changes: Land[] = cellsOf(apart).flatMap(([col, row], i) => {
      const side = i % 3 === 0 ? 'w' : 'p';
      const rows = apart.map((line, r) => (r === row ? line.slice(0, col + 1) + side + line.slice(col + 2) : line));
      return [landOf(rows, places), landOf(apart, places.some(([c, r]) => c === col && r === row) ? places.filter(([c, r]) => c !== col || r !== row) : [...places, [col, row]])];
    });
    for (const next of changes) expect(differencesOutside(changedBetween(before, next)!, picture, wholePicture(next)).outside).toEqual([]);
  });
});

describe('terrains whose ground is the same', () => {
  const [sparse, normal, dense] = TILE_PARAMS.density;
  const mapOf = (rows: readonly string[], tiles: Readonly<Record<string, Look>>, places: readonly At[] = []) => new Land(hexScene(letterMap(rows, tiles, places)));
  /** `rows` with every cell of `letters` of the first of them. */
  const asOne = (rows: readonly string[], letters: string) => rows.map(row => [...row].map(letter => (letters.includes(letter) ? letters[0] : letter)).join(''));
  /** For each of `looks` the one that stands for it, on a map of them all. */
  const landsOf = (looks: readonly TerrainLook[]) => [...hexScene({ cols: looks.length, rows: 1, cells: looks.map((_, i) => i), looks }).land];

  it('are one piece of land without a line in it, as thick with things as each says', () => {
    const rows = ['ggggggggggggg', 'gaaaabbbbcccc', 'gaaabbbbccccg', 'gaaaabbbbcccc', 'gaaabbbbccccg', 'ggggggggggggg'];
    const forest = (density: TileParamValues['density']) => ({ kind: 'forest', density }) as const;
    const land = mapOf(rows, { ...TILES, a: forest(sparse), b: forest(normal), c: forest(dense) });
    const bare = ({ scene }: Land) => wholePicture(new Land({ ...scene, looks: scene.looks.map(look => ({ ...look, props: [] })) }));
    expect(firstDifference(bare(land), bare(mapOf(asOne(rows, 'abc'), { ...TILES, a: forest(normal) })))).toBeNull();
    const [few, some, many] = ['a', 'b', 'c'].map(letter => [...rows.join('')].flatMap((at, cell) => (at === letter ? land.propsOf(cell) : [])).length);
    expect(some).toBeGreaterThan(few);
    expect(many).toBeGreaterThan(some);
  });

  it('are one range of mountains, high and dark where they meet, a town on it no part of it', () => {
    const rows = ['ggggggggggggg', 'gmmmmmmnnnnng', 'gmmmmmnnnnnng', 'gmmtmmmnnnnng', 'gmmmmmnnnnnng', 'gmmmmmmnnnnng', 'ggggggggggggg'];
    const mountain = (density: TileParamValues['density']) => ({ kind: 'mountain', density }) as const;
    const others = { ...TILES, t: { kind: 'town' } } as const;
    const [range, one] = [mapOf(rows, { ...others, m: mountain(sparse), n: mountain(dense) }), mapOf(asOne(rows, 'mn'), { ...others, m: mountain(normal) })];
    const depths = (land: Land) => rows.flatMap((row, r) => [...row].map((_, c) => {
      const [cell, { x, y }, { side, ground }] = [numberOf(row.length, [c, r]), centerAt(c, r), land.scene];
      return [land.relief!.depthOf(cell), land.depthAt(cell, ground[cell], Math.floor(x * side), Math.floor(y * side))];
    }));
    expect(depths(range)).toEqual(depths(one));
    expect(range.relief!.depthOf(numberOf(13, [6, 3]))).toBeGreaterThan(2);
    expect([[3, 3], [2, 3], [4, 3]].map(([c, r]) => range.relief!.depthOf(numberOf(13, [c, r])))).toEqual([0, expect.closeTo(0.5), expect.closeTo(0.5)]);
    expect(depths(range)[numberOf(13, [3, 3])][1]).toBeCloseTo(0.5, 1);
  });

  it.each([
    ['a road', { kind: 'road' }, ['ggggggggg', 'gxxyyxxyy', 'ggggxgggg', 'gggxygggg', 'ggygggxyg', 'gyggggyxg'], ''],
    ['a wall, thick and thin', { kind: 'wall' }, ['ggggggggg', 'gxxyyxxgg', 'ggggggygg', 'gxyxyggxg', 'gyxyxggyg', 'gxyyxgxgg', 'gyxxyyggg'], ''],
    ['a field with straight edges', { kind: 'farmland', edge: 'straight' }, ['ggggggggg', 'gxxyygggg', 'gxyxyggxg', 'ggyxxgggy', 'ggggggggg'], ''],
    ['mountains, their edge of the one and their middle of the other', { kind: 'mountain' }, ['ggggggggggg', 'gxxxxxxxxxg', 'gxxyyyyyxxg', 'gxyyyyyyyxg', 'gxyyyyyyyxg', 'gxyyyyyyyxg', 'gxxyyyyyxxg', 'gxxxxxxxxxg', 'ggggggggggg'], ''],
    ['mountains of two cells, a marker in each', { kind: 'mountain' }, Array.from({ length: 16 }, (_, r) => (r % 2 ? 'gxy' : 'ggg').repeat(7)), 'xy'],
  ] as const)('go on into a copy pixel for pixel as into themselves: %s', (_case, look, rows, marked) => {
    const tiles = { ...TILES, x: look, y: { ...look, density: normal } };
    const places = cellsOf(rows, marked);
    expect(firstDifference(wholePicture(mapOf(rows, tiles, places)), wholePicture(mapOf(asOne(rows, 'xy'), tiles, places)))).toBeNull();
  });

  it('count together for what stands on the land around it', () => {
    const tiles = { d: { kind: 'desert' }, a: { kind: 'forest', density: sparse }, b: { kind: 'forest', density: dense }, t: { kind: 'town' } } as const;
    expect(mapOf(['ddd', 'atb', 'dab'], tiles).scene.ground[4]).toBe(1);
    expect(mapOf(['ddd', 'dtb', 'dab'], tiles).scene.ground[4]).toBe(0);
  });

  it('are two lands when things grow on one of them alone, whichever is first in `looks`', () => {
    const rows = ['ggggggggggggg', 'gmmmmmggbbbbg', 'gmmmmmggbbbbg', 'gmmmmmggbbbbg', 'gmmmmmggbbbbg', 'ggggggggggggg'];
    const [m, b] = [recipeOf('mountain'), { ...recipeOf('mountain'), props: [] }];
    expect(firstDifference(wholePicture(mapOf(rows, { ...TILES, m, b })), wholePicture(mapOf(rows, { ...TILES, b, m })))).toBeNull();
  });

  it.each([['drawn', 'none'], ['none', 'drawn']] as const)('are two lands along a road whose markings begin or end, each with its own: %s, then %s', (west, east) => {
    const road = (markings: TileParamValues['markings']) => ({ ...recipeOf('road'), strip: { width: 3, line: '#ff00ff' }, edge: 'straight', markings }) as const;
    const { width, height, data } = wholePicture(mapOf(['gggggggg', 'xxxxyyyy', 'gggggggg'], { ...TILES, x: road(west), y: road(east) }));
    const lined = Array.from({ length: width * height }, (_, at) => at).filter(at => data[at * 4] === 255 && data[at * 4 + 1] === 0 && data[at * 4 + 2] === 255).map(at => at % width);
    const middle = centerAt(4, 1).x * 24 - 12;
    expect([lined.some(x => x < middle), lined.some(x => x > middle)]).toEqual([west === 'drawn', east === 'drawn']);
  });

  it('are those that differ in nothing but their density, size and layout and what stands there, with fields in any order', () => {
    const forest = recipeOf('forest');
    expect(landsOf([{ kind: 'forest' }, { kind: 'forest', density: sparse, size: 'large', layout: 'rows' }, { ...forest, props: [] }])).toEqual([0, 0, 0]);
    const others: readonly Look[] = [
      { kind: 'forest' }, { kind: 'forest', tone: 'dark' }, { kind: 'forest', edge: 'straight' }, { ...forest, height: 9 }, { ...forest, liquid: true },
      { ...forest, strip: { width: 5 } }, { ...forest, strip: { width: 6 } }, { ...forest, ground: { ...forest.ground, layers: [] } },
    ];
    expect(landsOf(others)).toEqual(others.map((_, i) => i));

    const backwards = (value: unknown): unknown => (Array.isArray(value) ? value.map(backwards) : isRecord(value) ? Object.fromEntries(Object.entries(value).reverse().map(([key, field]) => [key, backwards(field)])) : value);
    for (const kind of TERRAIN_KINDS.filter(id => id !== 'gate')) {
      expect(landsOf([{ kind }, readTileRecipe(recipeOf(kind)).recipe, backwards(recipeOf(kind)) as Look]), kind).toEqual([0, 0, 0]);
    }
  });

  it('are none of the colours of the palette, however many, and no gates', () => {
    const plain = Array.from({ length: TERRAIN_PALETTE.length + 1 }, () => undefined);
    expect(landsOf([...plain, null, { kind: 'plain' }])).toEqual(Array.from({ length: plain.length + 2 }, (_, i) => i));
    expect(landsOf([{ kind: 'gate' }, { kind: 'gate' }])).toEqual([0, 1]);
  });

  it('tell nothing of a cell never seen', () => {
    const { land, ground } = mapOf(['g-g'], TILES).scene;
    expect([land[1], ground[1]]).toEqual([UNSEEN, UNSEEN]);
  });
});

describe('cellsOf', () => {
  it('gives for a part of a picture what cellAt gives for each of its pixels, past the edges of the map too', () => {
    const land = landOf(apart.slice(0, 5));
    const [left, top, right, bottom] = [5, 3, land.scene.side * COLS + 40, land.scene.side * 5 + 40];
    const each = Array.from({ length: (right - left) * (bottom - top) }, (_, at) => land.cellAt(left + at % (right - left), top + Math.floor(at / (right - left))));
    expect(each).toContain(-1);
    expect([...land.cellsOf({ left, top, right, bottom })]).toEqual(each);
  });
});

describe('land with ways and waters that climb', () => {
  /** Every seventh pixel of the picture. */
  const pixelsOf = ({ picture: { right, bottom } }: Land) => Array.from({ length: Math.floor(right * bottom / 7) }, (_, i) => [i * 7 % right, Math.floor(i * 7 / right)] as const);

  it('has the ground of the mountains there, and keeps the map as it is', () => {
    const map = letterMap(['mmmmmmm', 'mmmmmmm', 'rrrrrrr', 'mmmmmmm', 'mmmmmmm'], MOUNTAIN_LOOKS);
    const land = new Land(scenesOf(map)(24));
    const middle = numberOf(7, [3, 2]);
    expect([land.scene.terrain[middle], land.risen.terrain[middle]]).toEqual([map.cells[middle], 0]);
    const shown = new Set(pixelsOf(land).map(([x, y]) => land.terrainAt(x, y)));
    expect([...shown].filter(terrain => terrain !== UNSEEN)).toEqual([0]);
    const onIt = pixelsOf(land).filter(([x, y]) => land.isOnClimb(x, y));
    expect(onIt.length).toBeGreaterThan(50);
    expect(onIt.every(([, y]) => y > 24 && y < 4 * 24)).toBe(true);
  });

  it('has none of what is spread evenly standing on them', () => {
    let some = 0;
    for (const seed of [41, 42]) {
      const map = wildMountains(seed, 30, 26);
      const cells = Array.from(map.cells, (of, cell) => (of < 2 && hash(cell, 6, seed) < 0.35 ? map.looks.length : of));
      const land = new Land(scenesOf({ ...map, looks: [...map.looks, 'forest'], cells })(24));
      const trees = cells.flatMap((of, cell) => (of === map.looks.length ? land.propsOf(cell) : []));
      expect(trees.filter(({ x, foot }) => land.climbs!.covers({ x, y: foot }) || land.climbs!.isByWay({ x, y: foot }))).toEqual([]);
      some += trees.length;
    }
    expect(some).toBeGreaterThan(500);
  });

  it('has a single tree in a forest beside a way that takes the room of all others, in the middle of its cell', () => {
    const [cols, rows] = [30, 26];
    const alone: number[] = [];
    for (const seed of [1, 2, 3]) {
      const cells = Array.from({ length: cols * rows }, (_, cell) => (Math.floor(cell / cols) % 5 === 3 ? 1 : hash(cell, 7, seed) < 0.4 ? 2 : 0));
      const [climbing, level] = (['natural', 'level'] as const).map(climb => new Land(scenesOf({ cols, rows, cells, looks: ['mountain', { kind: 'road', climb }, { kind: 'forest', density: 'sparse' }] })(24)));
      cells.forEach((of, cell) => {
        const trees = of === 2 ? climbing.propsOf(cell) : [];
        const before = level.propsOf(cell);
        if (trees.some(({ x, foot }) => !before.some(other => other.x === x && other.foot === foot))) alone.push(trees.length, trees[0].x - centerIn(climbing.scene, cell).x);
      });
    }
    expect([alone.length > 20, new Set(alone)]).toEqual([true, new Set([1, 0])]);
  });

  it('has the houses beside a way clear of the rock over it, and leaves no town without one for that', () => {
    const houses: number[] = [];
    for (const seed of [2, 4, 6]) {
      const cells = Array.from({ length: 30 * 26 }, (_, cell) => (Math.floor(cell / 30) % 6 === 3 ? 1 : hash(cell % 30, Math.floor(cell / 30), seed) < 0.2 ? 2 : 0));
      const land = new Land(scenesOf({ cols: 30, rows: 26, cells, looks: ['mountain', { kind: 'road', climb: 'natural' }, 'town'] })(24));
      const inTowns = cells.flatMap((of, cell) => (of === 2 ? [land.propsOf(cell)] : []));
      expect(inTowns.flat().filter(({ x, foot }) => land.climbs!.isByWay({ x, y: foot }))).toEqual([]);
      cells.forEach((of, cell) => {
        if (of === 2 && land.around(cell).beside.every(at => cells[at] !== 2)) houses.push(land.propsOf(cell).length);
      });
    }
    expect([houses.length > 40, Math.min(...houses)]).toEqual([true, 1]);
  });

  it('is painted the same in pieces as at once, also with mountains of a recipe that have more on them than what rises', () => {
    const marks = [{ kind: 'rect', x: 0, y: 8, w: 3, h: 8, color: '#ff0000' }, { kind: 'rect', x: 37, y: 8, w: 3, h: 8, color: '#00ff00' }];
    const { recipe } = readTileRecipe({ height: 6, ground: { base: '#777777' }, props: [{ width: 40, height: 16, grows: true, amount: 4, shapes: [{ kind: 'peak', x: 0, y: 0, w: 40, h: 16, color: '#888888' }, ...marks] }] });
    const land = new Land(scenesOf(letterMap(['mmmmmmmmmmmm', 'mmmmmmmmmmmm', 'mmmmmwmmmmmm', 'rrrrrrrrrrrr', 'mmmmmwmmmmmm', 'mmmmmmwmmmmm', 'mmmmmmwmmmmm', 'mmmmmmmmmmmm'], { ...MOUNTAIN_LOOKS, m: recipe! }))(CELL_SIDE));
    expect(land.climbs).not.toBeNull();
    expect(differingPieces(landPainter(land), piecesOf(wholeBox(land.scene), () => 16 * 16), wholePicture(land))).toEqual([]);
  });

  it('has no house over a way north of it, on the earth along that, or hidden by the rock over one south of it', () => {
    const rows = ['m'.repeat(17), 'm'.repeat(17), 'r'.repeat(17), 'mcmcmcmmcmcmcmmcm', 'c'.repeat(17), 'c'.repeat(17), 'g'.repeat(17)];
    const land = new Land(scenesOf({ ...letterMap(rows, { ...MOUNTAIN_LOOKS, c: 'city' }), style: 'cyberpunk' })(CELL_SIDE));
    const houses = Array.from(land.scene.terrain, (_, cell) => land.city!.housesOf(cell)).flat().map(house => land.city!.pieceOf(house));
    const over = houses.flatMap(({ pixels: { data, width, height }, left, top, foot }) => Array.from({ length: width * height }, (_, i) => [left + i % width, top + Math.floor(i / width), data[i * 4 + 3]])
      // A shadow is no part of it.
      .filter(([x, y, alpha]) => alpha >= 200 && y < foot * CELL_SIDE && land.isByClimb(x, y)));
    expect([houses.length > 100, over]).toEqual([true, []]);
  });

  it('lays planks where a flat way goes over a river as if none of that climbed', () => {
    const rows = ['mmmwmmm', 'mmmwmmm', 'mmmwmmm', 'sssssss', 'mmmwmmm', 'mmmwmmm', 'mmmwmmm'];
    const [some, none] = [MOUNTAIN_LOOKS, { ...MOUNTAIN_LOOKS, w: { kind: 'river', climb: 'level' } as const }].map(looks => new Land(scenesOf(letterMap(rows, looks))(24)));
    expect([some.climbs === null, none.climbs === null]).toEqual([false, true]);
    const decksOf = (land: Land) => Array.from({ length: 7 }, (_, col) => land.around(3 * 7 + col).solid.map(({ courses }) => courses));
    expect(decksOf(some)).toEqual(decksOf(none));
    const pictures = [some, none].map(wholePicture);
    const box = { left: 3 * 24, right: 4 * 24, top: 78, bottom: 86 };
    const cut = pictures.map(({ data, width }) => Array.from({ length: box.bottom - box.top }, (_, y) => [...data.slice(((box.top + y) * width + box.left) * 4, ((box.top + y) * width + box.right) * 4)]));
    expect(cut[0]).toEqual(cut[1]);
  });
});
