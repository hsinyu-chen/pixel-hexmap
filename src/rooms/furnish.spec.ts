import { describe, expect, it } from 'vitest';
import { ROOM_KINDS, type RoomKind } from '../room-kinds.js';
import type { StyleId } from '../styles.js';
import { overlap, type Box } from './blocks.js';
import { NAME_ROOM } from './furnish.js';
import { FURNISHINGS, TURNED, type Family, type Pick } from './furnishings.js';
import { housePlan } from './house.js';
import { moveRoom } from './move-room.js';
import { FACE, type HousePlan, type PlannedDoor, type PlannedRoom } from './house-plan.js';
import { LOOKS, PIECES, isPieceName, type PieceName } from './pieces.js';
import { ROOM_FAMILIES } from './room-families.js';
import { SPACES } from './spaces.js';
import { SEATS, THINGS } from './told-things.js';

const STYLES: Readonly<Record<Family, StyleId>> = { old: 'medieval', low: 'eastern', steam: 'steampunk', modern: 'modern', space: 'space' };
const FAMILIES = Object.entries(STYLES) as readonly (readonly [Family, StyleId])[];
const SEEDS = [1, 2, 3];
/** What stands partly under a table. */
const LOW_SEATS: readonly PieceName[] = ['stool', 'chair', 'chairBack', 'swivel', 'cushion', 'bench'];

const named = (piece: Pick, family: Family): PieceName | null => (typeof piece === 'string' ? piece : piece[family] === undefined ? piece.old : piece[family]);

interface Furnished {
  readonly room: PlannedRoom;
  readonly doors: readonly PlannedDoor[];
}

/** All names of a piece, which has several if one drives it. */
const turnsOf = (name: PieceName): readonly PieceName[] => Object.values(TURNED[name] ?? { south: name });

/** A room of a kind with a corridor beside it, for each seed. */
const rooms = (kind: RoomKind, style: StyleId): readonly Furnished[] => SEEDS.map(seed => {
  const [{ rooms, doors }] = housePlan({ rooms: [{ id: 'way', kind: 'corridor' }, { id: 'it', kind }], style, seed }).floors;
  const i = rooms.findIndex(({ id }) => id === 'it');
  return { room: rooms[i], doors: doors.filter(({ between }) => between.includes(i)) };
});

const feet = ({ things }: PlannedRoom) => things.map(({ name, x, y }) => ({ name, x, y: y - PIECES[name][1], w: PIECES[name][0], h: PIECES[name][1] }));
const standing = (room: PlannedRoom) => feet(room).filter(({ name }) => PIECES[name][2] > 0);

/** The floor right before a door, from the corner of the room. */
function before({ isAcross, x, y, length }: PlannedDoor, { x: left, y: top, width, height, kind }: PlannedRoom): Box {
  const deep = 7;
  if (!isAcross) return { x: x < left ? 0 : width - deep, y: y - top, w: deep, h: length };
  return { x: x - left, y: y >= top ? height - deep : SPACES[kind].isOutside ? 0 : FACE, w: length, h: deep };
}

describe.each(FAMILIES)('the things of a room in the %s style', (family, style) => {
  it('stand inside of it, and not in each other', () => {
    for (const kind of ROOM_KINDS) {
      for (const { room } of rooms(kind, style)) {
        for (const { name, x, y, w, h } of feet(room)) expect(x >= 0 && y >= 0 && x + w <= room.width && y + h <= room.height, `${name} in a ${kind}`).toBe(true);
        const all = standing(room).filter(({ name }) => !LOW_SEATS.includes(name));
        for (const [i, one] of all.entries()) for (const other of all.slice(0, i)) expect(overlap(one, other), `${one.name} and ${other.name} in a ${kind}`).toBe(false);
      }
    }
  });

  it('leave the doors free', () => {
    for (const kind of ROOM_KINDS) {
      for (const { room, doors } of rooms(kind, style)) {
        for (const door of doors) for (const one of standing(room)) expect(overlap(before(door, room), one), `${one.name} before a door of a ${kind}`).toBe(false);
      }
    }
  });

  it('tell what it is for: the first of its kind is always there', () => {
    for (const kind of ROOM_KINDS) {
      const first = FURNISHINGS[kind].map(({ piece }) => named(piece, family)).find(name => name !== null);
      if (!first) continue;
      for (const { room } of rooms(kind, style)) expect(room.things.some(({ name }) => turnsOf(first).includes(name)), `${first} in a ${kind}`).toBe(true);
    }
  });
});

