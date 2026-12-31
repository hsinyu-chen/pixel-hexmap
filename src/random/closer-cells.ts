import { centerAt, farFrom, type MapPoint } from '../hex-layout.js';
import { UNSEEN } from '../hex-map.js';
import type { TerrainKind } from '../styles.js';
import { clamp } from '../tile-values.js';
import { bendOf } from './closer-bend.js';
import { crossingsOf, type Crossing } from './closer-crossings.js';
import { drawnLines, spotOf, throughOneGate, type DrawnLine, type Spot } from './closer-drawn.js';
import type { CloserJob, JobQuarter } from './closer-job.js';
import { LandUnder } from './closer-land.js';
import { SLOT, type Houses } from './closer-looks.js';
import { ALONE, WATER, type Kind, type Water } from './closer-towns.js';
import { Wards } from './closer-wards.js';
import { cellsWhere, gridOfPart, stepsFrom, type Grid } from './grid.js';

type SmallerKind = TerrainKind & keyof typeof SLOT;
/** What there is of other land in land of a kind, too small for the first map: where the hills and hollows of one of the {@link FIELDS} are over `over`, or with `isLow` as far under 0. */
const SMALLER: Readonly<Partial<Record<TerrainKind, readonly { readonly kind: SmallerKind; readonly field: keyof typeof FIELDS; readonly over: number; readonly isLow?: boolean }[]>>> = {
  grass: [{ kind: 'forest', field: 'woods', over: 0.62 }, { kind: 'hills', field: 'rises', over: 0.72 }],
  farmland: [{ kind: 'forest', field: 'woods', over: 0.66 }, { kind: 'grass', field: 'fields', over: 0.1, isLow: true }],
  forest: [{ kind: 'grass', field: 'woods', over: 0.6, isLow: true }, { kind: 'hills', field: 'rises', over: 0.74 }],
  hills: [{ kind: 'forest', field: 'woods', over: 0.5 }, { kind: 'grass', field: 'woods', over: 0.6, isLow: true }],
  mountain: [{ kind: 'hills', field: 'woods', over: 0.55, isLow: true }],
  desert: [{ kind: 'barren', field: 'woods', over: 0.6 }],
  barren: [{ kind: 'hills', field: 'rises', over: 0.65 }],
  swamp: [{ kind: 'lake', field: 'rises', over: 0.7 }, { kind: 'grass', field: 'woods', over: 0.6, isLow: true }],
  snow: [{ kind: 'forest', field: 'woods', over: 0.75 }],
};
/** How many cells the largest of these are across, and how rough they are. */
const FIELDS = { woods: { size: 14, rough: 0.55 }, rises: { size: 9, rough: 0.5 }, fields: { size: 20, rough: 0.5 } } as const;
/** What a settlement makes fields of, and how many cells around it. */
const [TILLED, TILLED_AROUND]: readonly [readonly Kind[], number] = [['grass', 'forest', 'hills'], 8];

/** How far from where it should be a building may stand, in cells. */
const FAR_OFF = 8;
/** How many cells are made around those asked for, so that what depends on its surroundings is the same on every part: a building there that keeps another away from its place, which can be the last of a row of them. An even number, so that rows stand as they do in the part. */
export const RIM = 34;
/** How far the land on each side of a wall goes on to it at most, in cells. */
const TO_WALL = 10;
/** How far from the middle of a cell of the first map a pond stays, in cells of that. */
const DRY = 0.3;
/** How many cells from the middle of a ward there is water where that is by it. */
const BY_WATER = 3;
/** How far the edge of the ground around a town, and those of its parts, go in and out, as a share of its size. */
export const RAGGED = 0.15;

/** What a cell is taken by; what is taken by more gives way to nothing before it. */
export const TAKEN = { open: 0, houses: 1, ground: 2, river: 3, wall: 4, road: 5, building: 6 } as const;

/** What {@link closerCells} gives. By the cells of the part, `row * cols + col` from its own corner. */
export interface CloserCells {
  /** The number of its terrain in the `looks` of the world, or `UNSEEN`. */
  readonly cells: Int32Array;
  /** The cell of the first map that it is in. */
  readonly within: Int32Array;
  /** The place in the `quarters` of the job of the one it is in, for streets, walls and water in a town the nearest; -1 outside of towns, and in those without any. */
  readonly quarters: Int32Array;
}

