import { describe, expect, it } from 'vitest';
import type { RoomSide } from '../room-ways.js';
import { around } from './blocks.js';
import { AROUNDS, type Around } from './arounds.js';
import { drawFloor } from './draw-floor.js';
import type { HouseRoom } from '../house-room.js';
import { housePlan } from './house.js';
import { WALL, type HousePlan, type PlannedRoom } from './house-plan.js';
import { missingWays } from './missing-ways.js';
import { moveRoom } from './move-room.js';
import { cutOff } from './reach.js';

const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8];
const ROOMS: readonly HouseRoom[] = [{ id: 'hall', kind: 'hall' }, { id: 'kitchen', kind: 'kitchen' }, { id: 'study', kind: 'study' }, { id: 'store', kind: 'storage' }, { id: 'bed', kind: 'bedroom' }, { id: 'bath', kind: 'bathroom' }];
const withRoom = (id: string, more: Partial<HouseRoom>) => ROOMS.map(room => (room.id === id ? { ...room, ...more } : room));
const roomIn = ({ floors }: HousePlan, id: string) => floors.flatMap(({ rooms }) => rooms).find(room => room.id === id)!;
const boxOf = ({ x, y, width: w, height: h }: PlannedRoom) => ({ x, y, w, h });
const metresOf = ({ width, height }: PlannedRoom) => width * height / 256;

/** How far a room is to the east and to the south of the middle of a box. */
const offOf = (room: PlannedRoom, box: ReturnType<typeof boxOf>) => [(2 * room.x + room.width - 2 * box.x - box.w) / box.w, (2 * room.y + room.height - 2 * box.y - box.h) / box.h];
const isOn = (room: PlannedRoom, box: ReturnType<typeof boxOf>, side: RoomSide) => {
  const [east, south] = offOf(room, box);
  return { east, right: east, west: -east, left: -east, south, front: south, north: -south, back: -south, middle: 0.6 - Math.max(Math.abs(east), Math.abs(south)) }[side] > 0;
};
const isBeside = (a: PlannedRoom, b: PlannedRoom) => a.x <= b.x + b.width + WALL && b.x <= a.x + a.width + WALL && a.y <= b.y + b.height + WALL && b.y <= a.y + a.height + WALL;

