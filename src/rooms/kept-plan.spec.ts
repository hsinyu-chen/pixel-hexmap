import { expect, it } from 'vitest';
import { drawFloor } from './draw-floor.js';
import { housePlan } from './house.js';
import { moveRoom } from './move-room.js';
import type { HousePlan } from './house-plan.js';
import { readHousePlan } from './kept-plan.js';

const PLAN = housePlan({
  rooms: [
    { id: 'hall', kind: 'cell', things: [{ what: 'table', seats: { what: 'stool', count: 2 } }, { what: 'hearth', at: 'middle' }] }, { id: 'bath', kind: 'bathroom' },
    { id: 'room', kind: 'cell', floor: 1 },
  ], style: 'western', seed: 'a house',
});
const copy = () => JSON.parse(JSON.stringify(PLAN)) as HousePlan;

/** Every part of a value with what it is in, by the way to it. */
function partsOf(value: unknown, way = ''): { readonly way: string; readonly holder: Record<string, unknown>; readonly key: string }[] {
  if (typeof value !== 'object' || value === null) return [];
  return Object.entries(value).flatMap(([key, part]) => [{ way: `${way}.${key}`, holder: value as Record<string, unknown>, key }, ...partsOf(part, `${way}.${key}`)]);
}

it('reads what a plan was kept as', () => {
  expect(readHousePlan(copy())).toEqual(PLAN);
  const empty = housePlan({ rooms: [] });
  expect(readHousePlan(JSON.parse(JSON.stringify(empty)))).toEqual(empty);
});

it('reads a plan of 1.18.0, which knew nothing of lists', () => {
  const kept = copy();
  const before = { ...kept, floors: kept.floors.map(floor => ({ ...floor, rooms: floor.rooms.map(({ id, kind, x, y, width, height, things }) => ({ id, kind, x, y, width, height, things: things.map(({ name, x, y, look }) => ({ name, x, y, look })) })) })) };
  expect(readHousePlan(before)).toEqual(before);
});

it.each([null, undefined, 3, 'plan', [], {}, { style: 'western', seed: 1 }])('is null for what is no plan: %j', value => {
  expect(readHousePlan(value)).toBe(null);
});

it('is null, or a plan that can be drawn and built on, whatever part of it was changed or left out', () => {
  // One of each part is enough, and the last of a list is as good as any.
  const ways = new Map(partsOf(copy()).map(({ way }) => [way.replace(/\d+/g, '#'), way]));
  let refused = 0;
  for (const way of ways.values()) {
    for (const put of [undefined, null, -1, 1.5, 1e9, NaN, 'x', '', [], {}, [null], true]) {
      const kept = copy();
      const { holder, key } = partsOf(kept).find(part => part.way === way)!;
      holder[key] = put;
      const read = readHousePlan(kept);
      if (!read) {
        refused++;
        continue;
      }
      const wrong = `${way} is ${JSON.stringify(put)}`;
      expect(() => read.floors.map(({ floor }) => drawFloor(read, floor)), wrong).not.toThrow();
      const id = read.floors.flatMap(({ rooms }) => rooms).find(room => room.id !== null)?.id;
      if (id !== undefined && id !== null) expect(() => moveRoom(read, id, { x: 40, y: 40 }), wrong).not.toThrow();
      expect(() => housePlan({ rooms: [{ id: 'hall', kind: 'hall' }], before: read }), wrong).not.toThrow();
    }
  }
  expect(refused).toBeGreaterThan(200);
});

it('is null for a thing with a look less than 0, whichever it is', () => {
  for (const [i, { things }] of PLAN.floors[0].rooms.entries()) {
    for (const j of things.keys()) {
      const kept = copy();
      (kept.floors[0].rooms[i].things[j] as { look: number }).look = -1;
      expect(readHousePlan(kept)).toBe(null);
    }
  }
});

it('is null for what only is wrong as a whole', () => {
  const changed = (change: (floors: { floor: number; rooms: { id: string | null; x: number; y: number; width: number }[]; doors: { between: unknown[] }[] }[]) => void) => {
    const kept = copy();
    change(kept.floors as never);
    return readHousePlan(kept);
  };
  expect(changed(floors => void floors.reverse())).toBe(null);
  expect(changed(floors => { floors[1].rooms.find(({ id }) => id === 'room')!.id = 'hall'; })).toBe(null);
  expect(changed(floors => { floors[0].doors[0].between = [0, 99]; })).toBe(null);
  expect(changed(floors => { floors[0].rooms[0].x = 1e6; })).toBe(null);
  expect(changed(floors => { floors[0].rooms[0].width = 1e6; })).toBe(null);
  expect(changed(floors => { Object.assign(floors[0].rooms[0], { x: 5700, y: 5700 }); })).toBe(null);
});
