import { describe, expect, it } from 'vitest';
import { SEAT_NAMES, THING_NAMES, type ThingName, type WantedThing } from '../room-things.js';
import type { StyleId } from '../styles.js';
import { overlap } from './blocks.js';
import { missingIn } from './furnish-told.js';
import { TURNED, type Family } from './furnishings.js';
import type { HouseRoom } from '../house-room.js';
import { housePlan } from './house.js';
import { moveRoom } from './move-room.js';
import { WALL, type HousePlan, type PlannedRoom } from './house-plan.js';
import { PIECES, type PieceName } from './pieces.js';
import { SPACES } from './spaces.js';
import { THINGS, groupOf } from './told-things.js';

const STYLES: Readonly<Record<Family, StyleId>> = { old: 'medieval', low: 'eastern', steam: 'steampunk', modern: 'modern', space: 'space' };
const FAMILIES = Object.keys(STYLES) as readonly Family[];
const SEEDS = [1, 2, 3, 4];

const many = (what: ThingName, count = 1, more: Partial<WantedThing> = {}): WantedThing => ({ what, count, ...more });
const roomOf = ({ floors }: HousePlan, id: string): PlannedRoom => floors.flatMap(({ rooms }) => rooms).find(room => room.id === id)!;
const houseWith = (things: readonly WantedThing[], more: readonly HouseRoom[] = [], kind: HouseRoom['kind'] = 'hall'): readonly HouseRoom[] => [{ id: 'it', kind, things }, ...more];
const KITCHEN: HouseRoom = { id: 'kitchen', kind: 'kitchen' };
const placeOf = ({ name, x, y, look }: PlannedRoom['things'][number]) => `${name} ${x} ${y} ${look}`;
const count = ({ things }: PlannedRoom, name: PieceName) => things.filter(thing => thing.name === name).length;

const INN = [many('hearth'), many('table', 4, { seats: { what: 'chair', count: 4 } }), many('long_table', 1, { seats: { what: 'bench', count: 2 }, at: 'window' }), many('counter', 1, { seats: { what: 'stool', count: 5 } })];
const DINER = [many('table', 5, { seats: { what: 'chair', count: 6 } }), many('table', 5, { seats: { what: 'chair', count: 4 } }), many('table', 1, { seats: { what: 'sofa', count: 2 }, at: 'window' }), many('screen', 2)];

