import { describe, expect, it } from 'vitest';
import { ROOM_KINDS } from '../room-kinds.js';
import { STYLE_IDS } from '../styles.js';
import { opens } from './blocks.js';
import type { HouseRoom } from '../house-room.js';
import { housePlan } from './house.js';
import { moveRoom } from './move-room.js';
import { FACE, WALL, roomAt, type FloorPlan, type HousePlan, type PlannedDoor, type PlannedRoom, type RoomThing } from './house-plan.js';
import { PIECES, isPieceName } from './pieces.js';
import { SPACES } from './spaces.js';

/** Rooms by their kinds on a floor; the id of each is its floor, its kind and its place among them. */
const on = (floor: number, kinds: string): readonly HouseRoom[] => kinds.split(' ').map((kind, i) => ({ id: `${floor} ${kind} ${i}`, kind: kind as HouseRoom['kind'], floor }));
const INN = [...on(0, 'hall bar kitchen storage'), ...on(1, 'bedroom bedroom bedroom bathroom'), ...on(-1, 'storage vault')];
const HOUSES: Readonly<Record<string, readonly HouseRoom[]>> = {
  inn: INN,
  manor: on(0, 'entrance hall dining kitchen study library bedroom bedroom bathroom storage'),
  home: on(0, 'living kitchen bedroom bedroom bathroom balcony'),
  temple: on(0, 'courtyard shrine bedroom study kitchen'),
  ship: on(0, 'corridor control machines dormitory storage airlock bedroom laboratory'),
  all: ROOM_KINDS.map(kind => ({ id: kind, kind })),
};
const SEEDS = [1, 2, 3, 4];

const placeOf = ({ id, kind, x, y, width, height }: PlannedRoom) => ({ id, kind, x, y, width, height });
const roomsOf = (plan: HousePlan) => plan.floors.flatMap(({ floor, rooms }) => rooms.map(room => ({ ...room, floor })));
const roomOf = (plan: HousePlan, id: string) => roomsOf(plan).find(room => room.id === id)!;
const floorOf = (plan: HousePlan, floor: number) => plan.floors.find(one => one.floor === floor)!;
const outerDoors = ({ doors }: FloorPlan) => doors.filter(({ between: [, b] }) => b === null);

type Rect = Pick<PlannedRoom, 'x' | 'y' | 'width' | 'height'>;

/** How far two boxes are from each other; below 0 where one lies in the other. */
function between(a: Rect, b: Rect): number {
  return Math.max(a.x - b.x - b.width, b.x - a.x - a.width, a.y - b.y - b.height, b.y - a.y - a.height);
}

const boxOf = ({ isAcross, x, y, length }: PlannedDoor): Rect => ({ x, y, width: isAcross ? length : WALL, height: isAcross ? WALL : length });

/** The places of the rooms of a floor that one can walk to from its first. */
function reached({ doors }: FloorPlan): ReadonlySet<number> {
  const found = new Set([0]);
  for (let size = 0; size < found.size;) {
    size = found.size;
    for (const { between: [a, b] } of doors) if (b !== null && (found.has(a) || found.has(b))) found.add(a).add(b);
  }
  return found;
}

function expectSound(plan: HousePlan): void {
  for (const floor of plan.floors) {
    const { rooms, doors } = floor;
    for (const [i, door] of doors.entries()) for (const other of doors.slice(0, i)) expect(between(boxOf(door), boxOf(other)), `doors of ${door.between} and ${other.between}`).toBeGreaterThanOrEqual(0);
    for (const [i, room] of rooms.entries()) for (const other of rooms.slice(0, i)) expect(between(room, other), `${room.kind} and ${other.kind}`).toBeGreaterThanOrEqual(WALL);
    expect([...reached(floor)].length).toBe(rooms.length);
  }
  const ground = plan.floors.reduce((near, floor) => (Math.abs(floor.floor) < Math.abs(near.floor) ? floor : near));
  expect(outerDoors(ground).length > 0 || ground.rooms.some(({ kind }) => SPACES[kind].isOutside), 'a way out').toBe(true);
  for (const { between: [i], isAcross, x, y, length } of outerDoors(ground)) {
    const room = ground.rooms[i];
    const [deep, long] = [24 - WALL / 2, length - 2];
    const before = isAcross ? { x: x + 1, y: y > room.y ? y + WALL : y - deep, width: long, height: deep } : { x: x > room.x ? x + WALL : x - deep, y: y + 1, width: deep, height: long };
    for (const other of ground.rooms) if (!SPACES[other.kind].isOutside) expect(between(before, other), `${other.kind} before the door of ${room.kind}`).toBeGreaterThanOrEqual(0);
    expect(length, room.kind).toBe(room.kind === 'garage' ? 44 : 20);
  }
  const wells = roomsOf(plan).filter(({ kind, id }) => kind === 'stairs' && id === null);
  expect(new Set(wells.map(({ x, y }) => `${x} ${y}`)).size).toBeLessThanOrEqual(1);
}

