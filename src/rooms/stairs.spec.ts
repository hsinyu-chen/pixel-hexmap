import { describe, expect, it } from 'vitest';
import { overlap } from './blocks.js';
import { drawFloor } from './draw-floor.js';
import { missingIn } from './furnish-told.js';
import { housePlan, type HouseRoom } from './house.js';
import { FACE, type HousePlan, type PlannedRoom } from './house-plan.js';
import { readHousePlan } from './kept-plan.js';
import { missingWays } from './missing-ways.js';
import { moveRoom } from './move-room.js';
import { PIECES, type PieceName } from './pieces.js';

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

  it('have nothing standing or lying on them', () => {
    for (const rooms of [INN, TOWER, TWO]) {
      for (const seed of SEEDS) {
        for (const room of roomsIn(housePlan({ rooms, seed }))) {
          const climbs = room.things.filter(({ to }) => to !== undefined);
          for (const one of climbs) for (const thing of room.things) if (thing !== one) expect(overlap(footOf(one), footOf(thing)), `${thing.name} in ${room.id} ${seed}`).toBe(false);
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
