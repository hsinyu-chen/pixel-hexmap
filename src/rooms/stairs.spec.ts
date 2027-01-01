import { describe, expect, it } from 'vitest';
import { overlap } from './blocks.js';
import { drawFloor } from './draw-floor.js';
import { missingIn } from './furnish-told.js';
import type { HouseRoom } from '../house-room.js';
import { housePlan } from './house.js';
import { FACE, type HousePlan, type PlannedRoom } from './house-plan.js';
import { readHousePlan } from './kept-plan.js';
import { missingWays } from './missing-ways.js';
import { moveRoom } from './move-room.js';
import { PIECES, type PieceName } from './pieces.js';
import { cutOff } from './reach.js';

const SEEDS = [1, 2, 3, 4, 5, 6];
const stairs = (to: string) => ({ to, by: 'stairs' }) as const;

const INN: readonly HouseRoom[] = [
  { id: 'hall', kind: 'hall' }, { id: 'bar', kind: 'bar' }, { id: 'kitchen', kind: 'kitchen', joins: [stairs('cellar')] },
  { id: 'passage', kind: 'corridor', floor: 1, joins: [stairs('hall')] }, { id: 'blue', kind: 'bedroom', floor: 1 }, { id: 'red', kind: 'bedroom', floor: 1 }, { id: 'cellar', kind: 'storage', floor: -1 },
];
/** One room above the other, the middle one with stairs up and down. */
const TOWER: readonly HouseRoom[] = [{ id: 'shop', kind: 'shop' }, { id: 'home', kind: 'living', floor: 1, joins: [stairs('shop'), stairs('study')] }, { id: 'study', kind: 'study', floor: 2 }, { id: 'bath', kind: 'bathroom', floor: 1 }];
/** Two stairs from the one floor to the other. */
const TWO: readonly HouseRoom[] = [{ id: 'hall', kind: 'hall', joins: [stairs('landing')] }, { id: 'kitchen', kind: 'kitchen', joins: [stairs('pantry')] }, { id: 'landing', kind: 'corridor', floor: 1 }, { id: 'pantry', kind: 'storage', floor: 1 }, { id: 'bed', kind: 'bedroom', floor: 1 }];

const roomsIn = ({ floors }: HousePlan) => floors.flatMap(({ floor, rooms }) => rooms.map(room => ({ ...room, floor })));
const roomIn = (plan: HousePlan, id: string) => roomsIn(plan).find(room => room.id === id)!;
const wellsIn = (plan: HousePlan) => roomsIn(plan).filter(({ kind }) => kind === 'stairs').map(({ floor }) => floor);
/** The stairs of a room, with where they are in the plan. */
const flightsIn = ({ x, y, things }: PlannedRoom) => things.filter(({ to }) => to !== undefined).map(thing => ({ name: thing.name, to: thing.to, x: x + thing.x, y: y + thing.y }));
const footOf = ({ name, x, y }: { name: PieceName; x: number; y: number }) => ({ x, y: y - PIECES[name][1], w: PIECES[name][0], h: PIECES[name][1] });

function expectClimbed(plan: HousePlan, from: string, to: string): void {
  const [lower, upper] = [roomIn(plan, from), roomIn(plan, to)].sort((a, b) => a.floor - b.floor);
  const [up, down] = [flightsIn(lower).find(one => one.to === upper.id)!, flightsIn(upper).find(one => one.to === lower.id)!];
  expect([up.name, down.name, down.x, down.y]).toEqual(['stairsUp', 'stairsDown', up.x, up.y]);
  for (const { x, y, width, height } of [lower, upper]) {
    const foot = footOf(up);
    expect(foot.x >= x && foot.y >= y + FACE && foot.x + foot.w <= x + width && foot.y + foot.h <= y + height).toBe(true);
  }
}

