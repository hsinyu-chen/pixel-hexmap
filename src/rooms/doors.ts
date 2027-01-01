import type { Chance } from '../random/chance.js';
import type { RoomKind } from '../room-kinds.js';
import type { ExitName, JoinName } from '../room-ways.js';
import { canJoin, hasRoomForDoor, opens, overlap, sharedWall, type Block, type Box, type SharedWall } from './blocks.js';
import { FACE, STEP, WALL, type PlannedDoor } from './house-plan.js';
import { MAIN_KINDS, SPACES } from './spaces.js';
import type { Ties } from './ties.js';

/** How wide a door is, one to the outside, the gate of a garage, and an opening, which takes up half of its wall at most. */
const [DOOR, OUTER, GATE, OPENING] = [16, 20, 44, 40];
/** How wide the ways out are that are doors. */
const EXITS: Readonly<Partial<Record<ExitName, number>>> = { door: OUTER, dock: 24 };
const HALF_WALL = WALL / 2;
/** How far a door is from the next wall. */
const CORNER = 6;

/** What has its own door to the outside, whatever else there is. */
const OWN_DOORS: readonly RoomKind[] = ['garage', 'airlock'];

/** How wide the door of a room to the outside is; null for a place that is outside itself. */
const outerWidth = (kind: RoomKind) => (SPACES[kind].isOutside ? null : kind === 'garage' ? GATE : OUTER);

/**
 * The doors of a floor: those that were told, one from each room to one that it can be reached by, those to the outside, and the ways out of the house that are doors. Those that there are stay where they still fit the rooms.
 * @param isClear Whether a new one leaves the stairs free that there are.
 */
