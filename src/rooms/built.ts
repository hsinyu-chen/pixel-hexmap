import { Chance } from '../random/chance.js';
import type { StyleId } from '../styles.js';
import { FLIGHT, around, overlap, sharedWall, type Block, type Box, type SharedWall } from './blocks.js';
import { doorsAlong, doorsOf, groundBefore } from './doors.js';
import { EAVES, furnished, type Way } from './furnish.js';
import { spaceFor, toldThings, type Want } from './furnish-told.js';
import type { Family, Side } from './furnishings.js';
import { FACE, STEP, WALL, groundFloor, type FloorPlan, type HousePlan, type PlanPoint, type PlannedDoor, type PlannedRoom, type RoomThing } from './house-plan.js';
import { holesIn, isHole, waysToHole } from './holes.js';
import { laidOut, type WantedRoom, type Wish } from './layout.js';
import { ROOM_FAMILIES } from './room-families.js';
import { SPACES, sizedSpace, type Lengths } from './spaces.js';
import { flightBefore, flightIn, flightsOf, isFlight, placeOfFlight, waysTo, type BareSpace, type Flight } from './stairs.js';
import { Ties, isByDoor, type TiedRoom } from './ties.js';

/** A room that has its place; without things it is furnished anew. */
export type PlacedRoom = Omit<PlannedRoom, 'things'> & { readonly things: readonly RoomThing[] | null };

/** What is known of a floor before its rooms are laid out. */
export interface Draft {
  readonly floor: number;
  readonly placed: readonly PlacedRoom[];
  readonly doors: readonly PlannedDoor[];
  readonly wanted: readonly UnplacedRoom[];
}

/** A room that is to get a place. */
export interface UnplacedRoom extends WantedRoom {
  /** What it was where another one is now: it stays as large, and has its things. */
  readonly was?: PlacedRoom;
}

/** What was told of a room that its place, its doors and its things go by. */
export interface ToldRoom extends TiedRoom, Wish {
  /** In square metres. */
  readonly size?: number;
  readonly wants?: readonly Want[];
}

/** A floor with its rooms and its doors, before anything stands in it. */
interface LaidFloor {
  readonly floor: number;
  /** The rooms as they were, by their place among the `blocks`. */
  readonly before: readonly (PlacedRoom | undefined)[];
  readonly blocks: readonly Block[];
  readonly rooms: readonly BareSpace[];
  readonly doors: readonly PlannedDoor[];
}

/** Stairs with their place in the plan, null where they have none. */
type PlacedFlight = Flight & { readonly at: PlanPoint | null };

/** How deep the floor is that stays free before a door, and before an opening. */
const [BEFORE_DOOR, BEFORE_OPENING] = [13, 8];

/** The house of some floors: first the rooms and the doors of each, then the stairs that were told, and then what stands in the rooms. A floor that these do not lead to has the stairwell. */
export function builtFrom(drafts: readonly Draft[], style: StyleId, seed: string | number, toldRooms: readonly ToldRoom[]): HousePlan {
  const ties = new Ties(toldRooms);
  const told = new Map(toldRooms.flatMap(room => (room.id === null ? [] : [[room.id, room] as const])));
  const all = flightsOf(drafts.map(({ floor, placed, wanted }) => ({ floor, ids: [...placed, ...wanted].map(({ id }) => id) })), ties);
  const holes = heldByHoles(drafts, ties);
  let flights = all;
  for (;;) {
    const floors = laidFrom(drafts, { style, seed, ties, told, flights });
    const placed = placedFlights(flights, floors, drafts, holes);
    const fine = placed.filter(({ at }) => at);
    if (fine.length === placed.length) {
      // What was left out may have room in the end, as it would when the house is laid out again from its plan.
      const late = placedFlights(all.filter(flight => !flights.includes(flight)), floors, drafts, holes, placed);
      const whole = all.flatMap(({ lower, upper }) => late.filter(one => one.lower === lower && one.upper === upper));
      return { style, seed, floors: floors.map(floor => furnishedFloor(floor, whole, { style, seed, ties, told })) };
    }
    // What has no room is left out, and the floor may need the stairwell for that.
    flights = flights.filter(({ lower, upper }) => fine.some(one => one.lower === lower && one.upper === upper));
  }
}

