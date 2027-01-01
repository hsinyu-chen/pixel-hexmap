import { Chance } from '../random/chance.js';
import { ROOM_KINDS, isRoomKind, type RoomKind } from '../room-kinds.js';
import { SEAT_NAMES, THING_NAMES, THING_SPOTS, isThingName, type WantedThing } from '../room-things.js';
import { DEFAULT_STYLE, STYLE_IDS, isStyleId, type StyleId } from '../styles.js';
import { around, canJoin, hasRoomForDoor, overlap, sharedWall, type Block, type Box } from './blocks.js';
import { doorsOf, groundBefore } from './doors.js';
import { EAVES, furnished, type Way } from './furnish.js';
import { spaceFor, toldThings, wantOf, type Want } from './furnish-told.js';
import type { Side } from './furnishings.js';
import { FACE, STEP, WALL, type FloorPlan, type HousePlan, type PlanPoint, type PlannedDoor, type PlannedRoom, type RoomThing } from './house-plan.js';
import { MOST, isMany, problemIn } from './kept-plan.js';
import { laidOut, type WantedRoom } from './layout.js';
import { ROOM_FAMILIES } from './room-families.js';
import { clamp } from '../tile-values.js';
import { SPACES } from './spaces.js';

export interface HouseRoom {
  /** Your own name for it, of which there is one in the house. */
  readonly id: string;
  readonly kind: RoomKind;
  /** 0, which it is when left out, is on the ground, 1 above that and -1 under it. */
  readonly floor?: number;
  /** All that stands in it, no more and no less, as far as there is room; none for an empty list. When left out it has what such a room mostly has. */
  readonly things?: readonly WantedThing[];
}

export interface HouseSettings {
  readonly rooms: readonly HouseRoom[];
  /** That of `before` when left out, else {@link DEFAULT_STYLE}. */
  readonly style?: StyleId;
  /** Houses with the same rooms differ by it. That of `before` when left out. */
  readonly seed?: string | number;
  /** The plan that there was: a room that is in both stays where it is. */
  readonly before?: HousePlan;
}

/** A room that has its place; without things it is furnished anew. */
type PlacedRoom = Omit<PlannedRoom, 'things'> & { readonly things: readonly RoomThing[] | null };

/** What is known of a floor before its rooms are laid out. */
interface Draft {
  readonly floor: number;
  readonly placed: readonly PlacedRoom[];
  readonly doors: readonly PlannedDoor[];
  readonly wanted: readonly WantedRoom[];
}

/** How deep the floor is that stays free before a door, and before an opening. */
const [BEFORE_DOOR, BEFORE_OPENING] = [13, 8];
/** How far from where it was dropped a room is moved at most, in steps: so that it has a wall with room for a door with another, and so that it does not lie on the stairwell. */
const [NEAR, FAR] = [3, 24];
/** How far from the house a room can be dropped, in steps. */
const BEYOND = 40;

/**
 * Lays out the rooms of a house, furnished in a style: each floor for itself, with the stairwell of them all at the same place. The same settings give the same plan.
 * A room that is in `before` keeps its place, its size and its things, but for those where a new door is, so that a house can grow while it is told of.
 * A room that is told of other things than before keeps those of its things that are still wanted, and gets or loses the others.
 * Only what lies where the stairwell has to be goes elsewhere, which is so for the room of the stairs itself once it is of another kind.
 */
export function housePlan({ rooms, style, seed, before }: HouseSettings): HousePlan {
  assertRooms(rooms);
  if (before) assertPlan(before);
  const own = style ?? before?.style ?? DEFAULT_STYLE;
  if (!isStyleId(own)) throw new Error(`"${String(own)}": No style has this name; there are ${STYLE_IDS.join(', ')}.`);
  const isLike = !before || style === undefined || style === before.style;
  const drafts = [...new Set(rooms.map(({ floor = 0 }) => floor))].map(floor => draftOf(rooms.filter(room => (room.floor ?? 0) === floor), floor, isLike, before?.floors.find(one => one.floor === floor)));
  return builtFrom(drafts, own, seed ?? before?.seed ?? 0, new Map(rooms.flatMap(({ id, things }) => (things ? [[id, things.map(wantOf)] as const] : []))));
}

