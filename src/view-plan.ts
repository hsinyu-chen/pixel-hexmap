import type { PixelBox } from './hex-scene.js';
import { around, widened, type Box } from './tile-box.js';
import { clamp } from './tile-values.js';
import { CHUNK_SIDE, chunksIn, keyOf, type ChunkSpot, type ViewLevels } from './view-levels.js';

/** What of a map is in sight, as shares of its width and height, and how many of them that goes on in a ms. */
export interface Course {
  readonly part: Box;
  readonly dx: number;
  readonly dy: number;
}

/** A chunk to paint. */
export interface Wanted {
  readonly spot: ChunkSpot;
  readonly why: Why;
}

/**
 * Why a chunk is painted, the most urgent first: it shows roughly, or from the source farther away, what is in sight, often all of it in a single one; it is in sight, or right around that; it is of a level that
 * lies under others, for the water alone near what is in sight, or for what comes into sight next.
 */
export const WHYS = ['under', 'seen', 'near', 'coarse', 'water', 'ahead'] as const;
export type Why = (typeof WHYS)[number];

/** How far around what is in sight is right around it, and how far around is painted in advance once all is still, both in what is in sight; else as far ahead as it goes in so many ms, at most so many times what is in sight. */
export const NEAR = 0.5;
const STILL = 1.5;
const AHEAD = { ms: 800, most: 3 };
/** How far around what is in sight the lowest level is there, in its pixels: over the whole of a map of up to a thousand cells. */
const COARSE_ROOM = 5 * CHUNK_SIDE;
/** The same for those between it and the one looked at. */
const BETWEEN_ROOM = CHUNK_SIDE;

/** `part` of a map in the pixels of a level, with `room` times as much as it takes across and down more on each side. */
export function boxAround({ left, top, right, bottom }: Box, level: number, levels: ViewLevels, room: number): PixelBox {
  const [x, y] = [(right - left) * room, (bottom - top) * room];
  return levels.inside(levels.pixelsOf({ left: left - x, top: top - y, right: right + x, bottom: bottom + y }, level), level);
}

/** What there is of a level that lies under others, with `part` of a map in sight: all of the lowest where that is not too large. */
export function coarseAround(part: Box, level: number, levels: ViewLevels): PixelBox {
  const { width, height } = levels.sizeOf(level);
  const room = level === levels.all.length - 1 ? COARSE_ROOM : BETWEEN_ROOM;
  const [aside, above] = [width, height].map(along => (along <= 2 * room ? along : room));
  return levels.inside(widened(boxAround(part, level, levels, 0), { side: aside, up: above, down: above }), level);
}

/**
 * The chunks to paint of a map that is looked at in `level`, the most urgent first: what is in sight, what is right around that, the levels under it, where it `flows` the water of the first two, and what comes into
 * sight next; of each of these the nearest to where it goes first. Before all of them goes what is in sight of the rough level, or of the source farther away.
 */
export function chunksWanted({ part, dx, dy }: Course, level: number, levels: ViewLevels, flows = false): readonly Wanted[] {
  const ahead = (by: number, most: number) => clamp(by * AHEAD.ms, -most * AHEAD.most, most * AHEAD.most);
  const [x, y] = [ahead(dx, part.right - part.left), ahead(dy, part.bottom - part.top)];
  const later: Box = { left: part.left + x, top: part.top + y, right: part.right + x, bottom: part.bottom + y };
  const wanted = new Map<string, Wanted>();
  const add = (box: PixelBox, at: number, why: Why) => {
    const goal = levels.pixelsOf(later, at);
    const farOff = (spot: ChunkSpot) => Math.hypot((spot.x + 0.5) * CHUNK_SIDE - (goal.left + goal.right) / 2, (spot.y + 0.5) * CHUNK_SIDE - (goal.top + goal.bottom) / 2);
    for (const spot of chunksIn(box, at).sort((a, b) => farOff(a) - farOff(b))) {
      const key = why === 'water' ? `${keyOf(spot)} ${why}` : keyOf(spot);
      if (!wanted.has(key)) wanted.set(key, { spot, why });
    }
  };
  const near = boxAround(part, level, levels, NEAR);
  const under = levels.under(level);
  const nearest = under[under.length - 1];
  if (levels.all[nearest].isRough || levels.all[nearest].source > levels.all[level].source) add(boxAround(part, nearest, levels, 0), nearest, 'under');
  add(boxAround(part, level, levels, 0), level, 'seen');
  add(near, level, 'near');
  for (const lower of under) add(coarseAround(part, lower, levels), lower, 'coarse');
  if (flows && levels.hasWaves(level)) add(near, level, 'water');
  add(dx === 0 && dy === 0 ? boxAround(part, level, levels, STILL) : around([part, later].map(box => boxAround(box, level, levels, NEAR))), level, 'ahead');
  return [...wanted.values()];
}
