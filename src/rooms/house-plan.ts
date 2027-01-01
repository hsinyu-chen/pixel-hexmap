import type { RoomKind } from '../room-kinds.js';
import type { WantedThing } from '../room-things.js';
import type { RoomJoin } from '../room-ways.js';
import type { StyleId } from '../styles.js';
import type { PieceName } from './pieces.js';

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
  /** What a door is that is none as usual: one of iron. */
  readonly look?: 'heavy';
}

/** The room with a point of the plan in it; null on a wall and outside. */
export function roomAt({ rooms }: FloorPlan, { x, y }: PlanPoint): PlannedRoom | null {
  return rooms.find(room => x >= room.x && y >= room.y && x < room.x + room.width && y < room.y + room.height) ?? null;
}
