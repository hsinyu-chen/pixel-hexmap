import type { StyleAndScale } from '../styles.js';
import { BLACK, colorOf, lightness, mixed, rgbOf, type Rgb } from '../tile-pixels.js';
import { bySize, type PieceProp, type PixelShape, type TileProp, type TileRecipe, type WrittenRecipe } from '../tile-recipe.js';
import { builtOf } from '../wall-materials.js';
import { aboveIn } from './above-looks.js';
import { PIECE_PICTURES } from './pieces.js';
import { drawn } from './tile-parts.js';

const OUTLINE = 'o';

const WHITE: Rgb = [255, 255, 255];
/** The least lightness of a body: on a darker one the shading would not show. */
const DARKEST = 46;

/** `prop` with the picture it names. */
export function pieceProp({ name, amount, part, color }: PieceProp): TileProp {
  const { body, palette, rows, shines } = PIECE_PICTURES[part];
  const prop = drawn(name, amount, palette, rows, shines);
  return color === undefined ? prop : { ...prop, shapes: [dyed(prop.shapes[0], body, color)] };
}

/** What {@link withPictures} gave last: who shows a sample of a recipe draws it again only for another object. */
const WITH_PICTURES = new WeakMap<WrittenRecipe, TileRecipe>();

/** `recipe` with the picture of each prop that only names one, with its wall of the material it names, with its bridge by its sizes, and with what floats over it in `style` where a word says that; the same object each time. */
export function withPictures(recipe: WrittenRecipe, style?: StyleAndScale['style']): TileRecipe {
  const { above: named, bridge, ...rest } = recipe;
  const above = typeof named === 'string' ? aboveIn(named, style) : named;
  const known = WITH_PICTURES.get(recipe);
  if (known && known.above === above) return known;
  const pictured = builtOf({ ...rest, ...(above && { above }), ...(bridge && { bridge: bySize(bridge) }), props: recipe.props.map(prop => ('part' in prop ? pieceProp(prop) : prop)) });
  WITH_PICTURES.set(recipe, pictured);
  return pictured;
}

/** `shape` with its `body` in `color`: each tone stays as much lighter or darker than their average as it is, and the outline darker than all of them. What of the body shines at night does so in its new tone. */
function dyed(shape: PixelShape, body: string, color: string): PixelShape {
  const pixels = [...shape.rows.join('')].filter(char => body.includes(char));
  const lightnessOf = (char: string) => lightness(rgbOf(shape.palette[char]));
  const mean = pixels.reduce((total, char) => total + lightnessOf(char), 0) / pixels.length;
  const goal = shadeable(rgbOf(color));
  const tones = new Map([...new Set(pixels)].map(char => {
    const off = (lightnessOf(char) - mean) / 255;
    return [char, colorOf(off >= 0 ? mixed(goal, WHITE, Math.min(0.75, off * 1.7)) : mixed(goal, BLACK, Math.min(0.7, -off * 1.6)))];
  }));
  const palette = { ...shape.palette, ...Object.fromEntries(tones) };
  if (OUTLINE in palette) palette[OUTLINE] = colorOf(outlineOf(goal, rgbOf(palette[OUTLINE]), [...tones.values()].map(rgbOf)));
  const shines = shape.shines && Object.fromEntries(Object.entries(shape.shines).map(([char, light]) => [char, tones.get(char) ?? light]));
  return { ...shape, palette, ...(shines && { shines }) };
}

/** `color`, or one just light enough for its shading to show. */
function shadeable(color: Rgb): Rgb {
  const light = lightness(color);
  return light < DARKEST ? mixed(color, WHITE, (DARKEST - light) / (255 - light)) : color;
}

/** The outline `drawn` tinted with `goal`, or a shade under the darkest of `tones` where that is darker. */
function outlineOf(goal: Rgb, drawn: Rgb, tones: readonly Rgb[]): Rgb {
  const tinted = mixed(mixed(goal, BLACK, 0.75), drawn, 0.5);
  const under = mixed(tones.reduce((darkest, tone) => (lightness(tone) < lightness(darkest) ? tone : darkest)), BLACK, 0.45);
  return lightness(tinted) < lightness(under) ? tinted : under;
}
