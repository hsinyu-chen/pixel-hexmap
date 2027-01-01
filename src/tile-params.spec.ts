import { beforeAll, describe, expect, it } from 'vitest';
import { FILTERS, type MapFilter } from './map-filter.js';
import { readLook, type Look, type TerrainLook } from './looks.js';
import { Land } from './tile-land.js';
import { recipeIn } from './tile-library.js';
import { lookOf } from './tile-look.js';
import { applyFilters, type FilterGuides } from './tile-filter.js';
import { landPainter, paintSample, piecesOf } from './tile-paint.js';
import { bridgeBuildOf, paramsOf, usefulParams } from './tile-params.js';
import { rgbOf, type Pixels } from './tile-pixels.js';
import { TILE_PARAMS, CELL_SIDE, readTileRecipe, type TileParams, type TileRecipe } from './tile-recipe.js';
import { hexScene, recipeOf, terrainsOf, wholeBox, type HexScene, type PixelBox } from './hex-scene.js';
import { MAP_SCALES, STYLE_IDS, TERRAIN_KINDS } from './styles.js';
import { drawScaled } from './tile-sprite.js';
import { BUILT_IN_LOOKS } from './testing/built-in-looks.js';
import { letterMap, seenAs, type At, type Seen } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, firstDifference, paintedOnce, wholePicture } from './testing/picture-compare.js';

const NO_GUIDES: FilterGuides = { lights: null, shining: null, unseen: null };
const readable = (raw: object): TileRecipe => recipeOf(readTileRecipe(raw).recipe!);
/** A square as large as a prop can be. */
const BLOCK = readable({ ground: { base: '#806040' }, props: [{ amount: 7, shapes: [{ kind: 'rect', w: 24, h: 24, color: '#ff0000' }] }] });
/** Darker than any ground of the library. */
const DARKEST = readable({ height: 1, ground: { base: '#1c1828', layers: [{ pattern: 'blotches', color: '#262038', size: 6, amount: 3 }, { pattern: 'dots', color: '#8d86b8', size: 5, amount: 1 }] } });

function sceneOf(rows: readonly string[], looks: Readonly<Record<string, TerrainLook>>, side = CELL_SIDE, sight: Seen | null = null): HexScene {
  const made = Object.values(looks).map((look, i) => lookOf(recipeOf(look, {}, i), side));
  return { ...hexScene(seenAs(letterMap(rows, looks), sight)), side, looks: made };
}

function painted(scene: HexScene, box: PixelBox = wholeBox(scene)): Pixels {
  return landPainter(new Land(scene))(box);
}

const square = (size: number) => Array.from({ length: size }, () => 'a'.repeat(size));

/** How many props stand on 14 × 14 cells of `look`, the large ones of those that grow alone. */
function standing(look: TerrainLook): number {
  const land = new Land(sceneOf(square(14), { a: look }));
  return Array.from({ length: 14 * 14 }, (_, cell) => land.propsOf(cell).length + (land.relief?.standingOn(cell).filter(({ prop, height }) => height > prop.tallest / 4).length ?? 0)).reduce((sum, count) => sum + count, 0);
}

/** How light a picture is on average, from 0 to 255. */
function lightness({ data }: Pixels): number {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] === 0) continue;
    sum += data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11;
    count++;
  }
  return sum / count;
}

/** The mean of each part of the colours of a picture. */
function meanColor({ data }: Pixels): number[] {
  return [0, 1, 2].map(k => data.reduce((sum, value, i) => (i % 4 === k ? sum + value : sum), 0) / (data.length / 4));
}

it('takes a parameter that is undefined as one that is left out', () => {
  const recipe = recipeIn({ style: 'medieval' }, 'road');
  expect(paramsOf({ ...recipe, ...Object.fromEntries(Object.keys(TILE_PARAMS).map(key => [key, undefined])) })).toEqual(paramsOf({ strip: recipe.strip }));
});

describe('a setting that a look names', () => {
  it.each(MAP_SCALES)('is what it is drawn with in every style on a map of a %s, whatever the style has', scale => {
    for (const style of STYLE_IDS) for (const kind of TERRAIN_KINDS) {
      for (const key of usefulParams(recipeOf(kind, { style, scale }))) for (const value of TILE_PARAMS[key]) {
        expect(paramsOf(recipeOf({ kind, [key]: value } as Look, { style, scale }))[key], `${key} of ${kind} in ${style}`).toBe(value);
      }
    }
  });

  it('is as good as left out where it is null, as plain data can have it', () => {
    expect(recipeOf(JSON.parse('{ "kind": "forest", "density": null }') as Look)).toBe(recipeOf('forest'));
  });

  it('leaves the recipe as it is where the style has the same', () => {
    expect(recipeOf({ kind: 'town', density: 'normal', land: 'around', above: 'none' })).toBe(recipeOf('town'));
    expect(recipeOf({ kind: 'city', density: 'sparse' }, { style: 'western' })).toBe(recipeOf('city', { style: 'western' }));
  });
});

