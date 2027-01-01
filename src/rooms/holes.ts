import type { RoomExit } from '../room-ways.js';
import { overlap } from './blocks.js';
import type { Way } from './furnish.js';
import { FACE, type RoomThing } from './house-plan.js';
import { PIECES, type PieceName } from './pieces.js';
import { SPACES } from './spaces.js';
import { placeOfFlight, waysTo, type BareSpace } from './stairs.js';
import { isByDoor } from './ties.js';

const [WIDE, DEEP] = PIECES.tunnel;
/** How much floor stays free before a hole in the wall. */
const BEFORE = 10;
const NAMES: readonly PieceName[] = ['hatch', 'tunnel'];

/** Whether a thing is a way out of the house to another place. */
export function isHole({ name }: Pick<RoomThing, 'name'>): boolean {
  return NAMES.includes(name);
}

interface Holes {
  readonly things: readonly RoomThing[];
  /** What has to stay free for them. */
  readonly ways: readonly Way[];
}

/**
 * The ways out of a room that are no doors: a hole in the floor, or one in the wall in the back where there is some of it left. Those that there are stay, if they still have room. A stairwell has none for them.
 * @param taken What has to stay free for its doors and its stairs.
 */
export function holesIn(room: BareSpace, exits: readonly RoomExit[], taken: readonly Way[], before: readonly RoomThing[]): Holes {
  const own = { ...room, x: 0, y: 0 };
  const things: RoomThing[] = [];
  const ways: Way[] = [];
  const known = room.kind === 'stairs' ? [] : exits.filter(exit => !isByDoor(exit)).map(exit => ({ exit, was: before.find(thing => isHole(thing) && thing.exit === exit.to) }));
  for (const { exit, was } of [...known.filter(one => one.was), ...known.filter(one => !one.was)]) {
    const all = [...taken, ...ways];
    const x = exit.by === 'tunnel' && !SPACES[room.kind].isOutside ? columnOf(room.width, all, was?.name === 'tunnel' ? was.x : null) : null;
    if (x !== null) {
      things.push({ name: 'tunnel', x, y: FACE + DEEP, look: 0, exit: exit.to });
      ways.push(...waysToTunnel(x));
      continue;
    }
    const at = placeOfFlight([own], all, was?.name === 'hatch' ? { x: was.x, y: was.y - PIECES.hatch[1] } : null);
    if (!at) continue;
    things.push({ name: 'hatch', x: at.x, y: at.y + PIECES.hatch[1], look: 0, exit: exit.to });
    ways.push(...waysTo(at, own));
  }
  return { things: known.flatMap(({ exit }) => things.filter(thing => thing.exit === exit.to)), ways };
}

/** What has to stay free for a way out that is there. */
export function waysToHole({ name, x, y }: RoomThing): readonly Way[] {
  return name === 'tunnel' ? waysToTunnel(x) : waysTo({ x, y: y - PIECES.hatch[1] }, { x: 0, y: 0 });
}

function waysToTunnel(x: number): readonly Way[] {
  return [{ x: x - 1, y: 0, w: WIDE + 2, h: FACE + DEEP + 1, isHole: true }, { x: x - 1, y: FACE, w: WIDE + 2, h: BEFORE }];
}

/** Where a hole in the wall in the back of a room is: where it was, or as near to an end of it as there is room. */
function columnOf(width: number, taken: readonly Way[], before: number | null): number | null {
  const most = width - WIDE - 4;
  const isFree = (x: number) => x >= 4 && x <= most && !waysToTunnel(x).some(way => taken.some(other => overlap(way, other)));
  if (before !== null && isFree(before)) return before;
  return Array.from({ length: Math.max(0, most - 3) }, (_, i) => 4 + (i % 2 === 0 ? i / 2 : most - 4 - (i - 1) / 2)).find(isFree) ?? null;
}