export function doorsOf(blocks: readonly Block[], kept: readonly PlannedDoor[], isGround: boolean, ties: Ties, chance: Chance, isClear: (door: PlannedDoor) => boolean): readonly PlannedDoor[] {
  const rollAt = chance.rollsAt();
  const shut = new Set(blocks.flatMap((block, i) => (ties.isShut(block, blocks) ? [i] : [])));
  const fitting = kept.filter(door => isFitting(blocks, door, isGround, ties));
  const isFine = ({ between: [a, b], exit }: PlannedDoor) => (b === null ? exit !== undefined || !shut.has(a) || OWN_DOORS.includes(blocks[a].kind) : ties.canPass(blocks[a], blocks[b], blocks));
  const doors = fitting.filter(isFine);
  /** Those of rooms that are shut: they stay where one cannot do without. */
  const spare = new Set(fitting.filter(door => !isFine(door)));
  /** A door or an opening as it is best in the wall between two rooms, or at the nearest place that is clear; null where none is. */
  const clearIn = (between: readonly [number, number], wall: SharedWall, by: Between, roll: number): PlannedDoor | null => {
    const best = { between, ...inWall(wall, [blocks[between[0]], blocks[between[1]]], by, roll) };
    return [best, ...alongWall(best, wall)].find(isClear) ?? null;
  };
  const isDoorBetween = (i: number, j: number) => doors.some(({ between: [a, b] }) => a === i && b === j || a === j && b === i);
  blocks.forEach((block, i) => blocks.forEach((other, j) => {
    const by = i < j ? ties.between(block.id, other.id) : null;
    const wall = by && sharedWall(block, other);
    const door = wall && hasRoomForDoor(wall) && !isDoorBetween(i, j) ? clearIn([i, j], wall, by, rollAt(other.x, other.y)) : null;
    if (door) doors.push(door);
  }));
  const reached = new Set<number>();
  const reach = (from: number) => {
    reached.add(from);
    for (const { between: [a, b] } of doors) {
      if (b === null || reached.has(a) === reached.has(b)) continue;
      reach(reached.has(a) ? b : a);
    }
  };
  /** Gives the first room that cannot be reached a door to one that can, through none that is shut and not where stairs are but for the last resort. */
  const join = (isFine: (a: RoomKind, b: RoomKind) => boolean, { isShutFine = false, isStairsFine = false } = {}): boolean => {
    for (const [i, block] of blocks.entries()) {
      if (reached.has(i)) continue;
      const near = blocks.flatMap((other, j) => {
        const wall = reached.has(j) && isFine(block.kind, other.kind) && (isShutFine || !shut.has(i) && !shut.has(j)) ? sharedWall(block, other) : null;
        return wall && hasRoomForDoor(wall) ? [{ j, wall, cost: costOf(block.kind, other.kind, wall) }] : [];
      }).sort((a, b) => a.cost - b.cost || a.j - b.j);
      for (const { j, wall } of near) {
        const [by, roll] = [usualBetween(block, blocks[j]), rollAt(block.x, block.y)];
        const door = isStairsFine ? { between: [i, j] as const, ...inWall(wall, [block, blocks[j]], by, roll) } : clearIn([i, j], wall, by, roll);
        if (!door) continue;
        doors.push(door);
        reach(i);
        return true;
      }
    }
    return false;
  };
  const restore = (): boolean => {
    for (const door of spare) {
      const [a, b] = door.between;
      if (b === null || reached.has(a) === reached.has(b)) continue;
      doors.push(door);
      reach(reached.has(a) ? b : a);
      return true;
    }
    return false;
  };
  const groundsOf = (some: readonly PlannedDoor[]) => some.flatMap(one => (one.between[1] === null ? [groundBefore(one, blocks[one.between[0]])] : []));
  const isOut = (i: number) => doors.some(({ between: [a, b], exit }) => a === i && b === null && exit === undefined);
  /** Gives a room a door to the outside, which a yard needs none for, and tells whether one gets out by it then. */
  const open = (i: number): boolean => {
    const width = outerWidth(blocks[i].kind);
    if (width === null) return true;
    const taken = groundsOf(doors.filter(({ exit }) => exit !== undefined));
    const isGood = (ground: Box) => isFree(blocks, i, ground) && !taken.some(box => overlap(box, ground));
    const door = isOut(i) ? null : outerDoor(blocks[i], i, width, isGood, isClear) ?? outerDoor(blocks[i], i, width, isGood, () => true);
    if (door) doors.push(door);
    return isOut(i);
  };

  const way = wayIn(blocks, shut);
  const locks = blocks.flatMap(({ kind }, i) => (kind === 'airlock' ? [i] : []));
  const isIn = isGround && locks.map(i => open(i)).some(Boolean);
  if (isGround && !isIn && !open(way) && !blocks.some((_, i) => !shut.has(i) && open(i))) {
    const front = [...spare].find(({ between: [, b] }) => b === null);
    if (front) doors.push(front);
    else blocks.some((_, i) => open(i));
  }
  reach(way);
  // Corridors that grew are one corridor.
  blocks.forEach((block, i) => blocks.forEach((other, j) => {
    const wall = i < j && block.kind === 'corridor' && other.kind === 'corridor' && !shut.has(i) && !shut.has(j) ? sharedWall(block, other) : null;
    const door = wall && hasRoomForDoor(wall) && !isDoorBetween(i, j) ? clearIn([i, j], wall, 'opening', 0) : null;
    if (door) doors.push(door);
  }));
  reach(way);
  for (;;) {
    while (join(canJoin) || join(() => true) || restore() || join(() => true, { isShutFine: true }) || join(() => true, { isShutFine: true, isStairsFine: true }));
    const left = blocks.flatMap((_, i) => (reached.has(i) ? [] : [i]));
    if (left.length === 0) break;
    const alone = left.find(i => !shut.has(i)) ?? left[0];
    if (isGround) open(alone);
    reach(alone);
  }
  if (isGround) blocks.forEach(({ kind }, i) => kind === 'garage' && open(i));
  blocks.forEach((block, i) => {
    for (const { to, by } of ties.exitsOf(block.id)) {
      const width = EXITS[by];
      if (width === undefined || doors.some(({ between: [a], exit }) => a === i && exit === to)) continue;
      const taken = [...blocks, ...groundsOf(doors)];
      const door = outerDoor(block, i, width, ground => !taken.some(box => overlap(box, ground)), isClear);
      if (door) doors.push({ ...door, exit: to, ...(by === 'dock' && { look: 'dock' as const }) });
    }
  });
  return [...kept.filter(door => doors.includes(door)), ...doors.filter(door => !kept.includes(door))];
}