describe('rooms of two floors that are told to be joined', () => {
  it('have stairs at the same place, the one up and the other down, and the house has no stairwell for that', () => {
    for (const rooms of [INN, TOWER, TWO]) {
      for (const seed of SEEDS) {
        const plan = housePlan({ rooms, seed });
        expect(missingWays(plan)).toEqual([]);
        expect(wellsIn(plan)).toEqual([]);
        for (const { id, joins = [] } of rooms) for (const { to } of joins) expectClimbed(plan, id, to);
      }
    }
  });

  it('have them whatever is told to be between them, and by `inside`', () => {
    for (const more of [{ joins: [{ to: 'cellar', by: 'door' }] }, { joins: [{ to: 'cellar', by: 'open' }] }, { inside: 'cellar' }] as const) {
      expectClimbed(housePlan({ rooms: [{ id: 'kitchen', kind: 'kitchen', ...more }, { id: 'cellar', kind: 'storage', floor: -1 }] }), 'kitchen', 'cellar');
    }
    const plan = housePlan({ rooms: [{ id: 'hall', kind: 'hall', joins: [stairs('kitchen')] }, { id: 'kitchen', kind: 'kitchen' }] });
    expect([missingWays(plan), roomsIn(plan).flatMap(flightsIn), plan.floors[0].doors.filter(({ between: [, b] }) => b !== null).length]).toEqual([[], [], 1]);
  });

  it('need no other room there before them, and are left out where a room cannot be over all', () => {
    const house = (...more: readonly HouseRoom[]): readonly HouseRoom[] => [{ id: 'hall', kind: 'hall' }, { id: 'bath', kind: 'bathroom' }, { id: 'kitchen', kind: 'kitchen' }, { id: 'office', kind: 'office' }, ...more];
    for (const seed of SEEDS) {
      const passage = housePlan({ rooms: house({ id: 'passage', kind: 'corridor', floor: 1, joins: [stairs('hall'), stairs('kitchen'), stairs('office')] }), seed });
      const [balcony, later] = [undefined, housePlan({ rooms: [...house(), { id: 'balcony', kind: 'balcony' }], seed })].map(before => housePlan({ rooms: [...house(), { id: 'balcony', kind: 'balcony', joins: [stairs('cellar')] }, { id: 'cellar', kind: 'storage', floor: -1 }], seed, before }));
      for (const plan of [passage, balcony, later]) expect(cutOff(plan)).toEqual([]);
      expect(missingWays(passage).length).toBeLessThan(3);
      expect(missingWays(balcony)).toEqual([]);
    }
  });

  it('have nothing standing or lying on them', () => {
    for (const rooms of [INN, TOWER, TWO]) {
      for (const seed of SEEDS) {
        for (const room of roomsIn(housePlan({ rooms, seed }))) {
          const climbs = room.things.filter(({ to }) => to !== undefined);
          for (const one of climbs) {
            const { x, y, w, h } = footOf(one);
            for (const thing of room.things) {
              if (thing === one) continue;
              expect(overlap({ x, y, w, h }, footOf(thing)), `${thing.name} on stairs in ${room.id} ${seed}`).toBe(false);
              if (PIECES[thing.name][2] > 0) expect(overlap({ x, y: y + h, w, h: 7 }, footOf(thing)), `${thing.name} before stairs in ${room.id} ${seed}`).toBe(false);
            }
          }
        }
      }
    }
  });

  it('are as large as what they were told to have and the stairs take', () => {
    const things = [{ what: 'hearth' }, { what: 'table', count: 4, seats: { what: 'chair', count: 4 } }, { what: 'long_table', seats: { what: 'bench', count: 2 } }] as const;
    for (const seed of SEEDS) {
      const plan = housePlan({ rooms: [{ id: 'hall', kind: 'hall', things }, ...INN.slice(3, 6)], seed });
      expectClimbed(plan, 'hall', 'passage');
      expect(missingIn(roomIn(plan, 'hall'))).toEqual([]);
    }
  });
});

it('leaves the floor before a door free of stairs', () => {
  for (const rooms of [INN, TOWER, TWO]) {
    for (const seed of SEEDS) {
      for (const { rooms: all, doors } of housePlan({ rooms, seed }).floors) {
        for (const { between, isAcross, x, y, length } of doors) {
          for (const i of between) {
            if (i === null) continue;
            const room = all[i];
            const [left, top] = isAcross ? [x, y < room.y ? room.y + FACE : room.y + room.height - 8] : [x < room.x ? room.x : room.x + room.width - 8, y];
            for (const { name, x: at, y: foot } of flightsIn(room)) expect(overlap({ x: left, y: top, w: isAcross ? length : 8, h: isAcross ? 8 : length }, footOf({ name, x: at, y: foot })), `${room.id} ${seed}`).toBe(false);
          }
        }
      }
    }
  }
});

