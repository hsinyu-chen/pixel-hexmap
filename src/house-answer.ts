import { isKeyOf, isOneOf, listOf, textOf } from './answer-values.js';
import { AREAS, FARTHEST_FLOOR, MOST_IN_HOUSE, ROOM_LEVELS } from './house-prompts.js';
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
  /** Whether the text has the name letter by letter, but for spaces. */
  readonly isCopied: boolean;
  readonly level: keyof typeof ROOM_LEVELS;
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
/** Words as they are compared: a model copies them with other spaces. */
const bare = (words: unknown) => textOf(words).replace(/\s+/g, '').toLowerCase();
/** Some models write a word of the question where the text has no name. */
const nameOf = (value: unknown) => (/^(none|unsaid)$/i.test(textOf(value)) ? '' : textOf(value));

/** What the `answer` of a model to `housePrompt` says of the house that `text` tells of: null where it has no rooms at all. What is wrong with a room or a thing is left out and named in `problems`. */
export function houseFromAnswer(answer: unknown, text: string): ToldHouse | null {
  if (!isRecord(answer)) return null;
  // What the text has several of by one name is as many rooms.
  const rooms = listOf(answer['rooms'], MOST_IN_HOUSE.rooms).filter(({ name }) => textOf(name) !== '')
    .flatMap(room => Array.from({ length: countOf(room['count'], MOST_IN_HOUSE.rooms) ?? 1 }, () => room)).slice(0, MOST_IN_HOUSE.rooms);
  if (rooms.length === 0) return null;
  const reader = new HouseReader(rooms, bare(text));
  return { rooms: rooms.map((_, i) => reader.roomAt(i)), size: areaOf(answer), problems: [...reader.problems] };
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
    const { level, floor, kind, side } = room;
    if (!isFloor(floor)) this.misread(i, 'floor', floor);
    if (!isRoomKind(kind)) this.misread(i, 'kind', kind);
    return {
      name: textOf(room['name']),
      isCopied: this.text.includes(this.names[i]),
      level: isKeyOf(ROOM_LEVELS, level) ? level : 'floor',
      floor: isFloor(floor) ? floor : 1,
      kind: isRoomKind(kind) ? kind : 'room',
      about: textOf(room['about']),
      partOf: this.otherIn(i, 'part_of'), through: this.otherIn(i, 'through'), beside: this.otherIn(i, 'beside'),
      side: isRoomSide(side) ? side : null,
      size: areaOf(room),
      ...this.waysOf(i),
      things: listOf(room['things'], MOST_IN_HOUSE.things).flatMap(thing => this.thingOf(i, thing)),
    };
  }

  /** The ways to other rooms and out of the house. One to a room that the text names and that is none of the house is a way out. */
  private waysOf(i: number): Pick<ToldRoom, 'joins' | 'exits'> {
    const joins = listOf(this.rooms[i]['joins'], MOST_IN_HOUSE.joins).filter(({ to }) => nameOf(to) !== '');
    const isOut = ({ to }: Record<string, unknown>) => this.placeOf(to, i) === null && this.text.includes(bare(to));
    const exits = [...listOf(this.rooms[i]['exits'], MOST_IN_HOUSE.exits), ...joins.filter(isOut)].filter(({ to }, k, all) => nameOf(to) !== '' && all.findIndex(other => bare(other['to']) === bare(to)) === k);
    return {
      joins: joins.filter(join => !isOut(join)).flatMap(({ to, by }) => {
        const other = this.placeOf(to, i);
        if (other !== null && isJoinName(by)) return [{ to: other, by }];
        this.misread(i, 'joins', other === null ? to : by);
        return [];
      }),
      exits: exits.map(({ to, by }) => ({ to: textOf(to), by: isExitName(by) ? by : 'door' })),
    };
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
  return typeof size === 'number' && Number.isFinite(size) && size > 0 && isKeyOf(AREAS, unit) ? Math.round(size * AREAS[unit] * 10) / 10 : null;
}
