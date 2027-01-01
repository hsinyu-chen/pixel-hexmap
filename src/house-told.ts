import type { ToldHouse, ToldRoom } from './house-answer.js';
import type { HouseRoom } from './house-room.js';

/**
 * What `housePlan` of `pixel-hexmap/rooms` takes for the rooms that a text tells of, in the same order.
 * @param ids Your own id for each room. When left out it is the name, with a number after it from the second one of that name on.
 */
export function roomsFromTold({ rooms }: ToldHouse, ids: readonly string[] = idsOf(rooms)): readonly HouseRoom[] {
  const floorOf = floorsOf(rooms);
  return rooms.map((room, i) => {
    const { kind, partOf, beside, side, size, exits } = room;
    const inside = outerOf(rooms, i);
    const joins = [...(partOf === null ? [] : [{ to: partOf, by: 'open' as const }]), ...room.joins].map(({ to, by }) => ({ to: ids[to], by }));
    const things = room.things.map(({ what, count, seats, at }) => ({ what, count, ...(seats && { seats }), ...(at && { at }) }));
    return {
      id: ids[i], kind, floor: floorOf(room),
      ...(size !== null && { size }),
      ...(beside !== null && { beside: ids[beside] }),
      ...(side && { side }),
      // None told is none known of, and not an empty room.
      ...(things.length > 0 && { things }),
      ...(joins.length > 0 && { joins }),
      ...(inside !== null && { inside: ids[inside] }),
      ...(exits.length > 0 && { exits }),
    };
  });
}

function idsOf(rooms: readonly ToldRoom[]): readonly string[] {
  const ids: string[] = [];
  for (const { name } of rooms) {
    let id = name;
    for (let n = 2; ids.includes(id); n++) id = `${name} ${n}`;
    ids.push(id);
  }
  return ids;
}

/** The floor of each room as the plan has it, where that on the ground is 0: an attic is above all floors that the text has a number for, and what is on the roof above that. */
function floorsOf(rooms: readonly ToldRoom[]): (room: ToldRoom) => number {
  const numbered = ({ floor }: ToldRoom) => (floor > 0 ? floor - 1 : floor);
  const top = Math.max(...rooms.map(room => (room.level === 'floor' ? numbered(room) : 0)));
  const attic = Math.max(top + 1, ...rooms.filter(({ level }) => level === 'attic').map(numbered));
  const roof = rooms.some(({ level }) => level === 'attic') ? attic + 1 : attic;
  return room => ({ floor: numbered(room), attic, roof, yard: 0 })[room.level];
}

/** The room that one goes through to get into another: null also where that would lead back to this one. */
function outerOf(rooms: readonly ToldRoom[], i: number): number | null {
  const way = new Set([i]);
  for (let at = rooms[i].through; at !== null; at = rooms[at].through) {
    if (way.has(at)) return null;
    way.add(at);
  }
  return rooms[i].through;
}
