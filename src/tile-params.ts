import { isAbsent } from './tile-fields.js';
import { colorOf, lightness, mixed, rgbOf, type Ink, type Rgb } from './tile-pixels.js';
import { ABOVE_WORDS, MAX_LEVEL, MIN_STRIP, TILE_PARAM_KEYS, namedParams, type LargeBridgeBuild, type TileParam, type TileParamValues, type TileRecipe, type TileStrip, type WrittenRecipe } from './tile-recipe.js';
import type { SpillLook } from './tile-spill.js';
import { clamp } from './tile-values.js';
import { materialOf } from './wall-materials.js';

/** The parameters of a recipe or of a look that is changed. */
type Params = Pick<WrittenRecipe, TileParam>;

/** The parameters of a recipe that names none, but for its markings, which follow its edges, the material of its wall, and how it climbs. */
const TILE_DEFAULTS: Omit<TileParamValues, 'markings' | 'material' | 'climb'> = { density: 'normal', size: 'normal', layout: 'scattered', land: 'own', tone: 'normal', edge: 'normal', width: 'normal', spill: 'none', splash: 'none', fringe: 'natural', above: 'none' };

/** What `recipe` is drawn with, each parameter it leaves out as well. */
export function paramsOf({ above = TILE_DEFAULTS.above, strip, gate, ...params }: Params & Pick<WrittenRecipe, 'strip' | 'gate'>): TileParamValues {
  return { ...TILE_DEFAULTS, material: materialOf(strip, gate), markings: params.edge === 'straight' ? 'drawn' : 'none', climb: isWay({ strip }) ? 'natural' : 'level', ...namedParams(params), above: typeof above === 'string' ? above : ABOVE_WORDS[above.kind] };
}

/** How many times as many props stand on the terrain. */
export const DENSITY_SCALES: Readonly<Record<TileParamValues['density'], number>> = { sparse: 0.5, normal: 1, dense: 1.8 };
/** How many times as large the props are. */
export const SIZE_SCALES: Readonly<Record<TileParamValues['size'], number>> = { small: 0.75, normal: 1, large: 1.5 };
/** How many times as wide a strip is that is no wall. */
const WIDTH_SCALES: Readonly<Record<TileParamValues['width'], number>> = { narrow: 2 / 3, normal: 1, wide: 1.5, highway: 7 / 3 };
/** Which of the sizes a bridge is built as, for each: the first that it has. */
const NEAREST_SIZES: Readonly<Record<TileParamValues['size'], readonly TileParamValues['size'][]>> = { small: ['small', 'normal', 'large'], normal: ['normal', 'large', 'small'], large: ['large', 'normal', 'small'] };
/** How far a terrain spills where nothing stops it, in cells. */
const SPILL_REACHES: Readonly<Record<TileParamValues['spill'], number>> = { none: 0, slight: 0.25, wide: 0.5, far: 0.75 };
/** How much of that it covers whole, and how fine what it covers past that is. */
const SPLASHES: Readonly<Record<TileParamValues['splash'], Pick<SpillLook, 'whole' | 'often' | 'contrast'>>> = {
  none: { whole: 0.6, often: 4.2, contrast: 2.5 },
  some: { whole: 0.3, often: 5.2, contrast: 5 },
  much: { whole: 0.1, often: 5.6, contrast: 7 },
};

/** What each tone makes of a colour. */
const TONES: Readonly<Record<TileParamValues['tone'], (color: Rgb) => Rgb>> = {
  normal: color => color,
  // A dark colour is darkened less, or it would look like a cell never seen.
  dark: color => mixed(color, [16, 14, 30], 0.38 * Math.min(1, lightness(color) / 70)),
  pale: color => {
    const grey = lightness(color);
    return mixed(mixed(color, [grey, grey, grey], 0.3), [238, 238, 232], 0.32);
  },
  warm: color => tinted(color, [235, 140, 62]),
  cold: color => tinted(color, [95, 155, 240]),
};

/** `color` drawn towards `tint` as light as itself. */
function tinted(color: Rgb, [r, g, b]: Rgb): Rgb {
  const light = lightness(color) / 150;
  return mixed(color, [r * light, g * light, b * light], 0.36);
}

