import type { HexMap } from '../hex-map.js';
import type { TerrainLook } from '../looks.js';
import type { TerrainKind } from '../styles.js';
import { biomeAt, type Biome, type Ground } from './biomes.js';
import { cellsWhere, type Grid } from './grid.js';
import type { Waters } from './rivers.js';
import type { RoadLand } from './roads.js';

/** What the land is like by cell, each from 0 to 1. */
export type Natures = Readonly<Record<'height' | 'moisture' | 'temperature', Float64Array>>;

type WaterKind = 'sea' | 'river' | 'lake';

export interface Countryside<K> {
  /** What makes a cell one biome or another. */
  readonly groundOf: (cell: number) => Ground;
  readonly isShore: (cell: number) => boolean;
  readonly isWater: (cell: number) => boolean;
  /** Whether nothing has been put on a cell of land. */
  readonly isWild: (cell: number) => boolean;
  /** What roads go over. */
  readonly roadLand: RoadLand;
  readonly put: (kind: K | WaterKind, where: Iterable<number>) => void;
  /** The map with all that has been put on it. */
  readonly map: HexMap & { readonly cells: number[] };
}

/**
 * The land of a map with its water, on which the kinds `built` can be put; the `looks` of the map are the biomes, then those. `rough` is how
 * small bumps lie, from -1 to 1.
 */
export function countrysideOf<K extends TerrainKind>(grid: Grid, isLand: Uint8Array, { isLake, rivers }: Waters, { height, moisture, temperature }: Natures, rough: Float64Array, biomes: readonly Biome[], built: readonly (K | WaterKind)[]): Countryside<K> {
  const { cols, rows, count, neighbours } = grid;
  const rivered = new Set(rivers.flat());
  const isRiver = (cell: number) => rivered.has(cell);
  const isSea = (cell: number) => !isLand[cell] && !isLake[cell];
  const isShore = (cell: number) => neighbours[cell].some(isSea);
  const groundOf = (cell: number) => ({ height: height[cell], moisture: moisture[cell], temperature: temperature[cell], isCoast: isShore(cell) });
  const cells = Array.from({ length: count }, (_, cell) => (isLand[cell] ? biomeAt(biomes, groundOf(cell)) : 0));
  const put = (kind: typeof built[number], where: Iterable<number>) => {
    for (const cell of where) cells[cell] = biomes.length + built.indexOf(kind);
  };
  put('sea', cellsWhere(grid, isSea));
  put('river', rivered);
  put('lake', cellsWhere(grid, cell => isLake[cell] === 1));
  const looks: TerrainLook[] = [...biomes.map(({ look }) => look), ...built];
  return {
    groundOf,
    isShore,
    isWater: cell => !isLand[cell] || isLake[cell] === 1 || isRiver(cell),
    isWild: cell => isLand[cell] === 1 && cells[cell] < biomes.length,
    roadLand: {
      isOpen: cell => isLand[cell] === 1 && !isLake[cell],
      isRiver,
      isShore,
      isWall: () => false,
      heightOf: cell => height[cell],
      roughOf: cell => (rough[cell] + 1) / 2,
    },
    put,
    map: { cols, rows, cells, looks },
  };
}
