import { centerAt, hexDistance, standsEast, type GridSize, type MapPoint } from '../hex-layout.js';
import { UNSEEN, assertHexMap, type HexMap } from '../hex-map.js';
import type { KindLook, TerrainLook } from '../looks.js';
import type { TerrainKind } from '../styles.js';
import { assertWhole, clamp } from '../tile-values.js';
import { Chance } from './chance.js';
import { Bend } from './closer-bend.js';
import { drawnLines, type Spot } from './closer-drawn.js';
import { landUnder, linesOf } from './closer-lines.js';
import { ALONE, WATER, gatheringsOf, settlementsOf, type Kind } from './closer-towns.js';
import { farFrom, gridOf, stepsFrom, type Grid } from './grid.js';
import { assertSeed } from './settings.js';

/** How many kilometres a cell of a closer map is across, or a little more or less where that goes into a cell of the first map a whole number of times. */
export const CLOSER_CELL = 0.15;
/** How many kilometres of a settlement each of its cells on the first map stands for, where that has it larger than it is. */
const TOWN_CELL = 1;

/** What a settlement has where, by how far that is from `cell`: 1 is as far as its outermost houses are from the middle, and east and south are more. One can have several of these, each from a cell of its own. */
export interface CloserTown {
  /** A cell of the map in the settlement. */
  readonly cell: number;
  /** Its parts: each house is of the nearest one, and a castle that stands alone has none. */
  readonly quarters?: readonly { readonly at: MapPoint; readonly look: TerrainLook }[];
  /** What is around it, each as far as `size` from its middle. */
  readonly grounds?: readonly { readonly at: MapPoint; readonly size: number; readonly look: TerrainLook }[];
  /** Its large buildings, a large `structure` each unless they have a look of their own. */
  readonly buildings?: readonly { readonly at: MapPoint; readonly look?: TerrainLook }[];
}

export interface CloserMapSettings extends GridSize {
  /** A map without single houses. */
  readonly map: HexMap;
  /** How many kilometres a cell of `map` is across, from 0.6. */
  readonly cellSize: number;
  /** What is to be in the middle, as `centerOf` gives it for a cell of `map`. */
  readonly at: MapPoint;
  /** The same seed makes the same land, whichever part of it is asked for. */
  readonly seed?: string | number;
  readonly towns?: readonly CloserTown[];
}

export interface CloserMap {
  readonly map: HexMap & { readonly cells: readonly number[] };
  /** For each of its cells the one of the first map that it is in. */
  readonly within: readonly number[];
  /** For each cell of the first map whose middle is on it the cell that is on. */
  readonly middles: ReadonlyMap<number, number>;
  /** For each of `towns` the cells at the middle of its quarters and grounds and those of its buildings; null for what is off the map, and for a building without room on dry land. */
  readonly towns: readonly { readonly quarters: readonly (number | null)[]; readonly grounds: readonly (number | null)[]; readonly buildings: readonly (number | null)[] }[];
}