describe('a picture of pixels', () => {
  it.each([0.75, 1, 1.5])('reaches the edge of its canvas wherever it begins there, %s times as large', scale => {
    for (let start = 0; start < 12; start++) {
      const across = 20 - start;
      const { pixels: { data, width }, rim } = drawScaled({ width: 20, height: 20, shapes: [{ kind: 'pixels', x: start, y: start, palette: { r: '#ff0000' }, rows: Array<string>(across).fill('r'.repeat(across)) }] }, [0, 0, 0], rgbOf, scale);
      const last = Math.round(20 * scale) - 1 + rim;
      expect([...data.subarray((last * width + last) * 4, (last * width + last) * 4 + 4)], `from ${start}`).toEqual([255, 0, 0, 255]);
    }
  });
});

describe('a picture one pixel wide or high', () => {
  it.each([0.75, 1, 1.5])('is there wherever it begins, %s times as large', scale => {
    for (let start = 0; start < 20; start++) for (const rows of [['r'], ['rrr'], ['r', 'r', 'r']]) {
      const { pixels: { data } } = drawScaled({ width: 20, height: 20, shapes: [{ kind: 'pixels', x: Math.min(start, 20 - rows[0].length), y: Math.min(start, 20 - rows.length), palette: { r: '#ff0000' }, rows }] }, [0, 0, 0], rgbOf, scale);
      expect(data.some((part, at) => at % 4 === 0 && part === 255), `${rows.join()} from ${start}`).toBe(true);
    }
  });

  it.each([0.75, 1, 1.5])('is not there where it lies off its canvas, %s times as large', scale => {
    for (const [x, y] of [[-5, 3], [3, -5], [24, 3], [3, 24], [-3, -3]]) {
      const { pixels: { data } } = drawScaled({ width: 20, height: 20, shapes: [{ kind: 'pixels', x, y, palette: { r: '#ff0000' }, rows: ['rrr'] }] }, [0, 0, 0], rgbOf, scale);
      expect(data.some(part => part > 0), `from ${x}, ${y}`).toBe(false);
    }
  });
});

describe('the density of a terrain', () => {
  it.each(['forest', 'town', 'mountain'] as const)('puts more props on a dense %s than on a normal one, and fewer on a sparse one, the full one too', kind => {
    const [sparse, normal, dense] = TILE_PARAMS.density.map(density => standing({ kind, density }));
    expect(dense).toBeGreaterThan(normal * 1.3);
    expect(sparse).toBeLessThan(normal * 0.75);
  });

  it('counts for a recipe of its own, whose amounts are at their most', () => {
    const full = { ...BLOCK, props: BLOCK.props.map(prop => ({ ...prop, amount: 9 })) };
    expect(standing({ ...full, density: 'dense' })).toBeGreaterThan(standing(full) * 1.5);
  });
});

describe('the size of a bridge', () => {
  const [small, normal, large] = (['rope', 'beams', 'arches'] as const).map(form => ({ form, color: '#808080' }));
  const formsOf = (bridge: TileRecipe['bridge']) => TILE_PARAMS.size.map(size => bridgeBuildOf({ ...recipeIn({}, 'grass'), props: [], bridge, size })?.form);

  it('is how it is built', () => {
    expect(formsOf({ small, normal, large })).toEqual(['rope', 'beams', 'arches']);
  });

  it('is built as the nearest one that it has, as the large one where that is as near as the small one', () => {
    expect(formsOf({ normal })).toEqual(['beams', 'beams', 'beams']);
    expect(formsOf({ small, normal })).toEqual(['rope', 'beams', 'beams']);
    expect(formsOf({ normal, large })).toEqual(['beams', 'beams', 'arches']);
    expect(formsOf({ small, large })).toEqual(['rope', 'arches', 'arches']);
    expect(formsOf({ large })).toEqual(['arches', 'arches', 'arches']);
  });

  it('is there in every style, and has a use where edges and what spills have none', () => {
    for (const style of STYLE_IDS) {
      const { bridge } = recipeIn({ style }, 'bridge');
      expect(Object.keys(bridge!), style).toEqual(TILE_PARAMS.size);
      expect(readTileRecipe(recipeIn({ style }, 'bridge')).problems, style).toEqual([]);
    }
    const useful = usefulParams(recipeIn({}, 'bridge'));
    expect(useful).toContain('size');
    for (const key of ['edge', 'density', 'layout', 'spill'] as const) expect(useful, key).not.toContain(key);
  });

  it('keeps two bridges apart that are of another size or built otherwise', () => {
    const recipe = { ...recipeIn({}, 'bridge'), bridge: { normal } };
    const { lands } = terrainsOf({ looks: [recipe, { ...recipe, size: 'large' }, { ...recipe }, { ...recipe, bridge: { normal: small } }] });
    expect(lands).toEqual([0, 1, 0, 3]);
  });
});

