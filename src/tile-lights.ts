import { emptyPixels, type Pixels, type Rgb } from './tile-pixels.js';
import { CELL_SIDE } from './tile-terms.js';
import { remembered } from './tile-values.js';

/** How far the glow around what shines reaches, in pixels at {@link CELL_SIDE} a cell, and how strong it is right at the light. */
const GLOW = { reach: 8, strongest: 0.3 } as const;

/** How many times over a light takes its share off the filter laid over it, before it is laid on what is left: around a lamp that brings back more of the walls than it hides of them. */
export const LIGHT_CLEARS = 3;

/** What a pixel shines in, and how strongly, from 0 to 1. */
export interface Light {
  readonly color: Rgb;
  readonly strength: number;
}

/** How far off a picture that shines its light reaches, in cells. */
export const LIGHT_REACH = GLOW.reach / CELL_SIDE;

/** How strong the glow is `far` pixels off what shines, from 0 to 1. */
export function glowAt(far: number): number {
  return far > GLOW.reach ? 0 : GLOW.strongest * (1 - far / (GLOW.reach + 0.5)) ** 1.6;
}

/** The pixels around one that its glow reaches with `side` pixels a cell, with how strong it is there, and how far along a row that is at most. */
const glowsWith = remembered(side => {
  const scale = CELL_SIDE / side;
  const room = Math.floor(GLOW.reach / scale);
  const across = 2 * room + 1;
  const around = Array.from({ length: across * across }, (_, i) => ({ x: i % across - room, y: Math.floor(i / across) - room }))
    .map(at => ({ ...at, share: glowAt(Math.hypot(at.x, at.y) * scale) }))
    .filter(({ x, y, share }) => share > 0 && (x !== 0 || y !== 0));
  // By which of the pixels to its left, its right, above and below shine as strongly, as the bits of a number: each of them is nearer to all on its own side.
  const open = Array.from({ length: 16 }, (_, beside) => around.filter(({ x, y }) => [x < 0, x > 0, y < 0, y > 0].every((isThere, i) => !isThere || (beside >> i & 1) === 0)))
    .map(those => ({ xs: Int32Array.from(those, ({ x }) => x), ys: Int32Array.from(those, ({ y }) => y), shares: Float32Array.from(those, ({ share }) => share) }));
  return { room, open };
});

/** The light of a picture whose shining pixels are `lit`, with `side` pixels a cell: those with their glow around them, so much larger on every side as that reaches. */
export function lightOf({ width, height, data }: Pixels, side: number): Pixels {
  const { room, open } = glowsWith(side);
  const light = emptyPixels(width + 2 * room, height + 2 * room);
  const across = light.width;
  const count = across * light.height;
  const own = new Uint8Array(count);
  const strengths = new Float32Array(count);
  /** For each pixel, the one whose light it has. */
  const nearest = new Int32Array(count);
  const lit: number[] = [];
  for (let from = 3, y = room; y < height + room; y++) {
    for (let at = y * across + room; at < y * across + room + width; at++, from += 4) {
      if (data[from] === 0) continue;
      own[at] = strengths[at] = data[from];
      nearest[at] = at;
      lit.push(at);
    }
  }
  for (const at of lit) {
    const strength = own[at];
    const isAsStrong = (beside: number) => (own[beside] >= strength ? 1 : 0);
    const { xs, ys, shares } = open[isAsStrong(at - 1) | isAsStrong(at + 1) << 1 | isAsStrong(at - across) << 2 | isAsStrong(at + across) << 3];
    for (let i = 0; i < shares.length; i++) {
      const glow = strength * shares[i];
      const to = at + ys[i] * across + xs[i];
      if (glow <= strengths[to]) continue;
      strengths[to] = glow;
      nearest[to] = at;
    }
  }
  for (let at = 0; at < count; at++) {
    if (strengths[at] === 0) continue;
    const from = ((Math.floor(nearest[at] / across) - room) * width + nearest[at] % across - room) * 4;
    for (let k = 0; k < 3; k++) light.data[at * 4 + k] = data[from + k];
    light.data[at * 4 + 3] = strengths[at];
  }
  return light;
}

/** Hides `share` of the light at index `at`. */
export function hideLight({ data }: Pixels, at: number, share: number): void {
  data[at * 4 + 3] *= 1 - share;
}