it('leaves a way from each door to the others and to the floor before the stairs, which goes over none of them', () => {
  for (const rooms of [INN, TOWER, TWO]) {
    for (const seed of SEEDS) {
      for (const { rooms: all, doors } of housePlan({ rooms, seed }).floors) {
        all.forEach((room, i) => {
          const taken = room.things.filter(({ name, to }) => to !== undefined || PIECES[name][2] > 0).map(thing => footOf(thing));
          const isFree = (x: number, y: number) => x >= 0 && y >= FACE && x < room.width && y < room.height && !taken.some(({ x: left, y: top, w, h }) => x >= left && x < left + w && y >= top && y < top + h);
          const ends = [
            ...doors.filter(({ between }) => between.includes(i)).map(({ isAcross, x, y, length }) => (isAcross ? [x - room.x + Math.round(length / 2), y < room.y ? FACE + 2 : room.height - 3] : [x < room.x ? 2 : room.width - 3, y - room.y + Math.round(length / 2)])),
            ...room.things.filter(({ to }) => to !== undefined).map(({ x, y }) => [x + 13, y + 3]),
          ];
          if (ends.length < 2) return;
          const found = new Set([ends[0].join()]);
          const open = [ends[0]];
          for (const [x, y] of open) for (const [next, row] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) if (!found.has(`${next},${row}`) && isFree(next, row)) { found.add(`${next},${row}`); open.push([next, row]); }
          for (const end of ends) expect(found.has(end.join()), `${room.id} ${seed}`).toBe(true);
        });
      }
    }
  }
});

it('are there for a room beside others that are joined by doors', () => {
  const rooms: readonly HouseRoom[] = [{ id: 'hall', kind: 'hall' }, { id: 'bed', kind: 'bedroom', floor: 1, joins: [stairs('hall')] }, { id: 'library', kind: 'library', floor: 1 }, { id: 'study', kind: 'study', floor: 1, joins: [{ to: 'library', by: 'door' }] }];
  for (const seed of SEEDS) {
    for (const beside of [undefined, 'library']) {
      const plan = housePlan({ rooms: rooms.map(room => (room.id === 'bed' ? { ...room, beside } : room)), seed });
      expect([missingWays(plan), wellsIn(plan)]).toEqual([[], []]);
    }
  }
});

