import { isRoomKind } from '../room-kinds.js';
import { isStyleId } from '../styles.js';
import { isRecord } from '../tile-values.js';
import { around } from './blocks.js';
import type { HousePlan, PlannedRoom, RoomThing } from './house-plan.js';

/** How far from its first room a house can have one, and how long the side of a room can be, in pixels. */
const [FARTHEST, LONGEST] = [20000, 1000];
/** How many pixels the picture of a floor can have: one of more may not fit in memory. */
const LARGEST = 32_000_000;
/** How many of one thing a room can be told to have: far more than there is room for. */
export const MOST = 1000;

const isWhole = (value: unknown): value is number => Number.isInteger(value);
const areWhole = (thing: Record<string, unknown>, keys: readonly string[]) => keys.every(key => isWhole(thing[key]));
const isNear = (at: unknown) => isWhole(at) && Math.abs(at) <= FARTHEST;
const isLong = (length: unknown) => isWhole(length) && length > 0 && length <= LONGEST;
const recordsIn = (value: unknown): readonly Record<string, unknown>[] | null => (Array.isArray(value) && value.every(isRecord) ? value : null);

/** What is wrong with the form of a plan that is to be built on, in words for `before`; null for nothing. What another version has is nothing wrong: a style, a kind or a thing that is not known. */
export function problemIn(plan: unknown): string | null {
  const floors = isRecord(plan) ? recordsIn(plan['floors']) : null;
  if (!floors) return '`before` is not the plan of a house: it has no `floors`.';
  for (const { floor, rooms: told, doors } of floors) {
    const rooms = recordsIn(told);
    if (!rooms || !recordsIn(doors)) return `\`before\` has no rooms or no doors on floor ${String(floor)}.`;
    const ids = rooms.flatMap(({ id }) => (id === null ? [] : [id]));
    const twice = ids.find((id, i) => ids.indexOf(id) < i);
    if (twice !== undefined) return `"${String(twice)}": \`before\` has two rooms with this id on floor ${String(floor)}.`;
    const lost = rooms.find(room => !areWhole(room, ['x', 'y', 'width', 'height']));
    if (lost) return `"${String(lost['id'])}": \`before\` does not say where this room is, in whole pixels.`;
    const bare = rooms.find(({ things }) => !recordsIn(things)?.every(thing => typeof thing['name'] === 'string' && areWhole(thing, ['x', 'y', 'look']) && (thing['of'] === undefined || isWhole(thing['of'])) && ['to', 'exit'].every(key => thing[key] === undefined || typeof thing[key] === 'string')));
    if (bare) return `"${String(bare['id'])}": \`before\` does not say of all things in this room where they are and which \`look\` they have.`;
    const vague = rooms.find(({ wants }) => wants !== undefined && !recordsIn(wants)?.every(isWant));
    if (vague) return `"${String(vague['id'])}": \`before\` does not say what this room was told to have, and how many.`;
    const areWays = (ways: unknown) => ways === undefined || !!recordsIn(ways)?.every(({ to, by }) => typeof to === 'string' && typeof by === 'string');
    const loose = rooms.find(({ joins, inside, exits }) => !areWays(joins) || !areWays(exits) || inside !== undefined && typeof inside !== 'string');
    if (loose) return `"${String(loose['id'])}": \`before\` does not say where this room was told to lead, and by what.`;
  }
  return null;
}

function isWant({ what, count, seats, at }: Record<string, unknown>): boolean {
  return typeof what === 'string' && isMany(count) && (seats === undefined || isRecord(seats) && typeof seats['what'] === 'string' && isMany(seats['count'])) && (at === undefined || typeof at === 'string');
}

/** Whether a room can be told to have that many of something. */
export function isMany(count: unknown): boolean {
  return isWhole(count) && count >= 0 && count <= MOST;
}

/** The plan that a file or a store has, or null where it is none that can be drawn and built on, such as one that somebody changed by hand. A thing that this version does not know stays in it and is not drawn. */
export function readHousePlan(value: unknown): HousePlan | null {
  if (!isRecord(value) || problemIn(value) !== null) return null;
  const { style, seed, floors } = value as Record<keyof HousePlan, unknown>;
  if (!isStyleId(style) || typeof seed !== 'string' && !(typeof seed === 'number' && Number.isFinite(seed))) return null;
  const levels = (floors as readonly Record<string, unknown>[]).map(({ floor }) => floor);
  if (!levels.every(isWhole) || levels.some((floor, i) => i > 0 && floor <= levels[i - 1])) return null;
  const ids: unknown[] = [];
  for (const { rooms, doors } of floors as readonly Readonly<Record<'rooms' | 'doors', readonly Record<string, unknown>[]>>[]) {
    for (const { id, kind, x, y, width, height, things } of rooms) {
      if (!isRoomKind(kind) || id !== null && (typeof id !== 'string' || ids.includes(id))) return null;
      if (![x, y].every(isNear) || ![width, height].every(isLong) || (things as readonly RoomThing[]).some(({ look }) => look < 0)) return null;
      ids.push(...(id === null ? [] : [id]));
    }
    if (rooms.length === 0 || !doors.every(door => isDoor(door, rooms.length))) return null;
    const all = around((rooms as unknown as readonly PlannedRoom[]).map(({ x, y, width: w, height: h }) => ({ x, y, w, h })));
    if (all.w * all.h > LARGEST) return null;
  }
  return value as unknown as HousePlan;
}

function isDoor({ between, ...door }: Record<string, unknown>, rooms: number): boolean {
  const isPlace = (i: unknown) => isWhole(i) && i >= 0 && i < rooms;
  return Array.isArray(between) && between.length === 2 && isPlace(between[0]) && (between[1] === null || isPlace(between[1]))
    && typeof door['isAcross'] === 'boolean' && typeof door['isOpen'] === 'boolean' && [door['x'], door['y']].every(isNear) && isLong(door['length']) && ['look', 'exit'].every(key => door[key] === undefined || typeof door[key] === 'string');
}
