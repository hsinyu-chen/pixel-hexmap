import { describe, expect, it } from 'vitest';
import type { JoinName } from '../room-ways.js';
import { around } from './blocks.js';
import type { HouseRoom } from '../house-room.js';
import { housePlan } from './house.js';
import { moveRoom } from './move-room.js';
import { WALL, type FloorPlan, type HousePlan, type PlannedDoor } from './house-plan.js';
import { readHousePlan } from './kept-plan.js';
import { missingWays } from './missing-ways.js';
import { cutOff } from './reach.js';

const SEEDS = [1, 2, 3, 4, 5, 6];
const join = (to: string, by: JoinName = 'door') => ({ to, by });

/** Houses whose rooms are told to be joined as in stories. */
const HOUSES: Readonly<Record<string, readonly HouseRoom[]>> = {
  inn: [
    { id: 'hall', kind: 'hall' }, { id: 'bar', kind: 'bar', joins: [join('hall', 'open')] }, { id: 'kitchen', kind: 'kitchen', joins: [join('hall', 'arch')] }, { id: 'keeper', kind: 'bedroom', inside: 'bar' },
    { id: 'passage', kind: 'corridor', floor: 1 }, { id: 'blue', kind: 'bedroom', floor: 1 }, { id: 'red', kind: 'bedroom', floor: 1 },
  ],
  flat: [
    { id: 'entrance', kind: 'entrance' }, { id: 'living', kind: 'living', inside: 'entrance', joins: [join('dining', 'open')] }, { id: 'dining', kind: 'dining' }, { id: 'kitchen', kind: 'kitchen', joins: [join('dining', 'arch')] },
    { id: 'bedroom', kind: 'bedroom' }, { id: 'bath', kind: 'bathroom', inside: 'bedroom' }, { id: 'study', kind: 'study' },
  ],
  ship: [{ id: 'bridge', kind: 'control' }, { id: 'radio', kind: 'control', joins: [join('bridge', 'heavy_door')] }, { id: 'engine', kind: 'machines' }, { id: 'hold', kind: 'storage' }, { id: 'mess', kind: 'dining' }],
  suites: [{ id: 'lobby', kind: 'hall' }, ...[1, 2, 3, 4].flatMap(i => [{ id: `bed ${i}`, kind: 'bedroom' }, { id: `bath ${i}`, kind: 'bathroom', inside: `bed ${i}` }] as const)],
  nested: [{ id: 'bath', kind: 'bathroom', inside: 'bedroom' }, { id: 'bedroom', kind: 'bedroom', inside: 'office' }, { id: 'office', kind: 'office' }, { id: 'hall', kind: 'hall' }],
};

const roomIn = ({ rooms }: FloorPlan, id: string) => rooms.findIndex(room => room.id === id);
/** The doors between two rooms. */
const doorsIn = (plan: HousePlan, a: string, b: string): readonly PlannedDoor[] => plan.floors.flatMap(floor => {
  const pair = [roomIn(floor, a), roomIn(floor, b)];
  return pair.includes(-1) ? [] : floor.doors.filter(({ between }) => pair.every(i => between.includes(i)));
});
/** The ids of what one gets to from a room, `null` for the outside and for what nobody told of. */
const nextTo = ({ floors }: HousePlan, id: string) => floors.flatMap(floor => {
  const own = roomIn(floor, id);
  return floor.doors.flatMap(({ between: [a, b] }) => (a === own ? [b === null ? null : floor.rooms[b].id] : b === own ? [floor.rooms[a].id] : []));
});

