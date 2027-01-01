import type { ExitName, JoinName } from '../room-ways.js';
import type { FloorPlan, HousePlan, PlannedDoor, PlannedRoom } from './house-plan.js';
import { Ties } from './ties.js';

/** A way that was told and that the house does not have. */
export type MissingWay = MissingJoin | MissingExit;

/** Between two rooms, by the `id` of each. */
export interface MissingJoin {
  readonly room: string;
  readonly to: string;
  readonly by: JoinName;
  readonly isExit?: false;
}

/** Out of the house, from a room to one of its `exits`. */
export interface MissingExit {
  readonly room: string;
  readonly to: string;
  readonly by: ExitName;
  readonly isExit: true;
}

/** What was told of the ways of the rooms and is not there, as rooms that are not beside each other have no door, and no stairs where none of the one is over the other: three that are all to be joined, or one that is to be joined to many. A room with others on all sides has no door that leads out. One can walk to every room all the same. */
export function missingWays({ floors }: HousePlan): readonly MissingWay[] {
  const rooms = floors.flatMap(floor => floor.rooms.map(room => ({ ...room, floor })));
  const ties = new Ties(rooms);
  return rooms.flatMap((room, i): readonly MissingWay[] => {
    const { id, floor } = room;
    if (id === null) return [];
    const joins = rooms.slice(i + 1).flatMap((other): readonly MissingJoin[] => {
      const by = ties.between(id, other.id);
      if (by === null || other.id === null) return [];
      const isThere = floor !== other.floor ? room.things.some(({ to }) => to === other.id) : floor.doors.some(door => isBetween(door, placeOf(floor, room), placeOf(floor, other)) && isLike(door, by));
      return isThere ? [] : [{ room: id, to: other.id, by }];
    });
    const exits = ties.exitsOf(id).filter(({ to }) => !room.things.some(({ exit }) => exit === to) && !floor.doors.some(({ between: [from], exit }) => exit === to && from === placeOf(floor, room)));
    return [...joins, ...exits.map(({ to, by }) => ({ room: id, to, by, isExit: true as const }))];
  });
}

const placeOf = ({ rooms }: FloorPlan, room: Pick<PlannedRoom, 'id'>) => rooms.findIndex(({ id }) => id === room.id);

function isBetween({ between: [a, b] }: PlannedDoor, one: number, other: number): boolean {
  return a === one && b === other || a === other && b === one;
}

/** Between two rooms of one floor there are no stairs but a door. */
function isLike({ isOpen, by }: PlannedDoor, told: JoinName): boolean {
  return told === 'arch' || told === 'open' ? isOpen : !isOpen && by === (told === 'heavy_door' ? told : undefined);
}
