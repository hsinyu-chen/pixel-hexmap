import { BUILDING_KINDS, isBuildingKind, type BuildingKind } from './place-kinds.js';
import { TERRAIN_KINDS, UNKNOWN_STYLE, isStyleId, type StyleAndScale, type StyleId, type TerrainKind } from './styles.js';
import { readTileParams, readTileRecipe, type TileParams, type TileProblem, type WrittenRecipe } from './tile-recipe.js';
import { isRecord } from './tile-values.js';

/** The kinds a look can be of: those of terrain, and `plain`, its colour of the palette. */
export const LOOK_KINDS = ['plain', ...TERRAIN_KINDS] as const;
export type LookKind = typeof LOOK_KINDS[number];

/** A look by its kind, with what is changed of it. */
export interface KindLook extends TileParams {
  readonly kind: LookKind;
  /** The style it is drawn in; that of the map without one. */
  readonly style?: StyleId;
  /** Which building a `structure` is; the large one of its style without this. */
  readonly building?: BuildingKind;
}

/** How a terrain is drawn: by the name of a kind, by one with what is changed of it, or by a recipe of its own. */
export type Look = LookKind | KindLook | WrittenRecipe;

/** One of the built-in looks: any by its kind other than the plain colour. */
export type BuiltinLook = TerrainKind | (KindLook & { readonly kind: TerrainKind });

/** What the looks of a map can have: a look, null for one that could not be read, or nothing. Both of these are one plain colour. */
export type TerrainLook = Look | null | undefined;

/** What is said of a value that names no look. */
export const UNKNOWN_LOOK = `No look has this name; there are ${LOOK_KINDS.join(', ')}.`;

/** What is said of a value that names no building. */
export const UNKNOWN_BUILDING = `No building has this name; there are ${BUILDING_KINDS.join(', ')}.`;

export function isLookKind(value: unknown): value is LookKind {
  return LOOK_KINDS.some(kind => kind === value);
}

/** Whether `look` is a recipe of the terrain's own, or null for one that could not be read, and not a look by its kind; a terrain without a look is `plain`. */
export function isOwnLook(look: TerrainLook): look is WrittenRecipe | null {
  return look === null || (typeof look === 'object' && !('kind' in look));
}

/** Whether `look` is one of the built-in looks: neither the terrain's own nor the plain colour, which a terrain without a look has. */
export function isBuiltinLook(look: TerrainLook): look is BuiltinLook {
  return look !== undefined && !isOwnLook(look) && (typeof look === 'string' ? look : look.kind) !== 'plain';
}

/** The style a terrain with a look by its kind is drawn in on a map in the style `map`. */
export function styleOf({ style }: KindLook, map: StyleAndScale): StyleAndScale {
  return style === undefined ? map : { ...map, style };
}

/** The look that `raw`, plain data, describes, with what is wrong in it: a name, a mapping with its name under `kind`, or a recipe. A name comes back as a mapping too; null for what cannot be read. */
export function readLook(raw: unknown): { readonly look: KindLook | WrittenRecipe | null; readonly problems: readonly TileProblem[] } {
  if (typeof raw === 'string') return isLookKind(raw) ? { look: { kind: raw }, problems: [] } : { look: null, problems: [{ path: [], message: UNKNOWN_LOOK }] };
  if (!isRecord(raw) || !Object.hasOwn(raw, 'kind')) {
    const { recipe, problems } = readTileRecipe(raw);
    return { look: recipe, problems };
  }
  const { kind } = raw;
  if (!isLookKind(kind)) return { look: null, problems: [{ path: ['kind'], message: UNKNOWN_LOOK }] };
  const { params, problems } = readTileParams(raw);
  const said = (key: 'style' | 'building') => (Object.hasOwn(raw, key) ? raw[key] ?? null : null);
  const [style, building] = [said('style'), said('building')];
  const isOfStyle = isStyleId(style);
  const isBuilding = kind === 'structure' && isBuildingKind(building);
  return {
    look: { kind, ...(isOfStyle && { style }), ...(isBuilding && { building }), ...params },
    problems: [
      ...(style === null || isOfStyle ? [] : [{ path: ['style'], message: UNKNOWN_STYLE }]),
      ...(building === null || isBuilding ? [] : [{ path: ['building'], message: kind === 'structure' ? UNKNOWN_BUILDING : 'Only a `structure` can be a building.' }]),
      ...problems,
    ],
  };
}
