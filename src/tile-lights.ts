import { emptyPixels, type Pixels, type Rgb } from './tile-pixels.js';
import { TILE_SIDE } from './tile-terms.js';
import { remembered } from './tile-values.js';

/** How far the glow around what shines reaches, in pixels at {@link TILE_SIDE} a cell, and how strong it is right at the light. */
const GLOW = { reach: 4, strongest: 0.42 } as const;

/** What a pixel shines in, and how strongly, from 0 to 1. */
export interface Light {
  readonly color: Rgb;
  readonly strength: number;
}

/** How far off a picture that shines its light reaches, in cells. */
export const LIGHT_REACH = GLOW.reach / TILE_SIDE;

/** How strong the glow is `far` pixels off what shines, from 0 to 1. */
export function glowAt(far: number): number {
  return far > GLOW.reach ? 0 : GLOW.strongest * (1 - far / (GLOW.reach + 0.5)) ** 1.6;
}

/** The pixels around one that its glow reaches with `side` pixels a cell, with how strong it is there, and how far along a row that is at most. */
const glowsWith = remembered(side => {
  const scale = TILE_SIDE / side;
  const room = Math.floor(GLOW.reach / scale);
  const across = 2 * room + 1;
  const around = Array.from({ length: across * across }, (_, i) => ({ x: i % across - room, y: Math.floor(i / across) - room }))
    .map(at => ({ ...at, share: glowAt(Math.hypot(at.x, at.y) * scale) }))
    .filter(({ x, y, share }) => share > 0 && (x !== 0 || y !== 0));
  return { room, around };
});

/** A light whose neighbours are all this strong beside it adds nothing to the glow of those: from any pixel around, one of them is nearer. */
const OUTSHONE = 0.85;

/** The light of a picture whose shining pixels are `lit`, with `side` pixels a cell: those with their glow around them, so much larger on every side as that reaches. */
export function lightOf({ width, height, data }: Pixels, side: number): Pixels {
  const { room, around } = glowsWith(side);
  const light = emptyPixels(width + 2 * room, height + 2 * room);
  const across = light.width;
  const steps = Int32Array.from(around, ({ x, y }) => y * across + x);
  const shares = Float32Array.from(around, ({ share }) => share);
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
    const least = strength * OUTSHONE;
    if (own[at - 1] >= least && own[at + 1] >= least && own[at - across] >= least && own[at + across] >= least) continue;
    for (let i = 0; i < steps.length; i++) {
      const glow = strength * shares[i];
      const to = at + steps[i];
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
