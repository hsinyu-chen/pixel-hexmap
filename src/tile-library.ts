import { COLONY_TILES } from './library/colony-tiles.js';
import { CYBERPUNK_TILES } from './library/cyberpunk-tiles.js';
import { EASTERN_TILES } from './library/eastern-tiles.js';
import { GOTHIC_TILES } from './library/gothic-tiles.js';
import { INFERNAL_TILES } from './library/infernal-tiles.js';
import { MEDIEVAL_TILES } from './library/medieval-tiles.js';
import { MEDIEVAL_VILLAGE } from './library/medieval-village.js';
import { MODERN_TILES } from './library/modern-tiles.js';
import { NATURE_TILES } from './library/nature-tiles.js';
import { OASIS_TILES } from './library/oasis-tiles.js';
import { SPACE_TILES } from './library/space-tiles.js';
import { STEAMPUNK_TILES } from './library/steampunk-tiles.js';
import { WASTELAND_TILES } from './library/wasteland-tiles.js';
import { WESTERN_TILES } from './library/western-tiles.js';
import { WESTERN_VILLAGE } from './library/western-village.js';
import { XIANXIA_TILES } from './library/xianxia-tiles.js';
import type { Village } from './library/village-parts.js';
import { withPictures } from './library/piece-pictures.js';
import { isBuiltinLook, type BuiltinTile, type TerrainTile } from './terrain-tile.js';
import type { TileRecipe } from './tile-recipe.js';
import { DEFAULT_TILE_SET, REGION_STAND_INS, TILE_SET_IDS, isVillageKind, type BuiltinTileId, type RegionTileId, type TileScale, type TileSetId, type TileStyle } from './tile-sets.js';

const TILES = {
  ...NATURE_TILES, ...MEDIEVAL_TILES, ...EASTERN_TILES, ...SPACE_TILES, ...MODERN_TILES, ...WASTELAND_TILES, ...GOTHIC_TILES,
  ...CYBERPUNK_TILES, ...XIANXIA_TILES, ...COLONY_TILES, ...STEAMPUNK_TILES, ...WESTERN_TILES, ...OASIS_TILES, ...INFERNAL_TILES,
};

/** The name of a built-in tile, which no file ever holds. */
export type LibraryTileName = keyof typeof TILES;

/** Every built-in tile, each written once. */
export const TILE_LIBRARY: Readonly<Record<LibraryTileName, TileRecipe>> = TILES;

const MEDIEVAL: Readonly<Record<RegionTileId, LibraryTileName>> = {
  grass: 'grass',
  farmland: 'farmland',
  forest: 'forest',
  hills: 'hills',
  mountain: 'mountain',
  road: 'cobbledRoad',
  track: 'dirtTrack',
  town: 'town',
  structure: 'castle',
  wall: 'stoneWall',
  gate: 'stoneGate',
  industry: 'mineWorks',
  ruins: 'castleRuins',
  sea: 'sea',
  lake: 'lake',
  river: 'river',
  beach: 'beach',
  desert: 'desert',
  snow: 'snow',
  swamp: 'swamp',
  barren: 'barren',
  void: 'void',
};

