import { expect, it } from 'vitest';
import { drawPlace } from './place-sprites.js';
import { STYLE_IDS } from './styles.js';
import { firstDifference } from './testing/picture-compare.js';
import { BLACK } from './tile-pixels.js';
import { CELL_SIDE } from './tile-recipe.js';
import { drawSprite } from './tile-sprite.js';
import { townPicture } from './town-pictures.js';

it.each(STYLE_IDS)('is the picture of a village over a small town and that of a castle over a large one, but of a town in the world of today: %s', style => {
  const pairs = [['small', 'village'], ['large', style === 'modern' ? 'town' : 'castle']] as const;
  for (const [size, kind] of pairs) {
    expect(firstDifference(drawSprite(townPicture(size, style), BLACK, CELL_SIDE).pixels, drawPlace(kind, style).pixels)).toBeNull();
  }
});
