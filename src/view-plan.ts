import type { GridSize } from './hex-layout.js';
import type { PixelBox } from './hex-scene.js';
import { around, widened, type Box } from './tile-box.js';
import { clamp } from './tile-values.js';
import { CHUNK_SIDE, COARSEST, chunksIn, hasWaves, insideLevel, keyOf, levelSize, type ChunkSpot } from './view-levels.js';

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

/** Why a chunk is painted, the most urgent first: it is in sight, or right around that, of the coarsest level, for the water alone near what is in sight, or for what comes into sight next. */
export const WHYS = ['seen', 'near', 'coarse', 'water', 'ahead'] as const;
type Why = (typeof WHYS)[number];

/** How far around what is in sight is right around it, and how far around is painted in advance once all is still, both in what is in sight; else as far ahead as it goes in so many ms, at most so many times what is in sight. */
export const NEAR = 0.5;
const STILL = 1.5;
const AHEAD = { ms: 800, most: 3 };
/** How far around what is in sight the coarsest level is there, in its pixels: over the whole of a map of up to a thousand cells. */
const COARSE_ROOM = 5 * CHUNK_SIDE;

/** `part` of a map of `size` in the pixels of a level, with `room` times as much as it takes across and down more on each side. */
export function boxAround({ left, top, right, bottom }: Box, level: number, size: GridSize, room: number): PixelBox {
  const { width, height } = levelSize(size, level);
  const [x, y] = [(right - left) * room, (bottom - top) * room];
  return insideLevel({ left: (left - x) * width, top: (top - y) * height, right: (right + x) * width, bottom: (bottom + y) * height }, level, size);
}

/** What there is of the coarsest level with `part` of a map in sight: all of it where that is not too large. */
export function coarseAround(part: Box, size: GridSize): PixelBox {
  const { width, height } = levelSize(size, COARSEST);
  const [aside, above] = [width, height].map(along => (along <= 2 * COARSE_ROOM ? along : COARSE_ROOM));
  return insideLevel(widened(boxAround(part, COARSEST, size, 0), { side: aside, up: above, down: above }), COARSEST, size);
}

/** The chunks to paint of a map of `size` that is looked at in `level`, the most urgent first: what is in sight, what is right around that, the coarsest level, where it `flows` the water of the first two, and what comes into sight next; of each of these the nearest to where it goes first. */
export function chunksWanted({ part, dx, dy }: Course, level: number, size: GridSize, flows = false): readonly Wanted[] {
  const ahead = (by: number, most: number) => clamp(by * AHEAD.ms, -most * AHEAD.most, most * AHEAD.most);
  const [x, y] = [ahead(dx, part.right - part.left), ahead(dy, part.bottom - part.top)];
  const later: Box = { left: part.left + x, top: part.top + y, right: part.right + x, bottom: part.bottom + y };
  const wanted = new Map<string, Wanted>();
  const add = (box: PixelBox, at: number, why: Wanted['why']) => {
    const { width, height } = levelSize(size, at);
    const farOff = (spot: ChunkSpot) => Math.hypot((spot.x + 0.5) * CHUNK_SIDE - (later.left + later.right) / 2 * width, (spot.y + 0.5) * CHUNK_SIDE - (later.top + later.bottom) / 2 * height);
    for (const spot of chunksIn(box, at).sort((a, b) => farOff(a) - farOff(b))) {
      const key = why === 'water' ? `${keyOf(spot)} ${why}` : keyOf(spot);
      if (!wanted.has(key)) wanted.set(key, { spot, why });
    }
  };
  const near = boxAround(part, level, size, NEAR);
  add(boxAround(part, level, size, 0), level, 'seen');
  add(near, level, 'near');
  add(coarseAround(part, size), COARSEST, 'coarse');
  if (flows && hasWaves(level)) add(near, level, 'water');
  add(dx === 0 && dy === 0 ? boxAround(part, level, size, STILL) : around([part, later].map(box => boxAround(box, level, size, NEAR))), level, 'ahead');
  return [...wanted.values()];
}
