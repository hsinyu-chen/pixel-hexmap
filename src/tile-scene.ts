import { sheetSpan, type GridSize } from './hex-layout.js';
import { SHADES, UNSEEN, assertHexMap, type HexMap, type TerrainLook } from './hex-map.js';
import { aboveIn } from './library/above-looks.js';
import { withPictures } from './library/piece-pictures.js';
import { UNKNOWN_TILE_KIND, isBuiltinLook, isOwnLook, isTileKind, styleOf, type TerrainTile } from './terrain-tile.js';
import { around, type Box } from './tile-box.js';
import { shownGround, type FootedTerrain, type Footing } from './tile-ground.js';
import { tileIn } from './tile-library.js';
import { lookOf, type TileLook } from './tile-look.js';
import { hasStraightEdges, inkOf, paramsOf, spillOf, standsAround, stripOf } from './tile-params.js';
import { colorOf, rgbOf } from './tile-pixels.js';
import { TILE_SIDE, namedParams, type TileParam, type TileParamValues, type TileRecipe } from './tile-recipe.js';
import { assertTileStyle, isLandKind, type TileStyle } from './tile-sets.js';
import { isRecord, remembered } from './tile-values.js';
import { builtOf } from './wall-materials.js';

/** The grounds of the terrains without a look of their own, in order, starting over after the last: dark enough for the white marks on them, neighbours told apart. */
export const TERRAIN_PALETTE = [
  '#76834a',
  '#8a6656',
  '#5d8a7c',
  '#3a5f42',
  '#66635f',
  '#a3895a',
  '#2f5878',
  '#5488a3',
  '#ab9f7c',
  '#715b8c',
  '#8a4a58',
  '#2f6b6a',
] as const;

const PLAIN_HEIGHT = 5;

/** The most pixels of a picture, and the most along one side, which every browser draws. */
const MOST_PIXELS = 4_000_000;
const MOST_ALONG = 16_384;
const MIN_SIDE = 2;

/** What the picture of a map is painted from. Of a cell never seen it holds nothing but that. */
export interface TileScene {
  readonly cols: number;
  readonly rows: number;
  /** The side of a cell in pixels, even, so that the picture's edges lie on whole pixels. */
  readonly side: number;
  /** The looks of the terrains, by their index. */
  readonly looks: readonly TileLook[];
  /** What tells the look of a terrain from another's, by its index. */
  readonly keys: readonly string[];
  /** What tells the ground of a terrain from another's, by its index: the same for terrains that are one piece of land where they touch, which a gate and one with its colour of the palette never are with another. */
  readonly groundKeys: readonly string[];
  /** By a cell's row-major index: the index of its terrain, or {@link UNSEEN}. */
  readonly terrain: Int16Array;
  /** By a cell's row-major index: the index of the first terrain with the ground of its own, which stands for all of them; or {@link UNSEEN}. */
  readonly land: Int16Array;
  /** By a cell's row-major index: the index in {@link land} of what shows there, another than its own where that stands on the land around it; or {@link UNSEEN}. */
  readonly ground: Int16Array;
  /** By a cell's row-major index: {@link ground}, but for a terrain that does not cover its own the land around it: what shows there where no land beside it reaches. */
  readonly under: Int16Array;
  /** By a cell's row-major index: one of `SHADES`. */
  readonly shade: Uint8Array;
  /** The cells seen that have a marker, which the props keep off as far as there is room beside it. */
  readonly marked: ReadonlySet<number>;
  /** The outlines of the cells show. */
  readonly gridLines: boolean;
}

/** A part of a picture in its pixels, `right` and `bottom` just past the last. */
export type PixelBox = Box;

/**
 * What `look` is drawn with on a map in `style`: its own recipe, or the one the style has for its name with what it changes of that. A plain one, and
 * one that could not be read, has the colour of the palette at `index`, with a little grain. The same object each time where nothing is changed.
 */
