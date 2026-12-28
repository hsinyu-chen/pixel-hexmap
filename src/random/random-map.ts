import type { HexMap } from '../hex-map.js';
import type { TerrainKind } from '../styles.js';
import { Chance, sharesOf } from './chance.js';
import { countrysideOf } from './countryside.js';
import { cellsWhere, gridOf } from './grid.js';
import { heightsOf, landOf, warmthOf, wetnessOf } from './land.js';
import { flowOf, hollowsOf, watersOf } from './rivers.js';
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

export function randomMap(settings: RandomMapSettings = {}): RandomMap {
  const { cols, rows, seed, land, temperature, moisture, mountains, towns: mostTowns, rivers: mostRivers, biomes } = completed(settings);
  const grid = gridOf({ cols, rows });
  const chance = new Chance(seed);

  const isLand = landOf(grid, land, chance);
  const dry = cellsWhere(grid, cell => isLand[cell] === 1);
  const rough = chance.field(grid, 4, 0.5);
  const heights = heightsOf(grid, isLand, rough, chance);
  const flow = flowOf(grid, isLand, heights);
  const waters = watersOf(grid, isLand, hollowsOf(grid, isLand, heights, flow), flow, [], mostRivers);

  const share = (values: Float64Array, middle: number) => sharesOf(grid, dry, values, middle);
  const natures = {
    height: share(heights, mountains),
    temperature: share(warmthOf(grid, chance), temperature),
    moisture: share(wetnessOf(grid, chance), moisture),
  };
  const { groundOf, isWater, isWild, roadLand, put, map } = countrysideOf(grid, isLand, waters, natures, rough, biomes, BUILT);

  const towns = townsOf(grid, dry.filter(cell => !isWater(cell)), groundOf, isWater, mostTowns, chance.rolls());
  const roads = roadsOf(grid, towns, roadLand);
  put('road', roads.flat());
  put('structure', towns);
  const { houses, fields } = outskirtsOf(grid, towns, groundOf, isWild, chance);
  put('town', houses);
  put('farmland', fields);
  return { map, towns, rivers: waters.rivers, roads };
}
