import type { HexMap } from '../hex-map.js';
import type { TerrainLook } from '../looks.js';
import type { TerrainKind } from '../styles.js';
import { biomeAt, type Ground } from './biomes.js';
import { Chance, sharesOf } from './chance.js';
import { cellsWhere, gridOf, type Grid } from './grid.js';
import { landOf } from './land.js';
import { reach } from './reach.js';
import { watersOf } from './rivers.js';
import { roadsOf } from './roads.js';
import { completed, type RandomMapSettings } from './settings.js';
import { outskirtsOf, townsOf } from './towns.js';

/** A map, and where things are on it by the numbers of their cells. */
export interface RandomMap {
  /**
   * The first of its `looks` are the biomes in their order: a cell with a number below how many there are is that biome. After them come
   * `sea`, `lake`, `river`, `road`, `town`, `structure` and `farmland`.
   */
  readonly map: HexMap & { readonly cells: readonly number[] };
  /** The cell in the middle of each, a `structure` with `town` and `farmland` around it; the best place first. */
  readonly towns: readonly number[];
  /** Each from its spring to the sea, a lake or the edge of the map. It goes through the lakes and under the bridges on its way, and one that joins another shares the rest of it. */
  readonly rivers: readonly (readonly number[])[];
  /** Each from one town to another, both in it. Towns with the sea between them have none. */
  readonly roads: readonly (readonly number[])[];
}

/** What comes after the biomes in the `looks`. */
const BUILT = ['sea', 'lake', 'river', 'road', 'town', 'structure', 'farmland'] as const satisfies readonly TerrainKind[];

/** How much colder the north is than the south, against the hills of the field, which go from -1 to 1. */
const NORTH = 1.7;

export function randomMap(settings: RandomMapSettings = {}): RandomMap {
  const { cols, rows, seed, land, temperature, moisture, mountains, towns: mostTowns, rivers: mostRivers, biomes } = completed(settings);
  const grid = gridOf({ cols, rows });
  const { count, span, neighbours } = grid;
  const chance = new Chance(seed);

  const isLand = landOf(grid, land, chance);
  const dry = cellsWhere(grid, cell => isLand[cell] === 1);
  const rough = chance.field(grid, 4, 0.5);
  const heights = heightsOf(grid, isLand, rough, chance);
  const { isLake, rivers } = watersOf(grid, isLand, heights, mostRivers);

  const share = (values: Float64Array, middle: number) => sharesOf(grid, dry, values, middle);
  const shares = {
    height: share(heights, mountains),
    temperature: share(chance.field(grid, Math.max(5, span / 1.3), 0.42).map((value, cell) => value + NORTH * Math.floor(cell / cols) / rows), temperature),
    moisture: share(chance.field(grid, Math.max(5, span / 1.6), 0.42), moisture),
  };
  const isSea = (cell: number) => !isLand[cell] && !isLake[cell];
  const groundOf = (cell: number): Ground => ({
    height: shares.height[cell], temperature: shares.temperature[cell], moisture: shares.moisture[cell], isCoast: neighbours[cell].some(isSea),
  });

  const isRiver = new Set(rivers.flat());
  const isWater = (cell: number) => !isLand[cell] || isLake[cell] === 1 || isRiver.has(cell);
  const towns = townsOf(grid, dry.filter(cell => !isWater(cell)), groundOf, isWater, mostTowns, chance);
  const roads = roadsOf(grid, towns, {
    isOpen: cell => isLand[cell] === 1 && !isLake[cell],
    isRiver: cell => isRiver.has(cell),
    isShore: cell => neighbours[cell].some(isSea),
    heightOf: cell => shares.height[cell],
    roughOf: cell => (rough[cell] + 1) / 2,
  });

  const cells = Array.from({ length: count }, (_, cell) => (isLand[cell] ? biomeAt(biomes, groundOf(cell)) : 0));
  const put = (kind: typeof BUILT[number], where: Iterable<number>) => {
    for (const cell of where) cells[cell] = biomes.length + BUILT.indexOf(kind);
  };
  put('sea', cellsWhere(grid, isSea));
  put('river', isRiver);
  put('lake', cellsWhere(grid, cell => isLake[cell] === 1));
  put('road', roads.flat());
  put('structure', towns);
  const { houses, fields } = outskirtsOf(grid, towns, groundOf, cell => isLand[cell] === 1 && cells[cell] < biomes.length, chance);
  put('town', houses);
  put('farmland', fields);

  const looks: TerrainLook[] = [...biomes.map(({ look }) => look), ...BUILT];
  return { map: { cols, rows, cells, looks }, towns, rivers, roads };
}

/** How high the land is, by cell: in ridges, `rough`, and rising from the sea. */
function heightsOf(grid: Grid, isLand: Uint8Array, rough: Float64Array, chance: Chance): Float64Array {
  const ridges = chance.field(grid, Math.max(5, grid.span / 1.6), 0.4);
  const fromSea = reach(grid, cellsWhere(grid, cell => !isLand[cell]), far => far + 1).far;
  const inland = Math.max(2, grid.span / 6);
  return rough.map((value, cell) => (1 - Math.abs(ridges[cell]) * 1.8) * 0.6 + value * 0.1 + 0.45 * Math.min(1, fromSea[cell] / inland));
}