describe('the stairwell', () => {
  const on = (floor: number, ...ids: readonly string[]): readonly HouseRoom[] => ids.map(id => ({ id, kind: 'room', floor }));
  it('leads to the floors that no stairs were told to, and to those between', () => {
    const wellsOf = (rooms: readonly HouseRoom[], joins: readonly (readonly [string, string])[]) => wellsIn(housePlan({ rooms: rooms.map(room => ({ ...room, joins: joins.filter(([from]) => from === room.id).map(([, to]) => stairs(to)) })), seed: 2 }));
    const house = [...on(0, 'a', 'b'), ...on(1, 'c', 'd'), ...on(2, 'e')];
    expect(wellsOf(house, [])).toEqual([0, 1, 2]);
    expect(wellsOf(house, [['a', 'c']])).toEqual([1, 2]);
    expect(wellsOf(house, [['c', 'e']])).toEqual([0, 1]);
    expect(wellsOf(house, [['a', 'c'], ['e', 'd']])).toEqual([]);
    // None go past a floor.
    expect(wellsOf(house, [['a', 'e']])).toEqual([0, 1, 2]);
    expect(wellsOf([...on(0, 'a'), ...on(2, 'e')], [['a', 'e']])).toEqual([]);
  });

  it('goes up and down only to where it leads', () => {
    const house = [...on(0, 'a', 'b'), ...on(1, 'c'), ...on(-1, 'cellar')];
    const plan = housePlan({ rooms: house.map(room => (room.id === 'a' ? { ...room, joins: [stairs('cellar')] } : room)), seed: 1 });
    expect(wellsIn(plan)).toEqual([0, 1]);
    const all = { ...plan, floors: plan.floors.map(floor => ({ ...floor, rooms: floor.rooms.map(room => ({ ...room, things: [] })) })) };
    const upper = { ...all, floors: all.floors.filter(({ floor }) => floor >= 0) };
    expect(drawFloor(all, 0).pixels.data).toEqual(drawFloor(upper, 0).pixels.data);
  });

  it('goes up only to the floor above, where that has it as well', () => {
    const floors = [...on(0, 'a'), ...on(1, 'b'), ...on(2, 'c'), ...on(3, 'd'), ...on(4, 'e')];
    const plan = housePlan({ rooms: floors.map(room => (room.id === 'b' ? { ...room, joins: [stairs('c')] } : room.id === 'c' ? { ...room, joins: [stairs('d')] } : room)), seed: 1 });
    expect(wellsIn(plan)).toEqual([0, 1, 3, 4]);
    const lower = { ...plan, floors: plan.floors.filter(({ floor }) => floor < 3) };
    expect(drawFloor(plan, 1).pixels.data).toEqual(drawFloor(lower, 1).pixels.data);
  });

  it('comes where told stairs have no room, and these are told of', () => {
    // Nothing of the cell is under the room that is at the other end of the house.
    const before = housePlan({ rooms: [{ id: 'hall', kind: 'hall' }, { id: 'store', kind: 'storage' }, { id: 'cell', kind: 'cell', floor: -1, joins: [stairs('hall')] }], seed: 1 });
    const hall = roomIn(before, 'hall');
    const far = JSON.parse(JSON.stringify(before), (key, value: unknown) => (typeof value === 'object' && value !== null && (value as PlannedRoom).id === 'cell' ? { ...value, x: hall.x - 200, things: [] } : value)) as HousePlan;
    const rooms: readonly HouseRoom[] = [{ id: 'hall', kind: 'hall' }, { id: 'store', kind: 'storage' }, { id: 'cell', kind: 'cell', floor: -1, joins: [stairs('hall')] }];
    const after = housePlan({ rooms, before: far });
    expect(wellsIn(after)).toEqual([-1, 0]);
    expect(missingWays(after)).toEqual([{ room: 'cell', to: 'hall', by: 'stairs' }]);
    expect(roomsIn(after).flatMap(flightsIn)).toEqual([]);
  });
});