/**
 * The plan with a room where it was dropped, its corner at `to`, or less than two metres from there where it lies against another room, and no more than 20 metres from the house. Those that it lies on go elsewhere, and a short corridor is where there would be no way.
 * The stairwell of a house of several floors stays, and a room that is dropped on it goes beside it. Dropped itself, it goes there on every floor.
 */
export function moveRoom(plan: HousePlan, id: string, to: PlanPoint): HousePlan {
  const from = plan.floors.find(({ rooms }) => rooms.some(room => room.id === id));
  const room = from?.rooms.find(one => one.id === id);
  if (!from || !room) throw new Error(`"${id}": The house has no room with this id.`);
  if (!Number.isFinite(to.x) || !Number.isFinite(to.y)) throw new Error(`"${id}": ${String(to.x)}, ${String(to.y)} is no place to move it to.`);
  const isStairs = room.kind === 'stairs';
  const house = around(plan.floors.flatMap(({ rooms }) => rooms.map(blockOf)));
  const own = blockOf({ ...room, x: to.x, y: to.y });
  const there = { ...own, x: clamp(own.x, house.x - own.w - BEYOND, house.x + house.w + BEYOND), y: clamp(own.y, house.y - own.h - BEYOND, house.y + house.h + BEYOND) };
  const box = dropped(there, from.rooms.filter(one => one !== room).map(blockOf), isStairs || plan.floors.length < 2);
  const drafts = plan.floors.map((floor): Draft => {
    const moved = floor === from ? room : isStairs ? floor.rooms.find(({ kind }) => kind === 'stairs') : undefined;
    if (!moved) return { ...floor, placed: floor.rooms, wanted: [] };
    const there = floor.rooms.filter(one => one === moved || !isDeadEnd(floor, one, moved));
    const stay = there.filter(one => one === moved || !overlap(blockOf(one), box));
    const placed = stay.map(one => (one === moved ? { ...one, x: box.x * STEP + WALL / 2, y: box.y * STEP + WALL / 2 } : one));
    return { floor: floor.floor, placed, doors: keptDoors(floor, one => (one === moved ? -1 : stay.indexOf(one))), wanted: there.filter(one => !stay.includes(one)) };
  });
  return builtFrom(drafts, plan.style, plan.seed, new Map(plan.floors.flatMap(({ rooms }) => rooms).flatMap(({ id, wants }) => (id !== null && wants ? [[id, wants.map(wantOf)] as const] : []))));
}

/** Whether a corridor that nobody told of leads nowhere without the room that is moved. */
function isDeadEnd({ rooms, doors }: FloorPlan, room: PlannedRoom, moved: PlannedRoom): boolean {
  if (room.id !== null || room.kind !== 'corridor') return false;
  const ends = doors.map(({ between }) => between.map(i => (i === null ? null : rooms[i]))).filter(both => both.includes(room) && !both.includes(moved));
  return ends.length < 2;
}

/** Where a room comes to lie that is dropped on a floor. */
function dropped(block: Block, others: readonly Block[], isFree: boolean): Block {
  const wide = 2 * FAR + 1;
  const places = Array.from({ length: wide * wide }, (_, i) => [i % wide - FAR, Math.floor(i / wide) - FAR] as const).sort(([a, b], [c, d]) => a * a + b * b - c * c - d * d)
    .map(([x, y]) => ({ ...block, x: block.x + x, y: block.y + y })).filter(place => isFree || !others.some(other => other.kind === 'stairs' && overlap(other, place)));
  const isNear = (place: Block) => Math.abs(place.x - block.x) <= NEAR && Math.abs(place.y - block.y) <= NEAR;
  const isBeside = (place: Block) => others.some(other => {
    const wall = sharedWall(place, other);
    return wall && hasRoomForDoor(wall) && canJoin(place.kind, other.kind);
  });
  return places.find(place => isNear(place) && isBeside(place)) ?? places[0] ?? block;
}