/** How far a thing stands from the nearest of some doors. */
function fromDoors({ name, x, y }: RoomThing, room: PlannedRoom, doors: readonly PlannedDoor[]): number {
  const [width, height] = isPieceName(name) ? PIECES[name] : [0, 0];
  return Math.min(...doors.map(door => between({ x: room.x + x, y: room.y + y - height, width, height }, boxOf(door))));
}

/** Expects a room of a floor to have the things that it had, but for those where another door has been put into it: only where that takes all that are like the first of them it is furnished anew. */
function expectKept(was: PlannedRoom, now: PlannedRoom, floors: readonly FloorPlan[], i: number): void {
  const [before, after] = floors.map(({ doors }) => doors.filter(({ between }) => between.includes(i)));
  if (after.length <= before.length) return expect(now.things).toEqual(was.things);
  const opened = after.filter(({ x, y }) => !before.some(door => door.x === x && door.y === y));
  const isThere = (thing: RoomThing) => now.things.some(one => JSON.stringify(one) === JSON.stringify(thing));
  const gone = was.things.filter(thing => !isThere(thing));
  const first = was.things.filter(({ name }) => name === was.things[0].name);
  if (was.things.length === 0 || first.some(isThere)) expect(now.things, was.kind).toEqual(was.things.filter(isThere));
  for (const thing of first.some(isThere) ? gone : first) expect(fromDoors(thing, was, opened), `${thing.name} in the ${was.kind}`).toBeLessThanOrEqual(FACE + 13);
}

