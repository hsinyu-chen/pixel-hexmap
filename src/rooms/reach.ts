import { groundFloor, type FloorPlan, type HousePlan, type PlannedRoom } from './house-plan.js';
import { SPACES } from './spaces.js';

/** The floor next to another, above it or under it, if the stairwell leads there from it. */
export function floorByWell(floors: readonly FloorPlan[], floor: number, side: 'above' | 'under'): FloorPlan | null {
  const isOn = (one: FloorPlan) => one.rooms.some(({ kind }) => kind === 'stairs');
  const own = floors.find(one => one.floor === floor);
  const next = floors.filter(one => (side === 'above' ? one.floor > floor : one.floor < floor)).sort((a, b) => Math.abs(a.floor - floor) - Math.abs(b.floor - floor))[0];
  return own && next && isOn(own) && isOn(next) ? next : null;
}

/** The rooms that one cannot get to from outside the house, by doors, by stairs and by the stairwell. */
export function cutOff({ floors }: HousePlan): readonly PlannedRoom[] {
  const level = groundFloor(floors.map(({ floor }) => floor));
  const ground = floors.find(({ floor }) => floor === level)!;
  const ways = new Map<PlannedRoom, PlannedRoom[]>(floors.flatMap(({ rooms }) => rooms.map(room => [room, []] as const)));
  const byId = new Map([...ways.keys()].map(room => [room.id, room]));
  for (const { floor, rooms, doors } of floors) {
    for (const { between: [a, b] } of doors) if (b !== null) [[a, b], [b, a]].forEach(([from, to]) => ways.get(rooms[from])!.push(rooms[to]));
    for (const room of rooms) {
      ways.get(room)!.push(...room.things.flatMap(({ to }) => (to !== undefined && byId.has(to) ? [byId.get(to)!] : [])));
      if (room.kind === 'stairs') for (const side of ['above', 'under'] as const) ways.get(room)!.push(...floorByWell(floors, floor, side)?.rooms.filter(({ kind }) => kind === 'stairs') ?? []);
    }
  }
  const entries = ground.rooms.filter((room, i) => SPACES[room.kind].isOutside || ground.doors.some(({ between: [a, b], exit }) => a === i && b === null && exit === undefined));
  const found = new Set(entries.length > 0 ? entries : ground.rooms.slice(0, 1));
  for (const room of found) for (const next of ways.get(room)!) found.add(next);
  return [...ways.keys()].filter(room => !found.has(room));
}