describe('a house with stairs that changes', () => {
  const placesOf = (plan: HousePlan) => roomsIn(plan).map(({ id, x, y, width, height }) => ({ id, x, y, width, height }));
  it('is the same again from a kept plan, and its stairs stay when it grows', () => {
    for (const rooms of [INN, TOWER, TWO]) {
      for (const seed of SEEDS) {
        const before = housePlan({ rooms, seed });
        const kept = readHousePlan(JSON.parse(JSON.stringify(before)))!;
        expect(housePlan({ rooms, before: kept })).toEqual(before);
        const grown = housePlan({ rooms: [...rooms, { id: 'new', kind: 'storage' }], before: kept });
        expect(placesOf(grown)).toEqual(expect.arrayContaining(placesOf(before)));
        expect(missingWays(grown)).toEqual([]);
      }
    }
  });

  it('keeps its stairs when rooms are joined to theirs, whose doors go beside them', () => {
    const rooms: readonly HouseRoom[] = [{ id: 'entrance', kind: 'entrance' }, { id: 'cellar', kind: 'storage', floor: -1, inside: 'entrance' }, { id: 'cell', kind: 'cell' }];
    const more: readonly HouseRoom[] = (['bedroom', 'study', 'kitchen'] as const).map(kind => ({ id: kind, kind, joins: [{ to: 'entrance', by: 'door' }] }));
    for (const seed of SEEDS) {
      const before = housePlan({ rooms, seed });
      const after = more.reduce((plan, _, i) => housePlan({ rooms: [...rooms, ...more.slice(0, i + 1)], before: plan }), before);
      expect(placesOf(after)).toEqual(expect.arrayContaining(placesOf(before)));
      expect(flightsIn(roomIn(after, 'entrance'))).toEqual(flightsIn(roomIn(before, 'entrance')));
      expect(cutOff(after)).toEqual([]);
    }
  });

  it('has its stairs where they were, not where they would be in a new one', () => {
    const plan = housePlan({ rooms: TOWER, seed: 1 });
    const [{ x, y }] = flightsIn(roomIn(plan, 'shop'));
    const aside = { ...plan, floors: plan.floors.map(floor => ({ ...floor, rooms: floor.rooms.map(room => ({ ...room, things: room.things.filter(({ to }) => to !== undefined).map(thing => (room.x + thing.x === x && room.y + thing.y === y ? { ...thing, y: thing.y + 9 } : thing)) })) })) };
    expect(flightsIn(roomIn(housePlan({ rooms: TOWER, before: aside }), 'shop'))).toEqual([expect.objectContaining({ x, y: y + 9 })]);
  });

  it('gets stairs and a new floor for them, room by room', () => {
    for (const rooms of [INN, TOWER]) {
      for (const seed of SEEDS) {
        let plan: HousePlan | undefined;
        for (let count = 1; count <= rooms.length; count++) {
          const some = rooms.slice(0, count);
          plan = housePlan({ rooms: some.map(room => ({ ...room, joins: room.joins?.filter(({ to }) => some.some(({ id }) => id === to)) })), seed, before: plan });
        }
        expect(missingWays(plan!)).toEqual([]);
      }
    }
  });

  it('keeps the stairwell that it has', () => {
    const plain = INN.map(({ id, kind, floor }) => ({ id, kind, floor }));
    const before = housePlan({ rooms: plain, seed: 2 });
    expect(wellsIn(before)).toEqual([-1, 0, 1]);
    expect(wellsIn(housePlan({ rooms: INN, before }))).toEqual([-1, 0, 1]);
  });

  it('has no room that one cannot get to after one is moved, which stays nearer for that', () => {
    const joined: readonly HouseRoom[] = [{ id: 'hall', kind: 'hall' }, { id: 'passage', kind: 'corridor', floor: 1, joins: [stairs('hall')] }, { id: 'a', kind: 'bedroom', floor: 1 }, { id: 'b', kind: 'bedroom', floor: 1 }];
    for (const rooms of [joined, joined.map(({ id, kind, floor }) => ({ id, kind, floor }))]) {
      for (const seed of SEEDS) {
        const plan = housePlan({ rooms, seed });
        const { x, y } = roomIn(plan, 'a');
        for (const [dx, dy] of [[250, 0], [-350, 0], [0, 300], [0, -250]]) expect(cutOff(moveRoom(plan, 'a', { x: x + dx, y: y + dy }))).toEqual([]);
      }
    }
  });

  it('has a room with stairs go only where it still is over the other, as near as it can', () => {
    for (const rooms of [INN, TOWER]) {
      for (const seed of SEEDS) {
        const plan = housePlan({ rooms, seed });
        for (const { id, joins: [join] = [] } of rooms.filter(({ joins }) => joins)) {
          const { x, y } = roomIn(plan, id);
          for (const to of [{ x: x + 2000, y }, { x: x - 64, y: y + 32 }]) {
            const moved = moveRoom(plan, id, to);
            expectClimbed(moved, id, join.to);
            if (to.x > x) expect(roomIn(moved, id).x).toBeGreaterThan(x);
          }
        }
      }
    }
  });
});

it('has one look for the steps of each style, and a place to go down that is no wall', () => {
  const plan = housePlan({ rooms: INN, style: 'space', seed: 1 });
  const bare: HousePlan = { ...plan, floors: plan.floors.map(floor => ({ ...floor, rooms: floor.rooms.map(room => ({ ...room, things: room.things.filter(({ to }) => to === undefined) })) })) };
  for (const floor of [-1, 0, 1]) expect(drawFloor(plan, floor).pixels.data).not.toEqual(drawFloor(bare, floor).pixels.data);
});