describe('housePlan', () => {
  it.each(Object.entries(HOUSES))('has each room of the %s once, on its floor, beside the others, with a way to it', (_, rooms) => {
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms, seed });
      expect(roomsOf(plan).filter(({ id }) => id !== null).map(({ id, kind, floor }) => ({ id: id!, kind, floor })).sort((a, b) => a.id.localeCompare(b.id)))
        .toEqual(rooms.map(({ id, kind, floor = 0 }) => ({ id, kind, floor })).sort((a, b) => a.id.localeCompare(b.id)));
      expectSound(plan);
    }
  });

  it('gives the same plan for the same settings, and another for another seed', () => {
    const plan = housePlan({ rooms: INN, style: 'gothic', seed: 'a' });
    expect(housePlan({ rooms: INN, style: 'gothic', seed: 'a' })).toEqual(plan);
    expect(roomsOf(housePlan({ rooms: INN, style: 'gothic', seed: 'b' })).map(placeOf)).not.toEqual(roomsOf(plan).map(placeOf));
  });

  it('is data that JSON keeps', () => {
    const plan = housePlan({ rooms: INN });
    expect(JSON.parse(JSON.stringify(plan))).toEqual(plan);
  });

  it('has its floors from the lowest to the highest, with a stairwell at the same place on each', () => {
    const plan = housePlan({ rooms: INN });
    expect(plan.floors.map(({ floor }) => floor)).toEqual([-1, 0, 1]);
    const wells = plan.floors.map(({ rooms }) => rooms.find(({ kind }) => kind === 'stairs')!);
    expect(wells.map(({ x, y, width, height }) => [x, y, width, height])).toEqual(wells.map(() => [wells[0].x, wells[0].y, wells[0].width, wells[0].height]));
    expect(roomsOf(housePlan({ rooms: HOUSES['manor'] })).some(({ kind }) => kind === 'stairs')).toBe(false);
  });

  it('has the way in on the floor nearest to the ground, and by each airlock of a ship', () => {
    const outer = (plan: HousePlan) => plan.floors.map(floor => outerDoors(floor).length);
    for (const seed of SEEDS) expect(outer(housePlan({ rooms: INN, seed }))).toEqual([0, 1, 0]);
    expect(outer(housePlan({ rooms: [...on(1, 'hall'), ...on(2, 'bedroom')] }))).toEqual([1, 0]);
    const [ship] = housePlan({ rooms: on(0, 'corridor control airlock bedroom airlock') }).floors;
    expect(outerDoors(ship).map(({ between: [a] }) => ship.rooms[a].kind)).toEqual(['airlock', 'airlock']);
  });

  it('keeps every room where it is while others are added one by one', () => {
    for (const rooms of [HOUSES['inn'], HOUSES['manor'], HOUSES['temple'], HOUSES['ship']]) {
      for (const seed of SEEDS) {
        let plan = housePlan({ rooms: rooms.slice(0, 1), style: 'medieval', seed });
        for (let count = 2; count <= rooms.length; count++) {
          const grown = housePlan({ rooms: rooms.slice(0, count), before: JSON.parse(JSON.stringify(plan)) as HousePlan });
          for (const { floor, rooms: was } of plan.floors) {
            const now = floorOf(grown, floor).rooms;
            expect(now.slice(0, was.length).map(placeOf)).toEqual(was.map(placeOf));
            for (const [i, room] of was.entries()) expectKept(room, now[i], [floorOf(plan, floor), floorOf(grown, floor)], i);
          }
          expect(roomOf(grown, rooms[count - 1].id)).toBeDefined();
          expectSound(grown);
          plan = grown;
        }
      }
    }
  });

  it('keeps the style and the seed of the plan before, unless it is told others', () => {
    const before = housePlan({ rooms: INN, style: 'western', seed: 7 });
    expect(housePlan({ rooms: INN, before })).toEqual(before);
    const modern = housePlan({ rooms: INN, before, style: 'modern' });
    expect(modern).toMatchObject({ style: 'modern', seed: 7 });
    expect(roomsOf(modern).map(placeOf)).toEqual(roomsOf(before).map(placeOf));
    expect(roomOf(modern, '1 bedroom 0').things.map(({ name }) => name)).toContain('wideBed');
  });

  it('leaves the others where they are when a room is gone, and furnishes one anew that is of another kind', () => {
    const before = housePlan({ rooms: HOUSES['manor'], seed: 3 });
    const without = housePlan({ rooms: HOUSES['manor'].slice(0, -1), before });
    expect(roomsOf(without).map(placeOf)).toEqual(roomsOf(before).filter(({ id }) => id !== '0 storage 9').map(placeOf));
    const changed = housePlan({ rooms: HOUSES['manor'].map(room => (room.kind === 'study' ? { ...room, kind: 'vault' as const } : room)), before });
    expect(placeOf(roomOf(changed, '0 study 4'))).toEqual({ ...placeOf(roomOf(before, '0 study 4')), kind: 'vault' });
    expect(roomOf(changed, '0 study 4').things.map(({ name }) => name)).toContain('safe');
  });

  it('takes the corridor for the one that is told of later', () => {
    const before = housePlan({ rooms: HOUSES['manor'] });
    const own = roomsOf(before).find(({ kind }) => kind === 'corridor')!;
    expect(own.id).toBe(null);
    const told = housePlan({ rooms: [...HOUSES['manor'], { id: 'long', kind: 'corridor' }], before });
    expect(placeOf(roomOf(told, 'long'))).toEqual({ ...placeOf(own), id: 'long' });
  });

  it('keeps things that it does not know, from a later version', () => {
    const before = housePlan({ rooms: on(0, 'hall') });
    const later = { name: 'time machine', x: 20, y: 60, look: 0 };
    const [floor] = before.floors;
    const kept = JSON.parse(JSON.stringify({ ...before, floors: [{ ...floor, rooms: [{ ...floor.rooms[0], things: [later] }] }] })) as HousePlan;
    expect(housePlan({ rooms: on(0, 'hall'), before: kept }).floors[0].rooms[0].things).toEqual([later]);
  });

  it('takes away only what stands before a new door, also from a room that never had its main thing', () => {
    const before = housePlan({ rooms: on(0, 'hall bar'), style: 'medieval' });
    const [floor] = before.floors;
    const things = [{ name: 'barrel' as const, x: 4, y: 60, look: 1 }, { name: 'plant' as const, x: 60, y: 60, look: 2 }];
    const bare: HousePlan = { ...before, floors: [{ ...floor, rooms: floor.rooms.map(room => (room.kind === 'hall' ? { ...room, things } : room)) }] };
    for (const kind of ['kitchen', 'bedroom', 'storage', 'bathroom', 'study'] as const) {
      const now = roomOf(housePlan({ rooms: [...on(0, 'hall bar'), { id: 'new', kind }], before: bare }), '0 hall 0').things;
      expect(things.filter(thing => now.some(one => one.name === thing.name))).toEqual(now);
    }
  });

  it('has one stairwell at the same place, whatever becomes of the room of the stairs', () => {
    const rooms = [...on(0, 'hall bar kitchen stairs'), ...on(1, 'bedroom bedroom stairs')];
    const other = (from: string, kind: HouseRoom['kind']) => rooms.map(room => (room.id === from ? { ...room, kind } : room));
    for (const seed of SEEDS) {
      const before = housePlan({ rooms, seed });
      for (const now of [other('0 stairs 3', 'bedroom'), other('1 stairs 2', 'study'), other('1 stairs 2', 'study').map(room => (room.id === '0 stairs 3' ? { ...room, kind: 'bedroom' as const } : room))]) {
        const plan = housePlan({ rooms: now, before });
        expectSound(plan);
        expect(roomsOf(plan).filter(({ id }) => id !== null).map(({ id, kind }) => `${id} ${kind}`).sort()).toEqual(now.map(({ id, kind }) => `${id} ${kind}`).sort());
        const wells = plan.floors.map(floor => floor.rooms.filter(({ kind }) => kind === 'stairs').map(({ x, y }) => [x, y]));
        expect(wells).toEqual([wells[0], wells[0]]);
        expect(wells[0]).toHaveLength(1);
      }
      const [living] = roomsOf(housePlan({ rooms: other('0 stairs 3', 'living'), before })).filter(({ id }) => id === '0 stairs 3');
      expect(living.width * living.height).toBeGreaterThan(9_000);
      const [large] = roomsOf(housePlan({ rooms: other('0 stairs 3', 'living').map(room => (room.id === '0 stairs 3' ? { ...room, size: 90 } : room)), before })).filter(({ id }) => id === '0 stairs 3');
      expect(large.width * large.height / 256).toBeGreaterThan(75);
      const plain = housePlan({ rooms: INN, seed });
      const told = housePlan({ rooms: INN.map(room => (room.id === '1 bedroom 0' ? { ...room, kind: 'stairs' as const } : room)), before: plain });
      expectSound(told);
      expect(floorOf(told, 1).rooms.filter(({ kind }) => kind === 'stairs')).toHaveLength(1);
      expect(placeOf(roomOf(told, '1 bedroom 0'))).toMatchObject(placeOf({ ...floorOf(plain, 1).rooms.find(({ kind }) => kind === 'stairs')!, id: '1 bedroom 0' }));
    }
  });

  it('has one way between two rooms, and an opening only where their kinds have one', () => {
    for (const seed of SEEDS) {
      const before = housePlan({ rooms: HOUSES['manor'], seed });
      for (const kind of ['corridor', 'cell', 'living'] as const) {
        const { rooms, doors } = housePlan({ rooms: HOUSES['manor'].map(room => (room.id === '0 bedroom 6' ? { ...room, kind } : room)), before }).floors[0];
        const ways = doors.map(({ between }) => [...between].sort().join(' '));
        expect(new Set(ways).size).toBe(ways.length);
        for (const { between: [a, b], isOpen } of doors) if (b !== null) expect(isOpen, `${rooms[a].kind} and ${rooms[b].kind}`).toBe(opens(rooms[a].kind, rooms[b].kind));
      }
    }
  });

  it('has the gate of a garage only in a garage', () => {
    for (const seed of SEEDS) {
      const before = housePlan({ rooms: on(0, 'living kitchen garage bedroom'), seed });
      for (const [id, kind] of [['0 garage 2', 'bedroom'], ['0 living 0', 'garage'], ['0 living 0', 'courtyard']] as const) {
        const changed = housePlan({ rooms: on(0, 'living kitchen garage bedroom').map(room => (room.id === id ? { ...room, kind } : room)), before });
        expectSound(changed);
        const out = outerDoors(changed.floors[0]).map(({ between: [i] }) => changed.floors[0].rooms[i]);
        expect(out.every(room => !SPACES[room.kind].isOutside)).toBe(true);
        if (kind === 'garage') expect(out.map(room => room.id)).toContain(id);
      }
    }
  });

  it('has the way in through a yard where that is what one comes to first', () => {
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms: HOUSES['temple'], seed });
      expect(outerDoors(plan.floors[0])).toEqual([]);
      const before = housePlan({ rooms: on(0, 'living bathroom'), seed });
      const yard = housePlan({ rooms: on(0, 'living bathroom').map(room => (room.kind === 'living' ? { ...room, kind: 'courtyard' as const } : room)), before });
      expectSound(yard);
      expect(outerDoors(yard.floors[0])).toEqual([]);
    }
  });

  it('says what is wrong with the plan before', () => {
    const before = housePlan({ rooms: on(0, 'hall kitchen') });
    const [floor] = before.floors;
    const withRooms = (rooms: readonly unknown[]) => ({ ...before, floors: [{ ...floor, rooms }] }) as HousePlan;
    const given = (plan: unknown) => () => housePlan({ rooms: on(0, 'hall'), before: plan as HousePlan });
    expect(given({ style: 'medieval', seed: 1 })).toThrow('`before` is not the plan of a house');
    expect(given({ ...before, style: 'baroque' })).toThrow('"baroque": No style has this name');
    expect(given(withRooms([floor.rooms[0], floor.rooms[0]]))).toThrow('"0 hall 0": `before` has two rooms with this id on floor 0.');
    expect(given(withRooms([{ ...floor.rooms[0], x: null }]))).toThrow('"0 hall 0": `before` does not say where this room is');
    for (const part of [{ rooms: floor.rooms }, { doors: floor.doors }]) expect(given({ ...before, floors: [{ floor: 0, ...part }] })).toThrow('`before` has no rooms or no doors on floor 0.');
    expect(given(withRooms([{ ...floor.rooms[0], things: undefined }]))).toThrow('"0 hall 0": `before` does not say of all things in this room where they are');
    expect(given(withRooms([{ ...floor.rooms[0], things: [{ name: 'car', x: 1, y: 2 }] }]))).toThrow('"0 hall 0": `before` does not say of all things in this room where they are');
    expect(housePlan({ rooms: on(0, 'hall'), style: 'gothic', before: { ...before, style: 'baroque' as 'gothic' } }).style).toBe('gothic');
  });

  it('has no floors without rooms, and says what is wrong', () => {
    expect(housePlan({ rooms: [] }).floors).toEqual([]);
    expect(() => housePlan({ rooms: [{ id: 'a', kind: 'hall' }, { id: 'a', kind: 'bar' }] })).toThrow('"a": Two rooms have this id.');
    expect(() => housePlan({ rooms: [{ id: 'a', kind: 'attic' as 'room' }] })).toThrow('"attic": No kind of room has this name');
    expect(() => housePlan({ rooms: [{ id: 'a', kind: 'hall', floor: 0.5 }] })).toThrow('"a": `floor` is 0.5');
    expect(() => housePlan({ rooms: [{ id: 3 as unknown as string, kind: 'hall' }] })).toThrow('"3": The id of a room is a string.');
    expect(() => housePlan({ rooms: on(0, 'hall'), style: 'baroque' as 'gothic' })).toThrow('"baroque": No style has this name');
  });
});