/** What is between two rooms: what was told, or an opening as wide as it is between rooms of some kinds. */
type Between = JoinName | 'opening';

const usualBetween = (a: Block, b: Block): Between => (opens(a.kind, b.kind) ? 'opening' : 'door');

/** Whether a door is what is to be between its rooms, or still leads to the outside. */
function isFitting(blocks: readonly Block[], door: PlannedDoor, isGround: boolean, ties: Ties): boolean {
  const { between: [a, b], isOpen, length, look, exit } = door;
  if (b !== null) {
    const [one, other] = [blocks[a], blocks[b]];
    const told = ties.between(one.id, other.id);
    const wall = told && sharedWall(one, other);
    if (!wall) return isOpen === opens(one.kind, other.kind) && !look;
    const to = inWall(wall, [one, other], told, 0);
    return isOpen === to.isOpen && length === to.length && look === to.look;
  }
  const told = exit === undefined ? undefined : ties.exitsOf(blocks[a].id).find(({ to }) => to === exit);
  const ground = groundBefore(door, blocks[a]);
  if (exit === undefined) return isGround && length === outerWidth(blocks[a].kind) && isFree(blocks, a, ground);
  // One that leads to another place does not lead to the yard of the house.
  return !!told && length === EXITS[told.by] && look === (told.by === 'dock' ? 'dock' : undefined) && !blocks.some(block => overlap(block, ground));
}

/** Whether no room of the house is where one comes out of the room `i`. */
function isFree(blocks: readonly Block[], i: number, ground: Box): boolean {
  return blocks.every((other, j) => j === i || SPACES[other.kind].isOutside || !overlap(other, ground));
}

/** The ground before a door to the outside, in steps. */
export function groundBefore({ isAcross, x, y, length }: PlannedDoor, room: Box): Box {
  const [from, long] = [Math.floor((isAcross ? x : y) / STEP), Math.ceil((length + STEP) / STEP)];
  const wall = Math.round((isAcross ? y : x) / STEP);
  if (isAcross) return { x: from, y: wall > room.y ? wall : wall - 3, w: long, h: 3 };
  return { x: wall > room.x ? wall : wall - 3, y: from, w: 3, h: long };
}

/** The room that one comes into the house by, which is none of those that are `shut` if there is another. */
function wayIn(blocks: readonly Block[], shut: ReadonlySet<number>): number {
  for (const kind of ['entrance', ...MAIN_KINDS, 'corridor'] as const) {
    const found = blocks.findIndex((block, i) => block.kind === kind && !shut.has(i));
    if (found >= 0) return found;
  }
  return Math.max(0, blocks.findIndex((_, i) => !shut.has(i)));
}

function costOf(kind: RoomKind, other: RoomKind, { isAcross, length }: SharedWall): number {
  const pick = SPACES[kind].beside?.indexOf(other) ?? -1;
  return (opens(kind, other) ? 0 : 6) + (pick < 0 ? 5 : pick) + (isAcross ? 0 : 2) - Math.min(length, 12) * 0.1;
}

/** Where the free part of a wall between two rooms begins and how long it is, in pixels: in one that goes down the plan it is under what is seen of the walls in the north. */
function stretchOf({ isAcross, x, y, length }: SharedWall): { readonly from: number; readonly room: number } {
  return isAcross ? { from: x * STEP + HALF_WALL, room: length * STEP - WALL } : { from: y * STEP + HALF_WALL + FACE, room: length * STEP - WALL - FACE };
}

