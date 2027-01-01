import { JSON_ONLY, allOf, amount, oneOf, text, whole, wholeFrom } from './answer-schema.js';
import { ROOM_KINDS } from './room-kinds.js';
import { ROOM_SUBJECTS } from './room-subjects.js';
import { SEAT_NAMES, THING_SPOTS } from './room-things.js';
import { ROOM_SIDES, type ExitName, type JoinName } from './room-ways.js';
import { THING_SUBJECTS } from './thing-subjects.js';

/** Where of a house a room is besides its numbered floors, in the words of a model. */
export const ROOM_LEVELS = {
  floor: 'on one of its floors',
  attic: 'right under the roof, where the text calls it so',
  roof: 'on top of the roof',
  yard: 'on the ground outside of its walls: a yard, a garden, a shed',
} as const;

export type RoomLevel = keyof typeof ROOM_LEVELS;

/** What is between two rooms, in the words of a model. */
export const ROOM_JOINS: Readonly<Record<JoinName, string>> = {
  door: 'a door of any sort',
  heavy_door: 'a door of iron, one with several locks, one that keeps out air or water',
  arch: 'an opening as wide as a door or more, with no door in it',
  open: 'no wall between them, or one that opens from side to side',
  stairs: 'stairs, a ladder or a lift from the one to the other',
};

/** What leads out of a house to another place, in the words of a model. */
export const HOUSE_EXITS: Readonly<Record<ExitName, string>> = { door: 'a door or a gate', tunnel: 'a tunnel or a passage, also a hidden one', stairs: 'stairs, a ladder or a shaft', dock: 'where a craft is made fast' };

/** How many square metres each of the units is that a text has the size of a room in. */
export const AREAS = { square_metres: 1, square_feet: 0.0929, ping: 3.306, tatami: 1.62 } as const;

/** The most of each that are asked for and read. */
export const MOST_IN_HOUSE = { rooms: 40, things: 14, joins: 4, exits: 4 } as const;
/** How far up and down a floor is read. */
export const FARTHEST_FLOOR = 999;

const listed = (subjects: Readonly<Record<string, string>>) => Object.entries(subjects).map(([key, subject]) => `  ${key}: ${subject}`).join('\n');
const upTo = (maxItems: number, items: object) => ({ type: 'array', items, minItems: 0, maxItems });
const SIDES = [...ROOM_SIDES, 'unsaid'];
const SEATS = [...SEAT_NAMES, 'none'];
const SPOTS = [...THING_SPOTS, 'unsaid'];

/**
 * What to ask a model for the rooms of a house that a text tells of: the system message, and the JSON Schema of its answer. The user message is the text alone.
 * @param name What the house is called.
 */
export function housePrompt(name: string): { readonly system: string; readonly schema: object } {
  const size = { size: amount(999_999_999), size_unit: oneOf([...Object.keys(AREAS), 'unsaid']) };
  return {
    system: `You read how ${name} is laid out and write down its rooms and what is in them, for a program that draws a plan of each floor.
The program makes up what the text does not say: how large a room is, where it lies, its doors and its furniture. So leave out what the text does not say, and make up nothing.
rooms: each room that the text has in ${name}, in the order of the text. One line can have several rooms in it, and a room can be told of in the middle of a sentence. Each has:
- name: what the text calls it, copied letter by letter and never translated. A room that the text has without a name of its own goes by the word for what it is.
- count: how many rooms of this name the text has there; 1 for nearly all.
- level: one of
${listed(ROOM_LEVELS)}
- floor: the number of its floor. The floor at the height of the street is 1, the one above that is 2, and the one under it is -1, whatever the text calls them. Without a word about floors, and for what is on the roof or in a yard, it is 1.
- kind: what sort of room it is, one of
${listed(ROOM_SUBJECTS)}
- part_of: the name of the room that it is only a part of, with no wall between; empty for a room of its own.
- through: the name of the room that one has to go through to get into it, where the text says so; empty where it does not.
- beside: the name of the room that the text has it next to; empty where it names none.
- side: on which side of that room it lies, or of ${name} where that is empty, by the words of the text, one of ${SIDES.join(', ')}.
- about: what the text says of it besides, in one short sentence in the language of the text; empty where it says nothing.
- size, size_unit: how large the text says that it is, the number as it is written and one of ${Object.keys(AREAS).join(', ')}; 0 and unsaid where it does not say.
- joins: only what the text itself says of what is between it and another room; empty for nearly all. Each has:
  - to: the name of the other room.
  - by: one of
${listed(ROOM_JOINS).replace(/^/gm, '  ')}
- exits: its ways to a place that is not a part of ${name}, which the text names; the front door is none. Each has:
  - to: what the text calls that place, copied letter by letter.
  - by: one of
${listed(HOUSE_EXITS).replace(/^/gm, '  ')}
- things: the furniture and the other large things that the text has in it. What lies in them or on them, and what is only kept there as stock, is left out. Two tables of two sizes are two things. Each has:
  - name: what the text calls it, copied letter by letter.
  - what: one of
${listed(THING_SUBJECTS).replace(/^/gm, '  ')}
  - count: how many there are; 1 where the text does not say.
  - seat: for a table, what people sit on at it, one of ${SEATS.join(', ')}. These seats are not things of their own.
  - seats: how many of those stand at each one of these tables; 0 where the text does not say, and for what is no table.
  - at: where in the room, one of ${SPOTS.join(', ')}.
What is no room is not among the rooms: a machine, a shelf, a hidden door, what is kept somewhere, and every place that is not a part of ${name}, also one in the same building that belongs to others.
size, size_unit: how large the text says that all of ${name} is, in the same way.
${JSON_ONLY}`,
    schema: allOf({
      rooms: upTo(MOST_IN_HOUSE.rooms, allOf({
        name: text(60), count: wholeFrom(1), level: oneOf(Object.keys(ROOM_LEVELS)), floor: whole(-FARTHEST_FLOOR, FARTHEST_FLOOR), kind: oneOf(ROOM_KINDS),
        part_of: text(60), through: text(60), beside: text(60), side: oneOf(SIDES), about: text(160), ...size,
        joins: upTo(MOST_IN_HOUSE.joins, allOf({ to: text(60), by: oneOf(Object.keys(ROOM_JOINS)) })),
        exits: upTo(MOST_IN_HOUSE.exits, allOf({ to: text(60), by: oneOf(Object.keys(HOUSE_EXITS)) })),
        things: upTo(MOST_IN_HOUSE.things, allOf({ name: text(60), what: oneOf(Object.keys(THING_SUBJECTS)), count: wholeFrom(1), seat: oneOf(SEATS), seats: wholeFrom(0), at: oneOf(SPOTS) })),
      })),
      ...size,
    }),
  };
}