export function recipeOf(look: TerrainLook, style: TileStyle = {}, index = 0): TileRecipe {
  const tile = tileOf(look);
  const plain = () => plainRecipe(TERRAIN_PALETTE[index % TERRAIN_PALETTE.length]);
  if (isOwnLook(tile)) return tile ? withPictures(tile, style.set) : plain();
  if (tile && !isTileKind(tile.kind)) throw new Error(`"${String(tile.kind)}": ${UNKNOWN_TILE_KIND}`);
  const drawnIn = tile ? styleOf(tile, style) : style;
  assertTileStyle(drawnIn);
  const recipe = isBuiltinLook(tile) ? tileIn(drawnIn, tile.kind) : plain();
  const now = paramsOf(recipe);
  // Markings go by the edges until somebody names them, so naming those it has says something too.
  const changes = Object.entries(namedParams(tile ?? {})).filter(([key, value]) => key === 'markings' || value !== now[key as TileParam]);
  return changes.length > 0 ? builtOf({ ...recipe, ...Object.fromEntries(changes.map(([key, value]) => [key, key === 'above' ? aboveIn(value as TileParamValues['above'], drawnIn.set) : value])) }) : recipe;
}

function tileOf(look: TerrainLook): TerrainTile | undefined {
  return typeof look === 'string' ? { kind: look } : look;
}

function plainRecipe(base: string): TileRecipe {
  return {
    height: PLAIN_HEIGHT,
    liquid: false,
    ground: { base, layers: [{ pattern: 'grains', color: tinted(base, -12), size: 1, amount: 2 }, { pattern: 'grains', color: tinted(base, 12), size: 1, amount: 2 }] },
    props: [],
  };
}

/** `color` with `by` added to each of its parts. */
function tinted(color: string, by: number): string {
  const [r, g, b] = rgbOf(color);
  return colorOf([r + by, g + by, b + by]);
}

/** The pixels a cell of a map of `cols` × `rows` takes along its side: {@link TILE_SIDE}, or fewer for a map too large for that. */
export function pixelsPerCell({ cols, rows }: GridSize): number {
  const { width, height } = sheetSpan({ cols, rows });
  const most = Math.min(TILE_SIDE, Math.sqrt(MOST_PIXELS / (width * height)), MOST_ALONG / width, MOST_ALONG / height);
  return Math.max(MIN_SIDE, Math.floor(most / 2) * 2);
}

/** What the picture of `map` is painted from; throws where the map does not hold together or names what does not exist. */
export function hexScene(map: HexMap): TileScene {
  assertHexMap(map);
  assertTileStyle(map);
  const { cols, rows, shades, keepClear = [], gridLines = false } = map;
  const side = pixelsPerCell(map);
  const recipes = map.looks.map((look, i) => recipeOf(look, map, i));
  const tiles = map.looks.map(tileOf);
  const groundKeys = recipes.map((recipe, i) => (recipe.gate || hasPaletteColor(tiles[i]) ? `${i} ${groundKey(recipe)}` : groundKey(recipe)));
  const terrain = Int16Array.from(map.cells);
  const land = terrain.map(of => (of === UNSEEN ? UNSEEN : groundKeys.indexOf(groundKeys[of])));
  const footed = recipes.map((recipe, i) => ({ footing: footingOf(tiles[i], recipe), height: recipe.height }));
  const ground = shownGround(terrain, map, footed, land);
  const looks = recipes.map(recipe => lookAt(recipe, side));
  const under = looks.some(({ band }) => band?.covers === false) ? groundUnder(ground, looks, map, terrain, footed, land) : ground;
  return {
    cols,
    rows,
    side,
    looks,
    keys: recipes.map((recipe, i) => `${i} ${JSON.stringify(recipe)}`),
    groundKeys,
    terrain,
    land,
    ground,
    under,
    shade: Uint8Array.from(terrain, (of, cell) => (shades && of !== UNSEEN ? shades[cell] : SHADES.now)),
    marked: new Set(keepClear.filter(cell => terrain[cell] !== UNSEEN)),
    gridLines,
  };
}

/** `ground`, but in the cells of a fence or a narrow gate the land around them, which goes on there; where they have none around, what else is but another strip. */
function groundUnder(ground: Int16Array, looks: readonly TileLook[], size: GridSize, terrain: Int16Array, footed: readonly FootedTerrain[], land: Int16Array): Int16Array {
  const isOver = (of: number) => of !== UNSEEN && looks[of].band?.covers === false;
  const [fromLand, fromAny] = [false, true].map(isAny => shownGround(terrain, size, footed.map(({ footing, height }, i) => {
    const { band, gate } = looks[i];
    return { height, footing: isOver(i) ? 'around' : isAny && footing === 'built' && !band?.isStrip && !gate ? 'land' : footing };
  }), land));
  return ground.map((own, cell) => (!isOver(own) ? own : isOver(fromLand[cell]) ? fromAny[cell] : fromLand[cell]));
}

