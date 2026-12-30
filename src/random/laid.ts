import { farFrom } from '../hex-layout.js';
import type { MapScale, TerrainKind } from '../styles.js';
import type { Chance } from './chance.js';
import type { Natures } from './countryside.js';
import { cellsWhere, lastingNumber, numberIn, stepsFrom, type Grid } from './grid.js';
import type { Around } from './world-land.js';
import type { Between, World, WorldGround, WorldPlaceKind } from './world.js';

/** What a map has where people made all of the land, by what that has between its places. */
interface LaidGround {
  /** What lies where the world says nothing. */
  readonly base: Readonly<Record<MapScale, TerrainKind>>;
  /** Whether there are ways to all places and lands, whatever ways the world has. */
  readonly joinsAll?: true;
  readonly lay: (site: Site) => void;
}

/** What is known of a map when something is laid on it. */
interface Site {
  readonly grid: Grid;
  readonly scale: MapScale;
  readonly chance: Chance;
  /** The ways between the places, and those of them that the world has paved. */
  readonly ways: Iterable<number>;
  readonly paved: readonly number[];
  /** The dry cells of the lands that nothing is said to grow on. */
  readonly built: readonly number[];
  /** The dry cells at most so many `steps` from the places with buildings, or from the others. */
  readonly near: (steps: number, hasBuildings: boolean) => readonly number[];
  readonly isOpen: (cell: number) => boolean;
  readonly put: (kind: LaidKind, where: Iterable<number>) => void;
}

export const LAID_KINDS = ['city', 'town', 'grass', 'void', 'square', 'garden'] as const satisfies readonly TerrainKind[];
type LaidKind = typeof LAID_KINDS[number] | 'road' | 'track' | 'structure';

/** How far it is from the middle of one block of houses to the next, in cells. */
const BLOCK = 6;
/** How many of the plots around a building in the open are gardens. */
const GARDENS = 0.45;
/** What is underfoot: a map of the scale `region` has houses where one of a village has a square. */
const FLOOR = { region: 'road', village: 'square' } as const satisfies Readonly<Record<MapScale, LaidKind>>;

export const LAID: Readonly<Partial<Record<Between, LaidGround>>> = {
  streets: {
    base: { region: 'city', village: 'town' },
    lay({ grid, scale, chance, ways, near, isOpen, put }) {
      if (scale === 'village') {
        put('road', lanesOf(grid, chance).filter(isOpen));
        // Houses beside a wood or a field would stand on its ground.
        put('road', cellsWhere(grid, cell => isOpen(cell) && grid.neighbours[cell].some(beside => !isOpen(beside))));
      }
      put(FLOOR[scale], near(1, false));
      put('road', ways);
      put('structure', near(0, true));
    },
  },
  yards: {
    base: { region: 'grass', village: 'grass' },
    lay({ grid, scale, chance, ways, paved, built, near, isOpen, put }) {
      const roll = chance.rolls();
      put(FLOOR[scale], built);
      if (scale === 'village') put('garden', near(3, true).filter(cell => isOpen(cell) && roll(lastingNumber(grid, cell)) < GARDENS));
      put(FLOOR[scale], near(1, true));
      put('track', ways);
      put('road', paved);
      put('structure', near(0, true));
    },
  },
  halls: {
    base: { region: 'void', village: 'void' },
    joinsAll: true,
    lay({ scale, ways, built, near, put }) {
      put(FLOOR[scale], [...built, ...near(2, true), ...near(2, false), ...ways]);
      put('structure', near(0, true));
    },
  },
};

/** From how high on a land rises out of what is laid, and how high that lies. */
const RISES = 0.7;
const LEVEL = 0.3;
/** Whether the world says of a land what grows or lies on it; else it is built over as all around it is. */
const isGrown = ({ moisture, temperature, fields }: WorldGround) => moisture !== undefined || temperature !== undefined || fields !== undefined;

/** What the world says of each cell of a map that people made: `natures` are those of its lands there and level elsewhere. */
export interface LaidLand {
  /** Whether nothing of the world lies there, or a land that is built over. */
  readonly isBase: (cell: number) => boolean;
  readonly built: readonly number[];
}

export function levelled(grid: Grid, { grounds = [] }: World, natures: Natures, around: Around): LaidLand {
  const lands = grounds.map(ground => ({ ...ground, holds: around(ground.at, ground.radius, 0.45) }));
  const [isBase, isBuilt] = [new Uint8Array(grid.count), new Uint8Array(grid.count)];
  for (let cell = 0; cell < grid.count; cell++) {
    const on = lands.reduce<{ readonly land: WorldGround; readonly holds: number } | null>((best, { holds, ...land }) => {
      const share = holds(cell);
      return share > (best?.holds ?? 0.5) ? { land, holds: share } : best;
    }, null)?.land;
    const { height = LEVEL, moisture = 0.45, temperature = 0.5 } = on ?? {};
    [natures.height[cell], natures.moisture[cell], natures.temperature[cell]] = [height, moisture, temperature];
    const rises = height >= RISES;
    if (!rises && !(on && isGrown(on))) isBase[cell] = 1;
    if (!rises && on && !isGrown(on)) isBuilt[cell] = 1;
  }
  return { isBase: cell => isBase[cell] === 1, built: cellsWhere(grid, cell => isBuilt[cell] === 1) };
}

/** The dry cells at most so many steps from the `sites` of places of a kind. */
export function nearIn(grid: Grid, sites: readonly number[], places: World['places'], isWater: (cell: number) => boolean): Site['near'] {
  const hasNone = (kind: WorldPlaceKind) => kind === 'spot' || kind === 'pass';
  return (steps, hasBuildings) => sites.flatMap((site, i) => (hasNone(places[i].kind) === hasBuildings ? [] : [...stepsFrom(grid, site, steps).keys()])).filter(cell => !isWater(cell));
}

/** Lanes one cell wide around blocks of houses, no two of which are the same. */
function lanesOf(grid: Grid, chance: Chance): number[] {
  // Each square of the size of a block has one middle in it, so that the nearest is at most two squares away.
  const [across, down] = [grid.first.cols, grid.first.rows].map(cells => Math.ceil(cells / BLOCK) + 5);
  const [rollX, rollY] = [chance.rolls(), chance.rolls()];
  const blockOf = grid.centres.map(centre => {
    const [col, row] = [Math.floor(centre.x / BLOCK), Math.floor(centre.y / BLOCK)];
    let [best, least] = [0, Infinity];
    for (let south = row; south < row + 5; south++) for (let east = col; east < col + 5; east++) {
      const block = numberIn(across, down, east, south);
      const far = farFrom({ x: (east - 2 + rollX(block)) * BLOCK, y: (south - 2 + rollY(block)) * BLOCK }, centre);
      if (far < least) [best, least] = [block, far];
    }
    return best;
  });
  return cellsWhere(grid, cell => grid.neighbours[cell].some(beside => blockOf[beside] > blockOf[cell]));
}
