import { tileIn } from '../tile-library.js';
import type { TileRecipe } from '../tile-recipe.js';
import { BUILTIN_TILE_IDS, TILE_SCALES, TILE_SET_IDS } from '../tile-sets.js';

const drawn = TILE_SCALES.flatMap(scale => TILE_SET_IDS.flatMap(set => (
  BUILTIN_TILE_IDS.map((kind): readonly [name: string, look: TileRecipe] => [`${set} ${scale === 'village' ? 'village ' : ''}${kind}`, tileIn({ set, scale }, kind)])
)));

/** Every built-in look once, by the first style and kind of terrain it is drawn for: `gothic forest`, or `western village forest` where houses show one by one. */
export const BUILT_IN_LOOKS = drawn.filter(([, look], i) => drawn.findIndex(([, other]) => other === look) === i);
