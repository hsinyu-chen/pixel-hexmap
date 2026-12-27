import { CLOSE, type FarView } from './far-view.js';
import { mapSpan, wholeOf, type GridSize } from './hex-layout.js';
import { UNSEEN, assertHexMap, type HexMap } from './hex-map.js';
import { aboveIn } from './library/above-looks.js';
import { withPictures } from './library/piece-pictures.js';
import { UNKNOWN_LOOK, isBuiltinLook, isLookKind, isOwnLook, styleOf, type LookKind, type TerrainLook } from './looks.js';
import { DEFAULT_STYLE, assertStyle, isLandKind, isStyleId, type StyleAndScale, type StyleId } from './styles.js';
import { around, boxOfPart, type Box } from './tile-box.js';
import { shownGround, type FootedTerrain, type Footing } from './tile-ground.js';
import { recipeIn } from './tile-library.js';
import { lookOf, type TileLook } from './tile-look.js';
import { marksOf, type Mark } from './tile-marks.js';
import { hasStraightEdges, inkOf, paramsOf, spillOf, standsAround, stripOf } from './tile-params.js';
import { colorOf, rgbOf } from './tile-pixels.js';
import { CELL_SIDE, namedParams, type TileParam, type TileParamValues, type TileRecipe } from './tile-recipe.js';
import { isRecord } from './tile-values.js';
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

/** What the picture of a map is painted from. Of a cell never seen it holds nothing but that. Give it on as it is: its fields may change in any version. */
export interface HexScene {
  readonly cols: number;
  readonly rows: number;
  /** The column and the row of the map that its first ones are: more than 0 for a part of one. Only the numbers of its cells are counted from there, all places in the picture from the corner of the map. */
  readonly west: number;
  readonly north: number;
  /** The side of a cell in pixels, even, so that the picture's edges lie on whole pixels. */
  readonly side: number;
  /** From how far away it is seen. */
  readonly view: FarView;
  /** The looks of the terrains, by their index. */
  readonly looks: readonly TileLook[];
  /** What tells the look of a terrain from another's, by its index. */
  readonly keys: readonly string[];
  /** What tells the ground of a terrain from another's, by its index: the same for terrains that are one piece of land where they touch, which a gate and one with its colour of the palette never are with another. */
  readonly groundKeys: readonly string[];
  /** By the index of a terrain: the style of the picture over a town of it; null for one that is no town, as on a map of single houses. */
  readonly towns: readonly (StyleId | null)[];
  /** By a cell's row-major index: the index of its terrain, or {@link UNSEEN}. */
  readonly terrain: Int16Array;
  /** By a cell's row-major index: the index of the first terrain with the ground of its own, which stands for all of them; or {@link UNSEEN}. */
  readonly land: Int16Array;
  /** By a cell's row-major index: the index in {@link land} of what shows there, another than its own where that stands on the land around it; or {@link UNSEEN}. */
  readonly ground: Int16Array;
  /** By a cell's row-major index: {@link ground}, but for a terrain that does not cover its own the land around it: what shows there where no land beside it reaches. */
  readonly under: Int16Array;
  /** The cells seen that have a marker, which the props keep off as far as there is room beside it. */
  readonly marked: ReadonlySet<number>;
  /** The pictures over the towns, each in the middle of all the cells of one. */
  readonly marks: readonly Mark[];
  /** The outlines of the cells show. */
  readonly gridLines: boolean;
}

/** A part of a picture in its pixels, `right` and `bottom` just past the last. */
export type PixelBox = Box;

/**
 * What `look` is drawn with on a map in the style and the scale of `map`: its own recipe, or the one the style has for its name with what it changes of that. A plain one, and
 * one that could not be read, has the colour of the palette at `index`, with a little grain. The same object each time where nothing is changed.
 */
