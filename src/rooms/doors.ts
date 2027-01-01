import type { Chance } from '../random/chance.js';
import type { RoomKind } from '../room-kinds.js';
import { canJoin, hasRoomForDoor, opens, overlap, sharedWall, type Block, type Box, type SharedWall } from './blocks.js';
import { FACE, STEP, WALL, type PlannedDoor } from './house-plan.js';
import { MAIN_KINDS, SPACES } from './spaces.js';

/** How wide a door is, one to the outside, the gate of a garage, and an opening, which takes up half of its wall at most. */
const [DOOR, OUTER, GATE, OPENING] = [16, 20, 44, 40];
const HALF_WALL = WALL / 2;
/** How far a door is from the next wall. */
const CORNER = 6;

/** How wide the door of a room to the outside is; null for a place that is outside itself. */
const outerWidth = (kind: RoomKind) => (SPACES[kind].isOutside ? null : kind === 'garage' ? GATE : OUTER);

/** The doors of a floor: one from each room to one that it can be reached by, and those to the outside. Those that there are stay where they still fit the rooms. */
export function doorsOf(blocks: readonly Block[], kept: readonly PlannedDoor[], isGround: boolean, chance: Chance): readonly PlannedDoor[] {
  const rollAt = chance.rollsAt();
  const doors = kept.filter(door => isFitting(blocks, door, isGround));
  const reached = new Set<number>();
  const reach = (from: number) => {
    reached.add(from);
    for (const { between: [a, b] } of doors) {
      if (b === null || reached.has(a) === reached.has(b)) continue;
      reach(reached.has(a) ? b : a);
    }
  };
  const join = (isFine: (a: RoomKind, b: RoomKind) => boolean): boolean => {
    for (const [i, block] of blocks.entries()) {
      if (reached.has(i)) continue;
      const near = blocks.flatMap((other, j) => {
        const wall = reached.has(j) && isFine(block.kind, other.kind) ? sharedWall(block, other) : null;
        return wall && hasRoomForDoor(wall) ? [{ j, wall, cost: costOf(block.kind, other.kind, wall) }] : [];
      }).sort((a, b) => a.cost - b.cost || a.j - b.j)[0];
      if (!near) continue;
      doors.push({ between: [i, near.j], ...inWall(near.wall, [block, blocks[near.j]], opens(block.kind, blocks[near.j].kind), rollAt(block.x, block.y)) });
      reach(i);
      return true;
    }
    return false;
  };
  const isOut = (i: number) => doors.some(({ between: [a, b] }) => a === i && b === null);
  /** Gives a room a door to the outside, which a yard needs none for, and tells whether one gets out by it then. */
  const open = (i: number): boolean => {
    const width = outerWidth(blocks[i].kind);
    if (width === null) return true;
    const door = isOut(i) ? null : outerDoor(blocks, i, width);
    if (door) doors.push(door);
    return isOut(i);
  };

  const way = wayIn(blocks);
  const locks = blocks.flatMap(({ kind }, i) => (kind === 'airlock' ? [i] : []));
  const isIn = isGround && locks.map(i => open(i)).some(Boolean);
  if (isGround && !isIn && !open(way)) blocks.some((_, i) => open(i));
  reach(way);
  // Corridors that grew are one corridor.
  blocks.forEach((block, i) => blocks.forEach((other, j) => {
    const wall = i < j && block.kind === 'corridor' && other.kind === 'corridor' ? sharedWall(block, other) : null;
    if (wall && hasRoomForDoor(wall) && !doors.some(({ between: [a, b] }) => a === i && b === j || a === j && b === i)) doors.push({ between: [i, j], ...inWall(wall, [block, other], true, 0) });
  }));
  reach(way);
  for (;;) {
    while (join(canJoin) || join(() => true));
    const alone = blocks.findIndex((_, i) => !reached.has(i));
    if (alone < 0) break;
    if (isGround) open(alone);
    reach(alone);
  }
  if (isGround) blocks.forEach(({ kind }, i) => kind === 'garage' && open(i));
  return doors;
}