describe('the size of the props of a terrain', () => {
  const propsOf = (recipe: TileRecipe) => lookOf(recipe, CELL_SIDE).props.map(({ width, height }) => [width * CELL_SIDE, height * CELL_SIDE].map(Math.round));

  it('draws pixels and shapes three quarters and one and a half times as large', () => {
    expect(propsOf({ ...recipeIn({}, 'town'), size: 'small' })).toEqual([[7, 7]]);
    expect(propsOf({ ...recipeIn({}, 'town'), size: 'large' })).toEqual([[14, 14]]);
    expect(propsOf({ ...BLOCK, size: 'large' })).toEqual([[36, 36]]);
    const red = (size: TileParams['size']) => {
      const { pixels: { data } } = lookOf({ ...BLOCK, size }, CELL_SIDE).props[0].sprite;
      return data.filter((value, i) => i % 4 === 0 && value > 150).length;
    };
    expect(red('large')).toBe(36 * 36);
    expect(red('small')).toBe(18 * 18);
  });

  it('leaves a prop too small to lose a row as it is, but draws it larger', () => {
    expect(propsOf({ ...recipeIn({}, 'grass'), size: 'small' })).toEqual([[5, 3], [7, 7]]);
    expect(propsOf({ ...recipeIn({}, 'grass'), size: 'large' })[0]).toEqual([8, 5]);
  });

  it('keeps the shape of a prop of several shapes: a row shorter than the others, a line drawn backwards', () => {
    const shapes = [{ kind: 'pixels', x: 4, y: 8, rows: ['oooo', 'o', ''], palette: { o: '#ffffff' } }, { kind: 'line', x: 12, y: 12, w: -8, h: 0, color: '#ffffff' }];
    const { sprite } = lookOf({ ...readable({ ground: { base: '#000000' }, props: [{ shapes }] }), size: 'large' }, CELL_SIDE).props[0];
    const row = (y: number) => Array.from({ length: 36 }, (_, x) => x).filter(x => sprite.pixels.data[((y + sprite.rim) * sprite.pixels.width + x + sprite.rim) * 4] === 255);
    expect([row(12), row(14), row(18)]).toEqual([[6, 7, 8, 9, 10, 11], [6], Array.from({ length: 13 }, (_, i) => 6 + i)]);
  });

  it('makes the tallest mountain higher or lower', () => {
    const highest = (size: TileParams['size']) => {
      const { relief } = new Land(sceneOf(square(14), { a: { kind: 'mountain', size } }));
      return Math.max(...Array.from({ length: 14 * 14 }, (_, cell) => relief!.standingOn(cell).map(({ height }) => height)).flat());
    };
    expect(highest('large')).toBeGreaterThan(80);
    expect(highest('small')).toBeLessThan(50);
  });

  it('shows in the sample of the legend, a prop larger than the sample included', () => {
    const red = (size: TileParams['size']) => paintSample({ ...BLOCK, props: [{ ...BLOCK.props[0], amount: 2 }], size }).data.filter((value, i) => i % 4 === 0 && value > 150).length;
    expect(red('large')).toBeGreaterThan(CELL_SIDE * CELL_SIDE * 0.9);
    expect(red('small')).toBe(18 * 18);
  });
});

