import { describe, expect, it } from 'vitest';
import type { ToldHouse, ToldRoom } from './house-answer.js';
import { roomsFromTold } from './house-told.js';

const ROOM: ToldRoom = { name: 'hall', isCopied: true, level: 'floor', floor: 1, kind: 'hall', about: '', partOf: null, through: null, beside: null, side: null, size: null, joins: [], exits: [], things: [] };
const told = (...rooms: readonly Partial<ToldRoom>[]): ToldHouse => ({ rooms: rooms.map(room => ({ ...ROOM, ...room })), size: null, problems: [] });
const floorsOf = (...rooms: readonly Partial<ToldRoom>[]) => roomsFromTold(told(...rooms)).map(({ floor }) => floor);

describe('roomsFromTold', () => {
  it('has all that was told of a room, by the ids of the others', () => {
    const house = told(
      { name: 'taproom', size: 80, joins: [{ to: 3, by: 'stairs' }], things: [{ name: 'round tables', what: 'table', count: 4, seats: { what: 'chair', count: 3 }, at: 'middle' }, { name: 'rug', what: 'rug', count: 1, seats: null, at: null }] },
      { name: 'snug', kind: 'bar', partOf: 0, beside: 0, side: 'east', joins: [{ to: 2, by: 'arch' }] },
      { name: 'office', kind: 'office', through: 0 },
      { name: 'cellar', kind: 'storage', floor: -1, exits: [{ to: 'the mill', by: 'tunnel' }] },
    );
    expect(roomsFromTold(house)).toEqual([
      { id: 'taproom', kind: 'hall', floor: 0, size: 80, joins: [{ to: 'cellar', by: 'stairs' }], things: [{ what: 'table', count: 4, seats: { what: 'chair', count: 3 }, at: 'middle' }, { what: 'rug', count: 1 }] },
      { id: 'snug', kind: 'bar', floor: 0, beside: 'taproom', side: 'east', joins: [{ to: 'taproom', by: 'open' }, { to: 'office', by: 'arch' }] },
      { id: 'office', kind: 'office', floor: 0, inside: 'taproom' },
      { id: 'cellar', kind: 'storage', floor: -1, exits: [{ to: 'the mill', by: 'tunnel' }] },
    ]);
    expect(roomsFromTold(house, ['a', 'b', 'c', 'd']).map(({ id, beside, inside, joins }) => [id, beside, inside, joins?.map(({ to }) => to)])).toEqual([['a', undefined, undefined, ['d']], ['b', 'a', undefined, ['a', 'c']], ['c', undefined, 'a', undefined], ['d', undefined, undefined, undefined]]);
  });

  it('says nothing of what is not told: a room without things is not an empty one', () => {
    expect(roomsFromTold(told({}))).toEqual([{ id: 'hall', kind: 'hall', floor: 0 }]);
  });

  it('gives each room an id of its own', () => {
    expect(roomsFromTold(told({ name: 'cell' }, { name: 'cell' }, { name: 'cell 2' }, { name: 'cell' })).map(({ id }) => id)).toEqual(['cell', 'cell 2', 'cell 2 2', 'cell 3']);
  });

  it('counts floors from the ground, with an attic above them and the roof above that', () => {
    expect(floorsOf({ floor: 1 }, { floor: 2 }, { floor: -1 }, { floor: 12 })).toEqual([0, 1, -1, 11]);
    expect(floorsOf({ floor: 3 }, { level: 'roof' }, { level: 'attic' }, { level: 'yard' })).toEqual([2, 4, 3, 0]);
    expect(floorsOf({ floor: 2 }, { level: 'roof' })).toEqual([1, 2]);
    expect(floorsOf({ floor: 1 }, { level: 'attic', floor: 4 }, { level: 'attic', floor: 2 }, { level: 'roof', floor: 1 })).toEqual([0, 3, 3, 4]);
    expect(floorsOf({ floor: -1 }, { level: 'roof' })).toEqual([-1, 1]);
    expect(floorsOf({ level: 'yard', floor: 2 })).toEqual([0]);
  });

  it('has no rooms that one gets into from each other', () => {
    expect(roomsFromTold(told({ name: 'a', through: 1 }, { name: 'b', through: 0 }, { name: 'c', through: 1 })).map(({ inside }) => inside)).toEqual([undefined, undefined, undefined]);
    expect(roomsFromTold(told({ name: 'a' }, { name: 'b', through: 0 }, { name: 'c', through: 1 })).map(({ inside }) => inside)).toEqual([undefined, 'a', 'b']);
  });
});