export function recipeOf(look: TerrainLook, map: StyleAndScale = {}, index = 0): TileRecipe {
  const read = writtenOut(look);
  const plain = () => plainRecipe(TERRAIN_PALETTE[index % TERRAIN_PALETTE.length]);
  if (isOwnLook(read)) return read ? withPictures(read, map.style) : plain();
  if (read && !isLookKind(read.kind)) throw new Error(`"${String(read.kind)}": ${UNKNOWN_LOOK}`);
  const drawnIn = read ? styleOf(read, map) : map;
  assertStyle(drawnIn);
  const recipe = isBuiltinLook(read) ? recipeIn(drawnIn, read.kind) : plain();
  const now = paramsOf(recipe);
  // Markings go by the edges until somebody names them, so naming those it has says something too.
  const changes = Object.entries(namedParams(read ?? {})).filter(([key, value]) => key === 'markings' || value !== now[key as TileParam]);
  return changes.length > 0 ? builtOf({ ...recipe, ...Object.fromEntries(changes.map(([key, value]) => [key, key === 'above' ? aboveIn(value as TileParamValues['above'], drawnIn.style) : value])) }) : recipe;
}

/** `look` with a name as a mapping too, as `readLook` gives it. */
function writtenOut(look: TerrainLook): Exclude<TerrainLook, LookKind> {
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

/** The pixels a cell of a map of `cols` × `rows` takes along its side: {@link CELL_SIDE}, or fewer for a map too large for that. */
export function pixelsPerCell({ cols, rows }: GridSize): number {
  const { width, height } = mapSpan({ cols, rows });
  const most = Math.min(CELL_SIDE, Math.sqrt(MOST_PIXELS / (width * height)), MOST_ALONG / width, MOST_ALONG / height);
  return Math.max(MIN_SIDE, Math.floor(most / 2) * 2);
}

/** What the picture of `map` is painted from; throws where the map does not hold together or names what does not exist. */
export function hexScene(map: HexMap): HexScene {
  return scenesOf(map)(pixelsPerCell(map));
}

/** Gives {@link hexScene} of `map` for each number of pixels a cell, even, and each view that it is asked for: what does not go by those is found once. */
export function scenesOf(map: HexMap): (side: number, view?: FarView) => HexScene {
  assertHexMap(map);
  assertStyle(map);
  const { keepClear = [], gridLines = false } = map;
  const recipes = map.looks.map((look, i) => recipeOf(look, map, i));
  const written = map.looks.map(writtenOut);
  const groundKeys = recipes.map((recipe, i) => (recipe.gate || hasPaletteColor(map.looks[i]) ? `${i} ${groundKey(recipe)}` : groundKey(recipe)));
  const terrain = Int16Array.from(map.cells);
  const land = terrain.map(of => (of === UNSEEN ? UNSEEN : groundKeys.indexOf(groundKeys[of])));
  const footed = recipes.map((recipe, i) => ({ footing: footingOf(written[i], recipe), height: recipe.height }));
  const ground = shownGround(terrain, map, footed, land);
  const keys = recipes.map((recipe, i) => `${i} ${JSON.stringify(recipe)}`);
  const towns = map.looks.map(look => townIn(look, map));
  const marked = new Set(keepClear.filter(cell => terrain[cell] !== UNSEEN));
  let under: Int16Array | null = null;
  return (side, view = CLOSE) => {
    const looks = recipes.map(recipe => lookAt(recipe, side, view));
    under ??= looks.some(({ band }) => band?.covers === false) ? groundUnder(ground, looks, map, terrain, footed, land) : ground;
    const scene = { ...wholeOf(map), side, view, looks, keys, groundKeys, towns, terrain, land, ground, under, marked, gridLines };
    return { ...scene, marks: marksOf(scene) };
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
 * What tells the picture of `scene` from others, to keep pictures by. Scenes with the same key have the same picture, its moving water and its lights too, and scenes of equal
 * maps the same key; a difference that happens not to show, such as the name of a prop, can still make another key. It holds within one version of the package.
 */
export function pictureKey({ cols, rows, west, north, side, keys, terrain, land, ground, under, marked, gridLines }: HexScene): string {
  const shown = new Set([...terrain, ...land, ...ground]);
  const cells = [terrain, land, ground, ...(under === ground ? [] : [under])].map(list => list.join());
  return JSON.stringify([cols, rows, west, north, side, gridLines, keys.filter((_, i) => shown.has(i)), ...cells, [...marked].sort((a, b) => a - b).join()]);
}

/** By a recipe, a view and the pixels a cell has: what it is made ready to, once, since drawing its props takes longer than all the rest of a scene. */
const LOOKS = new WeakMap<TileRecipe, Map<string, TileLook>>();

function lookAt(recipe: TileRecipe, side: number, view: FarView): TileLook {
  const known = LOOKS.get(recipe) ?? new Map<string, TileLook>();
  LOOKS.set(recipe, known);
  const key = JSON.stringify([side, view]);
  const look = known.get(key) ?? lookOf(recipe, side, view);
  known.set(key, look);
  return look;
}

/** What {@link HexScene.towns} has for `look`. */
function townIn(look: TerrainLook, map: StyleAndScale): StyleId | null {
  const read = writtenOut(look);
  if (map.scale === 'village' || !isBuiltinLook(read) || (read.kind !== 'town' && read.kind !== 'city')) return null;
  const { style } = styleOf(read, map);
  return isStyleId(style) ? style : DEFAULT_STYLE;
}

/** Whether `look` is drawn in the colour of the palette at its place in the looks, there to tell it from the terrains beside it. */
function hasPaletteColor(look: TerrainLook): boolean {
  return !look || (!isOwnLook(look) && !isBuiltinLook(look));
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

function footingOf(look: Exclude<TerrainLook, LookKind>, recipe: TileRecipe): Footing {
  if (standsAround(recipe)) return 'around';
  if (recipe.liquid || recipe.strip || recipe.gate || hasStraightEdges(recipe)) return 'built';
  return isOwnLook(look) || !look || isLandKind(look.kind) ? 'land' : 'built';
}

export function pictureSize({ cols, rows, side }: HexScene): { readonly width: number; readonly height: number } {
  const { width, height } = mapSpan({ cols, rows });
  return { width: width * side, height: height * side };
}

/** What all of the picture of `scene` lies in. */
export function wholeBox(scene: HexScene): PixelBox {
  const { left, top, right, bottom } = boxOfPart(scene);
  const { side } = scene;
  return { left: left * side, top: top * side, right: right * side, bottom: bottom * side };
}

/** The smallest box around `a` and `b` inside the picture of `scene`; null when both are. */
export function joinedBox(a: PixelBox | null, b: PixelBox | null, scene: HexScene): PixelBox | null {
  if (!a || !b) return a ?? b;
  return insideOf(around([a, b]), scene);
}

/** `scene` with the patterns of its terrains in their `lit` colours; `scene` itself where none has one. */
export function litScene(scene: HexScene): HexScene {
  const { looks, keys, groundKeys } = scene;
  const lit = looks.map(look => look.lit());
  if (lit.every(look => !look)) return scene;
  const litKeys = (of: readonly string[]) => of.map((key, i) => (lit[i] ? `lit ${key}` : key));
  return { ...scene, looks: looks.map((look, i) => lit[i] ?? look), keys: litKeys(keys), groundKeys: litKeys(groundKeys) };
}

/** The part of `box`, in pixels, that is in the picture of `scene`. */
export function insideOf({ left, top, right, bottom }: PixelBox, scene: HexScene): PixelBox {
  const whole = wholeBox(scene);
  return { left: Math.max(whole.left, left), top: Math.max(whole.top, top), right: Math.min(whole.right, right), bottom: Math.min(whole.bottom, bottom) };
}