function draftOf(rooms: readonly HouseRoom[], floor: number, isLike: boolean, before?: FloorPlan): Draft {
  const told = new Map(rooms.map(room => [room.id, room]));
  const stays = new Map<PlannedRoom, PlacedRoom>();
  for (const room of before?.rooms ?? []) {
    const kind = room.id === null ? room.kind : told.get(room.id)?.kind;
    if (kind === undefined || !isRoomKind(kind)) continue;
    // A floor has one stairwell, which takes the name of the room that becomes it.
    if (kind === 'stairs' && room.kind !== 'stairs') continue;
    stays.set(room, { ...room, kind, things: isLike && kind === room.kind ? room.things : null });
  }
  const placed = [...stays.values()];
  const ids = new Set(placed.map(({ id }) => id));
  const doors = before ? keptDoors(before, room => placed.indexOf(stays.get(room)!)) : [];
  return { floor, placed, doors, wanted: rooms.filter(({ id }) => !ids.has(id)) };
}

/** A floor without the rooms that lie where the stairwell is on the others: they are to get another place. */
function clearedFor(stairs: Box | boolean, draft: Draft): Draft {
  const { placed, doors, wanted } = draft;
  if (typeof stairs !== 'object' || placed.some(({ kind }) => kind === 'stairs')) return draft;
  const [gone, left] = [true, false].map(isIn => placed.filter(room => overlap(blockOf(room), stairs) === isIn));
  return gone.length === 0 ? draft : { ...draft, placed: left, doors: keptDoors({ rooms: placed, doors }, room => left.indexOf(room)), wanted: [...wanted, ...gone] };
}

/** The doors of a floor between rooms that stay, by their new places. */
function keptDoors<T>({ rooms, doors }: { readonly rooms: readonly T[]; readonly doors: readonly PlannedDoor[] }, placeOf: (room: T) => number): readonly PlannedDoor[] {
  return doors.flatMap(door => {
    const [a, b] = [placeOf(rooms[door.between[0]]), door.between[1] === null ? null : placeOf(rooms[door.between[1]])];
    return a < 0 || b !== null && b < 0 ? [] : [{ ...door, between: [a, b] as const }];
  });
}

/** @param told What the rooms were told to have, by their ids. */
function builtFrom(drafts: readonly Draft[], style: StyleId, seed: string | number, told: ReadonlyMap<string | null, readonly Want[]>): HousePlan {
  const family = ROOM_FAMILIES[style];
  const ground = drafts.reduce((near, { floor }) => (Math.abs(floor) < Math.abs(near) || floor === -near && floor > near ? floor : near), Infinity);
  let stairs: Box | boolean = drafts.length > 1;
  let under: Box | null = null;
  const floors: FloorPlan[] = [];
  // What is there counts for the others: first the floors with a stairwell, then any with rooms, then the one on the ground.
  const order = [...drafts].sort((a, b) => rankOf(b) - rankOf(a) || Math.abs(a.floor - ground) - Math.abs(b.floor - ground) || a.floor - b.floor);
  for (const draft of order) {
    const { floor, placed, doors, wanted } = clearedFor(stairs, draft);
    const isGround = floor === ground;
    const chance = new Chance(`${seed} floor ${floor}`);
    const sized = wanted.map(room => ({ id: room.id, kind: room.kind, ...(told.has(room.id) && { space: spaceFor(room.kind, told.get(room.id)!, family) }) }));
    const blocks = laidOut({ isGround, placed: placed.map(blockOf), wanted: sized, stairs, free: doors.flatMap(door => (door.between[1] === null ? [groundBefore(door, blockOf(placed[door.between[0]]))] : [])), under }, chance);
    const all = doorsOf(blocks, doors, isGround, chance);
    const rooms = blocks.map((block, i): PlannedRoom => {
      const room = { id: block.id, kind: block.kind, x: block.x * STEP + WALL / 2, y: block.y * STEP + WALL / 2, width: block.w * STEP - WALL, height: block.h * STEP - WALL };
      const ways = all.filter(({ between }) => between.includes(i)).map(door => wayBefore(door, room));
      const bare = { ...room, ways, outer: outerSides(blocks, i) };
      const own = new Chance(`${seed} ${floor} ${block.id ?? `${block.kind} ${block.x} ${block.y}`}`);
      const { things = null, wants: were } = placed[i] ?? {};
      const wants = told.get(block.id);
      if (wants) return { ...room, things: toldThings(bare, family, own, wants, things && { things, wants: were }), wants };
      return { ...room, things: furnished(bare, family, own, were ? null : things) };
    });
    floors.push({ floor, rooms, doors: all });
    const well = blocks.find(({ kind }) => kind === 'stairs');
    if (well && drafts.length > 1) stairs = { x: well.x, y: well.y, w: well.w, h: well.h };
    under ??= around(blocks);
  }
  return { style, seed, floors: floors.sort((a, b) => a.floor - b.floor) };
}