describe('moveRoom', () => {
  it('puts a room less than two metres from where it was dropped, and the others around it', () => {
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms: INN, seed });
      const [kitchen, hall] = [roomOf(plan, '0 kitchen 2'), roomOf(plan, '0 hall 0')];
      const to = { x: hall.x + 20, y: hall.y + 30 };
      const moved = moveRoom(plan, '0 kitchen 2', to);
      const now = roomOf(moved, '0 kitchen 2');
      expect(roomsOf(moved).filter(({ id }) => id !== null).map(({ id }) => id).sort()).toEqual(roomsOf(plan).filter(({ id }) => id !== null).map(({ id }) => id).sort());
      expect([now.width, now.height]).toEqual([kitchen.width, kitchen.height]);
      const well = floorOf(plan, 0).rooms.find(({ kind }) => kind === 'stairs')!;
      if (between({ ...now, ...to }, well) >= WALL) expect(Math.max(Math.abs(now.x - to.x), Math.abs(now.y - to.y))).toBeLessThan(32);
      expectSound(moved);
      expect([floorOf(moved, 1), floorOf(moved, -1)]).toEqual([floorOf(plan, 1), floorOf(plan, -1)]);
    }
  });

  it('opens another door to the outside where it is dropped before the one there is', () => {
    for (const kinds of ['hall kitchen bedroom storage', 'living garage kitchen bedroom', 'living garage kitchen bedroom study bathroom']) {
      for (const seed of SEEDS) {
        const plan = housePlan({ rooms: on(0, kinds), seed });
        const [floor] = plan.floors;
        for (const door of outerDoors(floor)) {
          const front = floor.rooms[door.between[0]];
          for (const { id, width, height } of floor.rooms) {
            if (id === null || id === front.id) continue;
            const to = door.isAcross ? { x: door.x, y: door.y > front.y ? door.y + WALL : door.y - height } : { x: door.x > front.x ? door.x + WALL : door.x - width, y: door.y };
            expectSound(moveRoom(plan, id, to));
          }
        }
      }
    }
  });

  it('leaves the rooms in the order that they were in', () => {
    const plan = housePlan({ rooms: HOUSES['home'], seed: 2 });
    const ids = (one: HousePlan) => one.floors[0].rooms.flatMap(({ id }) => (id === null ? [] : [id]));
    expect(ids(moveRoom(plan, '0 bathroom 4', { x: 2000, y: 0 }))).toEqual(ids(plan));
  });

  it('leaves rooms where they are that it does not lie on, also later when the house grows', () => {
    const plan = housePlan({ rooms: HOUSES['manor'], seed: 2 });
    const east = Math.max(...roomsOf(plan).map(({ x, width }) => x + width));
    const moved = moveRoom(plan, '0 storage 9', { x: east + WALL, y: roomOf(plan, '0 hall 1').y });
    const others = (one: HousePlan) => roomsOf(one).filter(({ id }) => id !== '0 storage 9').map(placeOf).sort((a, b) => `${a.id} ${a.x}`.localeCompare(`${b.id} ${b.x}`));
    expect(others(moved)).toEqual(expect.arrayContaining(others(plan)));
    const grown = housePlan({ rooms: [...HOUSES['manor'], { id: 'new', kind: 'study' }], before: moved });
    expect(placeOf(roomOf(grown, '0 storage 9'))).toEqual(placeOf(roomOf(moved, '0 storage 9')));
  });

  it('keeps rooms off the stairwell, which moves on all floors', () => {
    const plan = housePlan({ rooms: [...INN, { id: 'stairs', kind: 'stairs' }] });
    const well = roomOf(plan, 'stairs');
    const beside = moveRoom(plan, '0 bar 1', well);
    expect(placeOf(roomOf(beside, 'stairs'))).toEqual(placeOf(well));
    expectSound(beside);
    const moved = moveRoom(plan, 'stairs', { x: well.x + 64, y: well.y + 64 });
    const wells = moved.floors.map(({ rooms }) => rooms.find(({ kind }) => kind === 'stairs')!);
    expect(new Set(wells.map(({ x, y }) => `${x} ${y}`)).size).toBe(1);
    expect([wells[0].x, wells[0].y]).not.toEqual([well.x, well.y]);
    expectSound(moved);
    const idsOf = (one: HousePlan) => roomsOf(one).flatMap(({ id }) => (id === null ? [] : [id])).sort();
    expect(idsOf(moved)).toEqual(idsOf(plan));
  });

  it('keeps a room that was dropped far away near the house', () => {
    const plan = housePlan({ rooms: HOUSES['home'] });
    const moved = moveRoom(plan, '0 bathroom 4', { x: 1e9, y: -1e9 });
    const [now, others] = [roomOf(moved, '0 bathroom 4'), roomsOf(plan)];
    expect(now.x - Math.max(...others.map(({ x, width }) => x + width))).toBeLessThan(16 * 21);
    expect(Math.min(...others.map(({ y }) => y)) - now.y - now.height).toBeLessThan(16 * 21);
    expect(() => moveRoom(plan, '0 bathroom 4', { x: NaN, y: 0 })).toThrow('"0 bathroom 4": NaN, 0 is no place to move it to.');
  });

  it('knows no room that the house does not have', () => {
    expect(() => moveRoom(housePlan({ rooms: INN }), 'cave', { x: 0, y: 0 })).toThrow('"cave": The house has no room with this id.');
  });
});

it('tells which room a point is in', () => {
  const [floor] = housePlan({ rooms: on(0, 'hall kitchen') }).floors;
  for (const room of floor.rooms) {
    expect(roomAt(floor, { x: room.x + 1, y: room.y + 1 })).toBe(room);
    expect(roomAt(floor, { x: room.x - 1, y: room.y - 1 })).toBe(null);
  }
});

it('has for each kind of room sizes that go up, and a place to have its door to', () => {
  for (const kind of ROOM_KINDS) {
    const { across, deep } = SPACES[kind];
    for (const [least, usual, most] of [across, deep]) expect(least <= usual && usual <= most).toBe(true);
  }
  for (const style of STYLE_IDS) expectSound(housePlan({ rooms: HOUSES['all'], style }));
});