describe('the tone of a terrain', () => {
  const inTone = (recipe: TileRecipe, tone: TileParams['tone']) => paintSample({ ...recipe, tone });

  /** Liquids so red that a warm tone cannot make them redder, what is as blue as a cold one already, what a dark tone changes little, being nearly black, and what is white already. */
  const ENDS = { dark: ['infernal wall', 'cyberpunk wall', 'cyberpunk city'], warm: ['infernal sea', 'infernal river', 'infernal lake'], cold: ['cyberpunk void'], pale: ['modern village fence'] };

  it.each(BUILT_IN_LOOKS)('draws %s darker, paler, warmer and colder', (name, recipe) => {
    const plain = paintSample(recipe);
    // Most of the sample of a fence is the ground it stands on.
    expect(lightness(inTone(recipe, 'dark'))).toBeLessThan(lightness(plain) * (recipe.strip?.wall?.fence ? 1 : ENDS.dark.includes(name) ? 0.95 : 0.85));
    if (!ENDS.pale.includes(name)) expect(lightness(inTone(recipe, 'pale'))).toBeGreaterThan(lightness(plain));
    const warmth = (image: Pixels) => meanColor(image)[0] - meanColor(image)[2];
    if (!ENDS.warm.includes(name)) expect(warmth(inTone(recipe, 'warm'))).toBeGreaterThan(warmth(plain));
    // Water is as blue as that already.
    if (!recipe.liquid && !ENDS.cold.includes(name)) expect(warmth(inTone(recipe, 'cold'))).toBeLessThan(warmth(plain));
  });

  it.each([['none', undefined, '#aaaaaa', '#AAAAAA'], ['a pale one', 'pale', '#aaaaab', '#aaaaaa']] as const)('leaves walls apart whose towers differ in rows of pixels that read like colours, with %s', (_case, tone, ...rows) => {
    const [one, other] = rows.map(row => readable({
      ground: { base: '#888888' },
      strip: { width: 3, wall: { rises: 8, tower: { width: 7, height: 6, shapes: [{ kind: 'pixels', rows: Array(6).fill(row), palette: { '#': '#202020', a: '#ff0000', A: '#0000ff', b: '#00ff00' } }] } } },
      ...(tone && { tone }),
    }));
    const landsOf = (...looks: TileRecipe[]) => new Set(hexScene({ cols: 2, rows: 1, looks, cells: [0, 1] }).land).size;
    expect([landsOf(one, other), landsOf(one, { ...one })]).toEqual([2, 1]);
  });

  it('colours the line of a strip', () => {
    const lineIn = (tone: TileParams['tone']) => lookOf({ ...recipeIn({}, 'road'), strip: { width: 6, line: '#c08040' }, markings: 'drawn', tone }, CELL_SIDE).band!.line;
    expect(lineIn('normal')).toEqual([0xc0, 0x80, 0x40]);
    expect(lineIn('cold')).toEqual([0x9b, 0x86, 0x7a]);
  });

  it('is all there is to change of a wall but for its material and what floats over it, and colours its front, its edges, its line and its tower', () => {
    expect(usefulParams(recipeIn({ style: 'colony' }, 'wall'))).toEqual(['tone', 'material', 'above']);
    const wall = { rises: 9, teeth: 3, face: '#c08040', edge: '#c08040', tower: { width: 3, height: 3, shapes: [{ kind: 'pixels', x: 0, y: 0, rows: ['o'], palette: { o: '#c08040' } }] } } as const;
    const { band } = lookOf({ ...recipeIn({ style: 'colony' }, 'wall'), strip: { width: 3, line: '#c08040', wall }, tone: 'cold' }, CELL_SIDE);
    expect([band?.line, band?.wall?.face, band?.wall?.edge, band?.wall?.line]).toEqual([null, [0x9b, 0x86, 0x7a], [0x9b, 0x86, 0x7a], [0x9b, 0x86, 0x7a]]);
    const { pixels, rim } = band!.wall!.tower!.sprite;
    expect([...pixels.data.slice((rim * pixels.width + rim) * 4, (rim * pixels.width + rim) * 4 + 3)]).toEqual([0x9b, 0x86, 0x7a]);
  });

  it('colours the ground, the pixels, the shapes and the top of a mountain, and the outline with them', () => {
    const recipe = readable({
      ground: { base: '#c08040', layers: [{ pattern: 'dots', color: '#c08040' }] },
      props: [{ shapes: [{ kind: 'pixels', rows: ['o'], palette: { o: '#c08040' } }, { kind: 'rect', color: '#c08040' }, { kind: 'peak', color: '#c08040', top: '#c08040' }, { kind: 'mound', color: '#c08040' }] }],
    });
    const cold = readable({ ...recipe, ground: { base: '#9b867a', layers: [{ pattern: 'dots', color: '#9b867a' }] }, props: [{ shapes: [{ kind: 'pixels', rows: ['o'], palette: { o: '#9b867a' } }, { kind: 'rect', color: '#9b867a' }, { kind: 'peak', color: '#9b867a', top: '#9b867a' }, { kind: 'mound', color: '#9b867a' }] }] });
    expect(inTone(recipe, 'cold').data).toEqual(paintSample(cold).data);
    expect(lookOf({ ...recipe, tone: 'cold' }, CELL_SIDE).line).toEqual(lookOf(cold, CELL_SIDE).line);
  });

  it.each([...BUILT_IN_LOOKS, ['a darker look', DARKEST] as const])('keeps %s in the dark tone apart in sight, remembered, remembered from long ago, and never seen', (_name, recipe) => {
    const box = { left: 48, top: 48, right: 96, bottom: 96 };
    const [seen, unseen] = [null, new Set<number>()].map(sight => painted(sceneOf(square(6), { a: { ...recipe, tone: 'dark' } }, CELL_SIDE, sight), box));
    const [once, twice] = [1, 2].map(times => {
      const picture = { ...seen, data: seen.data.slice() };
      applyFilters(picture, NO_GUIDES, Array<MapFilter>(times).fill(FILTERS.remembered), () => null);
      return lightness(picture);
    });
    expect(lightness(seen)).toBeGreaterThan(once * 1.15);
    expect(once).toBeGreaterThan(twice * 1.1);
    expect(lightness(seen)).toBeGreaterThan(lightness(unseen) * 1.5);
  });
});

