import { COLONY_TOWNS } from './library/colony-towns.js';
import { CYBERPUNK_TOWNS } from './library/cyberpunk-towns.js';
import { EASTERN_TOWNS } from './library/eastern-towns.js';
import { GOTHIC_TOWNS } from './library/gothic-towns.js';
import { INFERNAL_TOWNS } from './library/infernal-towns.js';
import { IRONFAITH_TOWNS } from './library/ironfaith-towns.js';
import { MODERN_TOWNS } from './library/modern-towns.js';
import { OASIS_TOWNS } from './library/oasis-towns.js';
import type { Places } from './library/place-parts.js';
import { SHARED_TOWNS } from './library/shared-towns.js';
import { SPACE_TOWNS } from './library/space-towns.js';
import { STEAMPUNK_TOWNS } from './library/steampunk-towns.js';
import { WASTELAND_TOWNS } from './library/wasteland-towns.js';
import { WESTERN_TOWNS } from './library/western-towns.js';
import { XIANXIA_TOWNS } from './library/xianxia-towns.js';
import type { StyleId } from './styles.js';
import type { TilePicture } from './tile-recipe.js';

/** What each style draws over its towns from far away; one it leaves out is the shared picture. Whoever draws a map has these, but not those of all other places. */
const TOWNS: Readonly<Record<StyleId, Places>> = {
  medieval: {},
  eastern: EASTERN_TOWNS,
  xianxia: XIANXIA_TOWNS,
  oasis: OASIS_TOWNS,
  steampunk: STEAMPUNK_TOWNS,
  western: WESTERN_TOWNS,
  modern: MODERN_TOWNS,
  cyberpunk: CYBERPUNK_TOWNS,
  space: SPACE_TOWNS,
  colony: COLONY_TOWNS,
  wasteland: WASTELAND_TOWNS,
  gothic: GOTHIC_TOWNS,
  infernal: INFERNAL_TOWNS,
  ironfaith: IRONFAITH_TOWNS,
};

/** The picture over a small or a large town of `style`: a large one has a castle, but for a style that has a town here. */
export function townPicture(size: 'small' | 'large', style: StyleId): TilePicture {
  const { village = SHARED_TOWNS.village, castle = SHARED_TOWNS.castle, town = castle } = TOWNS[style];
  return size === 'small' ? village : town;
}