/** A door at each place of its wall, the nearest to where it is first. */
function alongWall<Door extends Omit<PlannedDoor, 'between'>>(door: Door, wall: SharedWall): readonly Door[] {
  const { from, room } = stretchOf(wall);
  const own = door.isAcross ? door.x : door.y;
  return Array.from({ length: Math.max(0, room - door.length - 3) }, (_, off) => from + 2 + off).sort((a, b) => Math.abs(a - own) - Math.abs(b - own)).map(at => (door.isAcross ? { ...door, x: at } : { ...door, y: at }));
}

/** All places for a door in a wall of a room. */
export function doorsAlong(wall: SharedWall, room: Block): readonly Omit<PlannedDoor, 'between'>[] {
  return alongWall(inWall(wall, [room, room], 'door', 0), wall);
}

/** Where a door or an opening is in the wall between two rooms: in one that goes across at the end that leaves the longer stretch of it free for the things of the room in the south. */
function inWall({ isAcross, x, y, length }: SharedWall, rooms: readonly [Block, Block], by: Between, roll: number): Omit<PlannedDoor, 'between'> {
  const isOpen = by === 'opening' || by === 'arch' || by === 'open';
  const { from, room } = stretchOf({ isAcross, x, y, length });
  const at = (off: number, long: number) => ({ isAcross, x: isAcross ? from + off : x * STEP - HALF_WALL, y: isAcross ? y * STEP - HALF_WALL : from + off, length: long, isOpen, ...(by === 'heavy_door' && { look: 'heavy' as const }) });
  const south = rooms.find(block => block.y === y) ?? rooms[0];
  const [west, east] = [x - south.x, south.x + south.w - x - length];
  const isWest = west === east ? roll < 0.5 : west < east;
  if (!isOpen) return at(isAcross ? isWest ? CORNER : room - CORNER - DOOR : Math.min(Math.round(room * (0.2 + 0.5 * roll)), room - DOOR - 2), DOOR);
  if (by === 'open' || by === 'opening' && !isAcross) return at(0, room);
  const long = Math.min(OPENING, Math.round(room / 2));
  return at(isAcross ? isWest ? CORNER : room - CORNER - long : Math.round((room - long) * (0.2 + 0.6 * roll)), long);
}

/** A door to the outside where the ground before it is good, best in the south, or null. */
function outerDoor({ x, y, w, h }: Block, i: number, width: number, isGood: (ground: Box) => boolean, isClear: (door: PlannedDoor) => boolean): PlannedDoor | null {
  const long = Math.ceil((width + WALL) / STEP);
  const middle = (from: number, length: number) => Array.from({ length: Math.max(0, length - long + 1) }, (_, off) => from + off).sort((a, b) => Math.abs(a - from - (length - long) / 2) - Math.abs(b - from - (length - long) / 2));
  const door = (isAcross: boolean, column: number, row: number): PlannedDoor => ({
    between: [i, null], isAcross, length: width, isOpen: false,
    x: column * STEP + (isAcross ? Math.round((long * STEP - width) / 2) : -HALF_WALL), y: row * STEP + (isAcross ? -HALF_WALL : Math.round((long * STEP - width) / 2)),
  });
  const places = [
    ...middle(x, w).map(at => ({ ground: { x: at, y: y + h, w: long, h: 3 }, door: door(true, at, y + h) })),
    ...[x + w, x].flatMap(column => middle(y + 4, h - 4).map(at => ({ ground: { x: column === x ? x - 3 : column, y: at, w: 3, h: long }, door: door(false, column, at) }))),
    ...middle(x, w).map(at => ({ ground: { x: at, y: y - 3, w: long, h: 3 }, door: door(true, at, y) })),
  ];
  return places.find(place => isGood(place.ground) && isClear(place.door))?.door ?? null;
}