describe('the width of a strip', () => {
  const widthOf = (recipe: TileRecipe, width?: TileParams['width']) => Math.round(lookOf({ ...recipe, ...(width && { width }) }, CELL_SIDE).band!.half * 20);
  const road = (width: number): TileRecipe => ({ ...recipeIn({}, 'road'), strip: { width } });

  it.each([[2, [2, 2, 3, 5]], [3, [2, 3, 5, 7]], [4, [3, 4, 6, 9]], [6, [4, 6, 9, 9]], [9, [6, 9, 9, 9]]] as const)('is two thirds, all, one and a half or seven thirds of the %i its recipe has, in the range of a strip', (width, widths) => {
    expect(TILE_PARAMS.width.map(word => widthOf(road(width), word))).toEqual(widths);
    expect(widthOf(road(width))).toBe(width);
  });

  it('leaves a wall and what is no strip as they are', () => {
    expect(TILE_PARAMS.width.map(word => widthOf(recipeIn({}, 'wall'), word))).toEqual([3, 3, 3, 3]);
    expect(lookOf({ ...recipeIn({}, 'sea'), width: 'wide' }, CELL_SIDE).band).toBeNull();
  });

  it.each(STYLE_IDS)('is the same for the road and the track of every style, and more for the street of a village that has its own: %s', style => {
    const widths = (scale: 'region' | 'village') => (['road', 'track'] as const).map(kind => widthOf(recipeIn({ style, scale }, kind)));
    expect(widths('region')).toEqual([3, 3]);
    expect(widths('village')).toEqual([recipeIn({ style, scale: 'village' }, 'road') === recipeIn({ style, scale: 'region' }, 'road') ? 3 : 4, 3]);
  });

  it('is repainted wherever it changes', () => {
    const rows = ['ggggggg', 'ggrgggg', 'rrrrrrr', 'gggrggg', 'gggwwww'];
    const landOf = (width: TileParams['width']) => new Land(hexScene(letterMap(rows, { g: { kind: 'grass' }, r: { kind: 'road', width }, w: { kind: 'river' } })));
    const [narrow, wide] = [landOf('narrow'), landOf('wide')];
    const { count, outside } = differencesOutside(changedBetween(narrow, wide)!, wholePicture(narrow), wholePicture(wide));
    expect(outside).toEqual([]);
    expect(count).toBeGreaterThan(500);
  });
});

describe('the markings of a road', () => {
  const asphalt = recipeIn({ style: 'modern' }, 'road');
  const lineOf = (params: Omit<TileParams, 'above'>, side = CELL_SIDE, recipe: TileRecipe = asphalt) => lookOf({ ...recipe, ...params }, side).band!;

  it('show where its edges are straight, and where it says so whatever they are', () => {
    const isLined = (params: Omit<TileParams, 'above'>) => lineOf(params).line !== null;
    expect([isLined({}), isLined({ edge: 'normal' }), isLined({ edge: 'straight' })]).toEqual([false, false, true]);
    expect([isLined({ markings: 'drawn' }), isLined({ edge: 'straight', markings: 'none' })]).toEqual([true, false]);
    expect([paramsOf(asphalt), paramsOf({ ...asphalt, edge: 'straight' }), paramsOf({ ...asphalt, edge: 'straight', markings: 'none' })].map(({ markings }) => markings)).toEqual(['none', 'drawn', 'none']);
  });

  it('are of no use to one without a colour for them, nor to a wall, whose line stays', () => {
    expect(usefulParams(asphalt)).toEqual(['tone', 'edge', 'width', 'markings', 'climb', 'above']);
    expect(usefulParams(recipeIn({}, 'road'))).not.toContain('markings');
    expect(lineOf({ markings: 'drawn' }, CELL_SIDE, recipeIn({}, 'road')).line).toBeNull();
    expect(lineOf({ markings: 'none' }, CELL_SIDE, recipeIn({ style: 'colony' }, 'wall')).wall!.line).not.toBeNull();
  });

  it('part four lanes on a straight one at least seven tenths of a cell wide, where a cell has room for them', () => {
    const hasLanes = (params: TileParams, side?: number) => lineOf(params, side).lanes !== null;
    expect(TILE_PARAMS.width.map(width => hasLanes({ edge: 'straight', width }))).toEqual([false, false, false, true]);
    expect(hasLanes({ markings: 'drawn', width: 'highway' })).toBe(false);
    expect([12, 10].map(side => hasLanes({ edge: 'straight', width: 'highway' }, side))).toEqual([true, false]);
  });
});