describe('where a room is told to be', () => {
  it('is the side of the house that it is on, and several can be told at once', () => {
    const sides = { hall: 'front', kitchen: 'back', study: 'left', store: 'right' } as const;
    for (const seed of SEEDS) {
      for (const side of ['front', 'left', 'right', 'north', 'east', 'west'] as const) {
        const plan = housePlan({ rooms: withRoom('store', { side }), seed });
        expect(isOn(roomIn(plan, 'store'), around(plan.floors[0].rooms.map(boxOf)), side), `${side} ${seed}`).toBe(true);
      }
      const plan = housePlan({ rooms: ROOMS.map(room => ({ ...room, side: (sides as Partial<Record<string, RoomSide>>)[room.id] })), seed });
      const house = around(plan.floors[0].rooms.map(boxOf));
      for (const [id, side] of Object.entries(sides)) expect(isOn(roomIn(plan, id), house, side), `${id} ${seed}`).toBe(true);
      expect(cutOff(plan)).toEqual([]);
    }
  });

  it('is next to another room, on a side of that, whether or not there is a door', () => {
    let [beside, onSide] = [0, 0];
    for (const seed of SEEDS) {
      for (const side of [undefined, 'left', 'right', 'back'] as const) {
        const plan = housePlan({ rooms: withRoom('bath', { beside: 'store', side }), seed });
        const [bath, store] = [roomIn(plan, 'bath'), roomIn(plan, 'store')];
        beside += Number(isBeside(bath, store));
        onSide += Number(!side || isOn(bath, boxOf(store), side));
        expect([cutOff(plan), missingWays(plan)]).toEqual([[], []]);
      }
    }
    expect(beside).toBeGreaterThan(29);
    expect(onSide).toBeGreaterThan(29);
  });

  it('goes after the stairs, the doors and the room that it is inside', () => {
    for (const seed of SEEDS) {
      const upstairs: readonly HouseRoom[] = [{ id: 'hall', kind: 'hall' }, { id: 'study', kind: 'study', floor: 1 }];
      for (const side of ['left', 'right', 'back', 'middle'] as const) {
        expect(missingWays(housePlan({ rooms: [...upstairs, { id: 'bed', kind: 'bedroom', floor: 1, joins: [{ to: 'hall', by: 'stairs' }], beside: 'study', side }], seed })), `${side} ${seed}`).toEqual([]);
        expect(missingWays(housePlan({ rooms: withRoom('bath', { joins: [{ to: 'hall', by: 'arch' }], beside: 'store', side }), seed })), `${side} ${seed}`).toEqual([]);
        expect(missingWays(housePlan({ rooms: withRoom('bath', { inside: 'bed', beside: 'store', side }), seed })), `${side} ${seed}`).toEqual([]);
        for (const beside of [undefined, 'bed', 'store']) {
          const rooms = withRoom('bath', { joins: [{ to: 'hall', by: 'arch' }, { to: 'bed', by: 'door' }], ...(beside && { beside, side }) });
          expect(missingWays(housePlan({ rooms, seed })), `${beside} ${side} ${seed}`).toEqual([]);
        }
      }
      const office = housePlan({ rooms: [{ id: 'hall', kind: 'hall' }, { id: 'office', kind: 'office', beside: 'bed' }, { id: 'bed', kind: 'bedroom', inside: 'office' }], seed });
      expect(office.floors[0].rooms).toHaveLength(3);
    }
  });

  it('can be told of each other, and of one that is inside of it, in any number of rooms', () => {
    const chain = Array.from({ length: 24 }, (_, i): HouseRoom => ({ id: `${i}`, kind: 'storage', ...(i > 0 && { inside: `${i - 1}` }), beside: `${(i + 22) % 24}`, side: 'left' }));
    expect(cutOff(housePlan({ rooms: chain, seed: 1 }))).toEqual([]);
    expect(cutOff(housePlan({ rooms: withRoom('bath', { beside: 'bed' }).map(room => (room.id === 'bed' ? { ...room, beside: 'bath' } : room)), seed: 1 }))).toEqual([]);
  });

  it('changes nothing for a room that has its place, and waits for no room of another floor', () => {
    const before = housePlan({ rooms: ROOMS, seed: 1 });
    expect(housePlan({ rooms: withRoom('bath', { beside: 'kitchen', side: 'left', size: 90 }), before })).toEqual(before);
    const apart: readonly HouseRoom[] = [...ROOMS, { id: 'up', kind: 'bedroom', floor: 1, beside: 'hall', side: 'left' }];
    expect(cutOff(housePlan({ rooms: apart, seed: 1 }))).toEqual([]);
    const more: readonly HouseRoom[] = [{ id: 'den', kind: 'living' }, { id: 'attic', kind: 'storage' }];
    expect(housePlan({ rooms: [...withRoom('bath', { beside: 'kitchen', side: 'left' }), ...more], before })).toEqual(housePlan({ rooms: [...ROOMS, ...more], before }));
  });
});