describe('a room that was told what it has', () => {
  it('has all of it and nothing else, and is as large as that takes', () => {
    for (const seed of SEEDS) {
      const inn = roomOf(housePlan({ rooms: houseWith(INN, [KITCHEN]), style: 'medieval', seed }), 'it');
      expect(missingIn(inn)).toEqual([]);
      expect([count(inn, 'hearth'), count(inn, 'roundTable'), count(inn, 'longTable'), count(inn, 'bench'), count(inn, 'bar'), count(inn, 'stool')]).toEqual([1, 4, 1, 2, 1, 5]);
      expect(count(inn, 'chair') + count(inn, 'chairBack') + count(inn, 'chairEast') + count(inn, 'chairWest')).toBe(16);
      expect(inn.things).toHaveLength(1 + 4 * 5 + 3 + 6);
      const diner = roomOf(housePlan({ rooms: houseWith(DINER, [KITCHEN], 'dining'), style: 'modern', seed }), 'it');
      expect(missingIn(diner)).toEqual([]);
      expect([count(diner, 'sofa'), count(diner, 'sofaBack'), count(diner, 'screen')]).toEqual([1, 1, 2]);
      expect(diner.width).toBeGreaterThan(SPACES.dining.across[2] * 8 - WALL);
    }
    expect(roomOf(housePlan({ rooms: houseWith([], [KITCHEN]) }), 'it').things).toEqual([]);
  });

  it('can have each thing there is a name for, in every style', () => {
    const some = Array.from({ length: Math.ceil(THING_NAMES.length / 5) }, (_, i) => THING_NAMES.slice(i * 5, i * 5 + 5));
    for (const family of FAMILIES) {
      for (const kind of ['room', 'courtyard'] as const) {
        const { floors: [{ rooms }] } = housePlan({ rooms: some.map((names, i) => ({ id: `${i}`, kind, things: names.map(what => many(what, 2)) })), style: STYLES[family] });
        expect(rooms.flatMap(missingIn), `in a ${kind} of the ${family} family`).toEqual([{ want: { what: 'other', count: 2 }, count: 2, seats: 0 }]);
      }
    }
  });

  it('stands in the room and not in each other, and leaves the doors free', () => {
    for (const [rooms, style] of [[houseWith(INN, [KITCHEN, { id: 'bed', kind: 'bedroom' }]), 'medieval'], [houseWith(DINER, [KITCHEN], 'dining'), 'modern']] as const) {
      for (const seed of SEEDS) {
        const plan = housePlan({ rooms, style, seed });
        const room = roomOf(plan, 'it');
        const feet = room.things.map(({ name, x, y, of }) => ({ name, of, x, y: y - PIECES[name][1], w: PIECES[name][0], h: PIECES[name][1] }));
        for (const [i, one] of feet.entries()) {
          expect(one.x >= 0 && one.y >= 0 && one.x + one.w <= room.width && one.y + one.h <= room.height, one.name).toBe(true);
          for (const other of feet.slice(0, i)) if (other.of !== one.of) expect(overlap(one, other), `${one.name} and ${other.name}`).toBe(false);
        }
        for (const { between, isAcross, x, y, length } of plan.floors[0].doors) {
          if (!between.includes(plan.floors[0].rooms.indexOf(room))) continue;
          const door = isAcross ? { x: x - room.x, y: y < room.y ? 22 : room.height - 7, w: length, h: 7 } : { x: x < room.x ? 0 : room.width - 7, y: y - room.y, w: 7, h: length };
          for (const one of feet) expect(overlap(one, door), `${one.name} before a door`).toBe(false);
        }
      }
    }
  });

  it('has them where they are told to be', () => {
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms: houseWith([many('table', 1, { seats: { what: 'stool', count: 0 } }), many('low_table', 1, { at: 'window', seats: { what: 'stool', count: 0 } }), many('plant', 1, { at: 'corner' }), many('statue', 1, { at: 'middle' }), many('bookcase', 1, { at: 'wall' })]), style: 'medieval', seed });
      const room = roomOf(plan, 'it');
      const boxOf = (name: PieceName) => {
        const { x, y } = room.things.find(thing => thing.name === name)!;
        const [w, h] = PIECES[name];
        return { west: x, east: room.width - x - w, north: y - h, south: room.height - y, off: Math.abs(x + w / 2 - room.width / 2) };
      };
      const [window, corner, middle, wall] = (['lowTable', 'plant', 'statue', 'bookcase'] as const).map(boxOf);
      // Alone in the house, the room has windows on all sides.
      expect(Math.min(window.west, window.east, window.south)).toBeLessThanOrEqual(6);
      expect(Math.min(corner.west, corner.east)).toBeLessThanOrEqual(24);
      expect(corner.south).toBeLessThanOrEqual(24);
      expect(middle.off).toBeLessThanOrEqual(20);
      expect(Math.min(middle.north - 22, middle.south)).toBeGreaterThan(20);
      expect(wall.north).toBeLessThanOrEqual(26);
    }
  });

  it('is a corridor as long as its things take', () => {
    const room = roomOf(housePlan({ rooms: houseWith([many('cabinet', 6)], [KITCHEN], 'corridor') }), 'it');
    expect(missingIn(room)).toEqual([]);
  });

  it('has 200 things at most, however many are told, and the rest is missing', () => {
    const wants = [many('stool', 150), many('chair', 1000), many('bed')];
    const room = roomOf(housePlan({ rooms: houseWith(wants) }), 'it');
    expect([count(room, 'stool'), room.things.length]).toEqual([150, 200]);
    expect(missingIn(room).map(({ want, count: many }) => [want.what, many])).toEqual([['chair', 950], ['bed', 1]]);
  });

  it('loses nothing to what cannot be drawn', () => {
    const room = roomOf(housePlan({ rooms: houseWith([many('other', 1000), many('table'), many('other', 200), many('bed')]) }), 'it');
    expect(missingIn(room).map(({ want, count: many }) => [want.what, many])).toEqual([['other', 1000], ['other', 200]]);
  });

  it('has usual seats where none are told, and none for a count of 0', () => {
    const benches = (seats?: WantedThing['seats']) => count(roomOf(housePlan({ rooms: houseWith([many('long_table', 1, { seats })]) }), 'it'), 'bench');
    expect([benches(), benches({ what: 'bench', count: 0 }), benches({ what: 'bench', count: 1 })]).toEqual([2, 0, 1]);
  });
});

