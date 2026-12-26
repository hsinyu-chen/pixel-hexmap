import { MAP_SCALES, STYLE_IDS, TERRAIN_KINDS } from '../styles.js';
import { recipeIn } from '../tile-library.js';
import type { TileRecipe } from '../tile-recipe.js';

const drawn = MAP_SCALES.flatMap(scale => STYLE_IDS.flatMap(style => (
  TERRAIN_KINDS.map((kind): readonly [name: string, look: TileRecipe] => [`${style} ${scale === 'village' ? 'village ' : ''}${kind}`, recipeIn({ style, scale }, kind)])
)));

/** Every built-in look once, by the first style and kind of terrain it is drawn for: `gothic forest`, or `western village forest` where houses show one by one. */
export const BUILT_IN_LOOKS = drawn.filter(([, look], i) => drawn.findIndex(([, other]) => other === look) === i);