/** Which tile each style draws a kind of terrain with; one it leaves out is drawn as in medieval. */
const TILE_SETS: Readonly<Record<TileSetId, Readonly<Partial<Record<RegionTileId, LibraryTileName>>>>> = {
  medieval: MEDIEVAL,
  eastern: {
    grass: 'blossomMeadow',
    farmland: 'paddies',
    forest: 'bambooGrove',
    mountain: 'jadePeaks',
    road: 'slabRoad',
    town: 'tiledRoofs',
    structure: 'greatPalace',
    wall: 'tiledWall',
    gate: 'tiledGate',
    industry: 'kilns',
    ruins: 'shrineRuins',
    desert: 'poplarDesert',
    swamp: 'lotusMarsh',
  },
  space: {
    grass: 'violetMeadow',
    farmland: 'glasshouses',
    forest: 'glowForest',
    hills: 'violetHills',
    mountain: 'rustPeaks',
    road: 'lightWay',
    track: 'crawlerTrack',
    town: 'habDomes',
    structure: 'grandDome',
    wall: 'hullWall',
    gate: 'hullGate',
    industry: 'reactors',
    ruins: 'shipWreck',
    sea: 'glowSea',
    lake: 'glowLake',
    river: 'glowRiver',
    beach: 'lilacShore',
    desert: 'crystalDesert',
    snow: 'iceField',
    swamp: 'sporeMarsh',
    barren: 'craterField',
    void: 'deepSpace',
  },
  modern: {
    grass: 'park',
    farmland: 'fieldPlots',
    road: 'asphalt',
    track: 'gravelRoad',
    town: 'cityBlocks',
    structure: 'stadium',
    wall: 'concreteWall',
    gate: 'concreteGate',
    industry: 'factories',
    ruins: 'brokenCity',
    barren: 'emptyLot',
  },
  wasteland: {
    grass: 'witheredGrass',
    farmland: 'crackedField',
    forest: 'charredForest',
    hills: 'dryHills',
    mountain: 'rustCrags',
    road: 'brokenRoad',
    track: 'dustTrack',
    town: 'tinShacks',
    structure: 'bunkerFort',
    wall: 'scrapWall',
    gate: 'scrapGate',
    industry: 'oilField',
    ruins: 'steelSkeletons',
    sea: 'murkySea',
    lake: 'murkyLake',
    river: 'murkyRiver',
    beach: 'greyShore',
    desert: 'dustDesert',
    snow: 'ashSnow',
    swamp: 'toxicBog',
    barren: 'crackedClay',
  },
  gothic: {
    grass: 'graveMeadow',
    farmland: 'pumpkinField',
    forest: 'gnarledWoods',
    hills: 'moorHills',
    mountain: 'darkSpires',
    road: 'mossyRoad',
    track: 'muddyLane',
    town: 'spireTown',
    structure: 'cathedral',
    wall: 'darkWall',
    gate: 'darkGate',
    industry: 'clockworks',
    ruins: 'abbeyRuins',
    sea: 'moonlitSea',
    lake: 'moonlitLake',
    river: 'moonlitRiver',
    beach: 'paleShore',
    desert: 'ashDunes',
    snow: 'bleakSnow',
    swamp: 'mistMarsh',
    barren: 'scorchedEarth',
  },
  cyberpunk: {
    grass: 'neonPark',
    farmland: 'growRacks',
    forest: 'nightWoods',
    hills: 'slagHills',
    mountain: 'smogPeaks',
    road: 'neonRoad',
    track: 'backAlley',
    town: 'neonTowers',
    structure: 'arcology',
    wall: 'neonBarrier',
    gate: 'neonGate',
    industry: 'chipWorks',
    ruins: 'darkBlocks',
    sea: 'oilySea',
    lake: 'neonLake',
    river: 'runoffRiver',
    beach: 'litterShore',
    desert: 'solarDesert',
    snow: 'ashSnow',
    swamp: 'toxicBog',
    barren: 'dumpGround',
    void: 'cyberspace',
  },
  xianxia: {
    grass: 'spiritMeadow',
    farmland: 'herbGarden',
    forest: 'cloudPines',
    hills: 'cloudHills',
    mountain: 'immortalPeaks',
    road: 'jadeWay',
    town: 'cloudPalaces',
    structure: 'skyPalace',
    wall: 'jadeWall',
    gate: 'jadeGate',
    industry: 'alchemyCourt',
    ruins: 'fallenSect',
    sea: 'azureSea',
    lake: 'jadeLake',
    river: 'spiritRiver',
    desert: 'poplarDesert',
    snow: 'iceField',
    swamp: 'lotusMarsh',
    barren: 'oldBattlefield',
    void: 'seaOfClouds',
  },
  colony: {
    grass: 'mossField',
    farmland: 'hydroponics',
    forest: 'domedTrees',
    hills: 'dustHills',
    mountain: 'rustPeaks',
    road: 'landingStrip',
    track: 'roverTrack',
    town: 'colonyModules',
    structure: 'sealedBase',
    wall: 'colonyBarrier',
    gate: 'colonyGate',
    industry: 'iceWorks',
    ruins: 'breachedModules',
    sea: 'brineSea',
    lake: 'brineLake',
    river: 'meltRiver',
    beach: 'saltShore',
    desert: 'redDunes',
    snow: 'iceField',
    swamp: 'algaePools',
    barren: 'moonField',
    void: 'deepSpace',
  },
  steampunk: {
    grass: 'sootMeadow',
    farmland: 'steamPlough',
    forest: 'autumnWoods',
    hills: 'coalHills',
    mountain: 'ironPeaks',
    road: 'settRoad',
    track: 'cartRoad',
    town: 'brickTown',
    structure: 'greatWorks',
    wall: 'rivetedWall',
    gate: 'rivetedGate',
    industry: 'steamWorks',
    ruins: 'burstWorks',
    sea: 'ironSea',
    lake: 'ironLake',
    river: 'ironRiver',
    beach: 'greyShore',
    barren: 'slagHeaps',
  },
  western: {
    grass: 'goldenPrairie',
    farmland: 'cattleRanch',
    forest: 'cottonwoods',
    hills: 'paintedHills',
    mountain: 'redButtes',
    road: 'wagonRoad',
    track: 'wagonTrail',
    town: 'frontierTown',
    structure: 'cavalryFort',
    wall: 'palisade',
    gate: 'timberGate',
    industry: 'miningCamp',
    ruins: 'ghostTown',
    river: 'muddyRiver',
    desert: 'saguaroDesert',
    snow: 'highCountry',
    swamp: 'bayou',
    barren: 'alkaliFlat',
  },
  oasis: {
    grass: 'oasisGrass',
    farmland: 'dateGrove',
    forest: 'palmWoods',
    hills: 'sandHills',
    mountain: 'mesas',
    road: 'tiledRoad',
    track: 'caravanTrack',
    town: 'domeCity',
    structure: 'sultansPalace',
    wall: 'mudWall',
    gate: 'mudGate',
    industry: 'quarry',
    ruins: 'buriedTemple',
    sea: 'warmSea',
    lake: 'oasisLake',
    river: 'greatRiver',
    desert: 'goldDunes',
    barren: 'crackedClay',
  },
  infernal: {
    grass: 'bloodMoor',
    farmland: 'boneField',
    forest: 'emberWoods',
    hills: 'ashHills',
    mountain: 'volcanoes',
    road: 'skullRoad',
    track: 'cinderTrack',
    town: 'demonTown',
    structure: 'demonCastle',
    wall: 'obsidianWall',
    gate: 'obsidianGate',
    industry: 'soulForge',
    ruins: 'fallenKeep',
    sea: 'lavaSea',
    lake: 'bloodLake',
    river: 'lavaRiver',
    beach: 'cinderShore',
    desert: 'scorchedDunes',
    snow: 'ashSnow',
    swamp: 'cursedMire',
    barren: 'hellGround',
    void: 'abyss',
  },
};