describe('a list that changes', () => {
  it('makes a room longer where it all goes by the wall, and not deeper', () => {
    for (const things of [[many('bunk', 3), many('locker', 3)], [many('computer', 2), many('bookcase', 3)]]) {
      for (const seed of SEEDS) {
        const plan = housePlan({ rooms: houseWith(things, [{ id: 'hall', kind: 'hall' }], 'bedroom'), seed, style: 'space' });
        const room = roomOf(plan, 'it');
        expect(missingIn(room)).toEqual([]);
        expect(room.height).toBeLessThan(120);
      }
    }
  });

  it('stands in a yard that is all there is, which has no door', () => {
    for (const seed of SEEDS) expect(missingIn(roomOf(housePlan({ rooms: houseWith([many('tank', 5)], [], 'courtyard'), seed }), 'it'))).toEqual([]);
  });

  const grown = (from: readonly WantedThing[], to: readonly WantedThing[], seed: number) => {
    const before = housePlan({ rooms: houseWith(from, [KITCHEN]), style: 'medieval', seed });
    const after = housePlan({ rooms: houseWith(to, [KITCHEN]), before: JSON.parse(JSON.stringify(before)) as HousePlan });
    return [roomOf(before, 'it'), roomOf(after, 'it')] as const;
  };

  it('leaves everything where it is that is still wanted', () => {
    for (const seed of SEEDS) {
      for (const to of [INN, [...INN, many('barrel')], [INN[0], { ...INN[1], count: 5 }, ...INN.slice(2)], [many('rug'), ...INN], [...INN].reverse()]) {
        const [was, now] = grown(INN, to, seed);
        expect(now.things.map(placeOf)).toEqual(expect.arrayContaining(was.things.map(placeOf)));
      }
      const [was, now] = grown(INN, INN.slice(1), seed);
      expect(now.things.map(placeOf).sort()).toEqual(was.things.filter(({ name }) => name !== 'hearth').map(placeOf).sort());
      const [all, fewer] = grown(INN, [INN[0], { ...INN[1], count: 2 }, ...INN.slice(2)], seed);
      expect(fewer.things).toHaveLength(all.things.length - 2 * 5);
      expect(all.things.map(placeOf)).toEqual(expect.arrayContaining(fewer.things.map(placeOf)));
    }
  });

  it('puts a table with other seats near to where it was', () => {
    for (const seed of SEEDS) {
      const seats = (many: number) => ({ seats: { what: 'stool', count: many } as const });
      const plan = housePlan({ rooms: houseWith([many('table', 1, seats(2)), many('bookcase')], [KITCHEN]), style: 'medieval', seed });
      // Beside a wall, where it would not go by itself.
      const aside = JSON.parse(JSON.stringify(plan), (key, value: unknown) => (key === 'things' ? (value as { name: string; x: number }[]).map(thing => (thing.name === 'bookcase' ? thing : { ...thing, x: thing.x - Math.min(...(value as { name: string; x: number }[]).filter(({ name }) => name !== 'bookcase').map(({ x }) => x)) + 4 })) : value)) as HousePlan;
      const now = roomOf(housePlan({ rooms: houseWith([many('table', 1, seats(4)), many('bookcase')], [KITCHEN]), before: aside }), 'it');
      const [from, to] = [roomOf(aside, 'it'), now].map(room => room.things.find(({ name }) => name === 'roundTable')!);
      expect(Math.abs(from.x - to.x) + Math.abs(from.y - to.y)).toBeLessThanOrEqual(16);
      expect(count(now, 'stool')).toBe(4);
    }
  });

  it('moves what is told to be elsewhere now', () => {
    for (const seed of SEEDS) {
      const [was, now] = grown([many('low_table', 1, { at: 'middle' })], [many('low_table', 1, { at: 'window' })], seed);
      const far = (room: PlannedRoom) => { const { x, y } = room.things.find(({ name }) => name === 'lowTable')!; return Math.min(x, room.width - x - PIECES.lowTable[0], room.height - y); };
      expect(far(was)).toBeGreaterThan(15);
      expect(far(now)).toBeLessThanOrEqual(8);
    }
  });

  it('has a car before the gate where that is another one, in the color that it had', () => {
    const garage = (things: readonly WantedThing[]): HouseRoom => ({ id: 'it', kind: 'garage', things });
    const carIn = (plan: HousePlan) => {
      const room = roomOf(plan, 'it');
      const car = room.things.find(({ name }) => name.startsWith('car'))!;
      const { floors: [{ rooms, doors }] } = plan;
      const gate = doors.find(({ between: [a, b] }) => b === null && rooms[a] === room)!;
      const [w, h] = PIECES[car.name as PieceName];
      return { ...car, off: gate.isAcross ? Math.abs(room.x + car.x + w / 2 - gate.x - gate.length / 2) : Math.abs(room.y + car.y - h / 2 - gate.y - gate.length / 2) };
    };
    let turned = 0;
    for (let seed = 0; seed < 8; seed++) {
      const before = housePlan({ rooms: [garage([many('vehicle')]), KITCHEN], style: 'modern', seed });
      const told = housePlan({ rooms: [garage([many('barrel'), many('vehicle')]), KITCHEN], before });
      const after = moveRoom(told, 'kitchen', { x: roomOf(before, 'it').x, y: roomOf(before, 'it').y + roomOf(before, 'it').height + 6 });
      const [was, now] = [before, after].map(carIn);
      expect(now.look).toBe(was.look);
      expect(now.off).toBeLessThanOrEqual(6);
      if (now.name !== was.name) turned++;
    }
    expect(turned).toBeGreaterThan(0);
  });

  it('goes from the usual things to those that are told, and back', () => {
    const usual = housePlan({ rooms: [{ id: 'it', kind: 'bedroom' }, KITCHEN], seed: 3 });
    const told = housePlan({ rooms: houseWith([many('desk')], [KITCHEN], 'bedroom'), before: usual });
    expect(roomOf(told, 'it').things.map(({ name }) => name)).toEqual(['desk', 'chairBack']);
    const back = roomOf(housePlan({ rooms: [{ id: 'it', kind: 'bedroom' }, KITCHEN], before: told }), 'it');
    expect(back.wants).toBe(undefined);
    expect(back.things.map(({ name }) => name)).toContain('bed');
  });

  it('takes a table away with its seats where a new door comes, and finds them another place', () => {
    let moved = 0;
    const full = [many('table', 8, { seats: { what: 'chair', count: 4 }, at: 'window' })];
    for (let seed = 0; seed < 6; seed++) {
      const before = housePlan({ rooms: houseWith(full), style: 'medieval', seed });
      const after = housePlan({ rooms: houseWith(full, [KITCHEN, { id: 'store', kind: 'storage' }, { id: 'bar', kind: 'bar' }]), before });
      const [was, now] = [roomOf(before, 'it'), roomOf(after, 'it')];
      expect(now.width).toBe(was.width);
      const tables = now.things.filter(({ name }) => name === 'roundTable').map(({ of }) => of);
      for (const { name, of } of now.things) if (name !== 'roundTable') expect(tables).toContain(of);
      expect(missingIn(now), `seed ${seed}`).toEqual([]);
      if (now.things.some(thing => !was.things.some(other => placeOf(other) === placeOf(thing)))) moved++;
    }
    expect(moved).toBeGreaterThan(0);
  });

  it('has all of it where a new door leads to a floor that is so full that there is no way through', () => {
    const full = houseWith([many('table', 12, { at: 'corner', seats: { what: 'chair', count: 4 } })]);
    const before = housePlan({ rooms: full, seed: 0 });
    const after = housePlan({ rooms: [...full, KITCHEN, { id: 'store', kind: 'storage' }, { id: 'bar', kind: 'bar' }], before });
    expect([before, after].map(plan => missingIn(roomOf(plan, 'it')))).toEqual([[], []]);
  });

  it('leaves what is told to be where it goes anyway', () => {
    for (const seed of SEEDS) {
      const [was, now] = grown([many('chest'), many('barrel')], [many('chest', 1, { at: 'corner' }), many('barrel')], seed);
      expect(now.things.map(placeOf).sort()).toEqual(was.things.map(placeOf).sort());
    }
  });

  it('keeps the list when a room is moved, and when the style is another', () => {
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms: houseWith(INN, [KITCHEN, { id: 'bed', kind: 'bedroom', things: [many('wide_bed')] }]), style: 'medieval', seed });
      const moved = moveRoom(plan, 'kitchen', roomOf(plan, 'bed'));
      expect(missingIn(roomOf(moved, 'bed'))).toEqual([]);
      expect(count(roomOf(moved, 'bed'), 'wideBed')).toBe(1);
      expect(roomOf(moved, 'it').wants).toEqual(roomOf(plan, 'it').wants);
      const space = housePlan({ rooms: houseWith(INN, [KITCHEN]), before: plan, style: 'eastern' });
      expect(count(roomOf(space, 'it'), 'teaTable')).toBeGreaterThan(0);
    }
  });
});