/** What all floors of a house have in common. */
interface House {
  readonly style: StyleId;
  readonly seed: string | number;
  readonly ties: Ties;
  readonly told: ReadonlyMap<string, ToldRoom>;
  readonly flights: readonly Flight[];
}

/** The floors, from the lowest to the highest. */
function laidFrom(drafts: readonly Draft[], { style, seed, ties, told, flights }: House): readonly LaidFloor[] {
  const ground = groundFloor(drafts.map(({ floor }) => floor));
  const levels = drafts.map(({ floor }) => floor).sort((a, b) => a - b);
  /** The floors that the stairwell leads to. */
  const wells = new Set(levels.slice(1).flatMap((above, i) => (flights.some(({ floor }) => floor === levels[i]) ? [] : [levels[i], above])));
  const boxes = new Map(drafts.flatMap(({ placed }) => placed.flatMap(room => (room.id === null ? [] : [[room.id, blockOf(room)] as const]))));
  let well: Box | null = null;
  let under: Box | null = null;
  const floors: LaidFloor[] = [];
  // What is there counts for the others: first the floors with a stairwell, then any with rooms, then the one on the ground.
  const held = [...heldByFlights(drafts, flights), ...heldByHoles(drafts, ties)];
  const isClear = (door: Omit<PlannedDoor, 'between' | 'exit'>, room: BareSpace) => !held.some(({ id, box }) => id === room.id && overlap(box, inPlan(wayBefore(door, room), room)));
  const canOpen = (wall: SharedWall, block: Block) => !held.some(({ id }) => id === block.id) || doorsAlong(wall, block).some(door => isClear(door, roomOf(block)));
  const order = [...drafts].sort((a, b) => rankOf(b) - rankOf(a) || Math.abs(a.floor - ground) - Math.abs(b.floor - ground) || a.floor - b.floor);
  for (const draft of order) {
    const stairs: Box | boolean = wells.has(draft.floor) && (well ?? true);
    const { floor, placed, doors: kept, wanted } = clearedFor(stairs, draft);
    for (const { id } of wanted) if (id !== null) boxes.delete(id);
    const isGround = floor === ground;
    const chance = new Chance(`${seed} floor ${floor}`);
    const sized = wanted.map(room => {
      const over = flights.flatMap(({ lower, upper }) => (room.id === lower ? [boxes.get(upper)] : room.id === upper ? [boxes.get(lower)] : [])).filter(box => box !== undefined);
      const many = flights.filter(({ lower, upper }) => room.id === lower || room.id === upper).length + ties.exitsOf(room.id).filter(exit => !isByDoor(exit)).length;
      return { id: room.id, kind: room.kind, ...sizeOf(room, (room.id === null ? undefined : told.get(room.id)) ?? {}, ROOM_FAMILIES[style], many), ...(over.length > 0 && { over }) };
    });
    const wishes = new Map(wanted.flatMap(({ id }): readonly (readonly [string, Wish])[] => {
      const { beside, side } = (id === null ? undefined : told.get(id)) ?? {};
      return id === null || beside === undefined && side === undefined ? [] : [[id, beside !== undefined && side === 'middle' ? { beside } : { beside, side }]];
    }));
    const blocks = laidOut({ isGround, ties, wishes, placed: placed.map(blockOf), wanted: sized, stairs, free: kept.flatMap(door => (door.between[1] === null ? [groundBefore(door, blockOf(placed[door.between[0]]))] : [])), canOpen, under, doorsToOpen: new Map([...told.keys()].map(id => [id, ties.exitsOf(id).filter(exit => isByDoor(exit) && !kept.some(door => door.exit === exit.to && placed[door.between[0]].id === id)).length])) }, chance);
    for (const block of blocks) if (block.id !== null) boxes.set(block.id, block);
    const rooms = blocks.map(roomOf);
    const before = blocks.map(({ id }, i) => placed[i] ?? (id === null ? undefined : wanted.find(room => room.id === id)?.was));
    floors.push({ floor, before, blocks, rooms, doors: doorsOf(blocks, kept, isGround, ties, chance, door => door.between.every(i => i === null || isClear(door, rooms[i]))) });
    const own: Block | undefined = stairs ? blocks.find(({ kind }) => kind === 'stairs') : undefined;
    if (own) well = { x: own.x, y: own.y, w: own.w, h: own.h };
    under ??= around(blocks);
  }
  return floors.sort((a, b) => a.floor - b.floor);
}

