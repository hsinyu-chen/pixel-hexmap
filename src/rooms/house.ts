import { ROOM_KINDS, isRoomKind, type RoomKind } from '../room-kinds.js';
import { EXIT_NAMES, JOIN_NAMES, ROOM_SIDES, isExitName, isJoinName, isRoomSide, type RoomExit, type RoomJoin, type RoomSide } from '../room-ways.js';
import { SEAT_NAMES, THING_NAMES, THING_SPOTS, isThingName, type WantedThing } from '../room-things.js';
import { DEFAULT_STYLE, STYLE_IDS, isStyleId, type StyleId } from '../styles.js';
import { builtFrom, keptDoors, type Draft, type PlacedRoom } from './built.js';
import { wantOf } from './furnish-told.js';
import type { FloorPlan, HousePlan, PlannedRoom } from './house-plan.js';
import { MOST, isMany, problemIn } from './kept-plan.js';

export interface HouseRoom {
  /** Your own name for it, of which there is one in the house. */
  readonly id: string;
  readonly kind: RoomKind;
  /** 0, which it is when left out, is on the ground, 1 above that and -1 under it. */
  readonly floor?: number;
  /** About how large it is, in square metres, from the least that such a room has to twice the largest on each side. As large as it needs to be when left out. */
  readonly size?: number;
  /** The `id` of a room that it is to lie next to, whatever is between them. */
  readonly beside?: string;
  /** On which side of that room it is to lie, or of the house where there is none. */
  readonly side?: RoomSide;
  /** All that stands in it, no more and no less, as far as there is room; none for an empty list. When left out it has what such a room mostly has. */
  readonly things?: readonly WantedThing[];
  /** What is between it and others, of which it is enough to tell in one of the two. Other doors are where they are needed to get everywhere. */
  readonly joins?: readonly RoomJoin[];
  /** The `id` of the one room that one gets into it from: it has no door to any other, but for those that are told. */
  readonly inside?: string;
  /** Where it leads to that is no part of the house. The front door is none of these, which the house has by itself. */
  readonly exits?: readonly RoomExit[];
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
  return builtFrom(drafts, own, seed ?? before?.seed ?? 0, rooms.map(({ id, things, joins, inside, exits, beside, side }) => ({ id, joins, inside, exits, beside, side, wants: things?.map(wantOf) })));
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

function assertPlan(plan: HousePlan): void {
  const problem = problemIn(plan);
  if (problem) throw new Error(problem);
}

function assertRooms(rooms: readonly HouseRoom[]): void {
  const ids = new Set<string>();
  for (const { id, kind, floor = 0, size = 1, side, things = [] } of rooms) {
    if (typeof id !== 'string') throw new Error(`"${String(id)}": The id of a room is a string.`);
    if (ids.has(id)) throw new Error(`"${id}": Two rooms have this id.`);
    if (!isRoomKind(kind)) throw new Error(`"${String(kind)}": No kind of room has this name; there are ${ROOM_KINDS.join(', ')}.`);
    if (!Number.isInteger(floor)) throw new Error(`"${id}": \`floor\` is ${String(floor)}; it takes a whole number.`);
    if (!(Number.isFinite(size) && size > 0)) throw new Error(`"${id}": \`size\` is ${String(size)}; it takes a number of square metres.`);
    if (side !== undefined && !isRoomSide(side)) throw new Error(`"${id}": "${String(side)}" is no side of a house; there are ${ROOM_SIDES.join(', ')}.`);
    for (const { what, count = 1, seats, at } of things) {
      if (!isThingName(what)) throw new Error(`"${id}": "${String(what)}" is no thing that can be told; there are ${THING_NAMES.join(', ')}.`);
      if (seats && !SEAT_NAMES.includes(seats.what)) throw new Error(`"${id}": "${String(seats.what)}" is nothing that people sit on at a "${what}"; there are ${SEAT_NAMES.join(', ')}.`);
      if (at !== undefined && !THING_SPOTS.includes(at)) throw new Error(`"${id}": "${String(at)}" is no place for a "${what}"; there are ${THING_SPOTS.join(', ')}.`);
      if (![count, seats?.count ?? 0].every(isMany)) throw new Error(`"${id}": \`count\` of "${what}" or of its seats is not a whole number from 0 to ${MOST}.`);
    }
    ids.add(id);
  }
  for (const { id, joins = [], inside, beside, exits = [] } of rooms) {
    for (const { to, by } of joins) {
      assertOther(ids, id, to, 'joins');
      if (!isJoinName(by)) throw new Error(`"${id}": "${String(by)}" is nothing that can be between it and "${to}"; there are ${JOIN_NAMES.join(', ')}.`);
    }
    if (inside !== undefined) assertOther(ids, id, inside, 'inside');
    if (beside !== undefined) assertOther(ids, id, beside, 'beside');
    for (const { to, by } of exits) {
      if (typeof to !== 'string') throw new Error(`"${id}": \`exits\` names "${String(to)}"; the id of a place is a string.`);
      if (!isExitName(by)) throw new Error(`"${id}": "${String(by)}" is no way out to "${to}"; there are ${EXIT_NAMES.join(', ')}.`);
    }
  }
  const outer = new Map(rooms.flatMap(({ id, inside }) => (inside === undefined ? [] : [[id, inside] as const])));
  for (const id of outer.keys()) {
    const way = new Set<string>();
    for (let at: string | undefined = id; at !== undefined; at = outer.get(at)) {
      if (way.has(at)) throw new Error(`"${id}": It is \`inside\` of a room that one gets into from itself.`);
      way.add(at);
    }
  }
}

function assertOther(ids: ReadonlySet<string>, id: string, other: string, field: string): void {
  if (!ids.has(other) || other === id) throw new Error(`"${id}": \`${field}\` names "${String(other)}", which is no other room of the house.`);
}