it('leaves the middle of the foot of a room free for its name, but for what belongs to a table', () => {
  for (const kind of ['bedroom', 'kitchen', 'storage', 'study', 'armoury', 'vault'] as const) {
    for (const { room } of rooms(kind, 'medieval')) {
      const w = Math.min(NAME_ROOM.width, room.width - 24);
      const name = { x: (room.width - w) / 2, y: room.height - NAME_ROOM.height, w, h: NAME_ROOM.height };
      expect(standing(room).filter(one => overlap(one, name)), kind).toEqual([]);
    }
  }
});

it('has no piece that no room has', () => {
  const all = Object.values(FURNISHINGS).flat().flatMap(({ piece, with: companions = [] }) => [piece, ...companions.map(([other]) => other)]);
  const told = Object.values(THINGS).flatMap(({ pieces, outside, inMiddle }) => [...pieces, ...(outside ? [outside] : []), ...(inMiddle ? [inMiddle] : [])]);
  const seats = Object.values(SEATS).flatMap(({ north, south, ends = [] }) => [north, south, ...ends]);
  expect(new Set([...all, ...told, ...seats].flatMap(piece => (Object.keys(STYLES) as Family[]).map(family => named(piece, family))).filter(name => name !== null).flatMap(turnsOf).concat('stairsUp', 'stairsDown', 'hatch', 'tunnel'))).toEqual(new Set(Object.keys(PIECES)));
  expect(['bed', 'toString'].map(isPieceName)).toEqual([true, false]);
  expect(new Set(Object.values(ROOM_FAMILIES))).toEqual(new Set(Object.keys(STYLES)));
});

describe('what one drives', () => {
  /** On which side of the garage its gate is, and how far beside the middle of that the thing stands. */
  const inGarage = ({ floors: [{ rooms, doors }] }: HousePlan) => {
    const i = rooms.findIndex(({ kind }) => kind === 'garage');
    const room = rooms[i];
    const gate = doors.find(({ between: [a, b] }) => a === i && b === null)!;
    const side = gate.isAcross ? gate.y < room.y ? 'north' as const : 'south' as const : gate.x < room.x ? 'west' as const : 'east' as const;
    const thing = room.things.find(({ name }) => Object.values(TURNED).some(turned => Object.values(turned).includes(name)))!;
    const [wide, deep] = PIECES[thing.name];
    const off = gate.isAcross ? room.x + thing.x + wide / 2 - gate.x - gate.length / 2 : room.y + thing.y - deep / 2 - gate.y - gate.length / 2;
    return { side, name: thing.name, off: Math.abs(off) };
  };

  it.each([['medieval', 'cartAlong'], ['modern', 'car'], ['space', 'rover']] as const)('faces the gate of its garage, also after that has been moved: %s', (style, first) => {
    const sides = new Set<string>();
    for (let seed = 0; seed < 12; seed++) {
      const plan = housePlan({ rooms: (['living', 'garage', 'kitchen', 'bedroom'] as const).map(kind => ({ id: kind, kind })), style, seed });
      for (const one of [plan, moveRoom(plan, 'garage', { x: 400, y: 0 }), moveRoom(plan, 'garage', { x: -400, y: -60 }), moveRoom(plan, 'garage', { x: 0, y: -400 })]) {
        const { side, name, off } = inGarage(one);
        expect(name).toBe(TURNED[first]![side]);
        expect(off).toBeLessThanOrEqual(6);
        sides.add(side);
      }
    }
    expect(sides.size).toBeGreaterThan(2);
  });
});

it('gives things looks of which each number is one, and the same to those that belong together', () => {
  const plans = Array.from({ length: 30 }, (_, seed) => housePlan({ rooms: [{ id: 'living', kind: 'living' }], style: 'modern', seed }));
  const things = plans.map(({ floors: [{ rooms: [room] }] }) => room.things);
  for (const { look } of things.flat()) expect(Number.isInteger(look) && look >= 0 && look < LOOKS).toBe(true);
  const sofas = things.flatMap(all => all.filter(({ name }) => name === 'sofa'));
  expect(new Set(sofas.map(({ look }) => look)).size).toBeGreaterThan(10);
  for (const all of things) expect(new Set(all.filter(({ name }) => ['lowTable', 'rug', 'sofa'].includes(name)).map(({ look }) => look)).size).toBeLessThanOrEqual(1);
});