/**
 * What tells the picture of `scene` from others, to keep pictures by. Scenes with the same key have the same picture, the moving water of it too, and scenes of equal
 * maps the same key; a difference that happens not to show, such as the name of a prop, can still make another key. It holds within one version of the package.
 */
export function pictureKey({ cols, rows, side, keys, terrain, land, ground, under, shade, marked, gridLines }: TileScene): string {
  const shown = new Set([...terrain, ...land, ...ground]);
  const cells = [terrain, land, ground, ...(under === ground ? [] : [under]), shade].map(list => list.join());
  return JSON.stringify([cols, rows, side, gridLines, keys.filter((_, i) => shown.has(i)), ...cells, [...marked].sort((a, b) => a - b).join()]);
}

/** By a recipe and the pixels a cell has: what it is made ready to, once, since drawing its props takes longer than all the rest of a scene. */
const LOOKS = new WeakMap<TileRecipe, (side: number) => TileLook>();

function lookAt(recipe: TileRecipe, side: number): TileLook {
  const known = LOOKS.get(recipe) ?? remembered(at => lookOf(recipe, at));
  LOOKS.set(recipe, known);
  return known(side);
}

/** Whether `tile` is drawn in the colour of the palette at its place in the looks, there to tell it from the terrains beside it. */
function hasPaletteColor(tile: TerrainTile | undefined): boolean {
  return !tile || (!isOwnLook(tile) && !isBuiltinLook(tile));
}

/** All that shows of `recipe` but for what stands on it. Of that only whether any grows, which the ground darkens under, and of a city everything: the houses of two never mix. */
function groundKey(recipe: TileRecipe): string {
  const { ground, props, buildings } = recipe;
  const { density, size, layout } = paramsOf(recipe);
  const ink = inkOf(recipe);
  const parts = { ground, strip: stripOf(recipe), height: recipe.height, liquid: recipe.liquid, isStraight: hasStraightEdges(recipe), spill: spillOf(recipe), grows: props.some(({ grows }) => grows), ...(buildings && { city: { buildings, props, density, size, layout } }) };
  return JSON.stringify(parts, (key, value: unknown) => {
    // A row of pixels can read like a colour; of what is left, only a colour begins with `#`.
    if (key === 'rows') return JSON.stringify(value);
    if (typeof value === 'string') return value.startsWith('#') ? ink(value) : value;
    // The fields of a recipe of one's own come in any order.
    return isRecord(value) ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1))) : value;
  });
}

function footingOf(tile: TerrainTile | undefined, recipe: TileRecipe): Footing {
  if (standsAround(recipe)) return 'around';
  if (recipe.liquid || recipe.strip || recipe.gate || hasStraightEdges(recipe)) return 'built';
  return isOwnLook(tile) || !tile || isLandKind(tile.kind) ? 'land' : 'built';
}

export function pictureSize({ cols, rows, side }: TileScene): { readonly width: number; readonly height: number } {
  const { width, height } = sheetSpan({ cols, rows });
  return { width: width * side, height: height * side };
}

export function wholeBox(scene: TileScene): PixelBox {
  const { width, height } = pictureSize(scene);
  return { left: 0, top: 0, right: width, bottom: height };
}

/** The smallest box around `a` and `b` inside the picture of `scene`; null when both are. */
export function joinedBox(a: PixelBox | null, b: PixelBox | null, scene: TileScene): PixelBox | null {
  if (!a || !b) return a ?? b;
  return insideOf(around([a, b]), scene);
}

/** The part of `box`, in pixels, that is in the picture of `scene`. */
export function insideOf({ left, top, right, bottom }: PixelBox, scene: TileScene): PixelBox {
  const { width, height } = pictureSize(scene);
  return { left: Math.max(0, left), top: Math.max(0, top), right: Math.min(width, right), bottom: Math.min(height, bottom) };
}