describe('rooms that are told to be joined', () => {
  it('are, each pair by one door of what was told, and one gets to every room', () => {
    for (const [name, rooms] of Object.entries(HOUSES)) {
      for (const seed of SEEDS) {
        const plan = housePlan({ rooms, seed });
        expect(missingWays(plan), `${name} ${seed}`).toEqual([]);
        expect(cutOff(plan), `${name} ${seed}`).toEqual([]);
        for (const { id, joins = [] } of rooms) {
          for (const { to, by } of joins) {
            const doors = doorsIn(plan, id, to);
            expect(doors).toHaveLength(1);
            expect([doors[0].isOpen, doors[0].by]).toEqual({ door: [false, undefined], heavy_door: [false, 'heavy_door'], arch: [true, undefined], open: [true, undefined], stairs: null }[by]);
          }
        }
      }
    }
  });

  it('are the same whichever of the two it is told in, and by what is told first', () => {
    const told = (...joins: readonly (readonly [string, string, JoinName])[]) => housePlan({ rooms: (['hall', 'kitchen', 'study'] as const).map(id => ({ id, kind: id, joins: joins.filter(([from]) => from === id).map(([, to, by]) => join(to, by)) })), seed: 2 });
    const placesOf = ({ floors: [{ rooms, doors }] }: HousePlan) => [rooms.map(({ id, x, y, width, height, things }) => ({ id, x, y, width, height, things })), doors];
    expect(placesOf(told(['hall', 'kitchen', 'arch']))).toEqual(placesOf(told(['kitchen', 'hall', 'arch'])));
    expect(placesOf(told(['hall', 'kitchen', 'arch'], ['kitchen', 'hall', 'open']))).toEqual(placesOf(told(['hall', 'kitchen', 'arch'])));
  });

  it('are by what was told first after a room is moved as well, whatever the order of the rooms is then', () => {
    const rooms: readonly HouseRoom[] = [{ id: 'office', kind: 'office', joins: [join('hall', 'arch')] }, { id: 'hall', kind: 'hall', joins: [join('office')] }, { id: 'room', kind: 'room' }];
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms, seed });
      const room = plan.floors[0].rooms.find(({ id }) => id === 'room')!;
      for (const one of [plan, moveRoom(plan, 'room', { x: room.x + 200, y: room.y })]) expect([missingWays(one), doorsIn(one, 'hall', 'office').map(({ isOpen }) => isOpen)]).toEqual([[], [true]]);
    }
  });

  it('are missing where another way is there than was told', () => {
    const plan = housePlan({ rooms: [{ id: 'hall', kind: 'hall' }, { id: 'vault', kind: 'vault', joins: [join('hall', 'heavy_door')] }], seed: 1 });
    const withDoor = (change: (door: PlannedDoor) => PlannedDoor): HousePlan => ({ ...plan, floors: plan.floors.map(floor => ({ ...floor, doors: floor.doors.map(door => (door.by === 'heavy_door' ? change(door) : door)) })) });
    const missing = [{ room: 'hall', to: 'vault', by: 'heavy_door' }];
    expect([withDoor(door => door), withDoor(door => ({ ...door, by: undefined })), withDoor(door => ({ ...door, by: undefined, isOpen: true }))].map(missingWays)).toEqual([[], missing, missing]);
  });

  it('have no wall between them where it is `open`, and an arch is narrower than that', () => {
    for (const seed of SEEDS) {
      const [open, arch] = (['open', 'arch'] as const).map(by => {
        const plan = housePlan({ rooms: [{ id: 'hall', kind: 'hall' }, { id: 'bar', kind: 'bar', joins: [join('hall', by)] }], seed });
        const [door] = doorsIn(plan, 'hall', 'bar');
        const [a, b] = plan.floors[0].rooms;
        const shared = door.isAcross ? Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) : Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
        return door.length / shared;
      });
      expect(open).toBeGreaterThan(0.99);
      expect(arch).toBeLessThan(0.75);
    }
  });

  it('that cannot all lie beside each other are told of, and one gets to them all the same', () => {
    const rooms: readonly HouseRoom[] = [{ id: 'kitchen', kind: 'kitchen' }, ...Array.from({ length: 8 }, (_, i) => ({ id: `store ${i}`, kind: 'storage', joins: [join('kitchen')] }) as const)];
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms, seed });
      const missing = missingWays(plan);
      expect(missing.length).toBeGreaterThan(0);
      for (const { room, to, by } of missing) expect([room, by, doorsIn(plan, room, to).length]).toEqual(['kitchen', 'door', 0]);
      expect(cutOff(plan)).toEqual([]);
    }
  });
});

describe('a room inside another', () => {
  it('has a door to that one alone, and none to the outside', () => {
    for (const [name, rooms] of Object.entries(HOUSES)) {
      for (const seed of SEEDS) {
        const plan = housePlan({ rooms, seed });
        for (const { id, inside } of rooms) {
          if (inside === undefined) continue;
          const told = rooms.filter(room => room.inside === id || room.id === id && room.inside || room.joins?.some(({ to }) => to === id)).flatMap(room => (room.id === id ? [inside] : [room.id]));
          const own = rooms.find(room => room.id === id)!.joins?.map(({ to }) => to) ?? [];
          expect([...told, ...own], `${name} ${seed} ${id}`).toEqual(expect.arrayContaining(nextTo(plan, id)));
        }
      }
    }
  });

  it('is not what one comes into the house by, but for a garage and an airlock', () => {
    for (const seed of SEEDS) {
      const hall = housePlan({ rooms: [{ id: 'hall', kind: 'hall', inside: 'study' }, { id: 'study', kind: 'study' }], seed });
      expect([nextTo(hall, 'hall'), nextTo(hall, 'study')]).toEqual([['study'], expect.arrayContaining([null, 'hall'])]);
      // The same goes for a house that had its door there.
      const before = housePlan({ rooms: [{ id: 'hall', kind: 'hall' }, { id: 'study', kind: 'study' }], seed });
      const later = housePlan({ rooms: [{ id: 'hall', kind: 'hall', inside: 'study' }, { id: 'study', kind: 'study' }], before });
      expect([nextTo(before, 'hall').includes(null), nextTo(later, 'hall').includes(null), nextTo(later, 'study').includes(null)]).toEqual([true, false, true]);
      const garage = housePlan({ rooms: [{ id: 'garage', kind: 'garage', inside: 'hall' }, { id: 'hall', kind: 'hall' }], seed });
      expect(nextTo(garage, 'garage')).toEqual(expect.arrayContaining([null, 'hall']));
    }
  });
});