/** What has to stay free in a room, in the pixels of the plan. */
interface Held {
  readonly id: string;
  readonly box: Box;
}

/** What the stairs take that there are in rooms which have their place: new doors are to be clear of them. */
function heldByFlights(drafts: readonly Draft[], flights: readonly Flight[]): readonly Held[] {
  const rooms = drafts.flatMap(({ placed }) => placed);
  return flights.flatMap(({ lower, upper }) => {
    const [at, other] = [flightBefore(rooms, lower, upper), flightBefore(rooms, upper, lower)];
    return at && other && at.x === other.x && at.y === other.y ? [lower, upper].flatMap(id => waysTo(at, { x: 0, y: 0 }).map(box => ({ id, box }))) : [];
  });
}

/** What the holes that lead out take in such rooms: new doors and new stairs are to be clear of them. */
function heldByHoles(drafts: readonly Draft[], ties: Ties): readonly Held[] {
  return drafts.flatMap(({ placed }) => placed).flatMap(room => (room.things ?? []).flatMap(thing => (room.id !== null && isHole(thing) && ties.exitsOf(room.id).some(({ to }) => to === thing.exit) ? waysToHole(thing).map(box => ({ id: room.id!, box: inPlan(box, room) })) : [])));
}

/** What is at a place of a room, by where it is in the plan. */
function inPlan(box: Box, { x, y }: PlanPoint): Box {
  return { x: x + box.x, y: y + box.y, w: box.w, h: box.h };
}

/** The stairs that were told, each in both of its rooms, clear of the doors and of each other, after those that are `placed`. Those that there were come first. */
function placedFlights(flights: readonly Flight[], floors: readonly LaidFloor[], drafts: readonly Draft[], holes: readonly Held[], before: readonly PlacedFlight[] = []): readonly PlacedFlight[] {
  const placed = [...before];
  const rooms = drafts.flatMap(draft => draft.placed);
  const known = flights.map(flight => ({ flight, was: flightBefore(rooms, flight.lower, flight.upper) }));
  const spaceOf = (id: string) => floors.flatMap(({ rooms, doors }) => rooms.flatMap((room, i) => (room.id === id ? [{ room, ways: waysIn(room, i, doors) }] : [])))[0];
  for (const { flight, was } of [...known.filter(one => one.was), ...known.filter(one => !one.was)]) {
    const both = [spaceOf(flight.lower), spaceOf(flight.upper)] as const;
    const beside = placed.filter(({ lower, upper }) => [lower, upper].some(id => id === flight.lower || id === flight.upper));
    const taken = [...both.flatMap(({ room, ways }) => ways.map(way => inPlan(way, room))), ...holes.flatMap(({ id, box }) => (id === flight.lower || id === flight.upper ? [box] : [])), ...beside.flatMap(({ at }) => (at ? waysTo(at, { x: 0, y: 0 }) : []))];
    placed.push({ ...flight, at: placeOfFlight([both[0].room, both[1].room], taken, was) });
  }
  return placed;
}

