import { describe, expect, it } from 'vitest';
import { houseFromAnswer } from './house-answer.js';
import { housePrompt } from './house-prompts.js';

const TEXT = 'The Lantern, 240 square metres. Ground floor: the taproom with four round tables, four chairs at each, and a counter by the wall; the Snug in its corner. Through the office one gets to the vault. Two guest rooms upstairs. Below, a cellar with a hidden passage to the mill.';
const ROOM = { name: '', count: 1, level: 'floor', floor: 1, kind: 'room', part_of: '', through: '', beside: '', side: 'unsaid', about: '', size: 0, size_unit: 'unsaid', joins: [] as object[], exits: [] as object[], things: [] as object[] };
const THING = { name: 'round tables', what: 'table', count: 4, seat: 'chair', seats: 4, at: 'unsaid' };
const ROOMS = [
  { ...ROOM, name: ' taproom ', kind: 'hall', about: 'Loud at night.', size: 100, size_unit: 'ping', joins: [{ to: 'the cellar', by: 'stairs' }, { to: 'Cellar', by: 'stairs' }], things: [THING, { ...THING, name: 'counter', what: 'counter', count: 1, seat: 'none', seats: 0, at: 'wall' }] },
  { ...ROOM, name: 'Snug', kind: 'bar', part_of: 'taproom' },
  { ...ROOM, name: 'office', kind: 'office', beside: 'taproom', side: 'east' },
  { ...ROOM, name: 'vault', kind: 'vault', through: 'office' },
  { ...ROOM, name: 'guest room', kind: 'bedroom', floor: 2, count: 2, things: [{ ...THING, name: 'bed', what: 'bed', count: 1, seat: 'none', seats: 0 }] },
  { ...ROOM, name: 'cellar', kind: 'storage', floor: -1, exits: [{ to: 'the mill', by: 'tunnel' }] },
];
const ANSWER = { rooms: ROOMS, size: 240, size_unit: 'square_metres' };
const read = (rooms: readonly object[] = ROOMS) => houseFromAnswer({ ...ANSWER, rooms }, TEXT)!;
const roomWith = (change: object) => read([{ ...ROOMS[0], joins: [], things: [], ...change }, ...ROOMS.slice(1)]);