describe('what has no place', () => {
  it('is told, a table apart from its seats', () => {
    const before = housePlan({ rooms: [{ id: 'it', kind: 'cell' }, KITCHEN] });
    const room = roomOf(housePlan({ rooms: houseWith([many('wide_bed', 30), many('stool')], [KITCHEN], 'cell'), before }), 'it');
    const [beds] = missingIn(room);
    expect(beds.want.what).toBe('wide_bed');
    expect(beds.count).toBe(30 - count(room, 'wideBed'));
    expect(missingIn({ wants: [many('table', 2, { seats: { what: 'chair', count: 4 } })], things: [0, 1, 2].map(x => ({ name: 'chair' as const, x, y: 0, look: 0, of: 0 })) })).toEqual([{ want: many('table', 2, { seats: { what: 'chair', count: 4 } }), count: 1, seats: 2 }]);
    const unknown = [{ name: 'hexTable', x: 0, y: 0, look: 0, of: 0 }, { name: 'chair', x: 0, y: 0, look: 0, of: 0 }] as unknown as PlannedRoom['things'];
    expect(missingIn({ wants: [many('table', 1, { seats: { what: 'chair', count: 1 } })], things: unknown })).toMatchObject([{ count: 1, seats: 0 }]);
    expect(missingIn({ things: [] })).toEqual([]);
  });

  it('is all in a stairwell, which stays as it is', () => {
    const upstairs: HouseRoom = { id: 'bed', kind: 'bedroom', floor: 1 };
    const [plain, told] = [[], [many('wide_bed', 3)]].map(things => roomOf(housePlan({ rooms: [KITCHEN, upstairs, { id: 'it', kind: 'stairs', things }] }), 'it'));
    expect(told).toEqual({ ...plain, wants: [many('wide_bed', 3)] });
    expect(missingIn(told)).toEqual([{ want: many('wide_bed', 3), count: 3, seats: 0 }]);
  });

  it('is what a later version knows, which stays in the plan', () => {
    const before = housePlan({ rooms: houseWith([many('bed')], [KITCHEN], 'bedroom') });
    const later = JSON.parse(JSON.stringify(before).replaceAll('"bed"', '"hammock"')) as HousePlan;
    const moved = roomOf(moveRoom(later, 'kitchen', { x: 400, y: 0 }), 'it');
    expect(moved.wants).toEqual([{ what: 'hammock', count: 1 }]);
    expect(moved.things.map(({ name }) => name)).toEqual(['hammock']);
    expect(missingIn(moved)).toEqual([{ want: { what: 'hammock', count: 1 }, count: 1, seats: 0 }]);
  });

  it('is an error where it is told wrong', () => {
    expect(() => housePlan({ rooms: houseWith([{ what: 'throne' as 'chair' }]) })).toThrow('"it": "throne" is no thing that can be told');
    expect(() => housePlan({ rooms: houseWith([many('table', 1, { seats: { what: 'throne' as 'chair', count: 1 } })]) })).toThrow('"it": "throne" is nothing that people sit on at a "table"');
    expect(() => housePlan({ rooms: houseWith([many('table', 1, { at: 'roof' as 'wall' })]) })).toThrow('"it": "roof" is no place for a "table"');
    expect(() => housePlan({ rooms: houseWith([many('chair', 1.5)]) })).toThrow('"it": `count` of "chair"');
    expect(() => housePlan({ rooms: houseWith([many('table', 1, { seats: { what: 'chair', count: -1 } })]) })).toThrow('"it": `count` of "table"');
  });
});

