import { overlap, type Box } from './blocks.js';
import { NAME_ROOM, northOf, type Way } from './furnish.js';
import type { PlannedRoom, PlanPoint, RoomThing } from './house-plan.js';
import { PIECES, type PieceName } from './pieces.js';
import type { Ties } from './ties.js';

/** Stairs between two rooms that were told to be joined, of a floor and of the next one up. */
export interface Flight {
  readonly floor: number;
  readonly lower: string;
  readonly upper: string;
}

/** A room that has its place, without what stands in it. */
export type BareSpace = Pick<PlannedRoom, 'id' | 'kind' | 'x' | 'y' | 'width' | 'height'>;

const [WIDE, LONG] = PIECES.stairsUp;
/** How much floor stays free before the stairs. */
const BEFORE = 7;

/** What stairs are in the lower and in the upper of their rooms. */
const NAMES: readonly PieceName[] = ['stairsUp', 'stairsDown'];

export function isFlight({ name }: Pick<RoomThing, 'name'>): boolean {
  return NAMES.includes(name);
}

/** All stairs that were told, whatever the order of the rooms is: there are none but to the next floor that the house has. */
export function flightsOf(floors: readonly { readonly floor: number; readonly ids: readonly (string | null)[] }[], ties: Ties): readonly Flight[] {
  const sorted = [...floors].sort((a, b) => a.floor - b.floor);
  return sorted.slice(1).flatMap((above, i) => sorted[i].ids.flatMap(lower => above.ids.flatMap(upper => (ties.between(lower, upper) === null ? [] : [{ floor: sorted[i].floor, lower: lower!, upper: upper! }]))).sort((a, b) => compared(a.lower, b.lower) || compared(a.upper, b.upper)));
}

/**
 * Where stairs go, by the corner of their box in the plan: at the wall in the back, aside, or where they were, if they still have room there. Null where they have none.
 * @param rooms The two that they are in, or the one that they lead out of the house from.
 * @param taken What has to stay free in these, in the pixels of the plan.
 */
export function placeOfFlight(rooms: readonly BareSpace[], taken: readonly Box[], before: PlanPoint | null): PlanPoint | null {
  const west = Math.max(...rooms.map(({ x }) => x)) + 3;
  const east = Math.min(...rooms.map(({ x, width }) => x + width)) - 3 - WIDE;
  const north = Math.max(...rooms.map(({ kind, y }) => y + northOf(kind))) + 1;
  const south = Math.min(...rooms.map(({ y, height }) => y + height)) - 2 - LONG - BEFORE;
  const isFree = ({ x, y }: PlanPoint) => x >= west && x <= east && y >= north && y <= south && !taken.some(box => overlap(box, { x: x - 1, y, w: WIDE + 2, h: LONG + BEFORE }));
  if (before && isFree(before)) return before;
  const isOnName = ({ x, y }: PlanPoint) => rooms.some(room => x < room.x + (room.width + NAME_ROOM.width) / 2 && x + WIDE > room.x + (room.width - NAME_ROOM.width) / 2 && y + LONG > room.y + room.height - NAME_ROOM.height);
  // Beside a wall of each room, where they are least in the way of what stands there.
  const aside = (at: number) => rooms.reduce((sum, { x, width }) => sum + Math.min(at - x, x + width - at - WIDE), 0);
  let [best, least]: [PlanPoint | null, number] = [null, Infinity];
  for (let y = north; y <= south; y += 2) {
    for (let x = west; x <= east; x += 2) {
      const cost = 2 * (y - north) + aside(x) + (isOnName({ x, y }) ? 200 : 0);
      if (cost < least && isFree({ x, y })) [best, least] = [{ x, y }, cost];
    }
  }
  return best;
}

/** What has to stay free for stairs at a place, from the corner of a room: themselves and the floor before them. */
export function waysTo({ x, y }: PlanPoint, room: PlanPoint): readonly Way[] {
  const [left, top] = [x - room.x - 1, y - room.y];
  return [{ x: left, y: top, w: WIDE + 2, h: LONG, isHole: true }, { x: left, y: top + LONG, w: WIDE + 2, h: BEFORE }];
}

export function flightIn(isUp: boolean, { x, y }: PlanPoint, room: PlanPoint, to: string): RoomThing {
  return { name: NAMES[isUp ? 0 : 1], x: x - room.x, y: y - room.y + LONG, look: 0, to };
}

function compared(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Where the stairs from a room to another one were, by where the room is now. */
export function flightBefore(rooms: readonly (Omit<PlannedRoom, 'things'> & { readonly things: readonly RoomThing[] | null })[], from: string, to: string): PlanPoint | null {
  const room = rooms.find(({ id }) => id === from);
  const thing = room?.things?.find(one => isFlight(one) && one.to === to);
  return room && thing ? { x: room.x + thing.x, y: room.y + thing.y - LONG } : null;
}
