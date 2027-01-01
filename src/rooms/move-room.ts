import { clamp } from '../tile-values.js';
import { around, canJoin, doorIn, isOver, overlap, type Block, type Box } from './blocks.js';
import { blockOf, builtFrom, keptDoors, type Draft } from './built.js';
import { wantOf } from './furnish-told.js';
import { STEP, WALL, type FloorPlan, type HousePlan, type PlanPoint, type PlannedRoom } from './house-plan.js';
import { flightsOf, isFlight } from './stairs.js';
import { Ties } from './ties.js';

/** How far from where it was dropped a room is moved at most, in steps: so that it has a wall with room for a door with another, and so that it does not lie on the stairwell. */
const [NEAR, FAR] = [3, 24];
/** How far from the house a room can be dropped, in steps. */
const BEYOND = 40;
/** In how many places a room with stairs is tried, and how many steps apart these are, until its stairs have room clear of the doors. */
const [TRIES, APART] = [6, 2];

/**
 * The plan with a room where it was dropped, its corner at `to`, or less than two metres from there where it lies against another room, and no more than 20 metres from the house. Those that it lies on go elsewhere, and a short corridor is where there would be no way.
 * A room that one gets into from it alone goes with it. One with stairs stays over the room that they lead to, as near to `to` as that lets it.
 * The stairwell of a house of several floors stays, and a room that is dropped on it goes beside it. Dropped itself, it goes there on every floor.
 */
export function moveRoom(plan: HousePlan, id: string, to: PlanPoint): HousePlan {
  const from = plan.floors.find(({ rooms }) => rooms.some(room => room.id === id));
  const room = from?.rooms.find(one => one.id === id);
  if (!from || !room) throw new Error(`"${id}": The house has no room with this id.`);
  if (!Number.isFinite(to.x) || !Number.isFinite(to.y)) throw new Error(`"${id}": ${String(to.x)}, ${String(to.y)} is no place to move it to.`);
  const all = plan.floors.flatMap(({ rooms }) => rooms);
  const ties = new Ties(all);
  const house = around(all.map(blockOf));
  const own = blockOf({ ...room, x: to.x, y: to.y });
  const there = { ...own, x: clamp(own.x, house.x - own.w - BEYOND, house.x + house.w + BEYOND), y: clamp(own.y, house.y - own.h - BEYOND, house.y + house.h + BEYOND) };
  const over = flightsOf(plan.floors.map(({ floor, rooms }) => ({ floor, ids: rooms.map(one => one.id) })), ties)
    .flatMap(({ lower, upper }) => all.filter(one => (lower === id ? one.id === upper : upper === id && one.id === lower) && one.things.some(({ to: other }) => other === id))).map(blockOf);
  const isFree = room.kind === 'stairs' || plan.floors.length < 2;
  const others = from.rooms.filter(one => one !== room).map(blockOf);
  const told = all.map(({ id: one, wants, joins, inside }) => ({ id: one, joins, inside, wants: wants?.map(wantOf) }));
  const built = (box: Block, lost: ReadonlySet<string | null>) => builtFrom(draftsOf(plan, { from, room, box, ties, lost }), plan.style, plan.seed, told);

  let best: HousePlan | null = null;
  const tried: Block[] = [];
  while (tried.length < (over.length > 0 ? TRIES : 1)) {
    const box = dropped(there, others, { isFree, ties, over, tried });
    if (!box) break;
    tried.push(box);
    let moved = built(box, new Set());
    // Those that no way can be laid to go elsewhere as well.
    const lost = lostIn(moved.floors.find(({ floor }) => floor === from.floor)!, id);
    if (lost.size > 0) moved = built(box, lost);
    best ??= moved;
    const climbs = moved.floors.flatMap(({ rooms }) => rooms).find(one => one.id === id)!.things.filter(isFlight).length;
    if (climbs >= over.length) return moved;
  }
  return best ?? built(there, new Set());
}

interface Move {
  readonly from: FloorPlan;
  readonly room: PlannedRoom;
  /** Where the room goes. */
  readonly box: Block;
  readonly ties: Ties;
  /** Other rooms of its floor that do not stay where they are. */
  readonly lost: ReadonlySet<string | null>;
}