describe('how a way or a water runs between mountains', () => {
  const [road, lake] = [recipeIn({}, 'road'), recipeIn({}, 'lake')];
  const climbs = (recipe: TileRecipe, side = CELL_SIDE) => lookOf({ ...recipe, climb: 'natural' }, side).climbs;

  it('is up for the road, the track and the river of every style without a word, and flat for every other kind', () => {
    const goesUp = (name: string) => ['road', 'track', 'river'].includes(name.split(' ').at(-1)!);
    expect(BUILT_IN_LOOKS.filter(([name, recipe]) => lookOf(recipe, CELL_SIDE).climbs !== goesUp(name)).map(([name]) => name)).toEqual([]);
  });

  it('is up for a way of one\'s own without a word, and flat for a water, which could as well be a lake', () => {
    const own = [{ strip: { width: 4 } }, { liquid: true }, { strip: { width: 4, wall: { rises: 6 } } }].map(written => readable({ ground: { base: '#806040' }, ...written }));
    expect(own.map(recipe => paramsOf(recipe).climb)).toEqual(['natural', 'level', 'level']);
    expect(own.map(recipe => lookOf(recipe, CELL_SIDE).climbs)).toEqual([true, false, false]);
  });

  it('is flat for the river of a style of one\'s own, which is a water like any other', () => {
    const style = { river: readTileRecipe({ ground: { base: '#5a8fb0' }, liquid: true }).recipe! };
    expect(lookOf(recipeOf('river', { style }), CELL_SIDE).climbs).toBe(false);
  });

  it('is flat for a way and a river that are to be level', () => {
    expect((['road', 'track', 'river'] as const).map(kind => lookOf(recipeOf({ kind, climb: 'level' }), CELL_SIDE).climbs)).toEqual([false, false, false]);
  });

  it('is up for a way and a water that name it, where a cell has the pixels for that, and for nothing else', () => {
    expect([climbs(road), climbs(lake), climbs(recipeIn({}, 'wall')), climbs(recipeIn({}, 'gate')), climbs(recipeIn({}, 'mountain'))]).toEqual([true, true, false, false, false]);
    expect([12, 6].map(side => climbs(road, side))).toEqual([true, false]);
  });

  it('is offered for every way, and for a water that names it alone, as the river does, which nobody is told is wrong', () => {
    expect([road, recipeIn({}, 'river'), lake, { ...lake, climb: 'natural' }, { ...lake, climb: 'level' }, recipeIn({}, 'wall'), { ...recipeIn({}, 'grass'), climb: 'natural' }].map(recipe => usefulParams(recipe as TileRecipe).includes('climb'))).toEqual([true, true, false, true, true, false, false]);
    expect(readLook({ kind: 'lake', climb: 'natural' })).toEqual({ look: { kind: 'lake', climb: 'natural' }, problems: [] });
  });
});

describe('a recipe whose prop names its picture', () => {
  const written = { ground: { base: '#806040' }, props: [{ part: 'bare_tree', color: '#ff7f50', amount: 5 }] };
  const recipe = readable(written);

  it('takes each parameter as any other does', () => {
    expect(usefulParams(recipe)).toEqual(['density', 'size', 'layout', 'land', 'tone', 'edge', 'spill', 'above']);
    const [sparse, normal, dense] = TILE_PARAMS.density.map(density => standing(readTileRecipe({ ...written, density }).recipe));
    expect(dense).toBeGreaterThan(normal * 1.3);
    expect(sparse).toBeLessThan(normal * 0.75);
    const wide = (size: TileParams['size']) => Math.round(lookOf({ ...recipe, size }, CELL_SIDE).props[0].width * CELL_SIDE);
    expect(TILE_PARAMS.size.map(wide)).toEqual([14, 18, 27]);
    const dark = lookOf({ ...recipe, tone: 'dark' }, CELL_SIDE).props[0].sprite.pixels;
    expect(lightness(dark)).toBeLessThan(lightness(lookOf(recipe, CELL_SIDE).props[0].sprite.pixels) * 0.85);
  });
});

describe('the layout of a terrain', () => {
  const propsOf = (layout: TileParams['layout']) => {
    const land = new Land(sceneOf(square(14), { a: { kind: 'town', layout } }));
    return Array.from({ length: 14 * 14 }, (_, cell) => land.propsOf(cell)).flat();
  };
  const ways = (values: readonly number[]) => new Set(values.map(value => Math.round(value * CELL_SIDE))).size;

  it('stands as many props in rows as scattered, each straight below another', () => {
    const [rows, scattered] = [propsOf('rows'), propsOf('scattered')];
    expect(rows.length / scattered.length).toBeCloseTo(1, 0);
    expect(rows.length).toBeGreaterThan(14 * 14);
    const [across, down] = [ways(rows.map(({ x }) => x)), ways(rows.map(({ foot }) => foot))];
    expect(across * down).toBeLessThan(rows.length * 1.5);
    expect(ways(scattered.map(({ x }) => x))).toBeGreaterThan(across * 3);
  });
});

