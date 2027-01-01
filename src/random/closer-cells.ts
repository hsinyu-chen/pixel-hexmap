import { centerAt, farFrom, type MapPoint } from '../hex-layout.js';
import { UNSEEN } from '../hex-map.js';
import type { QuarterKind } from '../quarter-kinds.js';
import type { TerrainKind } from '../styles.js';
import { clamp, remembered } from '../tile-values.js';
import { bendOf } from './closer-bend.js';
import { crossingsOf, type Crossing } from './closer-crossings.js';
import { drawnLines, spotOf, throughOneGate, type DrawnLine, type Spot } from './closer-drawn.js';
import type { CloserJob, JobQuarter, JobTown } from './closer-job.js';
import { LandUnder } from './closer-land.js';
import { addLandmarks } from './closer-landmarks.js';
import { addLanes } from './closer-lanes.js';
import { Lived, type Life } from './closer-life.js';
import { SLOT, type Houses } from './closer-looks.js';
import { paintOver } from './closer-painting.js';
import type { QuarterPlan } from './closer-quarters.js';
import { TAKEN, isFreeFor } from './closer-taken.js';
import { ALONE, WATER, type Kind, type Water } from './closer-towns.js';
import { BY_RINGS, Wards, type House, type Makeup, type Ward } from './closer-wards.js';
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
/** How many cells from the middle of a ward there is water or a road where that is by it. */
const BESIDE = 3;
/** How far the edge of the ground around a town, and those of its parts, go in and out, as a share of its size. */
export const RAGGED = 0.15;

/** How far the border between two quarters or wards goes in and out, in kilometres: some of what is on each side is on the other one too. */
const MIXED = 0.3;
/** How many cells the largest of the bends of it are across, and how rough they are. */
const BORDER = { size: 6, rough: 1 } as const;

/** What {@link closerCells} gives. By the cells of the part, `row * cols + col` from its own corner. */
export interface CloserCells {
  /** The number of its terrain in the `looks` of the world, or `UNSEEN`. */
  readonly cells: Int32Array;
  /** The cell of the first map that it is in. */
  readonly within: Int32Array;
  /** The place in the `quarters` of the job of the one it is in, for streets, walls and water in a town too: the nearest of those with a `size` that reaches there, else of those without one; -1 where there is neither, and outside of towns. */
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
  /** The number of the look that what a cell has is made from. */
  readonly own: Int32Array;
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
  /** The place in the `quarters` of the job of the one of a settlement that a cell is in: the nearest of those that go as far as there, else of those that do not say how far they go; -1 where it has neither. */
  readonly quarterAt: (cell: number, town: number) => number;
  /** What kind of quarter houses are in; null where only their look is said, and in a town of which nothing is. */
  readonly quarterKindAt: (cell: number) => QuarterKind | null;
  /** The same for the middle of a quarter. */
  readonly mainKindOf: (quarter: JobQuarter) => QuarterKind | null;
  /** The buildings that stand among houses one by one, by the share of the houses that is one. */
  readonly amongAt: (cell: number) => QuarterPlan['among'];
  /** The ward of a town that a cell is in or nearest to, also where the cell has no house of that town. */
  readonly wardIn: (town: number, cell: number) => Ward;
  /** The same for the town that a cell is built in: only for one that is in some. */
  readonly wardAt: (cell: number) => Ward;
  /** What life is like where a city goes by that; null anywhere else. */
  readonly lifeAt: (cell: number) => Life | null;
  /** A value from 0 to 1 for each cell, by where it is on the closer map. */
  readonly rollAt: (cell: number) => number;
  /** Where a cell is as if nothing were bent, and the column and the row of such a point. */
  readonly flatAt: (cell: number) => MapPoint;
  readonly crookedSpot: (at: MapPoint) => Spot;
  /** For each of the `buildings` of the job the cell that it stands on, and what was there; null for one that has no room. */
  readonly buildings: readonly ({ readonly cell: number; readonly on: number } | null)[];
}

/** The cells of a part of a closer map, from what `job` of `closerWorld` says of it: the same wherever that is, in a worker too. */
export function closerCells(job: CloserJob): CloserCells {
  const { grid, spotAt, isInPart, cells, within, townAt, quarterAt } = furnished(job);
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
  if (job.paintings) paintOver(job, job.paintings, part.cells);
  return part;
}