/** The sides of a room that have no other room behind half of them. */
function outerSides(blocks: readonly Block[], i: number): readonly Side[] {
  const own = blocks[i];
  const walls = blocks.flatMap((other, j) => (j === i || SPACES[other.kind].isOutside ? [] : [sharedWall(own, other)].filter(wall => wall !== null)));
  const behind = (isAcross: boolean, at: number) => walls.filter(wall => wall.isAcross === isAcross && (isAcross ? wall.y : wall.x) === at).reduce((sum, { length }) => sum + length, 0);
  const sides = [['north', true, own.y, own.w], ['east', false, own.x + own.w, own.h], ['south', true, own.y + own.h, own.w], ['west', false, own.x, own.h]] as const;
  return sides.filter(([, isAcross, at, long]) => behind(isAcross, at) < long / 2).map(([side]) => side);
}

function rankOf({ placed }: Draft): number {
  return placed.some(({ kind }) => kind === 'stairs') ? 2 : placed.length > 0 ? 1 : 0;
}

/** A room in steps, its corner at the nearest one. */
function blockOf({ id, kind, x, y, width, height }: PlacedRoom): Block {
  return { id, kind, x: Math.round((x - WALL / 2) / STEP), y: Math.round((y - WALL / 2) / STEP), w: Math.round((width + WALL) / STEP), h: Math.round((height + WALL) / STEP) };
}

function wayBefore({ between: [, other], isAcross, isOpen, x, y, length }: PlannedDoor, room: Pick<PlannedRoom, 'x' | 'y' | 'width' | 'height' | 'kind'>): Way {
  const deep = isOpen ? BEFORE_OPENING : BEFORE_DOOR;
  const [left, top] = [x - room.x, y - room.y];
  const side = isAcross ? top < 0 ? 'north' : 'south' : left < 0 ? 'west' : 'east';
  const out = other === null ? { out: side } as const : {};
  if (!isAcross) return { x: left < 0 ? 0 : room.width - deep, y: top, w: deep, h: length, ...out };
  const [from, high] = SPACES[room.kind].isOutside ? [0, EAVES + deep] : [FACE, deep];
  return top < 0 ? { x: left - 1, y: from, w: length + 2, h: high, ...out } : { x: left - 1, y: room.height - deep, w: length + 2, h: deep, ...out };
}

function assertPlan(plan: HousePlan): void {
  const problem = problemIn(plan);
  if (problem) throw new Error(problem);
}

function assertRooms(rooms: readonly HouseRoom[]): void {
  const ids = new Set<string>();
  for (const { id, kind, floor = 0, things = [] } of rooms) {
    if (typeof id !== 'string') throw new Error(`"${String(id)}": The id of a room is a string.`);
    if (ids.has(id)) throw new Error(`"${id}": Two rooms have this id.`);
    if (!isRoomKind(kind)) throw new Error(`"${String(kind)}": No kind of room has this name; there are ${ROOM_KINDS.join(', ')}.`);
    if (!Number.isInteger(floor)) throw new Error(`"${id}": \`floor\` is ${String(floor)}; it takes a whole number.`);
    for (const { what, count = 1, seats, at } of things) {
      if (!isThingName(what)) throw new Error(`"${id}": "${String(what)}" is no thing that can be told; there are ${THING_NAMES.join(', ')}.`);
      if (seats && !SEAT_NAMES.includes(seats.what)) throw new Error(`"${id}": "${String(seats.what)}" is nothing that people sit on at a "${what}"; there are ${SEAT_NAMES.join(', ')}.`);
      if (at !== undefined && !THING_SPOTS.includes(at)) throw new Error(`"${id}": "${String(at)}" is no place for a "${what}"; there are ${THING_SPOTS.join(', ')}.`);
      if (![count, seats?.count ?? 0].every(isMany)) throw new Error(`"${id}": \`count\` of "${what}" or of its seats is not a whole number from 0 to ${MOST}.`);
    }
    ids.add(id);
  }
}