/** Where a map shows single houses, what each style that has looks of its own for that draws a kind of terrain with; one it leaves out is drawn as on any other map. */
const VILLAGES: Readonly<Partial<Record<TileSetId, Village>>> = { medieval: MEDIEVAL_VILLAGE, western: WESTERN_VILLAGE };

/** What a map in a style draws a terrain of `kind` with. */
export function tileIn({ set = DEFAULT_TILE_SET, scale = 'region' }: TileStyle, kind: BuiltinTileId): TileRecipe {
  const drawn = isVillageKind(kind) ? REGION_STAND_INS[kind] : kind;
  if (typeof set === 'object') {
    const own = set[kind] ?? (scale === 'region' ? set[drawn] : undefined);
    return own ? withPictures(own) : tileIn({ scale }, kind);
  }
  const inVillage = scale === 'village' ? VILLAGES[set]?.[kind] : undefined;
  if (inVillage) return inVillage;
  if (scale === 'village' && isVillageKind(kind)) return MEDIEVAL_VILLAGE[kind];
  return TILE_LIBRARY[TILE_SETS[set][drawn] ?? MEDIEVAL[drawn]];
}

/** Whether `tile` is a look that another style draws with another picture on a map of `scale`. */
export function variesByStyle(tile: TerrainTile | undefined, scale: TileScale): tile is BuiltinTile {
  return isBuiltinLook(tile) && new Set(TILE_SET_IDS.map(set => tileIn({ set, scale }, tile.kind))).size > 1;
}