/** What is on a part of the closer map and the {@link RIM} around it, by the cells of both together. */
export interface Laid {
  readonly grid: Grid;
  /** The cell in a column and a row of the closer map; null off it. */
  readonly cellAt: (spot: Spot) => number | null;
  /** The column and the row on the closer map of a cell. */
  readonly spotAt: (cell: number) => Spot;
  /** Whether a cell is on the part itself. */
  readonly isInPart: (cell: number) => boolean;
  readonly cells: Int32Array;
  readonly within: Int32Array;
  /** One of {@link TAKEN} for each cell. */
  readonly taken: Uint8Array;
  /** Never seen, or in water that is no river. */
  readonly isBarred: (cell: number) => boolean;
  /** What water a cell is in, under a bridge too; null for none, and for a pond. */
  readonly waterAt: (cell: number) => Water | null;
  /** Whether a cell is land that somebody has seen, and no pond. */
  readonly isDry: (cell: number) => boolean;
  /** From about -1 to 1, little by little from one cell to the next: how far the edge of something is off where it should be. */
  readonly off: ArrayLike<number>;
  readonly rivers: DrawnLine;
  readonly walls: DrawnLine;
  /** The looks of the bridges that the map itself has, by their cells. */
  readonly bridges: DrawnLine;
  /** Where roads go over rivers on bridges, as `taken` has them now. */
  readonly crossings: () => readonly Crossing[];
  /** The settlement that is built where a cell is, its streets and rivers with it; -1 for none. */
  readonly builtAt: (cell: number) => number;
  /** The one whose walls are around the land of a cell; -1 for none. */
  readonly walledAt: (cell: number) => number;
  /** The same as what is built, with walls, and what is inside of them. */
  readonly townAt: (cell: number) => number;
  /** The place in the `quarters` of the job of the one of a settlement that is nearest to a cell; -1 where it has none. */
  readonly quarterAt: (cell: number, town: number) => number;
  /** For each of the `buildings` of the job the cell that it stands on, and what was there; null for one that has no room. */
  readonly buildings: readonly ({ readonly cell: number; readonly on: number } | null)[];
}

/** The cells of a part of a closer map, from what `job` of `closerWorld` says of it: the same wherever that is, in a worker too. */
export function closerCells(job: CloserJob): CloserCells {
  const { grid, spotAt, isInPart, cells, within, townAt, quarterAt } = laidOut(job);
  const { cols, rows, west, north } = job;
  const part = { cells: new Int32Array(cols * rows), within: new Int32Array(cols * rows), quarters: new Int32Array(cols * rows) };
  for (let cell = 0; cell < grid.count; cell++) {
    if (!isInPart(cell)) continue;
    const [col, row] = spotAt(cell);
    const at = (row - north) * cols + col - west;
    part.cells[at] = cells[cell];
    part.within[at] = within[cell];
    part.quarters[at] = quarterAt(cell, townAt(cell));
  }
  return part;
}

