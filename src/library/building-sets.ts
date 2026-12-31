import type { OwnBuildingKind, PlaceKind } from '../place-kinds.js';
import type { StyleId } from '../styles.js';
import type { TilePicture } from '../tile-recipe.js';
import { BUILDING_PAINTS } from './building-paints.js';
import { CURVED_BUILDINGS } from './curved-buildings.js';
import { DOMED_BUILDINGS } from './domed-buildings.js';
import { FLAT_BUILDINGS } from './flat-buildings.js';
import { GABLED_BUILDINGS } from './gabled-buildings.js';
import { FIRELIGHT, LAMPLIGHT, pixelPicture } from './tile-parts.js';

/** The buildings that a set has, some of which are places too: those have a building in every style, where the picture of the place is the same in most. */
type SetKind = OwnBuildingKind | Extract<PlaceKind, 'market' | 'pavilion' | 'mill' | 'station'>;
/** The rows of a picture of each, at most 32 pixels wide and 36 high, in letters that each style has its own colours for. */
export type BuildingSet = Readonly<Record<SetKind, readonly string[]>>;

const SET_OF: Readonly<Record<StyleId, BuildingSet>> = {
  medieval: GABLED_BUILDINGS,
  eastern: CURVED_BUILDINGS,
  xianxia: CURVED_BUILDINGS,
  oasis: DOMED_BUILDINGS,
  steampunk: GABLED_BUILDINGS,
  western: GABLED_BUILDINGS,
  modern: FLAT_BUILDINGS,
  cyberpunk: FLAT_BUILDINGS,
  space: FLAT_BUILDINGS,
  colony: FLAT_BUILDINGS,
  wasteland: GABLED_BUILDINGS,
  gothic: GABLED_BUILDINGS,
  infernal: GABLED_BUILDINGS,
  ironfaith: GABLED_BUILDINGS,
};

const LAMPS = { k: LAMPLIGHT, K: LAMPLIGHT };
const FORGE = { k: LAMPLIGHT, x: FIRELIGHT.edge, y: FIRELIGHT.flame, K: FIRELIGHT.heart };

export function isInSets(kind: PlaceKind | OwnBuildingKind): kind is SetKind {
  return kind in GABLED_BUILDINGS;
}

export function builtPicture(kind: SetKind, style: StyleId): TilePicture {
  const rows = SET_OF[style][kind];
  const used = new Set(rows.join(''));
  const only = (all: Readonly<Record<string, string>>) => Object.fromEntries(Object.entries(all).filter(([letter]) => used.has(letter)));
  return pixelPicture(only(BUILDING_PAINTS[style]), rows, only(kind === 'smithy' ? FORGE : LAMPS));
}
