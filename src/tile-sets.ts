import type { TileRecipe, WrittenRecipe } from './tile-recipe.js';
import { isRecord } from './tile-values.js';

/** The kinds of terrain there is a look for, in the order they are offered. */
export const BUILTIN_TILE_IDS = [
  'grass', 'farmland', 'garden', 'forest', 'hills', 'mountain', 'road', 'track', 'square', 'town', 'city', 'structure', 'manor', 'wall', 'gate', 'fence', 'graveyard', 'industry', 'ruins',
  'sea', 'lake', 'river', 'beach', 'desert', 'snow', 'swamp', 'barren', 'void',
] as const;
export type BuiltinTileId = typeof BUILTIN_TILE_IDS[number];

/** What each kind that only a map with single houses can show is drawn as on any other. */
export const REGION_STAND_INS = { garden: 'farmland', square: 'town', fence: 'wall', graveyard: 'ruins' } as const satisfies Partial<Record<BuiltinTileId, BuiltinTileId>>;
export type VillageTileId = keyof typeof REGION_STAND_INS;
export type RegionTileId = Exclude<BuiltinTileId, VillageTileId>;

/** What a kind too large for a map with single houses is drawn as on one. */
export const VILLAGE_STAND_INS: Readonly<Partial<Record<BuiltinTileId, BuiltinTileId>>> = { city: 'town' };

export function isVillageKind(kind: string): kind is VillageTileId {
  return Object.hasOwn(REGION_STAND_INS, kind);
}

/** The kinds of terrain with room for a house on them: those that nobody built and that are no water, and a city. */
const LAND_KINDS: readonly string[] = ['grass', 'farmland', 'garden', 'forest', 'hills', 'mountain', 'city', 'graveyard', 'beach', 'desert', 'snow', 'swamp', 'barren'] satisfies BuiltinTileId[];

/** Whether the terrain a look by the name `kind` is of is land that houses can stand on; the plain colour is, not knowing what it is of. */
export function isLandKind(kind: string): boolean {
  return kind === 'plain' || LAND_KINDS.includes(kind);
}

/** The styles a map can be drawn in, in the order they are offered. */
export const TILE_SET_IDS = ['medieval', 'eastern', 'xianxia', 'oasis', 'steampunk', 'western', 'modern', 'cyberpunk', 'space', 'colony', 'wasteland', 'gothic', 'infernal', 'ironfaith'] as const;
export type TileSetId = typeof TILE_SET_IDS[number];

/** The style of a map that names none. */
export const DEFAULT_TILE_SET: TileSetId = 'medieval';

export function isTileSetId(value: unknown): value is TileSetId {
  return TILE_SET_IDS.some(id => id === value);
}

/** What is said of a value that names no style. */
export const UNKNOWN_TILE_SET = `No style has this name; there are ${TILE_SET_IDS.join(', ')}.`;

/** What a built-in style draws each kind of terrain with; one it leaves out is drawn as in {@link DEFAULT_TILE_SET}. */
export type Style = Readonly<Partial<Record<RegionTileId, TileRecipe>>>;

/** A style of one's own: a recipe for each kind of terrain. One it leaves out is drawn as in {@link DEFAULT_TILE_SET}. */
export type OwnTileSet = Readonly<Partial<Record<BuiltinTileId, WrittenRecipe>>>;

/** How large the things a map shows are: a settlement in a few cells of it, or a house in one. */
export const TILE_SCALES = ['region', 'village'] as const;
export type TileScale = typeof TILE_SCALES[number];

/** What decides which picture a kind of terrain is drawn with: {@link DEFAULT_TILE_SET} and a region where it says nothing. */
export interface TileStyle {
  readonly set?: TileSetId | OwnTileSet;
  readonly scale?: TileScale;
}

/** Throws where `style` names what does not exist. */
export function assertTileStyle({ set, scale }: TileStyle): void {
  if (scale !== undefined && !TILE_SCALES.includes(scale)) throw new Error(`"${String(scale)}": No scale has this name; there are ${TILE_SCALES.join(', ')}.`);
  if (set === undefined || isTileSetId(set)) return;
  if (!isRecord(set)) throw new Error(`"${String(set)}": ${UNKNOWN_TILE_SET}`);
  const unknown = Object.keys(set).find(kind => !BUILTIN_TILE_IDS.some(id => id === kind));
  if (unknown !== undefined) throw new Error(`"${unknown}", in a style of its own: No kind of terrain has this name; there are ${BUILTIN_TILE_IDS.join(', ')}.`);
}

/** The kinds of terrain offered for a map of `scale`. */
export function kindsAt(scale: TileScale): readonly BuiltinTileId[] {
  return BUILTIN_TILE_IDS.filter(kind => (scale === 'village' ? !(kind in VILLAGE_STAND_INS) : !isVillageKind(kind)));
}