describe('housePrompt', () => {
  const { system, schema } = housePrompt('The Lantern');

  it('asks for what the reader reads, and names the house', () => {
    const { properties } = schema as { properties: { rooms: { items: { properties: Record<'joins' | 'exits' | 'things', { items: { properties: object } }> } } } };
    expect(Object.keys(properties).sort()).toEqual(Object.keys(ANSWER).sort());
    const room = properties.rooms.items.properties;
    expect(Object.keys(room).sort()).toEqual(Object.keys(ROOM).sort());
    expect(Object.keys(room.things.items.properties).sort()).toEqual(Object.keys(THING).sort());
    for (const ways of [room.joins, room.exits]) expect(Object.keys(ways.items.properties)).toEqual(['to', 'by']);
    expect(system).toContain('You read how The Lantern is laid out');
    expect(system).not.toMatch(/undefined|\[object/);
  });

  it('names every value that there is to choose from, and every field: a model may not see the schema', () => {
    const [values, keys]: [unknown[], string[]] = [[], []];
    const look = (part: unknown): void => {
      if (typeof part !== 'object' || part === null) return;
      for (const [key, value] of Object.entries(part)) {
        if (key === 'enum') values.push(...value as unknown[]);
        if (key === 'properties') keys.push(...Object.keys(value as object));
        look(value);
      }
    };
    look(schema);
    expect(values.filter(value => !system.includes(value as string))).toEqual([]);
    expect(keys.filter(key => !system.includes(`${key}: `) && !system.includes(`${key}, `))).toEqual([]);
  });
});

describe('houseFromAnswer', () => {
  it('reads the rooms, where they are and what is in them', () => {
    const { rooms, size, problems } = read();
    expect(size).toBe(240);
    expect(rooms.map(({ name, kind, floor }) => [name, kind, floor])).toEqual([['taproom', 'hall', 1], ['Snug', 'bar', 1], ['office', 'office', 1], ['vault', 'vault', 1], ['guest room', 'bedroom', 2], ['guest room', 'bedroom', 2], ['cellar', 'storage', -1]]);
    expect(rooms[0]).toEqual({
      name: 'taproom', isCopied: true, level: 'floor', floor: 1, kind: 'hall', about: 'Loud at night.', partOf: null, through: null, beside: null, side: null, size: 330.6, joins: [{ to: 6, by: 'stairs' }], exits: [],
      things: [{ name: 'round tables', what: 'table', count: 4, seats: { what: 'chair', count: 4 }, at: null }, { name: 'counter', what: 'counter', count: 1, seats: null, at: 'wall' }],
    });
    expect(rooms[1].partOf).toBe(0);
    expect(rooms[2]).toMatchObject({ beside: 0, side: 'east', size: null });
    expect(rooms[3].through).toBe(2);
    expect(rooms[6].exits).toEqual([{ to: 'the mill', by: 'tunnel' }]);
    expect(problems).toEqual([]);
  });

  it('takes what a room is joined to for a way out where the text names it and the house has no such room', () => {
    const { rooms, problems } = roomWith({ joins: [{ to: 'the  Mill', by: 'heavy_door' }, { to: 'office', by: 'arch' }, { to: 'attic', by: 'door' }, { to: 'none', by: 'door' }], exits: [{ to: 'the mill', by: 'dock' }, { to: '', by: 'door' }] });
    expect(rooms[0]).toMatchObject({ joins: [{ to: 2, by: 'arch' }], exits: [{ to: 'the mill', by: 'dock' }] });
    expect(problems).toEqual(['"taproom": `joins` is "attic".']);
    expect(roomWith({ joins: [{ to: 'the mill', by: 'heavy_door' }] }).rooms[0].exits).toEqual([{ to: 'the mill', by: 'door' }]);
    expect(roomWith({ joins: [{ to: 'the mill', by: 'stairs' }] }).rooms[0].exits).toEqual([{ to: 'the mill', by: 'stairs' }]);
  });

  it('takes what a room leads out to for a room of the house where it is one', () => {
    expect(roomWith({ exits: [{ to: 'the cellar', by: 'stairs' }, { to: 'Office', by: 'dock' }, { to: 'vault', by: 'door' }], joins: [{ to: 'vault', by: 'heavy_door' }] }).rooms[0]).toMatchObject({ joins: [{ to: 3, by: 'heavy_door' }, { to: 6, by: 'stairs' }, { to: 2, by: 'door' }], exits: [] });
    const { rooms, problems } = roomWith({ joins: [{ to: 'taproom', by: 'door' }], exits: [{ to: 'the taproom', by: 'door' }] });
    expect(rooms[0]).toMatchObject({ joins: [], exits: [] });
    expect(problems).toEqual(['"taproom": `joins` is "taproom".', '"taproom": `exits` is "the taproom".']);
  });

  it('has no side of the house for one of a room that it does not know', () => {
    expect(roomWith({ beside: 'harbour', side: 'left' }).rooms[0]).toMatchObject({ beside: null, side: null });
    expect(roomWith({ beside: 'unsaid', side: 'left' }).rooms[0]).toMatchObject({ beside: null, side: 'left' });
    expect(roomWith({ beside: 'the office', side: 'left' }).rooms[0]).toMatchObject({ beside: 2, side: 'left' });
  });

  it('has a size only where something is left of it', () => {
    expect([[0.5, 'square_feet'], [0.04, 'square_metres'], [1e308, 'square_metres'], [NaN, 'ping'], [0.1, 'square_metres'], [1e9, 'ping']].map(([size, unit]) => roomWith({ size, size_unit: unit }).rooms[0].size)).toEqual([null, null, null, null, 0.1, 3306000000]);
  });

  it('means the room on the same floor where several have the name', () => {
    const bath = { ...ROOM, name: 'bathroom', kind: 'bathroom' };
    const rooms = [bath, { ...bath, floor: 2 }, { ...ROOM, name: 'landing', floor: 2, beside: 'Bathroom' }, { ...ROOM, name: 'hall', floor: 3, beside: 'bathroom' }, { ...bath, floor: 4, beside: 'bathroom' }];
    expect(read(rooms).rooms.map(({ beside }) => beside)).toEqual([null, null, 1, 0, 0]);
  });

  it('tells whether the name is one of the text, whatever its spaces', () => {
    expect(roomWith({ name: 'TAP room' }).rooms[0].isCopied).toBe(true);
    expect(roomWith({ name: 'ballroom' }).rooms[0].isCopied).toBe(false);
  });

  it('brings numbers down to what there is place for, which its schema leaves room for', () => {
    const { rooms } = roomWith({ things: [{ ...THING, count: 120, seats: 300 }] });
    expect(rooms[0].things[0]).toMatchObject({ count: 99, seats: { what: 'chair', count: 20 } });
    expect(read([{ ...ROOMS[4], count: 500 }]).rooms).toHaveLength(40);
    const crowded = read([{ ...ROOM, name: 'cell', count: 50 }, { ...ROOM, name: 'kitchen' }, { ...ROOM, name: 'bath', count: 3 }]);
    expect([crowded.rooms.length, crowded.rooms.filter(({ name }) => name === 'cell').length, crowded.problems]).toEqual([40, 38, ['"cell": `count` is 50.', '"bath": `count` is 3.']]);
    const many = read(Array.from({ length: 60 }, (_, i) => ({ ...ROOM, name: `Room ${i}` })));
    expect([many.rooms.length, many.problems]).toEqual([40, ['`rooms` are 60; 40 are read.']]);
    expect(JSON.stringify(housePrompt('The Lantern').schema)).toContain('"seats":{"type":"integer","minimum":0,"maximum":999999999}');
  });

  it('leaves out what is wrong, and says what that was', () => {
    const { rooms, problems } = roomWith({ kind: 'taproom', floor: 0, level: 'sky', side: 'up', size: -3, beside: 'harbour', things: [{ ...THING, what: 'throne' }, { ...THING, count: 0, seat: 'throne', at: 'roof' }, 'a chair'], joins: [{ to: 'office', by: 'rope' }] });
    expect(rooms[0]).toMatchObject({ kind: 'room', floor: 1, level: 'floor', side: null, size: null, beside: null, joins: [], things: [{ what: 'table', count: 1, seats: null, at: null }] });
    expect(problems).toEqual(['"taproom": `beside` is "harbour".', '"taproom": `floor` is 0.', '"taproom": `kind` is "taproom".', '"taproom": `joins` is "rope".', '"taproom": `things` is "throne".']);
  });

  it.each([null, 'rooms', [], {}, { rooms: 'none' }, { rooms: [] }, { rooms: [{ ...ROOM }, null, 3] }])('is null without a room: %j', answer => {
    expect(houseFromAnswer(answer, TEXT)).toBeNull();
  });

  it('reads an answer of which anything is missing', () => {
    expect(houseFromAnswer({ rooms: [{ name: 'office' }] }, TEXT)).toMatchObject({ size: null, rooms: [{ name: 'office', kind: 'room', floor: 1, joins: [], exits: [], things: [] }] });
  });
});