export function laidOut(job: CloserJob): Laid {
  const { first, west, north, cols, rows, quarters } = job;
  const { bend, chance } = bendOf(job);
  const [left, top] = [west - RIM, north - RIM - north % 2];
  const grid = gridOfPart({ cols: cols + 2 * RIM, rows: rows + 2 * RIM + north % 2 }, left, top);
  const spotAt = (cell: number): Spot => [left + cell % grid.cols, top + Math.floor(cell / grid.cols)];
  const cellAt = ([col, row]: Spot): number | null => {
    const [x, y] = [col - left, row - top];
    return x < 0 || y < 0 || x >= grid.cols || y >= grid.rows ? null : y * grid.cols + x;
  };
  const isInPart = (cell: number) => {
    const [col, row] = spotAt(cell);
    return col >= west && row >= north && col < west + cols && row < north + rows;
  };

  // The land, with the houses of the settlements.
  const flatAt = (cell: number) => bend.straightened(grid.centres[cell]);
  const fromAt = (cell: number) => bend.spread(flatAt(cell));
  const kinds = new Map(job.kinds);
  const land = new LandUnder(first, job.cells, job.lands, kinds);
  const [within, ground] = [new Int32Array(grid.count), new Int32Array(grid.count)];
  for (let cell = 0; cell < grid.count; cell++) {
    const from = fromAt(cell);
    const [col, row] = spotOf(from);
    within[cell] = clamp(row, 0, first.rows - 1) * first.cols + clamp(col, 0, first.cols - 1);
    ground[cell] = land.at(within[cell], from);
  }
  const drawn = drawnLines({ rivers: job.rivers, walls: job.walls, roads: job.roads, bend, grid, cellAt });
  // A wall cuts the corners of the cells that it goes through: what is on which side of it only the wall itself tells.
  const sides = new Map<number, number>();
  const isOpen = (cell: number) => land.isSeen(within[cell]) && !drawn.walls.has(cell) && !drawn.rivers.has(cell);
  within.forEach((cell, i) => { if (!land.isBetween(cell) && isOpen(i) && grid.neighbours[i].some(beside => land.isBetween(within[beside]))) sides.set(i, 0); });
  for (const [cell, far] of sides) {
    for (const beside of far < TO_WALL ? grid.neighbours[cell] : []) {
      if (sides.has(beside) || !isOpen(beside) || !land.isBetween(within[beside])) continue;
      sides.set(beside, far + 1);
      ground[beside] = far === 0 ? land.beside(within[cell], within[beside], fromAt(beside)) : ground[cell];
    }
  }

  /** The number of the look that a cell has or that what it has is made from. */
  const own = ground.map((cell, i) => land.lookOf(cell < 0 ? within[i] : cell));
  const cells = own.map((look, i) => (ground[i] < 0 ? look + SLOT.grass : look));
  const taken = new Uint8Array(grid.count);
  const homes = new Map<number, number>();
  for (const { town, look, rows: runs } of job.homes) {
    for (const [row, from, to] of runs) {
      for (let col = from; col <= to; col++) {
        const cell = cellAt([col, row]);
        if (cell === null) continue;
        homes.set(cell, town);
        cells[cell] = own[cell] = look;
      }
    }
  }
  const builtAt = (cell: number) => homes.get(cell) ?? land.townOf(ground[cell]);
  /** In the water of the first map; a pond is no more in the way than the land around it. */
  const isWet = (cell: number) => WATER.includes(land.kindOf(ground[cell]));
  const isBarred = (cell: number) => cells[cell] === UNSEEN || isWet(cell);
  const waterAt = (cell: number) => (isWet(cell) ? land.kindOf(ground[cell]) as Water : drawn.rivers.has(cell) ? 'river' : null);
  const fieldOf = (name: keyof typeof FIELDS) => chance.field(grid, FIELDS[name].size, FIELDS[name].rough);
  const fields = { woods: fieldOf('woods'), rises: fieldOf('rises'), fields: fieldOf('fields') };
  const isTilled = new Uint8Array(grid.count);
  ground.forEach((cell, i) => {
    if (cells[i] === UNSEEN) return;
    if (builtAt(i) >= 0) {
      taken[i] = TAKEN.houses;
      return;
    }
    const kind = cell < 0 ? 'grass' : land.kindOf(cell);
    const smaller = SMALLER[kind as TerrainKind]?.find(({ field, over, isLow = false }) => fields[field][i] * (isLow ? -1 : 1) > over);
    const hasSmaller = smaller && !(WATER.includes(smaller.kind) && farFrom(fromAt(i), centreOf(within[i], first.cols)) < DRY);
    if (hasSmaller) cells[i] = own[i] + SLOT[smaller.kind];
    if (TILLED.includes(hasSmaller ? smaller.kind : kind)) isTilled[i] = 1;
  });

  // The houses, and what the settings say of the settlements.
  const wards = new Wards(job.towns, job.cellSize, job.by, chance, at => {
    const middle = cellAt(spotOf(bend.crooked(at)));
    return middle !== null && [...stepsFrom(grid, middle, BY_WATER).keys()].some(cell => waterAt(cell) !== null);
  });
  /** What stands around a cell with houses; null for something else than houses. */
  const housesAt = (cell: number): Houses | null => {
    const kind = homes.has(cell) ? kinds.get(own[cell]) ?? null : land.kindOf(ground[cell]);
    return kind === 'town' || kind === 'city' ? kind : ALONE.includes(kind) ? job.towns[builtAt(cell)].houses : null;
  };
  const quarterAt = (cell: number, town: number): number => {
    let [best, least] = [-1, Infinity];
    if (town >= 0 && quarters.length > 0) {
      const flat = flatAt(cell);
      quarters.forEach((quarter, i) => {
        const far = quarter.town === town ? farFrom(quarter.middle, flat) : Infinity;
        if (far < least) [best, least] = [i, far];
      });
    }
    return best;
  };
  for (let cell = 0; cell < grid.count; cell++) {
    if (isBarred(cell)) continue;
    if (taken[cell] === TAKEN.houses) {
      const town = builtAt(cell);
      const quarter = quarters[quarterAt(cell, town)] as JobQuarter | undefined;
      const isSaid = quarter !== undefined && quarter.look >= 0;
      const houses = isSaid ? quarter.plain : housesAt(cell);
      if (isSaid) cells[cell] = own[cell] = quarter.look;
      if (houses) cells[cell] = own[cell] + SLOT[wards.slotOf({ town, at: flatAt(cell), spot: spotAt(cell), off: fields.rises[cell] * RAGGED }, houses, isSaid)];
      continue;
    }
    const flat = job.grounds.length > 0 ? flatAt(cell) : null;
    const one = flat && job.grounds.find(({ middle, far }) => farFrom(middle, flat) + fields.rises[cell] * RAGGED * far < far);
    if (!one) continue;
    cells[cell] = own[cell] = one.look;
    taken[cell] = TAKEN.ground;
  }

  for (const [cell, look] of drawn.rivers) {
    if (isBarred(cell)) continue;
    cells[cell] = own[cell] = look;
    taken[cell] = TAKEN.river;
  }
  const tilled = new Map(cellsWhere(grid, cell => taken[cell] === TAKEN.houses).map(cell => [cell, 0]));
  for (const [cell, far] of tilled) {
    if (far < TILLED_AROUND) for (const beside of grid.neighbours[cell]) if (!tilled.has(beside)) tilled.set(beside, far + 1);
    if (taken[cell] === TAKEN.open && isTilled[cell] === 1 && land.insideOf(ground[cell]) < 0 && fields.fields[cell] + (TILLED_AROUND - 1 - far) * 0.09 > 0.12) cells[cell] = own[cell] + SLOT.farmland;
  }
  for (const [cell, look] of drawn.walls) {
    if (isBarred(cell) || taken[cell] === TAKEN.river) continue;
    own[cell] = look;
    cells[cell] = kinds.get(look) === 'gate' ? look + SLOT.wall : look;
    taken[cell] = TAKEN.wall;
  }
  throughOneGate(grid, drawn.roads, drawn.walls, cell => !isBarred(cell) && !drawn.rivers.has(cell));
  const cellsOf = (spots: readonly Spot[]) => spots.map(cellAt).filter(cell => cell !== null);
  /** The looks of the bridges that the settings say something of. */
  const said = new Map(job.crossings.filter(({ look }) => look >= 0).flatMap(({ cells: over, look }) => cellsOf(over).map(cell => [cell, look] as const)));
  const roads = new Map([...[...cellsOf(job.bridges), ...said.keys()].map(cell => [cell, -1] as const), ...drawn.roads]);
  // Another town can have a bridge where one is to have none.
  for (const cell of cellsOf(job.ferries)) if (!said.has(cell)) roads.delete(cell);
  /** By a cell of a river with a road in it: the look of the bridge that the map or the settings have there. */
  const overRivers = new Map<number, number | undefined>();
  /** By a cell of a road: the look of a bridge that it goes on over, and whether it is a track. */
  const onward = new Map<number, { readonly look: number; readonly isTrack: boolean }>();
  for (const [cell, look] of roads) {
    const bridge = isWet(cell) || taken[cell] === TAKEN.river ? said.get(cell) ?? drawn.bridges.get(cell) : undefined;
    if (cells[cell] === UNSEEN || isWet(cell) && bridge === undefined) continue;
    const isStreet = look < 0 || taken[cell] === TAKEN.houses && kinds.get(look) !== 'road';
    if (taken[cell] === TAKEN.wall) cells[cell] = own[cell] + SLOT.gate;
    else if (bridge !== undefined) cells[cell] = bridge;
    else cells[cell] = isStreet ? own[cell] + SLOT.road : look;
    onward.set(cell, { look: bridge ?? (isStreet ? own[cell] : look) + SLOT.bridge, isTrack: bridge === undefined && !isStreet && kinds.get(look) === 'track' });
    if (taken[cell] === TAKEN.river) overRivers.set(cell, bridge);
    taken[cell] = TAKEN.road;
  }
  const crossings = () => crossingsOf(
    grid, new Set([...drawn.rivers.keys()].filter(cell => taken[cell] === TAKEN.road && !isBarred(cell))),
    cell => taken[cell] === TAKEN.road, cell => taken[cell] === TAKEN.river || (isWet(cell) && taken[cell] !== TAKEN.road),
  );
  for (const { over, ends } of crossings()) {
    const [one, other] = ends.map(cell => onward.get(cell)!);
    const look = over.map(cell => overRivers.get(cell)).find(own => own !== undefined) ?? (one.isTrack ? other : one).look;
    for (const cell of over) cells[cell] = overRivers.get(cell) ?? look;
  }
  for (const over of job.crossings.filter(({ look }) => look < 0).map(one => cellsOf(one.cells))) {
    const end = Math.min(...over.flatMap(cell => grid.neighbours[cell]).filter(cell => onward.has(cell) && !over.includes(cell)));
    for (const cell of over) cells[cell] = onward.get(end)?.look ?? cells[cell];
  }

  const isNoPond = (cell: number) => taken[cell] !== TAKEN.open || cells[cell] !== own[cell] + SLOT.lake;
  const isDry = (cell: number) => waterAt(cell) === null && cells[cell] !== UNSEEN && isNoPond(cell);
  const buildings = job.buildings.map(({ at, town, look }) => {
    const target = cellAt(at);
    if (target === null) return null;
    const isFree = (cell: number) => isFreeFor(grid, taken, cell) && !isBarred(cell);
    const free = town === null ? [target] : [...stepsFrom(grid, target, FAR_OFF).keys()].filter(isFree);
    const cell = free.find(one => town !== null && taken[one] === TAKEN.houses && (town < 0 || builtAt(one) === town)) ?? free[0] as number | undefined;
    if (cell === undefined) return null;
    const on = cells[cell];
    cells[cell] = look < 0 ? own[cell] + SLOT.large : look;
    taken[cell] = TAKEN.building;
    return { cell, on };
  });

  const walledAt = (cell: number) => land.insideOf(ground[cell]);
  const townOn = (cell: number) => (builtAt(cell) >= 0 ? builtAt(cell) : walledAt(cell));
  const townAt = (cell: number): number => {
    const town = townOn(cell);
    return town >= 0 || !drawn.walls.has(cell) || isBarred(cell) ? town : grid.neighbours[cell].map(townOn).find(one => one >= 0) ?? -1;
  };
  return { grid, cellAt, spotAt, isInPart, cells, within, taken, isBarred, waterAt, isDry, off: fields.rises, rivers: drawn.rivers, walls: drawn.walls, bridges: drawn.bridges, crossings, builtAt, walledAt, townAt, quarterAt, buildings };
}

/** Cells by their rows on the closer map, from one column to another. */
export function rowsOf({ spotAt }: Laid, cells: readonly number[]): CloserJob['homes'][number]['rows'] {
  const rows: [number, number, number][] = [];
  for (const cell of [...cells].sort((a, b) => a - b)) {
    const [col, row] = spotAt(cell);
    const last = rows.at(-1);
    if (last?.[0] === row && last[2] === col - 1) last[2] = col;
    else rows.push([row, col, col]);
  }
  return rows;
}

/** Whether a building can stand on a cell, not beside another one. */
export function isFreeFor({ neighbours }: Grid, taken: Uint8Array, cell: number): boolean {
  return (taken[cell] === TAKEN.open || taken[cell] === TAKEN.houses || taken[cell] === TAKEN.ground) && !neighbours[cell].some(beside => taken[beside] === TAKEN.building);
}

function centreOf(cell: number, cols: number): MapPoint {
  return centerAt(cell % cols, Math.floor(cell / cols));
}
