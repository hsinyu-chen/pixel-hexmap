import type { JoinName } from '../room-ways.js';
import type { HousePlan, PlannedDoor } from './house-plan.js';
import { Ties } from './ties.js';

/** A way between two rooms that was told and that the house does not have. */
export interface MissingWay {
  /** The `id` of the one room, and of the other. */
  readonly room: string;
  readonly to: string;
  readonly by: JoinName;
}

/** What was told of the ways between rooms and is not there, as rooms that are not beside each other have no door, and no stairs where none of the one is over the other: three that are all to be joined, or one that is to be joined to many. One can walk to every room all the same. */
export function missingWays({ floors }: HousePlan): readonly MissingWay[] {
  const rooms = floors.flatMap(floor => floor.rooms.map(room => ({ ...room, floor })));
  const ties = new Ties(rooms);
  return rooms.flatMap((room, i) => rooms.slice(i + 1).flatMap((other): readonly MissingWay[] => {
    const by = ties.between(room.id, other.id);
    if (by === null || room.id === null || other.id === null) return [];
    const isThere = room.floor !== other.floor ? room.things.some(({ to }) => to === other.id) : room.floor.doors.some(door => isBetween(door, room.floor.rooms.findIndex(({ id }) => id === room.id), room.floor.rooms.findIndex(({ id }) => id === other.id)) && isLike(door, by));
    return isThere ? [] : [{ room: room.id, to: other.id, by }];
  }));
}

function isBetween({ between: [a, b] }: PlannedDoor, one: number, other: number): boolean {
  return a === one && b === other || a === other && b === one;
}

/** Between two rooms of one floor there are no stairs but a door. */
function isLike({ isOpen, look }: PlannedDoor, by: JoinName): boolean {
  return by === 'arch' || by === 'open' ? isOpen : !isOpen && look === (by === 'heavy_door' ? 'heavy' : undefined);
}
