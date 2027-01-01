import { expect, it } from 'vitest';
import type { HouseRoom } from '../house-room.js';
import { housePlan } from './house.js';
import type { HousePlan } from './house-plan.js';
import { cutOff, floorByWell } from './reach.js';

const ROOMS: readonly HouseRoom[] = [{ id: 'hall', kind: 'hall' }, { id: 'store', kind: 'storage' }, { id: 'landing', kind: 'corridor', floor: 1 }, { id: 'bed', kind: 'bedroom', floor: 1 }, { id: 'loft', kind: 'storage', floor: 2, joins: [{ to: 'bed', by: 'stairs' }] }];
const idsOf = (plan: HousePlan) => cutOff(plan).map(({ id }) => id);

it('finds the rooms that no door, no stairs and no stairwell lead to', () => {
  const plan = housePlan({ rooms: ROOMS, seed: 1 });
  expect(idsOf(plan)).toEqual([]);
  const on = (floor: number, change: (one: HousePlan['floors'][number]) => HousePlan['floors'][number]): HousePlan => ({ ...plan, floors: plan.floors.map(one => (one.floor === floor ? change(one) : one)) });
  const upstairs = on(1, one => ({ ...one, rooms: one.rooms.map(room => (room.kind === 'stairs' ? { ...room, kind: 'room' } : room)) }));
  expect(idsOf(upstairs)).toEqual(expect.arrayContaining(['landing', 'bed', 'loft']));
  expect(idsOf(on(2, one => ({ ...one, rooms: one.rooms.map(room => ({ ...room, things: [] })) })))).toEqual([]);
  const noStairs = { ...plan, floors: plan.floors.map(one => ({ ...one, rooms: one.rooms.map(room => ({ ...room, things: [] })) })) };
  expect(idsOf(noStairs)).toEqual(['loft']);
  const { doors, rooms } = plan.floors[0];
  const store = rooms.findIndex(({ id }) => id === 'store');
  expect(idsOf(on(0, one => ({ ...one, doors: doors.filter(({ between }) => !between.includes(store)) })))).toContain('store');
});

it('goes by the stairwell to the next floor alone', () => {
  const { floors } = housePlan({ rooms: ROOMS, seed: 1 });
  expect([floorByWell(floors, 0, 'above')?.floor, floorByWell(floors, 1, 'above')?.floor, floorByWell(floors, 1, 'under')?.floor, floorByWell(floors, 0, 'under')?.floor]).toEqual([1, undefined, 0, undefined]);
});
