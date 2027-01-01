import type { StyleId } from '../styles.js';
import type { TileRecipe } from '../tile-recipe.js';
import { EASTERN_VILLAS } from './eastern-villas.js';
import { MEDIEVAL_VILLAS } from './medieval-villas.js';
import { MODERN_VILLAS } from './modern-villas.js';
import { OASIS_VILLAS } from './oasis-villas.js';
import { XIANXIA_VILLAS } from './xianxia-villas.js';
import { STEAMPUNK_VILLAS } from './steampunk-villas.js';
import { WESTERN_VILLAS } from './western-villas.js';
import { GOTHIC_VILLAS } from './gothic-villas.js';
import { CYBERPUNK_VILLAS } from './cyberpunk-villas.js';
import { SPACE_VILLAS } from './space-villas.js';
import { COLONY_VILLAS } from './colony-villas.js';
import { WASTELAND_VILLAS } from './wasteland-villas.js';
import { INFERNAL_VILLAS } from './infernal-villas.js';
import { IRONFAITH_VILLAS } from './ironfaith-villas.js';

/** The homes of the rich in each style, each on a plot of its own. */
export const VILLAS: Readonly<Record<StyleId, TileRecipe>> = {
  medieval: MEDIEVAL_VILLAS,
  eastern: EASTERN_VILLAS,
  xianxia: XIANXIA_VILLAS,
  oasis: OASIS_VILLAS,
  modern: MODERN_VILLAS,
  steampunk: STEAMPUNK_VILLAS,
  western: WESTERN_VILLAS,
  gothic: GOTHIC_VILLAS,
  cyberpunk: CYBERPUNK_VILLAS,
  space: SPACE_VILLAS,
  colony: COLONY_VILLAS,
  wasteland: WASTELAND_VILLAS,
  infernal: INFERNAL_VILLAS,
  ironfaith: IRONFAITH_VILLAS,
};
