import { describe, expect, it } from 'vitest';
import { overlap } from './blocks.js';
import { drawFloor } from './draw-floor.js';
import type { HouseRoom } from '../house-room.js';
import { housePlan } from './house.js';
import { FACE, exitAt, type FloorPlan, type HousePlan, type PlannedDoor } from './house-plan.js';
import { readHousePlan } from './kept-plan.js';
import { missingWays } from './missing-ways.js';
import { moveRoom } from './move-room.js';
import { PIECES, type PieceName } from './pieces.js';

const SEEDS = [1, 2, 3, 4, 5, 6];
const INN: readonly HouseRoom[] = [
  { id: 'hall', kind: 'hall' }, { id: 'yard', kind: 'courtyard', exits: [{ to: 'stables', by: 'door' }, { to: 'well', by: 'tunnel' }] },
  { id: 'kitchen', kind: 'kitchen', exits: [{ to: 'alley', by: 'door' }], joins: [{ to: 'cellar', by: 'stairs' }] },
  { id: 'cellar', kind: 'storage', floor: -1, exits: [{ to: 'mill', by: 'tunnel' }, { to: 'chapel', by: 'tunnel' }, { to: 'sewer', by: 'stairs' }, { to: 'quay', by: 'door' }] },
  { id: 'attic room', kind: 'bedroom', floor: 1, exits: [{ to: 'roofs', by: 'door' }] },
];
const SHIP: readonly HouseRoom[] = [{ id: 'control', kind: 'control' }, { id: 'airlock', kind: 'airlock' }, { id: 'hold', kind: 'storage', exits: [{ to: 'shuttle', by: 'dock' }, { to: 'pod', by: 'dock' }] }, { id: 'cabin', kind: 'bedroom' }];

/** Each way out that is there, with the room that it is in. */
function exitsIn({ floors }: HousePlan): readonly string[] {
  return floors.flatMap(({ rooms, doors }) => [
    ...doors.flatMap(({ between: [a], exit, look }) => (exit === undefined ? [] : [`${rooms[a].id} ${look ?? 'door'} ${exit}`])),
    ...rooms.flatMap(({ id, things }) => things.flatMap(({ name, exit }) => (exit === undefined ? [] : [`${id} ${name} ${exit}`]))),
  ]).sort();
}

/** A point in the middle of a door, one on what is seen of it, one on the collar of a dock, and one on the ground outside of it. */
function pointsOf({ isAcross, x, y, length, between: [a] }: PlannedDoor, { rooms }: FloorPlan) {
  const room = rooms[a];
  const [column, row] = [x + length / 2, y + length / 2];
  if (isAcross) return { on: { x: column, y: y + 3 }, leaf: { x: column, y: y + 14 }, collar: { x: column, y: y > room.y ? y + 24 : y - 4 }, out: { x: column, y: y > room.y ? y + 16 : y - 10 } };
  return { on: { x: x + 3, y: row }, leaf: { x: x + 3, y: row }, collar: { x: x > room.x ? x + 10 : x - 4, y: row }, out: { x: x > room.x ? x + 16 : x - 10, y: row } };
}