/** What {@link laidOut} has, with the landmarks that nothing is said of and the lanes. */
export function furnished(job: CloserJob): Laid {
  const laid = laidOut(job);
  addLandmarks(laid, job);
  addLanes(laid, job);
  return laid;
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
  const crookedSpot = (at: MapPoint) => spotOf(bend.crooked(at));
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
  /** The roads of the first map as they are before they have one gate each. */
  const onRoads = new Set(drawn.roads.keys());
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
  const isBeside = (at: MapPoint, is: (cell: number) => boolean) => {
    const middle = cellAt(crookedSpot(at));
    return middle !== null && [...stepsFrom(grid, middle, BESIDE).keys()].some(is);
  };
  const wards = new Wards(job.towns, job.cellSize, job.by, chance, at => isBeside(at, cell => waterAt(cell) !== null));
  const lived = new Lived(job, (ward, far) => wards.near(ward, far), at => isBeside(at, cell => onRoads.has(cell)));
  const makeupOf = (town: number): Makeup => (job.towns[town].life ? lived : BY_RINGS);
  const [east, south] = [0, 1].map(() => chance.hills(BORDER.size, BORDER.rough));
  /** A point near one that is `at` on the closer map, so that a border is no straight line. */
  const nearBy = ({ x, y }: MapPoint, at: MapPoint): MapPoint => ({ x: x + east(at) * MIXED / job.cellSize, y: y + south(at) * MIXED / job.cellSize });
  const nearTo = (cell: number) => nearBy(flatAt(cell), grid.centres[cell]);
  const houseAt = (cell: number, at: MapPoint): House => ({ town: builtAt(cell), at, spot: spotAt(cell), off: fields.rises[cell] * RAGGED });
  /** What stands around a cell with houses; null for something else than houses. */
  const housesAt = (cell: number): Houses | null => {
    const kind = homes.has(cell) ? kinds.get(own[cell]) ?? null : land.kindOf(ground[cell]);
    return kind === 'town' || kind === 'city' ? kind : ALONE.includes(kind) ? job.towns[builtAt(cell)].houses : null;
  };
  /** The towns with a quarter of a kind or for something. */
  const mixed = new Set(quarters.filter(isSaid).map(({ town }) => town));
  const quarterAt = (cell: number, town: number): number => {
    /** The nearest of those that reach there, and of those that do not say how far they go. */
    let [sized, other] = [{ place: -1, off: Infinity }, { place: -1, off: Infinity }];
    if (town >= 0 && quarters.length > 0) {
      const flat = mixed.has(town) ? nearTo(cell) : flatAt(cell);
      quarters.forEach((quarter, place) => {
        const off = quarter.town === town ? farFrom(quarter.middle, flat) : Infinity;
        if (quarter.far === undefined) {
          if (off < other.off) other = { place, off };
        } else if (off < quarter.far && off < sized.off) sized = { place, off };
      });
    }
    return sized.place >= 0 ? sized.place : other.place;
  };
  const wardIn = (town: number, cell: number) => wards.wardAt({ town, at: nearTo(cell) });
  const wardAt = remembered((cell: number) => wardIn(builtAt(cell), cell));
  const rollAt = (cell: number) => wards.rollAt(spotAt(cell));
  const quarterOf = (cell: number) => quarters[quarterAt(cell, builtAt(cell))] as JobQuarter | undefined;
  /** What kind of quarter a cell with houses is in where `quarter` is the one of the settings; null for none. */
  const kindIn = (quarter: JobQuarter | undefined, cell: number): QuarterKind | null => {
    if (quarter?.kind) return quarter.kind;
    if (!quarter?.zone && ((quarter?.look ?? -1) >= 0 || housesAt(cell) !== 'city')) return null;
    return makeupOf(builtAt(cell)).kindOf(wardAt(cell), quarter?.zone);
  };
  const quarterKindAt = (cell: number) => kindIn(quarterOf(cell), cell);
  const amongAt = (cell: number) => {
    const quarter = quarterOf(cell);
    const kind = kindIn(quarter, cell);
    return kind ? makeupOf(builtAt(cell)).amongOf(wardAt(cell), kind, quarter?.zone) : [];
  };
  const lifeAt = (cell: number) => ((job.towns[builtAt(cell)] as JobTown | undefined)?.life ? lived.lifeOf(wardAt(cell)) : null);
  const mainKindOf = ({ kind, zone, town, middle }: JobQuarter) => kind ?? (zone ? makeupOf(town).kindOf(wards.wardAt({ town, at: nearBy(middle, bend.crooked(middle)) }), zone) : null);
  for (let cell = 0; cell < grid.count; cell++) {
    if (isBarred(cell)) continue;
    if (taken[cell] === TAKEN.houses) {
      const quarter = quarterOf(cell);
      if (quarter && quarter.look >= 0) {
        cells[cell] = own[cell] = quarter.look;
        if (quarter.plain) cells[cell] += SLOT[wards.plainSlotOf(houseAt(cell, flatAt(cell)), quarter.plain)];
      } else {
        const kind = kindIn(quarter, cell);
        const slot = kind ? makeupOf(builtAt(cell)).slotOf(wardAt(cell), kind, grid.centres[cell], rollAt(cell), quarter?.zone) : housesAt(cell) && wards.townSlotOf(houseAt(cell, flatAt(cell)));
        if (slot) cells[cell] = own[cell] + SLOT[slot];
      }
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
  for (const cell of cellsOf(job.unbridged)) if (!said.has(cell)) roads.delete(cell);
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

  for (const { at, look } of job.landings) {
    const cell = cellAt(at);
    if (cell !== null && cells[cell] !== UNSEEN && waterAt(cell) !== null && taken[cell] !== TAKEN.road) cells[cell] = look;
  }

  const isNoPond = (cell: number) => taken[cell] !== TAKEN.open && taken[cell] !== TAKEN.ground || cells[cell] !== own[cell] + SLOT.lake;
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
  return { grid, cellAt, spotAt, isInPart, cells, own, within, taken, isBarred, waterAt, isDry, off: fields.rises, rivers: drawn.rivers, walls: drawn.walls, bridges: drawn.bridges, crossings, builtAt, walledAt, townAt, quarterAt, quarterKindAt, mainKindOf, amongAt, wardIn, wardAt, lifeAt, rollAt, flatAt, crookedSpot, buildings };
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

/** Whether the settings say what a quarter is, and not only how its houses look. */
function isSaid({ kind, zone }: JobQuarter): boolean {
  return kind !== null || zone !== undefined;
}

function centreOf(cell: number, cols: number): MapPoint {
  return centerAt(cell % cols, Math.floor(cell / cols));
}
