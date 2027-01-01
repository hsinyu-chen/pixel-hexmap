import { farFrom } from '../hex-layout.js';
import type { QuarterKind } from '../quarter-kinds.js';
import { decided, remembered } from '../tile-values.js';
import type { Laid } from './closer-cells.js';
import type { Spot } from './closer-drawn.js';
import type { JobGroup, JobQuarter } from './closer-job.js';
import { isSeldom, leastOf, mayBe } from './closer-life.js';
import { SLOT, isBuilding, type Slot } from './closer-looks.js';
import { SCENES, TURNS, cellsOf, spotIn, type SceneCell } from './closer-scenes.js';
import { TAKEN } from './closer-taken.js';
import { thirdOf, type Ward } from './closer-wards.js';
import { stepsFrom } from './grid.js';
import { reach } from './reach.js';

/** How much of a group there is at least, and how many steps from the middle of a quarter and of a ward it lies at most. */
const [LEAST, FROM_QUARTER, FROM_WARD] = [0.85, 4, 2];
/** How many steps a small group goes from its middle, and how many cells it is at least from the middle of a quarter to where there is the same group once more. */
const [SMALL, BESIDE] = [3, 18];
/** How many cells it is at least from one small group to the same one in another ward. */
const ALIKE = 12;
/** How many small groups a kind has. */
export const SMALL_ONES = 4;
/** The share of the wards that can have a group, of those of a kind that there are many of side by side. */
const SHARE = 0.8;
/** How many steps nearer to a street a door has to be for a cell less of the group. */
const CELL_LESS = 2;

/** A quarter of the settings with the cell of its middle; null where it has no room. */
export interface QuarterIn extends JobQuarter {
  readonly heart: number | null;
}

/** A large building that is there already with its cell, and what it would be in a group; null for one that none has, or that the settings say nothing of. */
export interface Named {
  readonly cell: number;
  readonly slot: Slot | null;
}

/** A group of buildings in a town. */
export interface GroupIn {
  readonly group: JobGroup;
  readonly cells: readonly number[];
  readonly door: number;
  /** The place of the quarter that it is in the middle of, and that of the building that is its main one; -1 for none. */
  readonly quarter: number;
  readonly leader: number;
}

type Choice = Pick<JobGroup, 'kind' | 'size' | 'scene'>;
/** A group as it can lie, and what speaks against that. */
interface Lie extends Pick<GroupIn, 'group' | 'cells' | 'door'> {
  readonly cost: number;
}

/** Where the group of a ward can be, and the cells that the middle of another one is too near in. */
interface SeatPlace {
  readonly ward: Ward;
  readonly middle: number;
  readonly at: number;
  readonly near: ReadonlySet<number>;
}

/** The same with the group that it would have; null where there is no room. */
interface Seat extends SeatPlace {
  /** The wards that it is in or beside. */
  readonly reaches: ReadonlySet<string>;
  /** Of two that are too close the lower one comes first. */
  readonly order: number;
  readonly lie: Lie | null;
}

/** How a cell of a group is taken. */
function takenBy({ slot, isDoor }: Pick<SceneCell, 'slot' | 'isDoor'>): number {
  if (isDoor) return TAKEN.road;
  if (isBuilding(slot)) return TAKEN.building;
  return slot === 'wall' ? TAKEN.wall : TAKEN.ground;
}

function sceneOf({ kind, size, scene }: Choice, turn: number): readonly SceneCell[] {
  return cellsOf(SCENES[kind]![size][scene], turn);
}

/** Puts a group into a part, and gives back its cells there. */
export function putGroup({ cellAt, cells, own, taken }: Pick<Laid, 'cellAt' | 'cells' | 'own' | 'taken'>, group: JobGroup): readonly number[] {
  return sceneOf(group, group.turn).flatMap((one, i) => {
    const cell = group.without.includes(i) ? null : cellAt(spotIn(group.at, one));
    if (cell === null) return [];
    cells[cell] = own[cell] + SLOT[one.slot];
    taken[cell] = takenBy(one);
    return [cell];
  });
}

/**
 * The groups of buildings in a city: one in the middle of each of its `quarters` of a kind that has any, a large one where there is room, and small ones in some of its wards. Where a quarter has one of the `buildings` that is what the main one of a group would be, the group lies around that.
 * They take nothing but houses, and none beside water, a wall, another group or the edge of the part: there is a way around each. Where a ward can have one goes by chance and by the land, not by what the wards are, so that one that becomes another changes no group but its own.
 */
