import { BUILTIN_TILE_IDS, UNKNOWN_TILE_SET, isTileSetId, type BuiltinTileId, type TileSetId, type TileStyle } from './tile-sets.js';
import { readTileParams, readTileRecipe, type TileParams, type TileProblem, type WrittenRecipe } from './tile-recipe.js';
import { isRecord } from './tile-values.js';

/** The looks a terrain can take by name: the built-in ones, and its colour of the palette. */
export const TILE_KINDS = ['plain', ...BUILTIN_TILE_IDS] as const;
export type TileKind = typeof TILE_KINDS[number];

/** A look by its name, with what is changed of it. */
export interface KindTile extends TileParams {
  readonly kind: TileKind;
  /** The style it is drawn in; that of the map without one. */
  readonly set?: TileSetId;
}

/** A look by its name other than the plain colour. */
export type BuiltinTile = KindTile & { readonly kind: BuiltinTileId };

/** How a terrain is drawn: by a name, or by a recipe of its own; null for a name or a recipe that cannot be read. */
export type TerrainTile = KindTile | WrittenRecipe | null;

/** What is said of a value that names no look. */
export const UNKNOWN_TILE_KIND = `No tile has this name; there are ${TILE_KINDS.join(', ')}.`;

export function isTileKind(value: unknown): value is TileKind {
  return TILE_KINDS.some(kind => kind === value);
}

/** Whether `tile` is a recipe of the terrain's own, or anything else written there that cannot be read, and not a look by its name; a terrain without a tile is `plain`. */
export function isOwnLook(tile: TerrainTile | undefined): tile is WrittenRecipe | null {
  return tile === null || (tile !== undefined && !('kind' in tile));
}

/** Whether `tile` is one of the built-in looks: neither the terrain's own nor the plain colour, which a terrain without a tile has. */
export function isBuiltinLook(tile: TerrainTile | undefined): tile is BuiltinTile {
  return tile !== undefined && !isOwnLook(tile) && tile.kind !== 'plain';
}

/** The style a terrain with a look by its name is drawn in on a map in the style `map`. */
export function styleOf({ set }: KindTile, map: TileStyle): TileStyle {
  return set === undefined ? map : { ...map, set };
}

/** The tile `raw`, plain data, describes, with what is wrong in it: a name, a mapping with its name under `kind`, or a recipe. */
export function readTerrainTile(raw: unknown): { readonly tile: TerrainTile; readonly problems: readonly TileProblem[] } {
  if (typeof raw === 'string') return isTileKind(raw) ? { tile: { kind: raw }, problems: [] } : { tile: null, problems: [{ path: [], message: UNKNOWN_TILE_KIND }] };
  if (!isRecord(raw) || !Object.hasOwn(raw, 'kind')) {
    const { recipe, problems } = readTileRecipe(raw);
    return { tile: recipe, problems };
  }
  const { kind } = raw;
  if (!isTileKind(kind)) return { tile: null, problems: [{ path: ['kind'], message: UNKNOWN_TILE_KIND }] };
  const { params, problems } = readTileParams(raw);
  const set = Object.hasOwn(raw, 'set') ? raw['set'] ?? null : null;
  if (set === null) return { tile: { kind, ...params }, problems };
  if (!isTileSetId(set)) return { tile: { kind, ...params }, problems: [{ path: ['set'], message: UNKNOWN_TILE_SET }, ...problems] };
  return { tile: { kind, set, ...params }, problems };
}