describe('the seats at a table', () => {
  it.each(SEAT_NAMES)('are as many as are told, up to what the largest has room for: %s', what => {
    for (const family of FAMILIES) {
      const most = groupOf(many('table', 1, { seats: { what, count: 99 } }), family, 'room')!.with.length;
      for (let seats = 1; seats <= 20; seats++) {
        const { piece, with: companions } = groupOf(many('table', 1, { seats: { what, count: seats } }), family, 'room')!;
        expect(companions.length).toBe(Math.min(seats, most));
        const [width, deep] = PIECES[piece];
        const feet = companions.map(([name, x, y]) => ({ x, y: y - PIECES[name as PieceName][1], w: PIECES[name as PieceName][0], h: PIECES[name as PieceName][1] }));
        for (const [i, one] of feet.entries()) for (const other of feet.slice(0, i)) expect(overlap(one, other), `${seats} at a ${piece}`).toBe(false);
        // None stands in the table but for what is pushed under it.
        for (const one of feet) expect(overlap(one, { x: 4, y: 4 - deep, w: width - 8, h: deep - 8 })).toBe(false);
      }
      expect(most).toBeGreaterThanOrEqual(what === 'sofa' || what === 'bench' ? 4 : 6);
    }
  });
});

it('has a piece for each thing in each family, and turns only what one drives', () => {
  for (const [what, { pieces }] of Object.entries(THINGS)) {
    for (const family of FAMILIES) expect(groupOf(many(what as ThingName), family, 'room')?.piece, `${what} in the ${family} family`).toBeDefined();
    expect(pieces.length).toBeGreaterThan(0);
  }
  expect(groupOf(many('vehicle'), 'old', 'room')!.piece in TURNED).toBe(true);
  expect(groupOf(many('other'), 'old', 'room')).toBe(null);
});
