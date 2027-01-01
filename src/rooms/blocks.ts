import type { RoomKind } from '../room-kinds.js';
import { SPACES } from './spaces.js';

/** A room in steps of half a metre, with its half of the walls around it. */
export interface Block {
  readonly id: string | null;
  readonly kind: RoomKind;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
}
export type Box = Pick<Block, 'x' | 'y' | 'w' | 'h'>;

/** The wall between two blocks: where it begins, how long it is, and whether it goes across the plan. */
export interface SharedWall {
  readonly isAcross: boolean;
  readonly x: number;
  readonly y: number;
  readonly length: number;
}

/** How long a wall across the plan has to be for a door, and how far down one that goes down the plan: its door is under what is seen of the walls in the north. */
const [ACROSS, DOWN] = [4, 7];
/** How many steps across and down stairs take with the walls of a room. */
export const FLIGHT = [6, 7] as const;

export function overlap(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/** The wall that two blocks beside each other share, or null. */
export function sharedWall(a: Box, b: Box): SharedWall | null {
  const [west, east, north, south] = [Math.max(a.x, b.x), Math.min(a.x + a.w, b.x + b.w), Math.max(a.y, b.y), Math.min(a.y + a.h, b.y + b.h)];
  if (north === south && east > west) return { isAcross: true, x: west, y: north, length: east - west };
  return west === east && south > north ? { isAcross: false, x: west, y: north, length: south - north } : null;
}

export function hasRoomForDoor({ isAcross, length }: SharedWall): boolean {
  return length >= (isAcross ? ACROSS : DOWN);
}

/** Whether two blocks share a wall with room for a door. */
export function doorIn(a: Box, b: Box): boolean {
  const wall = sharedWall(a, b);
  return !!wall && hasRoomForDoor(wall);
}

/** Whether stairs have room in both of two blocks of different floors, which lie over each other far enough for that. */
export function isOver(a: Box, b: Box): boolean {
  return Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) >= FLIGHT[0] && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) >= FLIGHT[1];
}

/** Whether there is a door between the two: one of them leads on, or is what the other is best beside. */
export function canJoin(a: RoomKind, b: RoomKind): boolean {
  if (a === 'stairs' || b === 'stairs') return opens(a, b);
  const [one, other] = [SPACES[a], SPACES[b]];
  return !!one.leadsOn || !!other.leadsOn || !!one.beside?.includes(b) || !!other.beside?.includes(a);
}

/** Whether there is a wide opening between the two in place of a door. */
export function opens(a: RoomKind, b: RoomKind): boolean {
  return !!SPACES[a].opensTo?.includes(b) || !!SPACES[b].opensTo?.includes(a);
}

export function around(boxes: readonly Box[]): Box {
  const [x, y] = [Math.min(...boxes.map(box => box.x)), Math.min(...boxes.map(box => box.y))];
  return { x, y, w: Math.max(...boxes.map(box => box.x + box.w)) - x, h: Math.max(...boxes.map(box => box.y + box.h)) - y };
}
