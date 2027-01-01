import { bridgeOf } from './library/bridges.js';
import { ferryOf } from './library/ferries.js';
import { COLONY_TILES } from './library/colony-tiles.js';
import { COLONY_VILLAGE } from './library/colony-village.js';
import { CYBERPUNK_TILES } from './library/cyberpunk-tiles.js';
import { CYBERPUNK_VILLAGE } from './library/cyberpunk-village.js';
import { EASTERN_TILES } from './library/eastern-tiles.js';
import { EASTERN_VILLAGE } from './library/eastern-village.js';
import { GOTHIC_TILES } from './library/gothic-tiles.js';
import { GOTHIC_VILLAGE } from './library/gothic-village.js';
import { INFERNAL_TILES } from './library/infernal-tiles.js';
import { INFERNAL_VILLAGE } from './library/infernal-village.js';
import { IRONFAITH_TILES } from './library/ironfaith-tiles.js';
import { IRONFAITH_VILLAGE } from './library/ironfaith-village.js';
import { MEDIEVAL_TILES } from './library/medieval-tiles.js';
import { MEDIEVAL_VILLAGE } from './library/medieval-village.js';
import { MODERN_TILES } from './library/modern-tiles.js';
import { MODERN_VILLAGE } from './library/modern-village.js';
import { OASIS_TILES } from './library/oasis-tiles.js';
import { OASIS_VILLAGE } from './library/oasis-village.js';
import { SPACE_TILES } from './library/space-tiles.js';
import { SPACE_VILLAGE } from './library/space-village.js';
import { STEAMPUNK_TILES } from './library/steampunk-tiles.js';
import { STEAMPUNK_VILLAGE } from './library/steampunk-village.js';
import { WASTELAND_TILES } from './library/wasteland-tiles.js';
import { WASTELAND_VILLAGE } from './library/wasteland-village.js';
import { WESTERN_TILES } from './library/western-tiles.js';
import { WESTERN_VILLAGE } from './library/western-village.js';
import { XIANXIA_TILES } from './library/xianxia-tiles.js';
import { XIANXIA_VILLAGE } from './library/xianxia-village.js';
import type { Village } from './library/village-parts.js';
import { VILLAS } from './library/villas.js';
import { withPictures } from './library/piece-pictures.js';
import { isBuiltinLook, type BuiltinLook, type TerrainLook } from './looks.js';
import type { BuildingKind } from './place-kinds.js';
import { buildingPicture } from './place-pictures.js';
import type { TileParams, TileRecipe } from './tile-recipe.js';
import { DEFAULT_STYLE, REGION_STAND_INS, STYLE_IDS, VILLAGE_STAND_INS, isStyleId, isVillageKind, type MapScale, type Style, type StyleAndScale, type StyleId, type TerrainKind } from './styles.js';

/** What the recipes of a kind have in every style that does not say otherwise: how what lies loose or runs out spills over the land beside it, and that a river runs up between mountains, where other waters lie flat. */
const KIND_PARAMS: Readonly<Partial<Record<TerrainKind, TileParams>>> = {
  snow: { spill: 'far', splash: 'much' },
  beach: { spill: 'wide', splash: 'some' },
  desert: { spill: 'wide', splash: 'some' },
  barren: { spill: 'wide', splash: 'some' },
  swamp: { spill: 'wide', splash: 'some', fringe: 'round' },
  river: { climb: 'natural' },
};

/** What each style draws the kinds of terrain with. */
const STYLES = Object.fromEntries(Object.entries({
  medieval: MEDIEVAL_TILES,
  eastern: EASTERN_TILES,
  xianxia: XIANXIA_TILES,
  oasis: OASIS_TILES,
  steampunk: STEAMPUNK_TILES,
  western: WESTERN_TILES,
  modern: MODERN_TILES,
  cyberpunk: CYBERPUNK_TILES,
  space: SPACE_TILES,
  colony: COLONY_TILES,
  wasteland: WASTELAND_TILES,
  gothic: GOTHIC_TILES,
  infernal: INFERNAL_TILES,
  ironfaith: IRONFAITH_TILES,
} satisfies Record<StyleId, Style & { readonly road: TileRecipe }>).map(([id, style]: [string, Style & { readonly road: TileRecipe }]): [string, Style] => {
  const bridge = bridgeOf(id as StyleId, style.road);
  return [id, { ...withKindParams(style), villas: VILLAS[id as StyleId], bridge, ferry: ferryOf(id as StyleId, style.lake ?? MEDIEVAL_TILES.lake, bridge) }];
})) as Readonly<Record<StyleId, Style>>;

