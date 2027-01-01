import type { TileRecipe, WrittenRecipe } from './tile-recipe.js';
import { isRecord } from './tile-values.js';

/** The kinds of terrain there is a look for, in the order they are offered. */
export const TERRAIN_KINDS = [
  'grass', 'farmland', 'garden', 'forest', 'hills', 'mountain', 'road', 'track', 'bridge', 'ferry', 'square', 'town', 'city', 'villas', 'structure', 'manor', 'wall', 'gate', 'fence', 'graveyard', 'industry', 'ruins',
  'sea', 'lake', 'river', 'beach', 'desert', 'snow', 'swamp', 'barren', 'void',
] as const;
export type TerrainKind = typeof TERRAIN_KINDS[number];

/** What each kind that only a map with single houses can show is drawn as on any other. */
export const REGION_STAND_INS = { garden: 'farmland', square: 'town', fence: 'wall', graveyard: 'ruins' } as const satisfies Partial<Record<TerrainKind, TerrainKind>>;
export type VillageKind = keyof typeof REGION_STAND_INS;
export type RegionKind = Exclude<TerrainKind, VillageKind>;

/** What a kind too large for a map with single houses is drawn as on one. */
export const VILLAGE_STAND_INS: Readonly<Partial<Record<TerrainKind, TerrainKind>>> = { city: 'town' };

export function isVillageKind(kind: string): kind is VillageKind {
  return Object.hasOwn(REGION_STAND_INS, kind);
}

/** The kinds of terrain with room for a house on them: those that nobody built and that are no water, and a city. */
const LAND_KINDS: readonly string[] = ['grass', 'farmland', 'garden', 'forest', 'hills', 'mountain', 'city', 'graveyard', 'beach', 'desert', 'snow', 'swamp', 'barren'] satisfies TerrainKind[];

/** Whether the terrain a look by the name `kind` is of is land that houses can stand on; the plain colour is, not knowing what it is of. */
export function isLandKind(kind: string): boolean {
  return kind === 'plain' || LAND_KINDS.includes(kind);
}

/** The styles a map can be drawn in, in the order they are offered. */
export const STYLE_IDS = ['medieval', 'eastern', 'xianxia', 'oasis', 'steampunk', 'western', 'modern', 'cyberpunk', 'space', 'colony', 'wasteland', 'gothic', 'infernal', 'ironfaith'] as const;
export type StyleId = typeof STYLE_IDS[number];

/** The style of a map that names none. */
export const DEFAULT_STYLE: StyleId = 'medieval';

export function isStyleId(value: unknown): value is StyleId {
  return STYLE_IDS.some(id => id === value);
}

/** What is said of a value that names no style. */
export const UNKNOWN_STYLE = `No style has this name; there are ${STYLE_IDS.join(', ')}.`;

/** What a built-in style draws each kind of terrain with; one it leaves out is drawn as in {@link DEFAULT_STYLE}. */
export type Style = Readonly<Partial<Record<RegionKind, TileRecipe>>>;

/** A style of one's own: a recipe for each kind of terrain. One it leaves out is drawn as in {@link DEFAULT_STYLE}. */
export type OwnStyle = Readonly<Partial<Record<TerrainKind, WrittenRecipe>>>;

/** How large the things a map shows are: a settlement in a few cells of it, or a house in one. */
export const MAP_SCALES = ['region', 'village'] as const;
export type MapScale = typeof MAP_SCALES[number];

/** What decides which picture a kind of terrain is drawn with: {@link DEFAULT_STYLE} and a region where it says nothing. */
export interface StyleAndScale {
  readonly style?: StyleId | OwnStyle;
  readonly scale?: MapScale;
}

/** Throws where `style` names what does not exist. */
export function assertStyle({ style, scale }: StyleAndScale): void {
  if (scale !== undefined && !MAP_SCALES.includes(scale)) throw new Error(`"${String(scale)}": No scale has this name; there are ${MAP_SCALES.join(', ')}.`);
  if (style === undefined || isStyleId(style)) return;
  if (!isRecord(style)) throw new Error(`"${String(style)}": ${UNKNOWN_STYLE}`);
  const unknown = Object.keys(style).find(kind => !TERRAIN_KINDS.some(id => id === kind));
  if (unknown !== undefined) throw new Error(`"${unknown}", in a style of its own: No kind of terrain has this name; there are ${TERRAIN_KINDS.join(', ')}.`);
}

/** The kinds of terrain offered for a map of `scale`. */
export function kindsAt(scale: MapScale): readonly TerrainKind[] {
  return TERRAIN_KINDS.filter(kind => (scale === 'village' ? !(kind in VILLAGE_STAND_INS) : !isVillageKind(kind)));
}
