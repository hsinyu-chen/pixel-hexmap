import { isKeyOf, isOneOf, listOf, textOf } from './answer-values.js';
import { AREAS, FARTHEST_FLOOR, MOST_IN_HOUSE, ROOM_LEVELS, type RoomLevel } from './house-prompts.js';
import { isRoomKind, type RoomKind } from './room-kinds.js';
import { SEAT_NAMES, THING_SPOTS, type SeatName, type ThingName, type ThingSpot } from './room-things.js';
import { isExitName, isJoinName, isRoomSide, type JoinName, type RoomExit, type RoomSide } from './room-ways.js';
import { THING_SUBJECTS } from './thing-subjects.js';
import { isRecord } from './tile-values.js';

/** Something that a text has in a room. */
export interface ToldRoomThing {
  /** What the text calls it. */
  readonly name: string;
  readonly what: ThingName;
  readonly count: number;
  /** What people sit on at it, and how many of those stand at each one; null where the text does not say. */
  readonly seats: { readonly what: SeatName; readonly count: number } | null;
  readonly at: ThingSpot | null;
}

/** A room that a text tells of. Where it names another room, that is the place of this among the `rooms`. */
export interface ToldRoom {
  readonly name: string;
  /** Whether the text has the name, whatever its spaces and its capitals are. */
  readonly isCopied: boolean;
  readonly level: RoomLevel;
  /** 1 at the height of the street, 2 above it and -1 under it; there is no 0. */
  readonly floor: number;
  readonly kind: RoomKind;
  /** What the text says of it besides, in a sentence of the model. */
  readonly about: string;
  /** The room that it is a part of, with no wall between. */
  readonly partOf: number | null;
  /** The room that one goes through to get into it. */
  readonly through: number | null;
  readonly beside: number | null;
  /** The side of the room that it is `beside`, or else of the house. */
  readonly side: RoomSide | null;
  /** In square metres; null where the text does not say. */
  readonly size: number | null;
  readonly joins: readonly { readonly to: number; readonly by: JoinName }[];
  /** The ways to other places, by what the text calls these. */
  readonly exits: readonly RoomExit[];
  readonly things: readonly ToldRoomThing[];
}

/** What a text tells of a house. */
export interface ToldHouse {
  readonly rooms: readonly ToldRoom[];
  /** In square metres; null where the text does not say. */
  readonly size: number | null;
  /** What in the answer could not be read, in English, with words of the text in it. */
  readonly problems: readonly string[];
}

/** How many of one thing there can be in a room, and of one seat at a table. */
const [MOST_THINGS, MOST_SEATS] = [99, 20];

const isSeat = isOneOf(SEAT_NAMES);
const isSpot = isOneOf(THING_SPOTS);
const countOf = (value: unknown, most: number): number | null => (Number.isInteger(value) && (value as number) > 0 ? Math.min(value as number, most) : null);
const isFloor = (value: unknown): value is number => Number.isInteger(value) && value !== 0 && Math.abs(value as number) <= FARTHEST_FLOOR;
/** Words as they are compared: a model copies them with other spaces, and puts an article before the name of a room. */
const bare = (words: unknown) => textOf(words).replace(/^(the|an?)\s+/i, '').replace(/\s+/g, '').toLowerCase();
/** Some models write a word of the question where the text has no name. */
const nameOf = (value: unknown) => (/^(none|unsaid)$/i.test(textOf(value)) ? '' : textOf(value));

/** What the `answer` of a model to `housePrompt` says of the house that `text` tells of: null where it has no rooms at all. What is wrong with a room or a thing is left out and named in `problems`. */
export function houseFromAnswer(answer: unknown, text: string): ToldHouse | null {
  if (!isRecord(answer)) return null;
  const all = listOf(answer['rooms'], Infinity).filter(({ name }) => textOf(name) !== '');
  const listed = all.slice(0, MOST_IN_HOUSE.rooms);
  if (listed.length === 0) return null;
  // What the text has several of by one name is as many rooms, as far as there is place for them beside the others.
  let spare = MOST_IN_HOUSE.rooms - listed.length;
  const rooms = listed.flatMap(room => {
    const more = Math.min((countOf(room['count'], MOST_IN_HOUSE.rooms) ?? 1) - 1, spare);
    spare -= more;
    return Array.from({ length: 1 + more }, () => room);
  });
  const reader = new HouseReader(rooms, bare(text));
  return { rooms: rooms.map((_, i) => reader.roomAt(i)), size: areaOf(answer), problems: [...reader.problems, ...(all.length > listed.length ? [`\`rooms\` are ${all.length}; ${listed.length} are read.`] : [])] };
}

class HouseReader {
  /** What one room is told of as often as there are rooms of its name is told once. */
  readonly problems = new Set<string>();
  private readonly names: readonly string[];