function withKindParams<S extends Style | Village>(style: S): S {
  return Object.fromEntries(Object.entries(style).map(([kind, recipe]) => [kind, kind in KIND_PARAMS ? { ...KIND_PARAMS[kind as TerrainKind], ...recipe } : recipe])) as S;
}

/** What each style draws a kind of terrain with where a map shows single houses; one it leaves out is drawn as on any other map. */
const VILLAGES = Object.fromEntries(Object.entries({
  medieval: MEDIEVAL_VILLAGE,
  eastern: EASTERN_VILLAGE,
  xianxia: XIANXIA_VILLAGE,
  oasis: OASIS_VILLAGE,
  steampunk: STEAMPUNK_VILLAGE,
  western: WESTERN_VILLAGE,
  modern: MODERN_VILLAGE,
  cyberpunk: CYBERPUNK_VILLAGE,
  space: SPACE_VILLAGE,
  colony: COLONY_VILLAGE,
  wasteland: WASTELAND_VILLAGE,
  gothic: GOTHIC_VILLAGE,
  infernal: INFERNAL_VILLAGE,
  ironfaith: IRONFAITH_VILLAGE,
} satisfies Record<StyleId, Village>).map(([id, village]): [string, Village] => [id, withKindParams(village)])) as Readonly<Record<StyleId, Village>>;

/** What a map in a style draws a terrain of `kind` with. */
export function recipeIn({ style = DEFAULT_STYLE, scale = 'region' }: StyleAndScale, kind: TerrainKind): TileRecipe {
  const larger = scale === 'village' ? VILLAGE_STAND_INS[kind] : undefined;
  if (larger) return recipeIn({ style, scale }, larger);
  const drawn = isVillageKind(kind) ? REGION_STAND_INS[kind] : kind;
  if (typeof style === 'object') {
    const own = style[kind] ?? (scale === 'region' ? style[drawn] : undefined);
    return own ? withPictures(own) : recipeIn({ scale }, kind);
  }
  const inVillage = scale === 'village' ? VILLAGES[style][kind] : undefined;
  if (inVillage) return inVillage;
  return STYLES[style][drawn] ?? STYLES[DEFAULT_STYLE][drawn]!;
}

/** How much there is of something that stands once in each cell. */
const ONE_EACH = 5;
/** What {@link buildingIn} gave, by the `structure` that it is in place of and the building: the same object each time. */
const BUILDINGS = new WeakMap<TileRecipe, Map<string, TileRecipe>>();

/** What a map in a style draws a `structure` with that is a `building`: the ground around it is that of the style's own. */
export function buildingIn(map: StyleAndScale, building: BuildingKind): TileRecipe {
  const structure = recipeIn(map, 'structure');
  const known = BUILDINGS.get(structure) ?? new Map<string, TileRecipe>();
  BUILDINGS.set(structure, known);
  const style = isStyleId(map.style) ? map.style : DEFAULT_STYLE;
  const recipe = known.get(`${style} ${building}`) ?? { ...structure, props: [{ name: building, amount: structure.props[0]?.amount ?? ONE_EACH, grows: false, ...buildingPicture(building, style) }] };
  known.set(`${style} ${building}`, recipe);
  return recipe;
}

/** Whether `look` is one that another style draws with another picture on a map of `scale`. */
export function variesByStyle(look: TerrainLook, scale: MapScale): look is BuiltinLook {
  if (!isBuiltinLook(look)) return false;
  const kind = typeof look === 'string' ? look : look.kind;
  return new Set(STYLE_IDS.map(style => recipeIn({ style, scale }, kind))).size > 1;
}
