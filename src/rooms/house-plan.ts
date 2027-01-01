import type { RoomKind } from '../room-kinds.js';
import type { WantedThing } from '../room-things.js';
import type { RoomExit, RoomJoin } from '../room-ways.js';
import type { StyleId } from '../styles.js';
import { PIECES, isPieceName, type PieceName } from './pieces.js';

/** How many pixels of a plan make a step of its rooms, half a metre. */
export const STEP = 8;
/** How thick a wall is, half of it in the steps of each of the rooms beside it. */
export const WALL = 6;
/** How much of the north wall of a room is seen from the front. */
export const FACE = 22;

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

/** How far beside a way out a point still is on it, in pixels: a door is no more than its wall is thick. */
const BESIDE = 5;

/** Where the way out leads that is at a point of the plan, by the `to` of the room's `exits`; null where there is none. */
export function exitAt({ rooms, doors }: FloorPlan, { x, y }: PlanPoint): string | null {
  const isAt = (left: number, top: number, width: number, height: number) => x >= left - BESIDE && y >= top - BESIDE && x < left + width + BESIDE && y < top + height + BESIDE;
  const door = doors.find(one => one.exit !== undefined && isAt(one.x, one.y, one.isAcross ? one.length : WALL, one.isAcross ? WALL : one.length));
  if (door) return door.exit!;
  for (const room of rooms) {
    for (const { name, x: left, y: foot, exit } of room.things) {
      if (exit === undefined || !isPieceName(name)) continue;
      const [wide, deep, above] = PIECES[name];
      if (isAt(room.x + left, room.y + foot - deep - above, wide, deep + above)) return exit;
    }
  }
  return null;
}