describe('the ways out of a house', () => {
  it('are doors and docks in outer walls, and holes in the wall in the back or in the floor', () => {
    for (const seed of SEEDS) {
      const [inn, ship] = [housePlan({ rooms: INN, seed }), housePlan({ rooms: SHIP, style: 'space', seed })];
      expect([missingWays(inn), missingWays(ship)]).toEqual([[], []]);
      // A yard has no wall in the back.
      expect(exitsIn(inn)).toEqual(['attic room door roofs', 'cellar door quay', 'cellar hatch sewer', 'cellar tunnel chapel', 'cellar tunnel mill', 'kitchen door alley', 'yard door stables', 'yard hatch well']);
      expect(exitsIn(ship)).toEqual(['hold dock pod', 'hold dock shuttle']);
    }
  });

  it('lead out of it: not to the yard, and not before another door', () => {
    for (const rooms of [INN, SHIP]) {
      for (const seed of SEEDS) {
        for (const floor of housePlan({ rooms, seed }).floors) {
          const outs = floor.doors.filter(({ between: [, b] }) => b === null).map(door => ({ door, ...pointsOf(door, floor) }));
          for (const { door, out } of outs) {
            if (door.exit !== undefined) expect(floor.rooms.filter(({ x, y, width, height }) => out.x >= x && out.x < x + width && out.y >= y && out.y < y + height)).toEqual([]);
            for (const other of outs) if (other.door !== door) expect(Math.hypot(other.on.x - outs.find(one => one.door === door)!.on.x, other.on.y - outs.find(one => one.door === door)!.on.y)).toBeGreaterThan(20);
          }
        }
      }
    }
  });

  it('are none that one comes into the house by, which has its own door', () => {
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms: [{ id: 'hall', kind: 'hall', exits: [{ to: 'a', by: 'door' }] }, { id: 'garage', kind: 'garage', exits: [{ to: 'b', by: 'door' }] }], seed });
      const { doors, rooms } = plan.floors[0];
      const own = doors.filter(({ between: [, b], exit }) => b === null && exit === undefined).map(({ between: [a] }) => rooms[a].id).sort();
      expect(own).toEqual(['garage', 'hall']);
      expect(exitsIn(plan)).toEqual(['garage door b', 'hall door a']);
    }
  });

  it('have nothing on them or before them', () => {
    for (const seed of SEEDS) {
      for (const { rooms } of housePlan({ rooms: INN, seed }).floors) {
        for (const { id, things } of rooms) {
          for (const hole of things.filter(({ exit }) => exit !== undefined)) {
            const before = { x: hole.x, y: hole.name === 'tunnel' ? FACE : hole.y - 18, w: PIECES[hole.name][0], h: hole.name === 'tunnel' ? 10 : 25 };
            for (const { name, x, y } of things) {
              const [w, deep, above] = PIECES[name as PieceName];
              if (name !== hole.name && above > 0) expect(overlap(before, { x, y: y - deep, w, h: deep }), `${name} before ${hole.exit} of ${id}, ${seed}`).toBe(false);
            }
          }
        }
      }
    }
  });

  it('are found at a point of the plan, and nothing else is', () => {
    for (const rooms of [INN, SHIP]) {
      const plan = housePlan({ rooms, seed: 3 });
      for (const floor of plan.floors) {
        for (const door of floor.doors) {
          const { on, leaf, collar } = pointsOf(door, floor);
          const room = floor.rooms[door.between[0]].id;
          for (const point of [on, ...(door.exit === undefined ? [] : [leaf, ...(door.look === 'dock' ? [collar] : [])])]) expect(exitAt(floor, point), `${door.exit}`).toEqual(door.exit === undefined ? null : { room, to: door.exit });
        }
        for (const room of floor.rooms) {
          for (const { name, x, y, exit } of room.things) if (exit !== undefined) expect(exitAt(floor, { x: room.x + x + PIECES[name][0] / 2, y: room.y + y - 8 })).toEqual({ room: room.id, to: exit });
        }
        expect(exitAt(floor, { x: -9999, y: 0 })).toBeNull();
      }
    }
  });

  it('stay where they are in a kept plan and while the house grows, and go with their room', () => {
    for (const rooms of [INN, SHIP]) {
      for (const seed of SEEDS) {
        const before = housePlan({ rooms, seed });
        const kept = readHousePlan(JSON.parse(JSON.stringify(before)))!;
        expect(housePlan({ rooms, before: kept })).toEqual(before);
        const grown = housePlan({ rooms: [...rooms, { id: 'new', kind: 'study' }], before: kept });
        const placesOf = ({ floors }: HousePlan) => floors.flatMap(({ rooms: all, doors }) => [...doors.filter(({ exit }) => exit !== undefined).map(({ x, y, exit }) => ({ x, y, exit })), ...all.flatMap(({ things }) => things.filter(({ exit }) => exit !== undefined))]);
        expect(placesOf(grown)).toEqual(placesOf(before));
        const last = before.floors[1]?.rooms.at(-1) ?? before.floors[0].rooms.at(-1)!;
        const moved = moveRoom(before, rooms[2].id, { x: last.x + 400, y: last.y });
        expect(exitsIn(moved)).toEqual(exitsIn(before));
      }
    }
  });

  it('keep their place from new ones, from new stairs and from the front door', () => {
    for (const seed of SEEDS) {
      const store = (exits: HouseRoom['exits'], joins?: HouseRoom['joins']): readonly HouseRoom[] => [{ id: 'hall', kind: 'hall' }, { id: 'store', kind: 'storage', exits, joins }, { id: 'up', kind: 'bedroom', floor: 1 }];
      const holesIn = (plan: HousePlan) => plan.floors.flatMap(({ rooms }) => rooms.flatMap(({ things }) => things.filter(({ exit }) => exit === 'mill' || exit === 'sewer')));
      const [mill, sewer] = [{ to: 'mill', by: 'tunnel' }, { to: 'sewer', by: 'stairs' }] as const;
      const before = housePlan({ rooms: store([mill, sewer]), seed });
      expect(holesIn(before)).toHaveLength(2);
      expect(holesIn(housePlan({ rooms: store([{ to: 'quay', by: 'tunnel' }, { to: 'well', by: 'stairs' }, mill, sewer]), before }))).toEqual(holesIn(before));
      expect(holesIn(housePlan({ rooms: store([mill, sewer], [{ to: 'up', by: 'stairs' }]), before }))).toEqual(holesIn(before));

      const kitchen: HouseRoom = { id: 'kitchen', kind: 'kitchen', exits: [{ to: 'alley', by: 'door' }] };
      const alone = housePlan({ rooms: [kitchen], before: housePlan({ rooms: [{ id: 'hall', kind: 'hall' }, kitchen], seed }) });
      const [front, alley] = [undefined, 'alley'].map(exit => alone.floors[0].doors.find(door => door.between[1] === null && door.exit === exit)!);
      expect(Math.abs(front.x - alley.x) + Math.abs(front.y - alley.y)).toBeGreaterThan(20);
    }
  });

  it('have an outer wall kept for them while the house grows, and with a room that is moved', () => {
    const many = Array.from({ length: 6 }, (_, i): HouseRoom => ({ id: `new ${i}`, kind: 'storage' }));
    for (const seed of SEEDS) {
      const before = housePlan({ rooms: [{ id: 'kitchen', kind: 'kitchen' }], seed });
      expect(missingWays(housePlan({ rooms: [{ id: 'kitchen', kind: 'kitchen', exits: [{ to: 'alley', by: 'door' }, { to: 'lane', by: 'door' }] }, ...many], before }))).toEqual([]);
    }
  });

  it('are none in a stairwell, which has no floor for a hole', () => {
    const plan = housePlan({ rooms: [{ id: 'hall', kind: 'hall' }, { id: 'well', kind: 'stairs', exits: [{ to: 'sewer', by: 'stairs' }, { to: 'lane', by: 'door' }] }, { id: 'up', kind: 'bedroom', floor: 1 }], seed: 1 });
    expect([missingWays(plan), exitsIn(plan)]).toEqual([[{ room: 'well', to: 'sewer', by: 'stairs', isExit: true }], ['well door lane']]);
  });

  it('come and go as they are told', () => {
    const rooms: readonly HouseRoom[] = [{ id: 'hall', kind: 'hall' }, { id: 'store', kind: 'storage' }];
    const before = housePlan({ rooms, seed: 2 });
    const more = housePlan({ rooms: [rooms[0], { ...rooms[1], exits: [{ to: 'mill', by: 'tunnel' }, { to: 'lane', by: 'door' }, { to: 'mill', by: 'stairs' }] }], before });
    expect(exitsIn(more)).toEqual(['store door lane', 'store tunnel mill']);
    expect(exitsIn(housePlan({ rooms: [rooms[0], { ...rooms[1], exits: [{ to: 'mill', by: 'stairs' }, { to: 'lane', by: 'dock' }] }], before: more }))).toEqual(['store dock lane', 'store hatch mill']);
    const less = housePlan({ rooms, before: more });
    expect([exitsIn(less), less.floors[0].rooms.some(({ exits }) => exits)]).toEqual([[], false]);
  });

  it('are told of where there is no outer wall for them', () => {
    const before = housePlan({ rooms: [{ id: 'hall', kind: 'hall' }], seed: 1 });
    const exits = Array.from({ length: 30 }, (_, i) => ({ to: `lane ${i}`, by: 'door' as const }));
    const missing = missingWays(housePlan({ rooms: [{ id: 'hall', kind: 'hall', exits }], before }));
    expect(missing.length).toBeGreaterThan(5);
    expect(missing[0]).toEqual({ room: 'hall', to: expect.stringMatching(/^lane /) as string, by: 'door', isExit: true });
  });

  it('are refused where they say nothing that can be', () => {
    expect(() => housePlan({ rooms: [{ id: 'a', kind: 'room', exits: [{ to: 'b', by: 'window' as 'door' }] }] })).toThrow('"a": "window" is no way out to "b"; there are door, tunnel, stairs, dock.');
    expect(() => housePlan({ rooms: [{ id: 'a', kind: 'room', exits: [{ to: 3 as unknown as string, by: 'door' }] }] })).toThrow('"a": `exits` names "3"; the id of a place is a string.');
  });
});

