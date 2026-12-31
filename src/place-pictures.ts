import { builtPicture, isInSets } from './library/building-sets.js';
import { COLONY_PLACES } from './library/colony-places.js';
import { CYBERPUNK_PLACES } from './library/cyberpunk-places.js';
import { EASTERN_PLACES } from './library/eastern-places.js';
import { GOTHIC_PLACES } from './library/gothic-places.js';
import { INFERNAL_PLACES } from './library/infernal-places.js';
import { IRONFAITH_PLACES } from './library/ironfaith-places.js';
import { MODERN_PLACES } from './library/modern-places.js';
import { OASIS_PLACES } from './library/oasis-places.js';
import type { Places } from './library/place-parts.js';
import { SHARED_PLACES } from './library/shared-places.js';
import { SPACE_PLACES } from './library/space-places.js';
import { STEAMPUNK_PLACES } from './library/steampunk-places.js';
import { WASTELAND_PLACES } from './library/wasteland-places.js';
import { WESTERN_PLACES } from './library/western-places.js';
import { XIANXIA_PLACES } from './library/xianxia-places.js';
import type { BuildingKind, PlaceKind } from './place-kinds.js';
import type { StyleId } from './styles.js';
import type { TilePicture } from './tile-recipe.js';

/** What each style draws places with; a kind it leaves out has the shared picture, which is how `medieval` draws all of them. */
const PLACES: Readonly<Record<StyleId, Places>> = {
  medieval: {},
  eastern: EASTERN_PLACES,
  xianxia: XIANXIA_PLACES,
  oasis: OASIS_PLACES,
  steampunk: STEAMPUNK_PLACES,
  western: WESTERN_PLACES,
  modern: MODERN_PLACES,
  cyberpunk: CYBERPUNK_PLACES,
  space: SPACE_PLACES,
  colony: COLONY_PLACES,
  wasteland: WASTELAND_PLACES,
  gothic: GOTHIC_PLACES,
  infernal: INFERNAL_PLACES,
  ironfaith: IRONFAITH_PLACES,
};

export function placePicture(kind: PlaceKind, style: StyleId): TilePicture {
  return PLACES[style][kind] ?? SHARED_PLACES[kind];
}

export function buildingPicture(kind: BuildingKind, style: StyleId): TilePicture {
  return isInSets(kind) ? builtPicture(kind, style) : placePicture(kind, style);
}