describe('what stands on the land around it', () => {
  const rows = ['ggggggg', 'gggtggg', 'ggttttg', 'gggttgg', 'ggggggg'];
  const mapOf = (look: Look) => new Land(sceneOf(rows, { g: { kind: 'grass' }, t: look }));
  const cells = (land: Land, id: number) => [...land.scene.terrain].flatMap((terrain, cell) => (terrain === id ? [cell] : []));

  it('leaves the land as it is without the terrain, but for what stands there', () => {
    const [around, meadow] = [mapOf({ kind: 'town', land: 'around' }), new Land(sceneOf(rows.map(row => row.replaceAll('t', 'g')), { g: { kind: 'grass' }, t: { kind: 'town' } }))];
    const bare = (land: Land) => wholePicture(new Land({ ...land.scene, looks: land.scene.looks.map(look => ({ ...look, props: [], growing: [] })) }));
    expect(bare(around).data).toEqual(bare(meadow).data);
    expect(cells(around, 1).every(cell => around.propsOf(cell).length > 0)).toBe(true);
  });

  const groundOf = (look: Look, beside: Look) => {
    const { ground, land } = sceneOf(['bbb', 'btb', 'bbb'], { b: beside, t: look });
    return ground[4] === land[4] ? 'own' : 'around';
  };

  it.each(STYLE_IDS)('is a settlement, a large building or a manor of the %s style', style => {
    expect((['town', 'structure', 'manor'] as const).map(kind => paramsOf(recipeIn({ style, scale: 'region' }, kind)).land)).toEqual(['around', 'around', 'around']);
  });

  it('stands on land, in a city and on a look of its own, but not on water, what else is built or what runs in a band', () => {
    const town = { kind: 'town' } as const;
    const kindsOf = (ground: 'around' | 'own') => TERRAIN_KINDS.filter(kind => kind !== 'town' && groundOf(town, { kind }) === ground);
    expect(kindsOf('around')).toEqual(['grass', 'farmland', 'garden', 'forest', 'hills', 'mountain', 'city', 'graveyard', 'beach', 'desert', 'snow', 'swamp', 'barren']);
    expect(kindsOf('own')).toEqual(['road', 'track', 'bridge', 'ferry', 'square', 'villas', 'structure', 'manor', 'wall', 'gate', 'fence', 'industry', 'ruins', 'sea', 'lake', 'river', 'void']);
    expect([groundOf(town, { kind: 'plain' }), groundOf(town, BLOCK)]).toEqual(['around', 'around']);
    expect([groundOf(town, { kind: 'grass', edge: 'straight' }), groundOf(town, { ...BLOCK, liquid: true }), groundOf(town, { ...BLOCK, strip: { width: 5 } }), groundOf(town, { ...BLOCK, props: [], bridge: { form: 'beams', color: '#808080' } })]).toEqual(['own', 'own', 'own', 'own']);
  });

  it('has no straight edges, on its own ground without land beside it either', () => {
    const island = (edge: 'normal' | 'straight') => wholePicture(new Land(sceneOf(['wwwww', 'wtttw', 'wwwww'], { w: { kind: 'sea' }, t: { kind: 'town', edge } })));
    expect(firstDifference(island('straight'), island('normal'))).toBeNull();
  });

  it('is repainted all over once a cell far off gives it other land', () => {
    const landOf = (letter: string) => new Land(sceneOf(['wwwwwwwwwwww', `${letter}tttttttttts`, 'wwwwwwwwwwww'], { w: { kind: 'sea' }, s: { kind: 'snow' }, g: { kind: 'grass' }, d: { kind: 'desert' }, t: { kind: 'town' } }));
    const [before, next] = [landOf('g'), landOf('d')];
    const box = changedBetween(before, next)!;
    const { count, outside } = differencesOutside(box, wholePicture(before), wholePicture(next));
    expect(outside).toEqual([]);
    expect(count).toBeGreaterThan(5 * 200);
  });

  it('shows its own ground where it is set to', () => {
    const own = mapOf({ kind: 'town', land: 'own' });
    expect([...own.scene.ground]).toEqual([...own.scene.terrain]);
    expect([...mapOf({ kind: 'town', land: 'around' }).scene.ground].every(terrain => terrain === 0)).toBe(true);
  });
});