describe('a house with joined rooms that changes', () => {
  const kept = (plan: HousePlan) => readHousePlan(JSON.parse(JSON.stringify(plan)))!;

  it('keeps its rooms and its doors, and joins a new room', () => {
    for (const rooms of Object.values(HOUSES)) {
      for (const seed of SEEDS.slice(0, 3)) {
        const before = housePlan({ rooms, seed });
        expect(housePlan({ rooms, before: kept(before) })).toEqual(before);
        const after = housePlan({ rooms: [...rooms, { id: 'new', kind: 'storage', joins: [join(rooms[0].id, 'heavy_door')] }], before: kept(before) });
        for (const { rooms: old } of before.floors) for (const { id, x, y } of old) if (id !== null) expect(after.floors.flatMap(floor => floor.rooms).find(room => room.id === id)).toMatchObject({ x, y });
        expect(missingWays(after).filter(({ to, room }) => to !== 'new' && room !== 'new')).toEqual([]);
      }
    }
  });

  it('gets a door between rooms that are joined later where they lie beside each other, and another kind of way where that changes', () => {
    const rooms = (joins: HouseRoom['joins']): readonly HouseRoom[] => [{ id: 'hall', kind: 'hall' }, { id: 'kitchen', kind: 'kitchen', joins }];
    for (const seed of SEEDS) {
      const plain = housePlan({ rooms: rooms(undefined), seed });
      const heavy = housePlan({ rooms: rooms([join('hall', 'heavy_door')]), before: plain });
      const open = housePlan({ rooms: rooms([join('hall', 'open')]), before: heavy });
      const again = housePlan({ rooms: rooms(undefined), before: open });
      expect([heavy, open, again].map(plan => doorsIn(plan, 'hall', 'kitchen').map(({ isOpen, by }) => [isOpen, by]))).toEqual([[[false, 'heavy_door']], [[true, undefined]], doorsIn(plain, 'hall', 'kitchen').map(({ isOpen }) => [isOpen, undefined])]);
    }
  });

  it('has what is inside a room go with that where it is moved', () => {
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms: HOUSES['nested'], seed });
      const house = around(plan.floors[0].rooms.map(({ x, y, width: w, height: h }) => ({ x, y, w, h })));
      for (const to of [{ x: house.x + house.w + WALL, y: house.y }, { x: house.x, y: house.y + house.h + WALL }]) {
        const moved = moveRoom(plan, 'bedroom', to);
        expect(nextTo(moved, 'bath'), `${seed}`).toEqual(['bedroom']);
        expect(cutOff(moved)).toEqual([]);
      }
    }
  });
});

describe('what cannot be', () => {
  const two = (more: Partial<HouseRoom>): readonly HouseRoom[] => [{ id: 'a', kind: 'hall' }, { id: 'b', kind: 'kitchen', ...more }];

  it('is an error when it is told', () => {
    expect(() => housePlan({ rooms: two({ joins: [join('c')] }) })).toThrow('"b": `joins` names "c", which is no other room of the house.');
    expect(() => housePlan({ rooms: two({ joins: [join('b')] }) })).toThrow('`joins` names "b"');
    expect(() => housePlan({ rooms: two({ inside: 'c' }) })).toThrow('"b": `inside` names "c", which is no other room of the house.');
    expect(() => housePlan({ rooms: two({ joins: [join('a', 'curtain' as JoinName)] }) })).toThrow('"b": "curtain" is nothing that can be between it and "a"; there are door, heavy_door, arch, open, stairs.');
    expect(() => housePlan({ rooms: [{ id: 'a', kind: 'hall', inside: 'b' }, { id: 'b', kind: 'kitchen', inside: 'a' }] })).toThrow('"a": It is `inside` of a room that one gets into from itself.');
  });

  it('is passed over in a plan that was kept', () => {
    const plan = housePlan({ rooms: two({ joins: [join('a')] }), seed: 1 });
    const changed = (change: (rooms: Record<string, unknown>[]) => void) => {
      const own = JSON.parse(JSON.stringify(plan)) as { floors: { rooms: Record<string, unknown>[] }[] };
      change(own.floors[0].rooms);
      return readHousePlan(own);
    };
    const loop = changed(rooms => { Object.assign(rooms[0], { inside: 'b' }); Object.assign(rooms[1], { inside: 'a', joins: [{ to: 'gone', by: 'door' }, { to: 'a', by: 'curtain' }] }); });
    expect(loop).not.toBe(null);
    expect(cutOff(moveRoom(loop!, 'b', { x: 400, y: 0 }))).toEqual([]);
    expect(changed(rooms => { rooms[0]['joins'] = [{ to: 3, by: 'door' }]; })).toBe(null);
    expect(changed(rooms => { rooms[0]['inside'] = 3; })).toBe(null);
  });
});