/** Whether a door is what there is between rooms of these kinds, or still leads to the outside. */
function isFitting(blocks: readonly Block[], door: PlannedDoor, isGround: boolean): boolean {
  const { between: [a, b], isOpen, length } = door;
  if (b !== null) return isOpen === opens(blocks[a].kind, blocks[b].kind);
  return isGround && length === outerWidth(blocks[a].kind) && isFree(blocks, a, groundBefore(door, blocks[a]));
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

/** The room that one comes into the house by. */
function wayIn(blocks: readonly Block[]): number {
  for (const kind of ['entrance', ...MAIN_KINDS, 'corridor'] as const) {
    const found = blocks.findIndex(block => block.kind === kind);
    if (found >= 0) return found;
  }
  return 0;
}

function costOf(kind: RoomKind, other: RoomKind, { isAcross, length }: SharedWall): number {
  const pick = SPACES[kind].beside?.indexOf(other) ?? -1;
  return (opens(kind, other) ? 0 : 6) + (pick < 0 ? 5 : pick) + (isAcross ? 0 : 2) - Math.min(length, 12) * 0.1;
}

/** Where a door or an opening is in the wall between two rooms: in one that goes across at the end that leaves the longer stretch of it free for the things of the room in the south. */
function inWall({ isAcross, x, y, length }: SharedWall, rooms: readonly [Block, Block], isOpen: boolean, roll: number): Omit<PlannedDoor, 'between'> {
  const from = isAcross ? x * STEP + HALF_WALL : y * STEP + HALF_WALL + FACE;
  const room = isAcross ? length * STEP - WALL : length * STEP - WALL - FACE;
  const at = (off: number, long: number) => ({ isAcross, x: isAcross ? from + off : x * STEP - HALF_WALL, y: isAcross ? y * STEP - HALF_WALL : from + off, length: long, isOpen });
  const south = rooms.find(block => block.y === y) ?? rooms[0];
  const [west, east] = [x - south.x, south.x + south.w - x - length];
  const isWest = west === east ? roll < 0.5 : west < east;
  if (!isOpen) return at(isAcross ? isWest ? CORNER : room - CORNER - DOOR : Math.min(Math.round(room * (0.2 + 0.5 * roll)), room - DOOR - 2), DOOR);
  const long = isAcross ? Math.min(OPENING, Math.round(room / 2)) : room;
  return at(isAcross ? isWest ? CORNER : room - CORNER - long : 0, long);
}

/** A door to the outside where there is free ground before it, best in the south, or null. */
function outerDoor(blocks: readonly Block[], i: number, width: number): PlannedDoor | null {
  const { x, y, w, h } = blocks[i];
  const long = Math.ceil((width + WALL) / STEP);
  const middle = (from: number, length: number) => Array.from({ length: Math.max(0, length - long + 1) }, (_, off) => from + off).sort((a, b) => Math.abs(a - from - (length - long) / 2) - Math.abs(b - from - (length - long) / 2));
  const door = (isAcross: boolean, column: number, row: number): PlannedDoor => ({
    between: [i, null], isAcross, length: width, isOpen: false,
    x: column * STEP + (isAcross ? Math.round((long * STEP - width) / 2) : -HALF_WALL), y: row * STEP + (isAcross ? -HALF_WALL : Math.round((long * STEP - width) / 2)),
  });
  const south = middle(x, w).find(at => isFree(blocks, i, { x: at, y: y + h, w: long, h: 3 }));
  if (south !== undefined) return door(true, south, y + h);
  const rows = middle(y + 4, h - 4);
  for (const column of [x + w, x]) {
    const row = rows.find(at => isFree(blocks, i, { x: column === x ? x - 3 : column, y: at, w: 3, h: long }));
    if (row !== undefined) return door(false, column, row);
  }
  const north = middle(x, w).find(at => isFree(blocks, i, { x: at, y: y - 3, w: long, h: 3 }));
  return north === undefined ? null : door(true, north, y);
}