  /** @param text What the house is told of in, as {@link bare} has it. */
  constructor(private readonly rooms: readonly Record<string, unknown>[], private readonly text: string) {
    this.names = rooms.map(({ name }) => bare(name));
  }

  roomAt(i: number): ToldRoom {
    const room = this.rooms[i];
    const { level, floor, kind, side, count } = room;
    const beside = this.otherIn(i, 'beside');
    if (Number.isInteger(count) && (count as number) > this.rooms.filter(other => other === room).length) this.misread(i, 'count', count);
    if (!isFloor(floor)) this.misread(i, 'floor', floor);
    if (!isRoomKind(kind)) this.misread(i, 'kind', kind);
    return {
      name: textOf(room['name']),
      isCopied: this.text.includes(this.names[i]),
      level: isKeyOf(ROOM_LEVELS, level) ? level : 'floor',
      floor: isFloor(floor) ? floor : 1,
      kind: isRoomKind(kind) ? kind : 'room',
      about: textOf(room['about']),
      partOf: this.otherIn(i, 'part_of'), through: this.otherIn(i, 'through'), beside,
      // A side of a room that is not known is none of the house.
      side: isRoomSide(side) && (beside !== null || nameOf(room['beside']) === '') ? side : null,
      size: areaOf(room),
      ...this.waysOf(i),
      things: listOf(room['things'], MOST_IN_HOUSE.things).flatMap(thing => this.thingOf(i, thing)),
    };
  }

  /** The ways to other rooms and out of the house, one to each, by where they lead: what the text names and the house has no room of is outside. */
  private waysOf(i: number): Pick<ToldRoom, 'joins' | 'exits'> {
    const told = (field: 'joins' | 'exits') => listOf(this.rooms[i][field], MOST_IN_HOUSE[field]).filter(({ to }) => nameOf(to) !== '').map(({ to, by }) => ({ field, to, by, other: this.placeOf(to, i) }));
    const [asJoins, asExits] = [told('joins'), told('exits')];
    const joins = new Map<number, JoinName>();
    for (const { field, to, by, other } of [...asJoins, ...asExits]) {
      const join = field === 'exits' ? by === 'stairs' ? by : 'door' : by;
      if (other !== null && isJoinName(join)) joins.set(other, joins.get(other) ?? join);
      else if (other !== null || !this.isOutside(i, field, to)) this.misread(i, field, other === null ? to : by);
    }
    const exits = [...asExits, ...asJoins].filter(({ field, to, other }) => other === null && this.isOutside(i, field, to));
    return {
      joins: [...joins].map(([to, by]) => ({ to, by })),
      exits: exits.filter(({ to }, k) => exits.findIndex(other => bare(other.to) === bare(to)) === k).map(({ to, by }) => ({ to: textOf(to), by: isExitName(by) ? by : 'door' })),
    };
  }

  /** Whether what is no other room is a place outside of the house, and not this room itself or a name that the model made up. */
  private isOutside(i: number, field: 'joins' | 'exits', to: unknown): boolean {
    return bare(to) !== this.names[i] && (field === 'exits' || this.text.includes(bare(to)));
  }

  private thingOf(i: number, { name, what, count, seat, seats, at }: Record<string, unknown>): readonly ToldRoomThing[] {
    if (!isKeyOf(THING_SUBJECTS, what)) {
      this.misread(i, 'things', what);
      return [];
    }
    const many = countOf(seats, MOST_SEATS);
    return [{ name: textOf(name), what, count: countOf(count, MOST_THINGS) ?? 1, seats: many !== null && isSeat(seat) ? { what: seat, count: many } : null, at: isSpot(at) ? at : null }];
  }

  private otherIn(i: number, field: string): number | null {
    const name = this.rooms[i][field];
    if (nameOf(name) === '') return null;
    const other = this.placeOf(name, i);
    if (other === null) this.misread(i, field, name);
    return other;
  }

  /** Which of the other rooms has a name, one on the same floor before others. */
  private placeOf(name: unknown, from: number): number | null {
    const found = this.names.flatMap((other, i) => (i !== from && other === bare(name) ? [i] : []));
    return found.find(i => this.rooms[i]['floor'] === this.rooms[from]['floor']) ?? found[0] ?? null;
  }

  private misread(i: number, field: string, value: unknown): void {
    this.problems.add(`"${textOf(this.rooms[i]['name'])}": \`${field}\` is ${JSON.stringify(value)}.`);
  }
}

function areaOf({ size, size_unit: unit }: Record<string, unknown>): number | null {
  const area = typeof size === 'number' && isKeyOf(AREAS, unit) ? Math.round(size * AREAS[unit] * 10) / 10 : 0;
  return Number.isFinite(area) && area > 0 ? area : null;
}
