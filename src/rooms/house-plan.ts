import type { RoomKind } from '../room-kinds.js';
import type { WantedThing } from '../room-things.js';
import type { RoomExit, RoomJoin } from '../room-ways.js';
import type { StyleId } from '../styles.js';
import { PIECES, isPieceName, type PieceName } from './pieces.js';
import { SPACES } from './spaces.js';

/** How many pixels of a plan make a step of its rooms, half a metre. */
export const STEP = 8;
/** How thick a wall is, half of it in the steps of each of the rooms beside it. */
export const WALL = 6;
/** How much of the north wall of a room is seen from the front. */
export const FACE = 22;
/** How much of the south wall of a house is seen from outside, and how deep the collar is that a craft is made fast to. */
export const [OUTER_FACE, COLLAR] = [14, 8];

/** The plan of a house: plain data that can be kept as JSON and given back as `before`. All lengths are in pixels, 16 to a metre. They can be below 0, for a house grows to all sides. */
export interface HousePlan {
  readonly style: StyleId;
  readonly seed: string | number;
  /** From the lowest to the highest. */
  readonly floors: readonly FloorPlan[];
}

export interface FloorPlan {
  /** 0 on the ground, -1 under it. */
  readonly floor: number;
  readonly rooms: readonly PlannedRoom[];
  readonly doors: readonly PlannedDoor[];
}

/** A room between its walls. */
export interface PlannedRoom {
  /** null for a corridor or a stairwell that nobody told of. */
  readonly id: string | null;
  readonly kind: RoomKind;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly things: readonly RoomThing[];
  /** What it was told to have, which its things go by; not there for a room that was told nothing. */
  readonly wants?: readonly WantedThing[];
  /** What was told of its ways to other rooms, which its doors go by. */
  readonly joins?: readonly RoomJoin[];
  readonly inside?: string;
  readonly exits?: readonly RoomExit[];
}

/** A point of a plan, in its pixels. */
export interface PlanPoint {
  readonly x: number;
  readonly y: number;
}

/** What stands in a room: its left side and the foot of its front, from the corner of the room. */
export interface RoomThing {
  readonly name: PieceName;
  readonly x: number;
  readonly y: number;
  /** Which of its looks it has, such as its colour: any whole number from 0 on is one. */
  readonly look: number;
  /** In a room that was told what it has, which of that it is: a table and its seats have the same number, counted through all that is wanted there. */
  readonly of?: number;
  /** The `id` of the room that stairs lead to. */
  readonly to?: string;
  /** Where one gets by a hole in the floor or in a wall that is no part of the house. */
  readonly exit?: string;
}

export interface PlannedDoor {
  /** The places of its rooms in `rooms`; the second is null for a door to the outside. */
  readonly between: readonly [number, number | null];
  /** Whether its wall goes across the plan, or down it. */
  readonly isAcross: boolean;
  /** Where its opening begins in that wall. */
  readonly x: number;
  readonly y: number;
  readonly length: number;
  /** An opening has no door in it. */
  readonly isOpen: boolean;
  /** What a door is that is none as usual: one of iron, or the lock that a craft is made fast to. */
  readonly look?: 'heavy' | 'dock';
  /** Where one gets by it that is no part of the house, by the `to` of the room's `exits`. */
  readonly exit?: string;
}

/** The room with a point of the plan in it; null on a wall and outside. */
export function roomAt({ rooms }: FloorPlan, { x, y }: PlanPoint): PlannedRoom | null {
  return rooms.find(room => x >= room.x && y >= room.y && x < room.x + room.width && y < room.y + room.height) ?? null;
}

/** A way out that is at a point of the plan. */
export interface ExitFound {
  /** The `id` of the room that it leads out of. */
  readonly room: string;
  /** Where it leads, by the `to` of the room's `exits`. */
  readonly to: string;
}

/** How far beside the picture of a way out a point still is on it, in pixels. */
const BESIDE = 4;

/** The way out of a house that is at a point of the plan, null where there is none. */
export function exitAt({ rooms, doors }: FloorPlan, { x, y }: PlanPoint): ExitFound | null {
  const isAt = ([left, top, right, bottom]: Edges) => x >= left - BESIDE && y >= top - BESIDE && x < right + BESIDE && y < bottom + BESIDE;
  const door = doors.find(one => one.exit !== undefined && rooms[one.between[0]].id !== null && isAt(seenOf(one, rooms[one.between[0]])));
  if (door) return { room: rooms[door.between[0]].id!, to: door.exit! };
  for (const room of rooms) {
    for (const { name, x: left, y: foot, exit } of room.things) {
      if (exit === undefined || room.id === null || !isPieceName(name)) continue;
      const [wide, deep, above] = PIECES[name];
      if (isAt([room.x + left, room.y + foot - deep - above, room.x + left + wide, room.y + foot])) return { room: room.id, to: exit };
    }
  }
  return null;
}

type Edges = readonly [left: number, top: number, right: number, bottom: number];

/** Where a door to the outside is seen: in a wall that goes across also under it, and a dock with its collar on the outside. A place outside has a gate with its posts. */
function seenOf({ isAcross, x, y, length, look }: PlannedDoor, room: PlannedRoom): Edges {
  if (SPACES[room.kind].isOutside) return isAcross ? [x - 2, y - 3, x + length + 2, y + 8] : [x, y - 2, x + WALL, y + length + 2];
  const collar = look === 'dock' ? COLLAR : 0;
  if (!isAcross) return [x < room.x ? x - collar : x, y, x + WALL + (x < room.x ? 0 : collar), y + length];
  return y < room.y ? [x, y - collar, x + length, y + WALL + FACE] : [x, y, x + length, y + WALL + OUTER_FACE + collar];
}

/** Which floor of a house is on the ground, or the nearest to it. */
export function groundFloor(floors: readonly number[]): number {
  return floors.reduce((near, floor) => (Math.abs(floor) < Math.abs(near) || floor === -near && floor > near ? floor : near), Infinity);
}