/** Whether `recipe` has props or plots that stand on whatever ground there is: not on water, along a strip, in a city, or where the ground rises with them. */
function canStandAround({ liquid, strip, buildings, props, plots = [] }: TileRecipe): boolean {
  return !liquid && !strip && !buildings && props.length + plots.length > 0 && props.every(({ grows }) => !grows);
}

/** Whether what stands on `recipe` stands on the land around the terrain, whose own ground then shows only where there is none. */
export function standsAround(recipe: TileRecipe): boolean {
  return paramsOf(recipe).land === 'around' && canStandAround(recipe);
}

/** Whether the edges of `recipe` run straight. Of what stands on the land around it they can neither show nor be picked, without any land beside it too. */
export function hasStraightEdges(recipe: TileRecipe): boolean {
  return (paramsOf(recipe).edge === 'straight' && !standsAround(recipe)) || recipe.strip?.wall !== undefined;
}

/** Whether `recipe` is land that fills its cells, so that it can spill out of them. */
function canSpill(recipe: TileRecipe): boolean {
  return !recipe.liquid && !recipe.strip && !recipe.gate && !recipe.bridge && !hasStraightEdges(recipe) && !standsAround(recipe);
}

/** Whether `recipe` is a strip that lies flat, for people to go along. */
export function isWay({ strip }: Pick<WrittenRecipe, 'strip'>): boolean {
  return strip !== undefined && !strip.wall;
}

/** Whether `recipe` goes up where it runs between mountains. */
export function isClimbing(recipe: TileRecipe): boolean {
  return paramsOf(recipe).climb === 'natural' && (recipe.liquid || isWay(recipe));
}

/** How the bridge that `recipe` is, is built in its size; null for one that is none. */
export function bridgeBuildOf(recipe: TileRecipe): LargeBridgeBuild | null {
  const { bridge } = recipe;
  const size = bridge && NEAREST_SIZES[paramsOf(recipe).size].find(one => bridge[one]);
  return size ? bridge[size]! : null;
}

/** How `recipe` spills over the land beside it; null for one that does not. */
export function spillOf(recipe: TileRecipe): SpillLook | null {
  const { spill, splash, fringe } = paramsOf(recipe);
  return spill === 'none' || !canSpill(recipe) ? null : { reach: SPILL_REACHES[spill], ...SPLASHES[splash], fringe };
}

/** The parameters that make a difference to `recipe`. */
export function usefulParams(recipe: TileRecipe): readonly TileParam[] {
  const grows = recipe.props.some(prop => prop.grows);
  const isCity = recipe.buildings !== undefined;
  const hasPlots = recipe.plots !== undefined;
  const matters: Readonly<Record<TileParam, boolean>> = {
    density: grows || hasPlots || ((isCity || recipe.props.length > 0) && paramsOf(recipe).layout !== 'each'),
    size: isCity || hasPlots || recipe.props.length > 0 || recipe.gate !== undefined || recipe.bridge !== undefined,
    layout: isCity || (!hasPlots && recipe.props.some(({ grows }) => !grows)),
    land: canStandAround(recipe),
    tone: true,
    edge: !standsAround(recipe) && !recipe.strip?.wall && !recipe.gate && !recipe.bridge && !recipe.ferry,
    width: isWay(recipe),
    material: recipe.strip?.wall !== undefined || recipe.gate !== undefined,
    markings: isWay(recipe) && recipe.strip?.line !== undefined,
    // Of two waters only this tells a river from a lake.
    climb: isWay(recipe) || (recipe.liquid && !isAbsent(recipe.climb)),
    spill: canSpill(recipe),
    splash: spillOf(recipe) !== null,
    fringe: spillOf(recipe) !== null,
    above: !recipe.ferry,
  };
  return TILE_PARAM_KEYS.filter(key => matters[key]);
}

/** What the colours of `recipe` are drawn in. */
export function inkOf(recipe: Params): Ink {
  const tone = TONES[paramsOf(recipe).tone];
  return color => rgbOf(colorOf(tone(rgbOf(color))));
}

/** The strip of `recipe` in its width, that of a way with its line only where that is drawn. */
export function stripOf(recipe: TileRecipe): TileStrip | undefined {
  const { strip } = recipe;
  if (!strip || strip.wall) return strip;
  const { width, markings } = paramsOf(recipe);
  return { ...strip, width: clamp(Math.round(strip.width * WIDTH_SCALES[width]), MIN_STRIP, MAX_LEVEL), line: markings === 'drawn' ? strip.line : undefined };
}