/** The floor with all that stands in its rooms. */
function furnishedFloor({ floor, before, blocks, rooms, doors }: LaidFloor, flights: readonly PlacedFlight[], { style, seed, ties, told }: Pick<House, 'style' | 'seed' | 'ties' | 'told'>): FloorPlan {
  const family = ROOM_FAMILIES[style];
  return {
    floor,
    rooms: rooms.map((room, i): PlannedRoom => {
      const own = flights.flatMap(({ lower, upper, at }) => (at && (room.id === lower || room.id === upper) ? [{ at, isUp: room.id === lower, to: room.id === lower ? upper : lower }] : []));
      const ways = [...waysIn(room, i, doors), ...own.flatMap(({ at }) => waysTo(at, room))];
      const holes = holesIn(room, ties.exitsOf(room.id), ways, before[i]?.things ?? []);
      const bare = { ...room, ways: [...ways, ...holes.ways], outer: outerSides(blocks, i) };
      const chance = new Chance(`${seed} ${floor} ${room.id ?? `${room.kind} ${blocks[i].x} ${blocks[i].y}`}`);
      const { things: all = null, wants: were } = before[i] ?? {};
      const things = all && all.filter(thing => !isFlight(thing) && !isHole(thing));
      const { wants, joins, inside, exits } = (room.id === null ? undefined : told.get(room.id)) ?? {};
      return {
        ...room, things: [...(wants ? toldThings(bare, family, chance, wants, things && { things, wants: were }) : furnished(bare, family, chance, were ? null : things)), ...own.map(({ at, isUp, to }) => flightIn(isUp, at, room, to)), ...holes.things],
        ...(wants && { wants }), ...(joins && joins.length > 0 && { joins: joins.map(({ to, by }) => ({ to, by: ties.between(room.id, to) ?? by })) }), ...(inside !== undefined && { inside }), ...(exits && exits.length > 0 && { exits: exits.map(({ to, by }) => ({ to, by })) }),
      };
    }),
    doors,
  };
}

function waysIn(room: BareSpace, i: number, doors: readonly PlannedDoor[]): readonly Way[] {
  return doors.filter(({ between }) => between.includes(i)).map(door => ({ ...wayBefore(door, room), ...(door.between[1] === null && door.exit === undefined && { out: sideOf(door, room) }) }));
}

/** A floor without the rooms that lie where the stairwell is on the others: they are to get another place. */
function clearedFor(stairs: Box | boolean, draft: Draft): Draft {
  const { placed, doors, wanted } = draft;
  if (typeof stairs !== 'object' || placed.some(({ kind }) => kind === 'stairs')) return draft;
  const [gone, left] = [true, false].map(isIn => placed.filter(room => overlap(blockOf(room), stairs) === isIn));
  return gone.length === 0 ? draft : { ...draft, placed: left, doors: keptDoors({ rooms: placed, doors }, room => left.indexOf(room)), wanted: [...wanted, ...gone.map(unplaced)] };
}

/** A room that has to go out of the way of another. A corridor that nobody told of is made anew, and so is a room that has become one of another kind. */
export function unplaced(room: PlacedRoom): UnplacedRoom {
  return { id: room.id, kind: room.kind, ...(room.id !== null && room.things && { was: room }) };
}

/** The doors of a floor between rooms that stay, by their new places. */
export function keptDoors<T>({ rooms, doors }: { readonly rooms: readonly T[]; readonly doors: readonly PlannedDoor[] }, placeOf: (room: T) => number): readonly PlannedDoor[] {
  return doors.flatMap(door => {
    const [a, b] = [placeOf(rooms[door.between[0]]), door.between[1] === null ? null : placeOf(rooms[door.between[1]])];
    return a < 0 || b !== null && b < 0 ? [] : [{ ...door, between: [a, b] as const }];
  });
}