describe('usefulParams', () => {
  it('leaves out how what is not there stands, and what does not change what is', () => {
    expect(usefulParams(recipeIn({}, 'sea'))).toEqual(['tone', 'edge', 'above']);
    expect(usefulParams(recipeIn({}, 'mountain'))).toEqual(['density', 'size', 'tone', 'edge', 'spill', 'above']);
    expect(usefulParams({ ...recipeIn({}, 'ruins'), liquid: true })).toEqual(['density', 'size', 'layout', 'tone', 'edge', 'above']);
    expect(usefulParams({ ...recipeIn({}, 'ruins'), strip: { width: 5 } })).toEqual(['density', 'size', 'layout', 'tone', 'edge', 'width', 'climb', 'above']);
    expect(usefulParams(recipeIn({}, 'road'))).toEqual(['tone', 'edge', 'width', 'climb', 'above']);
  });

  it('has how densely plots lie and how large they are, but not in what order', () => {
    expect(usefulParams(recipeIn({}, 'villas'))).toEqual(['density', 'size', 'land', 'tone', 'edge', 'spill', 'above']);
  });

  it('leaves out how densely things stand of which each cell has one', () => {
    expect(usefulParams({ ...recipeIn({}, 'town'), layout: 'each' })).toEqual(['size', 'layout', 'land', 'tone', 'above']);
  });

  it('has edges for what stands on its own ground alone', () => {
    expect(usefulParams({ ...recipeIn({}, 'town'), land: 'own' })).toEqual(['density', 'size', 'layout', 'land', 'tone', 'edge', 'spill', 'above']);
    expect(usefulParams({ ...recipeIn({}, 'town'), land: 'around' })).toEqual(['density', 'size', 'layout', 'land', 'tone', 'above']);
    expect(usefulParams({ ...recipeIn({}, 'mountain'), land: 'around' })).toContain('edge');
  });

  it('has how it spills for land that fills its cells, and the rest of that only where it does', () => {
    const snow = recipeIn({}, 'snow');
    expect(usefulParams({ ...snow, spill: 'none' })).toEqual(['density', 'size', 'layout', 'land', 'tone', 'edge', 'spill', 'above']);
    expect(usefulParams({ ...snow, spill: 'slight' })).toEqual(['density', 'size', 'layout', 'land', 'tone', 'edge', 'spill', 'splash', 'fringe', 'above']);
    for (const other of [{ edge: 'straight' }, { land: 'around' }, { liquid: true }, { strip: { width: 5 } }] as const) {
      expect(usefulParams({ ...snow, ...other }).filter(key => ['spill', 'splash', 'fringe'].includes(key)), JSON.stringify(other)).toEqual([]);
    }
  });
});

describe.each([24, 8, 4, 2])('a map of changed looks with cells of %i pixels', side => {
  const SIZE = side === CELL_SIDE ? 16 : 24;
  const looks: Readonly<Record<string, Look>> = {
    'large thick mountains': { kind: 'mountain', density: 'dense', size: 'large' },
    'small sparse mountains': { kind: 'mountain', density: 'sparse', size: 'small' },
    'a large thick forest': { kind: 'forest', density: 'dense', size: 'large', tone: 'dark' },
    'blocks larger than a cell': { ...BLOCK, size: 'large' },
    'a village in rows on the land around': { kind: 'town', layout: 'rows', land: 'around' },
    'a thick city on its own ground': { kind: 'town', density: 'dense', land: 'own' },
    'snow as it comes': { kind: 'snow' },
    'snow in round pieces': { kind: 'snow', fringe: 'round' },
    'snow in angular pieces': { kind: 'snow', fringe: 'angular' },
    'large pieces': { ...BLOCK, props: [{ name: '', amount: 7, part: 'bamboo', color: '#ff7f50' }], size: 'large' },
  };
  const rows = (hole: At | null) => Array.from({ length: SIZE }, (_, r) => Array.from({ length: SIZE }, (_, c) => ((hole?.[0] === c && hole[1] === r) || (c * 7 + r * 5) % 43 === 0 ? 'g' : 'a')).join(''));
  const mapOf = (look: Look, hole: At | null) => sceneOf(rows(hole), { a: look, g: { kind: 'grass' } }, side);
  const withoutHole = paintedOnce(name => new Land(mapOf(looks[name], null)));
  beforeAll(() => Object.keys(looks).forEach(withoutHole));

  it.each(Object.keys(looks))('is painted the same in pieces as at once: %s', name => {
    const { land: { scene }, picture } = withoutHole(name);
    expect(differingPieces(landPainter(new Land(scene)), [...piecesOf(wholeBox(scene), () => 48 * 13)].reverse(), picture)).toEqual([]);
  });

  const holes: readonly At[] = [[8, 8], [5, 10], [11, 7]];
  it.each(Object.keys(looks).flatMap(name => holes.map(hole => [name, hole] as const)))('is repainted wherever it differs once a cell changes: %s at %j', (name, hole) => {
    const before = withoutHole(name);
    const next = new Land(mapOf(looks[name], hole));
    const box = changedBetween(before.land, next)!;
    const { count, outside } = differencesOutside(box, before.picture, wholePicture(next));
    expect(outside).toEqual([]);
    expect(count).toBeGreaterThan(0);
  });
});