export function groupsIn(laid: Laid, town: number, quarters: readonly QuarterIn[], buildings: readonly Named[], spots: readonly number[]): readonly GroupIn[] {
  const { grid, cellAt, spotAt, isInPart, taken, builtAt, waterAt, walls, isDry, quarterAt, quarterKindAt, mainKindOf, wardIn, wardAt, crookedSpot } = laid;
  const { neighbours, centres } = grid;
  const isOurs = (cell: number) => isInPart(cell) && taken[cell] === TAKEN.houses && builtAt(cell) === town;
  const isRoomy = decided(cell => isOurs(cell) && neighbours[cell].every(beside => isInPart(beside) && waterAt(beside) === null && !walls.has(beside)));
  const quarterOf = remembered((cell: number) => quarterAt(cell, town));
  const named = new Set([...buildings.map(({ cell }) => cell), ...spots]);
  const besideNamed = new Set(buildings.flatMap(({ cell }) => neighbours[cell]));
  const streets = [...taken.keys()].filter(cell => isInPart(cell) && taken[cell] === TAKEN.road);
  const { far: toStreet } = reach(grid, streets, (far, next) => (isInPart(next) && isDry(next) && !walls.has(next) ? far + 1 : Infinity));
  /** The cells of groups and those around them. */
  const given = new Set<number>();
  const give = (cells: Iterable<number>) => { for (const cell of cells) for (const one of [cell, ...neighbours[cell]]) given.add(one); };
  const isFree = (cell: number, quarter: number) => isRoomy(cell) && !given.has(cell) && quarterOf(cell) === quarter;

  /** A group with its middle at `at`, its main building being there already if it `isLed`; null where there is too little room, and where no way goes from its door to its main building. */
  const lieAt = (choice: Choice, turn: number, at: Spot, quarter: number, isLed: boolean): Lie | null => {
    const scene = sceneOf(choice, turn);
    const most = (1 - LEAST) * scene.length;
    const without: number[] = [];
    const own = new Map<number, SceneCell>();
    let [door, main] = [-1, -1];
    for (const [i, one] of scene.entries()) {
      const { slot, isMain, isDoor } = one;
      const cell = cellAt(spotIn(at, one));
      if (cell !== null && isMain) main = cell;
      if (cell !== null && isDoor) door = cell;
      if (cell !== null && !(isLed && isMain) && isFree(cell, quarter) && !named.has(cell) && !(isBuilding(slot) && besideNamed.has(cell))) own.set(cell, one);
      else if (without.push(i) > most || slot === 'wall' || isDoor || isMain && !isLed) return null;
    }
    const inside = new Set([door]);
    for (const cell of inside) for (const beside of neighbours[cell]) { const one = own.get(beside); if (one && takenBy(one) === TAKEN.ground && one.slot !== 'lake') inside.add(beside); }
    if (!neighbours[main].some(cell => inside.has(cell))) return null;
    const out = Math.min(...neighbours[door].filter(cell => !own.has(cell)).map(cell => toStreet[cell]));
    return { group: { ...choice, turn, at, without }, cells: [...own.keys()], door, cost: (out < Infinity ? out : 0) + without.length * CELL_LESS };
  };
  const best = (lies: readonly (Lie | null)[]) => lies.reduce((least, one) => (one && (!least || one.cost < least.cost) ? one : least), null);
  const around = (choice: Choice, quarter: number, leader: number) => best(TURNS.map(turn => {
    const { down, half } = sceneOf(choice, turn).find(({ isMain }) => isMain)!;
    return lieAt(choice, turn, spotIn(spotAt(leader), { down: -down, half: -half }), quarter, true);
  }));
  const near = (choice: Choice, quarter: number, middle: number, steps: number) => best([...stepsFrom(grid, middle, steps)].flatMap(([cell, off]) => TURNS.map(turn => {
    const lie = lieAt(choice, turn, spotAt(cell), quarter, false);
    return lie && { ...lie, cost: lie.cost + off };
  })));

  const found: GroupIn[] = [];
  const add = (lie: Lie | null, quarter: number, leader = -1): boolean => {
    if (!lie) return false;
    found.push({ group: lie.group, cells: lie.cells, door: lie.door, quarter, leader });
    give(lie.cells);
    return true;
  };
  /** Whether no quarter near a cell has the same group, or would have it if it were of another one of the `kinds` that there can be. */
  const isNew = ({ size, scene }: Choice, cell: number, kinds: readonly QuarterKind[]) => !found.some(({ group, quarter }) => quarter >= 0 && group.size === size && group.scene === scene
    && farFrom(centres[cell], centres[quarters[quarter].heart!]) < BESIDE && mayBe(quarters[quarter]).some(one => kinds.includes(one)));
  const mainOf = (choice: Choice): Slot => sceneOf(choice, 0).find(({ isMain }) => isMain)!.slot;

  quarters.forEach((quarter, place) => {
    const { heart: middle } = quarter;
    const kind = mainKindOf(quarter);
    if (middle === null || !kind || !SCENES[kind]) return;
    const farTo = (cell: number) => farFrom(centres[cell], centres[middle]);
    const { look } = wardIn(town, middle);
    const choices = (size: Choice['size']) => [...SCENES[kind]![size].keys()].map((scene): Choice => ({ kind, size, scene })).filter(choice => isNew(choice, middle, mayBe(quarter)));
    const large = choices('large');
    const all = [...look < 0.5 ? large : large.reverse(), ...choices('small')];
    const own = [...buildings.keys()].filter(i => builtAt(buildings[i].cell) === town && quarterOf(buildings[i].cell) === place).sort((a, b) => farTo(buildings[a].cell) - farTo(buildings[b].cell));
    const isLed = own.some(leader => all.some(choice => mainOf(choice) === buildings[leader].slot && add(around(choice, place, buildings[leader].cell), place, leader)));
    if (!isLed) all.filter(choice => !own.some(i => buildings[i].slot === mainOf(choice))).some(choice => add(near(choice, place, middle, FROM_QUARTER), place));
  });

  const wards = new Map<string, Ward>();
  for (const cell of taken.keys()) if (isOurs(cell)) { const ward = wardAt(cell); wards.set(ward.key, ward); }
  // The seat of government in the middle of a city is there whatever life is like.
  const heart = [...wards.values()].find(({ place: [, col, row] }) => col === 0 && row === 0);
  const inHeart = heart ? cellAt(crookedSpot(heart.middle)) : null;
  if (inHeart !== null && builtAt(inHeart) === town && quarterOf(inHeart) < 0 && quarterKindAt(inHeart) === 'government') {
    [...SCENES.government!.small.keys()].some(scene => add(near({ kind: 'government', size: 'small', scene }, -1, inHeart, FROM_QUARTER), -1));
  }
  const places = [...wards.values()].flatMap(ward => placeOf(ward) ?? []).sort((a, b) => a.ward.mark - b.ward.mark);
  // Which of its groups a ward can have goes by where the others are and not by what they are: each has another one than those nearest to it, or none.
  const scenes: (number | null)[] = [];
  places.forEach(({ at, near }) => {
    const farTo = (scene: number) => Math.min(...scenes.flatMap((one, other) => (one === scene && !near.has(places[other].at) ? [farFrom(centres[at], centres[places[other].at])] : [])));
    const scene = leastOf([...Array(SMALL_ONES).keys()], one => -farTo(one));
    scenes.push(farTo(scene) < ALIKE ? null : scene);
  });
  const seats = places.map((place, i) => seatOf(place, scenes[i]));
  /** Whether two seats are too close for a group in each. */
  const areClose = (one: Seat, other: Seat) => one !== other && one.near.has(other.at);
  const isBefore = (one: Seat, other: Seat) => one.order < other.order || one.order === other.order && one.ward.mark < other.ward.mark;
  /** Whether a group leaves the room to another one. What a ward is counts for that only with a group that is in some of it. */
  const isGiving = (seat: Seat, other: Seat): boolean => {
    const [there, here] = [seat.reaches.has(other.ward.key), other.reaches.has(seat.ward.key)];
    if (there) return other.lie !== null && (!here || isBefore(other, seat));
    return !here && other.ward.mark < seat.ward.mark;
  };
  for (const seat of seats) if (!seats.some(other => areClose(seat, other) && isGiving(seat, other))) add(seat.lie, -1);
  return found;

  /** Where the group of a ward can be; null where its middle is in no house of the town. */
  function placeOf(ward: Ward): SeatPlace | null {
    const middle = cellAt(crookedSpot(ward.middle));
    if (middle === null || builtAt(middle) !== town) return null;
    const quarter = quarterOf(middle);
    const roomAt = (cell: number) => [...stepsFrom(grid, cell, SMALL).keys()].filter(one => isRoomy(one) && quarterOf(one) === quarter).length;
    const at = leastOf([...stepsFrom(grid, middle, FROM_WARD).keys()], cell => -roomAt(cell));
    return { ward, middle, at, near: new Set(stepsFrom(grid, at, 2 * SMALL + 1).keys()) };
  }

  function seatOf(place: SeatPlace, scene: number | null): Seat {
    const { ward, middle, at } = place;
    const quarter = quarterOf(middle);
    const kind = quarterKindAt(middle);
    const isOften = !kind || !isSeldom(kind) || quarter >= 0;
    const choice: Choice | null = scene !== null && kind && SCENES[kind] && !(isOften && ward.mark > SHARE) ? { kind, size: 'small', scene } : null;
    return {
      ...place, order: isOften ? 1 + thirdOf(ward) : 0,
      reaches: new Set([...stepsFrom(grid, at, SMALL + 1).keys()].filter(cell => builtAt(cell) === town).map(cell => wardAt(cell).key)),
      lie: choice && isNew(choice, at, [choice.kind]) ? near(choice, quarter, at, 0) : null,
    };
  }
}