describe('how large a room is told to be', () => {
  it('is about as large as it is, from the least of its kind to twice the largest on each side', () => {
    for (const [kind, sizes] of [['hall', [60, 90, 150, 400]], ['bedroom', [20, 30, 60, 90]], ['storage', [14, 30, 60]], ['corridor', [20, 40, 80]]] as const) {
      for (const size of sizes) {
        for (const seed of SEEDS.slice(0, 3)) {
          const room = roomIn(housePlan({ rooms: [{ id: 'living', kind: 'living' }, { id: 'a', kind, size }], seed }), 'a');
          expect(metresOf(room) / size, `${kind} ${size}`).toBeGreaterThan(0.82);
          expect(metresOf(room) / size, `${kind} ${size}`).toBeLessThan(1.2);
        }
      }
    }
    const [least, most] = [1, 9999].map(size => roomIn(housePlan({ rooms: [{ id: 'a', kind: 'bedroom', size }], seed: 1 }), 'a'));
    expect([least.width, least.height, most.width, most.height]).toEqual([66, 74, 202, 202]);
  });

  it('is larger for more holes than there is room for in one of its kind, and lies on no other', () => {
    for (const kind of ['vault', 'cell', 'bathroom', 'storage'] as const) {
      const exits = ['a', 'b', 'c', 'd', 'e'].map(to => ({ to, by: 'stairs' }) as const);
      const plan = housePlan({ rooms: [{ id: 'hall', kind: 'hall' }, { id: 'it', kind, size: 12, exits }], seed: 1 });
      const [it, hall] = [roomIn(plan, 'it'), roomIn(plan, 'hall')];
      expect(it.x >= hall.x + hall.width || hall.x >= it.x + it.width || it.y >= hall.y + hall.height || hall.y >= it.y + it.height, kind).toBe(true);
      expect(missingWays(plan)).toEqual([]);
    }
  });

  it('is how long a corridor is, however many rooms are at it', () => {
    const rooms: readonly HouseRoom[] = [{ id: 'way', kind: 'corridor', size: 20 }, ...Array.from({ length: 8 }, (_, i): HouseRoom => ({ id: `${i}`, kind: 'bedroom' }))];
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms, seed });
      expect(metresOf(roomIn(plan, 'way'))).toBeLessThan(24);
      expect(cutOff(plan)).toEqual([]);
    }
  });

  it('stays as it is, with the things, when the room has to go out of the way of another', () => {
    const before = housePlan({ rooms: [...withRoom('hall', { size: 140 }), { id: 'den', kind: 'living', size: 90, things: [{ what: 'sofa' }, { what: 'table', count: 2 }] }], seed: 3 });
    for (const id of ['hall', 'den']) {
      const was = roomIn(before, id);
      const now = roomIn(moveRoom(before, 'kitchen', { x: was.x + 30, y: was.y + 20 }), id);
      expect([now.x === was.x && now.y === was.y, now.width, now.height]).toEqual([false, was.width, was.height]);
      const namesIn = ({ things }: PlannedRoom) => things.map(({ name, look }) => `${name} ${look}`).sort();
      expect(namesIn(now).filter(name => namesIn(was).includes(name)).length).toBeGreaterThan(namesIn(was).length * 0.7);
    }
  });

  it('goes before what it was told to have, and leaves room for stairs', () => {
    const things = Array.from({ length: 3 }, () => ({ what: 'long_table', count: 4 }) as const);
    const small = roomIn(housePlan({ rooms: [{ id: 'a', kind: 'dining', size: 30, things }], seed: 1 }), 'a');
    expect(metresOf(small)).toBeLessThan(36);
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms: [{ id: 'bed', kind: 'bedroom', floor: 1, joins: [{ to: 'balcony', by: 'stairs' }] }, { id: 'hall', kind: 'hall' }, { id: 'balcony', kind: 'balcony', size: 5 }], seed });
      expect(missingWays(plan)).toEqual([]);
      const between: readonly HouseRoom[] = [{ id: 'hall', kind: 'hall' }, { id: 'up', kind: 'bedroom', floor: 1 }, { id: 'store', kind: 'storage', size: 12, joins: [{ to: 'up', by: 'stairs' }, { to: 'low', by: 'stairs' }] }, { id: 'low', kind: 'storage', floor: -1 }];
      expect(missingWays(housePlan({ rooms: between, seed }))).toEqual([]);
    }
  });
});

it('refuses a place or a size that says nothing', () => {
  const told = (more: object) => () => housePlan({ rooms: withRoom('bath', more) });
  expect(told({ side: 'top' })).toThrow('"bath": "top" is no side of a house; there are front, back, left, right, middle, north, east, south, west.');
  expect(told({ beside: 'bath' })).toThrow('"bath": `beside` names "bath", which is no other room of the house.');
  for (const size of [0, -3, NaN, Infinity, '12']) expect(told({ size })).toThrow('"bath": `size` is');
});

describe('what is around a floor', () => {
  const plan = housePlan({ rooms: [...ROOMS, { id: 'up', kind: 'bedroom', floor: 1 }, { id: 'cellar', kind: 'storage', floor: -1 }], seed: 2 });
  const cornerOf = (floor: number, around?: Around) => [...drawFloor(plan, floor, { around }).pixels.data.slice(0, 400)].join();

  it('is what it was told to be, and under the ground earth, but for a house in water or among the stars', () => {
    expect(new Set(AROUNDS.map(one => cornerOf(0, one))).size).toBe(AROUNDS.length);
    expect(cornerOf(0, 'grass')).toBe(cornerOf(0));
    expect(cornerOf(-1, 'street')).toBe(cornerOf(-1));
    expect(cornerOf(-1, 'street')).toBe(cornerOf(-1, 'earth'));
    expect(cornerOf(-1, 'water')).not.toBe(cornerOf(-1));
    expect(() => drawFloor(plan, 0, { around: 'lava' as Around })).toThrow('"lava": Nothing of this name can be around a house; there are grass, street, earth, water, space.');
  });

  it('has the roofs of the floors under it where these are larger, but not of a yard', () => {
    const pictureOf = (floors: HousePlan['floors']) => drawFloor({ ...plan, floors }, 1).pixels.data;
    const [cellar, ground, upper] = plan.floors;
    expect(pictureOf([ground, upper])).not.toEqual(pictureOf([upper]));
    expect(pictureOf([{ ...cellar, rooms: cellar.rooms.filter(({ kind }) => kind !== 'stairs') }, upper])).toEqual(pictureOf([upper]));
    expect(pictureOf([{ ...ground, rooms: ground.rooms.map(room => (room.kind === 'stairs' ? room : { ...room, kind: 'courtyard' })) }, upper])).toEqual(pictureOf([{ ...ground, rooms: ground.rooms.filter(({ kind }) => kind === 'stairs') }, upper]));
  });
});