/** How large a room is to be: as it was where it had a place, as it was told, or for what it was told to have and for its stairs and the like. With these it is one of the largest of its kind. */
function sizeOf({ kind, was }: UnplacedRoom, { size, wants }: Pick<ToldRoom, 'size' | 'wants'>, family: Family, flights: number): Pick<WantedRoom, 'space' | 'isSized'> {
  if (was) {
    const { w, h } = blockOf(was);
    return { space: { across: [w, w, w], deep: [h, h, h] }, isSized: true };
  }
  if (size !== undefined) return { space: sizedSpace(kind, size, flights > 0 ? [FLIGHT[0] * flights, FLIGHT[1]] : [0, 0]), isSized: true };
  if (wants) return { space: spaceFor(kind, wants, family, flights) };
  const larger = ([, usual, most]: Lengths, least: number) => [Math.max(usual, least), Math.max(most, least), Math.max(most, least)] as const;
  return flights > 0 ? { space: { across: larger(SPACES[kind].across, FLIGHT[0]), deep: larger(SPACES[kind].deep, FLIGHT[1]) } } : {};
}

/** The sides of a room that have no other room behind half of them. */
function outerSides(blocks: readonly Block[], i: number): readonly Side[] {
  const own = blocks[i];
  const walls = blocks.flatMap((other, j) => (j === i || SPACES[other.kind].isOutside ? [] : [sharedWall(own, other)].filter(wall => wall !== null)));
  const behind = (isAcross: boolean, at: number) => walls.filter(wall => wall.isAcross === isAcross && (isAcross ? wall.y : wall.x) === at).reduce((sum, { length }) => sum + length, 0);
  const sides = [['north', true, own.y, own.w], ['east', false, own.x + own.w, own.h], ['south', true, own.y + own.h, own.w], ['west', false, own.x, own.h]] as const;
  return sides.filter(([, isAcross, at, long]) => behind(isAcross, at) < long / 2).map(([side]) => side);
}

function rankOf({ placed }: Draft): number {
  return placed.some(({ kind }) => kind === 'stairs') ? 2 : placed.length > 0 ? 1 : 0;
}

/** A room in steps, its corner at the nearest one. */
export function blockOf(room: BareSpace): Block {
  return { id: room.id, kind: room.kind, x: Math.round((room.x - WALL / 2) / STEP), y: Math.round((room.y - WALL / 2) / STEP), w: Math.round((room.width + WALL) / STEP), h: Math.round((room.height + WALL) / STEP) };
}

/** The place of a block in the plan, without its walls. */
function roomOf({ id, kind, x, y, w, h }: Block): BareSpace {
  return { id, kind, x: x * STEP + WALL / 2, y: y * STEP + WALL / 2, width: w * STEP - WALL, height: h * STEP - WALL };
}

/** The wall of a room that a door is in. */
function sideOf({ isAcross, x, y }: Pick<PlannedDoor, 'isAcross' | 'x' | 'y'>, room: PlanPoint): Side {
  return isAcross ? y < room.y ? 'north' : 'south' : x < room.x ? 'west' : 'east';
}

/** The floor of a room that stays free before a door of it. */
function wayBefore({ isAcross, isOpen, x, y, length }: Pick<PlannedDoor, 'isAcross' | 'isOpen' | 'x' | 'y' | 'length'>, room: BareSpace): Box {
  const deep = isOpen ? BEFORE_OPENING : BEFORE_DOOR;
  const [left, top] = [x - room.x, y - room.y];
  if (!isAcross) return { x: left < 0 ? 0 : room.width - deep, y: top, w: deep, h: length };
  const [from, high] = SPACES[room.kind].isOutside ? [0, EAVES + deep] : [FACE, deep];
  return top < 0 ? { x: left - 1, y: from, w: length + 2, h: high } : { x: left - 1, y: room.height - deep, w: length + 2, h: deep };
}