/** What there is of other land in land of a kind, too small for the first map: where the hills and hollows of one of the {@link FIELDS} are over `over`, or with `isLow` as far under 0. */
const SMALLER: Readonly<Partial<Record<TerrainKind, readonly { readonly kind: TerrainKind; readonly field: keyof typeof FIELDS; readonly over: number; readonly isLow?: boolean }[]>>> = {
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

const LARGE: KindLook = { kind: 'structure', size: 'large' };
const [POORER, OLDER]: readonly KindLook[] = [{ kind: 'town', density: 'dense', land: 'own' }, { kind: 'city', density: 'dense' }];
/** How far from where it should be a building may stand, in cells. */
const FAR_OFF = 8;
/** How many cells are made around those asked for, so that what depends on its surroundings is the same on every part: a building there that keeps another away from its place. */
const MARGIN = 2 * FAR_OFF + 4;
/** How far the land on each side of a wall goes on to it at most, in cells. */
const TO_WALL = 10;
/** How far from the middle of a cell of the first map a pond stays, in cells of that. */
const DRY = 0.3;

/** What a cell is taken by; what is taken by more gives way to nothing before it. */
const [OPEN, HOUSES, GROUND, RIVER, WALL, ROAD, BUILDING] = [0, 1, 2, 3, 4, 5, 6];

/**
 * A part of a map of a country as somebody sees it who is there, with cells of {@link CLOSER_CELL} km: the same coasts, rivers and roads, settlements in
 * their real size, about {@link TOWN_CELL} km a cell, with streets, walls and gates, and the woods, hills and fields that are too small for the first map. Throws where that has cells which
 * are as close already, or is a map with single houses.
 */
export function closerMap({ map, cellSize, at, cols, rows, seed = 0, towns = [] }: CloserMapSettings): CloserMap {
  assertHexMap(map);
  assertWhole({ cols, rows }, 1);
  if (!(cellSize >= 4 * CLOSER_CELL && cellSize < Infinity)) throw new Error(`\`cellSize\` is ${String(cellSize)}; there is a closer map from 0.6 km a cell.`);
  if (map.scale === 'village') throw new Error('A map with single houses has no closer one.');
  for (const point of [at, ...towns.flatMap(({ quarters = [], grounds = [], buildings = [] }) => [...quarters, ...grounds, ...buildings].map(one => one.at))]) {
    if (!Number.isFinite(point.x + point.y)) throw new Error(`\`at\` is ${JSON.stringify(point)}; it takes two numbers, \`x\` and \`y\`.`);
  }
  for (const { size } of towns.flatMap(({ grounds = [] }) => grounds)) if (!(size > 0 && size < Infinity)) throw new Error(`\`size\` is ${String(size)}; it takes a number above 0.`);
  assertSeed(seed);
  const finer = Math.round(cellSize / CLOSER_CELL);
  const coarse = gridOf(map);
  const looks = new Looks(map.looks);
  const kinds = Array.from({ length: coarse.count }, (_, cell) => (map.cells[cell] === UNSEEN ? null : looks.kindOf(map.cells[cell])));
  const settlements = settlementsOf(coarse, kinds);
  const lines = linesOf(coarse, kinds, settlements);
  const chance = new Chance(seed);
  const bend = new Bend(gatheringsOf(settlements.all), finer, Math.min(1, TOWN_CELL / cellSize), chance);

  const { left, top } = cornerOf(map, finer, bend.closer(at), { cols, rows });
  const grid = partOf(left - MARGIN, top - MARGIN, cols + 2 * MARGIN, rows + 2 * MARGIN);
  const cellAt = ([col, row]: Spot): number | null => {
    const [x, y] = [col - left + MARGIN, row - top + MARGIN];
    return x < 0 || y < 0 || x >= grid.cols || y >= grid.rows ? null : y * grid.cols + x;
  };
  const cellOf = (point: MapPoint) => cellAt(spotOf(point));

  // The land, with the houses of the settlements.
  const flat = grid.centres.map(centre => bend.straightened(centre));
  const from = flat.map(point => bend.spread(point));
  const within = from.map(point => nearestCell(coarse, point));
  const land = landUnder(coarse, kinds, settlements, lines.walls, cell => map.cells[cell] !== UNSEEN);
  const ground = from.map((point, cell) => land.at(within[cell], point));
  const drawn = drawnLines({ lines, bend, grid, spotOf, cellAt, finer });
  // A wall cuts the corners of the cells that it goes through: what is on which side of it only the wall itself tells.
  const sides = new Map<number, number>();
  const isOpen = (cell: number) => map.cells[within[cell]] !== UNSEEN && !drawn.walls.has(cell) && !drawn.rivers.has(cell);
  within.forEach((cell, i) => { if (isOpen(i) && !land.isBetween(cell) && grid.neighbours[i].some(beside => land.isBetween(within[beside]))) sides.set(i, 0); });
  for (const [cell, far] of sides) {
    for (const beside of far < TO_WALL ? grid.neighbours[cell] : []) {
      if (sides.has(beside) || !isOpen(beside) || !land.isBetween(within[beside])) continue;
      sides.set(beside, far + 1);
      ground[beside] = far === 0 ? land.beside(within[cell], within[beside], from[beside]) : ground[cell];
    }
  }
  const cells = ground.map(cell => (cell < 0 ? looks.placeOf('grass') : map.cells[cell]));
  const taken = new Uint8Array(grid.count);
  const kindAt = (cell: number) => (cells[cell] === UNSEEN ? null : looks.kindOf(cells[cell]));
  /** In the water of the first map; a pond is no more in the way than the land around it. */
  const isWet = (cell: number) => WATER.includes(kinds[ground[cell]]);
  const fieldOf = (name: keyof typeof FIELDS) => chance.field(grid, FIELDS[name].size, FIELDS[name].rough);
  const fields = { woods: fieldOf('woods'), rises: fieldOf('rises'), fields: fieldOf('fields') };
  ground.forEach((cell, i) => {
    if (cells[i] === UNSEEN) return;
    if (settlements.of[cell] >= 0) {
      taken[i] = HOUSES;
      if (!['city', ...ALONE].includes(kinds[cell]!)) return;
      if (kinds[cell] !== 'city') cells[i] = looks.placeLike(cells[i], { kind: 'city' });
      const height = fields.woods[i];
      if (height > 0.3) cells[i] = looks.placeWith(cells[i], POORER);
      else if (height < -0.45) cells[i] = looks.placeWith(cells[i], OLDER);
      return;
    }
    const smaller = SMALLER[kindAt(i) as TerrainKind]?.find(({ field, over, isLow = false }) => fields[field][i] * (isLow ? -1 : 1) > over);
    if (smaller && !(WATER.includes(smaller.kind) && farFrom(from[i], coarse.centres[within[i]]) < DRY)) cells[i] = looks.placeLike(cells[i], { kind: smaller.kind });
  });

  // What the setting says of the settlements.
  const plans = towns.map(town => {
    const settlement = settlements.all[settlements.of[town.cell]];
    if (!settlement) throw new Error(`\`towns\` has the cell ${town.cell}, where there is no settlement.`);
    const middle = bend.gathered(coarse.centres[town.cell]);
    const size = settlement.houses * bend.scale;
    const straightAt = ({ x, y }: MapPoint): MapPoint => ({ x: middle.x + x * size, y: middle.y + y * size });
    return { ...town, id: settlements.of[town.cell], size, straightAt, cellFor: (point: MapPoint) => cellOf(bend.crooked(straightAt(point))) };
  });
  const quarters = plans.flatMap(({ id, straightAt, quarters: own = [] }) => own.map(({ at: middle, look }) => ({ id, middle: straightAt(middle), look })));
  const grounds = plans.flatMap(({ size, straightAt, grounds: own = [] }) => own.map(({ at: middle, look, size: far }) => ({ middle: straightAt(middle), far: far * size, look })));
  for (let cell = 0; cell < grid.count; cell++) {
    if (cells[cell] === UNSEEN || isWet(cell)) continue;
    if (taken[cell] === HOUSES) {
      let nearest: { readonly look: TerrainLook } | undefined;
      let least = Infinity;
      for (const quarter of quarters) {
        const far = quarter.id === settlements.of[ground[cell]] ? farFrom(quarter.middle, flat[cell]) : Infinity;
        if (far < least) [nearest, least] = [quarter, far];
      }
      if (nearest) cells[cell] = looks.placeOf(nearest.look);
      continue;
    }
    const one = grounds.find(({ middle, far }) => farFrom(middle, flat[cell]) + fields.rises[cell] * 0.15 * far < far);
    if (!one) continue;
    cells[cell] = looks.placeOf(one.look);
    taken[cell] = GROUND;
  }

  for (const [cell, source] of drawn.rivers) {
    if (cells[cell] === UNSEEN || isWet(cell)) continue;
    cells[cell] = map.cells[source];
    taken[cell] = RIVER;
  }
  const tilled = new Map(Array.from(taken.keys()).filter(cell => taken[cell] === HOUSES).map(cell => [cell, 0]));
  for (const [cell, far] of tilled) {
    if (far < TILLED_AROUND) for (const beside of grid.neighbours[cell]) if (!tilled.has(beside)) tilled.set(beside, far + 1);
    const isInside = settlements.walledIn[ground[cell]] >= 0;
    if (taken[cell] === OPEN && !isInside && TILLED.includes(kindAt(cell)) && fields.fields[cell] + (TILLED_AROUND - 1 - far) * 0.09 > 0.12) cells[cell] = looks.placeLike(cells[cell], { kind: 'farmland' });
  }
  for (const [cell, source] of drawn.walls) {
    if (cells[cell] === UNSEEN || isWet(cell) || taken[cell] === RIVER) continue;
    cells[cell] = kinds[source] === 'gate' ? looks.placeWith(map.cells[source], { kind: 'wall' }) : map.cells[source];
    taken[cell] = WALL;
  }
  for (const [cell, source] of drawn.roads) {
    if (cells[cell] === UNSEEN || isWet(cell) && taken[cell] !== RIVER) continue;
    if (taken[cell] === WALL) cells[cell] = looks.placeWith(cells[cell], { kind: 'gate' });
    else if (source === null || taken[cell] === HOUSES && kinds[source] !== 'road') cells[cell] = looks.placeLike(cells[cell], { kind: 'road' });
    else cells[cell] = map.cells[source];
    taken[cell] = ROAD;
  }

  /** The nearest free cell to `target` where `isHere`, or to where that is none, with a building on it that looks as `placeOn` says for what was there. */
  const stand = (target: number | null, placeOn: (place: number) => number, isHere: (cell: number) => boolean): number | null => {
    if (target === null) return null;
    const free = [...stepsFrom(grid, target, FAR_OFF).keys()].filter(cell => (taken[cell] === OPEN || taken[cell] === HOUSES || taken[cell] === GROUND) && cells[cell] !== UNSEEN && !isWet(cell) && !grid.neighbours[cell].some(beside => taken[beside] === BUILDING));
    const cell = free.find(isHere) ?? free[0] as number | undefined;
    if (cell === undefined) return null;
    cells[cell] = placeOn(cells[cell]);
    taken[cell] = BUILDING;
    return cell;
  };
  const inPart = (cell: number | null): number | null => {
    if (cell === null) return null;
    const [col, row] = [cell % grid.cols - MARGIN, Math.floor(cell / grid.cols) - MARGIN];
    return col < 0 || row < 0 || col >= cols || row >= rows ? null : row * cols + col;
  };
  const stood = plans.map(({ id, cellFor, buildings = [], ...town }) => {
    const isOwn = (cell: number) => taken[cell] === HOUSES && settlements.of[ground[cell]] === id;
    const middlesOf = (parts: readonly { readonly at: MapPoint }[] = []) => parts.map(({ at: middle }) => inPart(cellFor(middle)));
    return { quarters: middlesOf(town.quarters), grounds: middlesOf(town.grounds), buildings: buildings.map(({ at: spot, look }) => inPart(stand(cellFor(spot), place => (look === undefined ? looks.placeLike(place, LARGE) : looks.placeOf(look)), isOwn))) };
  });
  kinds.forEach((kind, cell) => {
    if (!ALONE.includes(kind) || plans.some(({ id, buildings }) => id === settlements.of[cell] && buildings?.length)) return;
    stand(cellOf(bend.closer(coarse.centres[cell])), () => looks.placeWith(map.cells[cell], { size: 'large' }), spot => taken[spot] === HOUSES);
  });

  const cropped = Array.from({ length: cols * rows }, (_, cell) => (Math.floor(cell / cols) + MARGIN) * grid.cols + cell % cols + MARGIN);
  const middles = new Map<number, number>();
  for (const cell of new Set(cropped.map(one => within[one]))) {
    const here = inPart(cellOf(bend.closer(coarse.centres[cell])));
    if (here !== null) middles.set(cell, here);
  }
  return { map: { cols, rows, cells: cropped.map(cell => cells[cell]), looks: looks.all, style: map.style }, within: cropped.map(cell => within[cell]), middles, towns: stood };
}

/** The looks of a map, with those that are added. */
class Looks {
  readonly all: TerrainLook[];
  private readonly places = new Map<string, number>();

  constructor(looks: readonly TerrainLook[]) {
    this.all = [...looks];
    looks.forEach((look, place) => { if (!this.places.has(keyOf(look))) this.places.set(keyOf(look), place); });
  }

  placeOf(look: TerrainLook): number {
    const key = keyOf(look);
    let place = this.places.get(key);
    if (place === undefined) this.places.set(key, place = this.all.push(look && typeof look === 'object' && 'kind' in look && Object.keys(look).length === 1 ? look.kind : look) - 1);
    return place;
  }

  /** `look` in the style that the one in `place` is in. */
  placeLike(place: number, look: KindLook): number {
    const style = this.partsOf(place)?.style;
    return this.placeOf(style ? { ...look, style } : look);
  }

  /** The look in `place` with `other` instead of what it has of that. */
  placeWith(place: number, other: Partial<KindLook>): number {
    const parts = this.partsOf(place);
    return parts ? this.placeOf({ ...parts, ...other }) : place;
  }

  kindOf(place: number): Kind {
    const kind = this.partsOf(place)?.kind ?? null;
    return kind === 'plain' ? null : kind;
  }

  /** The look in `place` by its kind; null for a recipe. */
  private partsOf(place: number): KindLook | null {
    const look = this.all[place];
    return typeof look === 'string' ? { kind: look } : look && 'kind' in look ? look : null;
  }
}

/** The same for two looks that say the same. */
function keyOf(look: TerrainLook): string {
  if (typeof look === 'string') return JSON.stringify([['kind', look]]);
  return JSON.stringify(look && 'kind' in look ? Object.entries(look).sort(([a], [b]) => (a < b ? -1 : 1)) : look ?? null);
}

/** Where a part of the closer map with `middle` in its middle begins; its first row is an even one, so that its rows stand as those of the whole. */
function cornerOf(map: GridSize, finer: number, middle: MapPoint, { cols, rows }: GridSize): { readonly left: number; readonly top: number } {
  const whole = { cols: Math.ceil((map.cols + 0.5) * finer), rows: Math.ceil((map.rows + 0.5) * finer) };
  const top = clamp(Math.round(middle.y - rows / 2), 0, Math.max(0, whole.rows - rows));
  return { left: clamp(Math.round(middle.x - cols / 2), 0, Math.max(0, whole.cols - cols)), top: top + top % 2 };
}

function partOf(left: number, top: number, cols: number, rows: number): Grid {
  return { ...gridOf({ cols, rows }), centres: Array.from({ length: cols * rows }, (_, cell) => centerAt(left + cell % cols, top + Math.floor(cell / cols))) };
}

/** The column and the row of the cell that a point is in, on a map without edges. */
function spotOf({ x, y }: MapPoint): Spot {
  let best: Spot = [0, 0];
  let least = Infinity;
  for (let row = Math.floor(y) - 1; row < Math.floor(y) + 2; row++) {
    const col = Math.round(x - 0.75 - (standsEast(row) ? 0.25 : -0.25));
    const centre = centerAt(col, row);
    const far = hexDistance(x - centre.x, y - centre.y);
    if (far < least) [best, least] = [[col, row], far];
  }
  return best;
}

/** The cell of a map that a point is in, or the nearest to one off it. */
function nearestCell({ cols, rows }: GridSize, point: MapPoint): number {
  const [col, row] = spotOf(point);
  return clamp(row, 0, rows - 1) * cols + clamp(col, 0, cols - 1);
}