it('draws no way out of a room that is hidden, and each of those on a balcony', () => {
  const plan = housePlan({ rooms: INN, seed: 1 });
  const without = (id: string): HousePlan => ({ ...plan, floors: plan.floors.map(floor => ({ ...floor, doors: floor.doors.filter(({ between: [a], exit }) => exit === undefined || floor.rooms[a].id !== id) })) });
  for (const id of ['kitchen', 'yard']) {
    expect(drawFloor(plan, 0, { hidden: [id] }).pixels.data).toEqual(drawFloor(without(id), 0, { hidden: [id] }).pixels.data);
    expect(drawFloor(plan, 0).pixels.data).not.toEqual(drawFloor(without(id), 0).pixels.data);
  }
  const balcony = housePlan({ rooms: [{ id: 'bed', kind: 'bedroom', floor: 1 }, { id: 'balcony', kind: 'balcony', floor: 1, exits: [{ to: 'roofs', by: 'door' }, { to: 'street', by: 'stairs' }] }], seed: 1 });
  expect(exitsIn(balcony)).toEqual(['balcony door roofs', 'balcony hatch street']);
  const bare: HousePlan = { ...balcony, floors: balcony.floors.map(floor => ({ ...floor, doors: floor.doors.filter(({ exit }) => exit === undefined) })) };
  expect(drawFloor(balcony, 1).pixels.data).not.toEqual(drawFloor(bare, 1).pixels.data);
});

it('draws each way out', () => {
  for (const [rooms, style] of [[INN, 'medieval'], [SHIP, 'space']] as const) {
    const plan = housePlan({ rooms, style, seed: 1 });
    for (const { floor, doors, rooms: all } of plan.floors) {
      const whole = drawFloor(plan, floor).pixels.data;
      const without = (change: (one: FloorPlan) => FloorPlan) => drawFloor({ ...plan, floors: plan.floors.map(one => (one.floor === floor ? change(one) : one)) }, floor).pixels.data;
      for (const door of doors) if (door.exit !== undefined) expect(without(one => ({ ...one, doors: doors.filter(other => other !== door) })), door.exit).not.toEqual(whole);
      for (const { things } of all) for (const thing of things) if (thing.exit !== undefined) expect(without(one => ({ ...one, rooms: all.map(room => ({ ...room, things: room.things.filter(other => other !== thing) })) })), thing.exit).not.toEqual(whole);
    }
  }
});