function draftsOf(plan: HousePlan, { from, room, box, ties, lost }: Move): readonly Draft[] {
  /** Whether one gets into a room only from the one that is moved away from it, or from one that goes with that. */
  const goesAlong = (one: PlannedRoom): boolean => {
    const outer = from.rooms.find(({ id }) => id !== null && id === ties.insideOf(one.id));
    return !!outer && (outer === room ? !doorIn(blockOf(one), box) : goesAlong(outer));
  };
  return plan.floors.map((floor): Draft => {
    const moved = floor === from ? room : room.kind === 'stairs' ? floor.rooms.find(({ kind }) => kind === 'stairs') : undefined;
    if (!moved) return { ...floor, placed: floor.rooms, wanted: [] };
    const there = floor.rooms.filter(one => one === moved || !isDeadEnd(floor, one, moved));
    const stay = there.filter(one => one === moved || !overlap(blockOf(one), box) && !(floor === from && (lost.has(one.id) || goesAlong(one))));
    const placed = stay.map(one => (one === moved ? { ...one, x: box.x * STEP + WALL / 2, y: box.y * STEP + WALL / 2 } : one));
    return { floor: floor.floor, placed, doors: keptDoors(floor, one => (one === moved ? -1 : stay.indexOf(one))), wanted: there.filter(one => !stay.includes(one)) };
  });
}

/** The rooms of a floor that one cannot get to: neither from a room of it, nor from outside, nor by stairs. */
function lostIn({ rooms, doors }: FloorPlan, from: string): ReadonlySet<string | null> {
  const found = new Set(rooms.flatMap((room, i) => (room.id === from || room.kind === 'stairs' || room.things.some(isFlight) || doors.some(({ between: [a, b] }) => a === i && b === null) ? [i] : [])));
  for (const at of found) for (const { between: [a, b] } of doors) if (b !== null && (a === at || b === at)) found.add(a).add(b);
  return new Set(rooms.flatMap(({ id }, i) => (found.has(i) || id === null ? [] : [id])));
}

/** Whether a corridor that nobody told of leads nowhere without the room that is moved. */
function isDeadEnd({ rooms, doors }: FloorPlan, room: PlannedRoom, moved: PlannedRoom): boolean {
  if (room.id !== null || room.kind !== 'corridor') return false;
  const ends = doors.map(({ between }) => between.map(i => (i === null ? null : rooms[i]))).filter(both => both.includes(room) && !both.includes(moved));
  return ends.length < 2;
}

/** A block with its corner at each step of a box, the nearest to where it is first. */
function placesAround(block: Block, { x, y, w, h }: Box): readonly Block[] {
  const offOf = (at: Block) => (at.x - block.x) * (at.x - block.x) + (at.y - block.y) * (at.y - block.y);
  return Array.from({ length: w * h }, (_, i) => ({ ...block, x: x + i % w, y: y + Math.floor(i / w) })).sort((a, b) => offOf(a) - offOf(b));
}

interface Drop {
  /** Whether it can lie on the stairwell. */
  readonly isFree: boolean;
  readonly ties: Ties;
  /** The rooms that it has stairs to, and where it would be over them but does not get these. */
  readonly over: readonly Box[];
  readonly tried: readonly Box[];
}

/** Where a room comes to lie that is dropped on a floor; null where all such places are tried. */
function dropped(block: Block, others: readonly Block[], { isFree, ties, over, tried }: Drop): Block | null {
  const [first] = over;
  const around = first ? { x: first.x - block.w, y: first.y - block.h, w: first.w + block.w, h: first.h + block.h } : { x: block.x - FAR, y: block.y - FAR, w: 2 * FAR + 1, h: 2 * FAR + 1 };
  const places = placesAround(block, around).filter(place => over.every(box => isOver(place, box)) && !tried.some(({ x, y }) => Math.abs(place.x - x) <= APART && Math.abs(place.y - y) <= APART) && (isFree || !others.some(other => other.kind === 'stairs' && overlap(other, place))));
  if (first && places.length === 0) return null;
  const target = first ? places[0] : block;
  const isNear = (place: Block) => Math.abs(place.x - target.x) <= NEAR && Math.abs(place.y - target.y) <= NEAR;
  const isBeside = (place: Block) => others.some(other => doorIn(place, other) && (ties.between(place.id, other.id) !== null || canJoin(place.kind, other.kind)));
  return places.find(place => isNear(place) && isBeside(place)) ?? places[0] ?? block;
}
