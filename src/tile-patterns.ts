import { hash, noise } from './tile-noise.js';
import type { TilePattern } from './tile-recipe.js';
import { swayed } from './tile-water.js';

/** Whether a pattern of `size` covers the pixel `x`, `y`; `amount` from 0 to 1, `salt` tells apart two of a kind. `frame` moves waves alone. */
type Covers = (x: number, y: number, size: number, amount: number, salt: number, frame: number) => boolean;

/** How much longer and shorter a crest gets as it moves, as a share of its length. */
const SWELL = 0.75;

export const PATTERN_COVERS: Readonly<Record<TilePattern, Covers>> = {
  grains: (x, y, size, amount, salt) => {
    const side = Math.ceil(size / 3);
    return hash(Math.floor(x / side), Math.floor(y / side), salt) < amount * 0.6;
  },
  blotches: (x, y, size, amount, salt) => {
    const grain = (hash(x, y, salt) - 0.5) * 0.12;
    return noise(x / (size * 1.4), y / (size * 1.4), salt) + grain < 0.15 + amount * 0.55;
  },
  waves: (x, y, size, amount, salt, frame) => {
    const phase = y / (size + 2) + noise(x / 9, y / 9, salt) * 0.8;
    const crest = Math.round(phase);
    const off = (phase - crest) * (size + 2);
    if (frame === 0 && Math.abs(off) > 0.5) return false;
    const along = Math.floor((x + crest * 5) / (size + 3));
    const chance = hash(along, crest, salt);
    if (frame === 0) return chance < amount;
    const swing = hash(along, crest, salt + 7);
    // Half way to the next crest the pixels belong to that one, and a crest that sways further is not drawn there.
    const most = Math.floor((size + 1) / 2);
    const sway = Math.max(-most, Math.min(most, Math.round(swayed(frame, swing))));
    return Math.abs(off - sway) <= 0.5 && chance < amount * (1 + SWELL * swayed(frame, swing + 0.25));
  },
  cracks: (x, y, size, amount, salt) => {
    const width = amount * 0.09;
    return Math.abs(noise(x / (size * 1.3), y / (size * 1.3), salt) - 0.5) < width || Math.abs(noise(x / (size * 2), y / (size * 2), salt + 1) - 0.5) < width;
  },
  bricks: (x, y, size) => {
    const high = Math.max(3, Math.round(size * 0.7));
    const wide = Math.max(5, Math.round(size * 1.3));
    const shift = modulo(Math.floor(y / high), 2) * (wide >> 1);
    return modulo(y, high) === 0 || modulo(x + shift, wide) === 0;
  },
  plates: (x, y, size) => {
    const side = Math.max(6, Math.round(size * 1.5));
    return modulo(x, side) === 0 || modulo(y, side) === 0;
  },
  stripes: (x, y, size, amount) => modulo(x + y, size + 2) < (size + 2) * amount * 0.8,
  dots: (x, y, size, amount, salt) => {
    const side = size + 2;
    const i = Math.floor(x / side);
    const j = Math.floor(y / side);
    if (hash(i, j, salt) > 0.25 + amount * 0.7) return false;
    const dx = x - (i + 0.3 + hash(i, j, salt + 1) * 0.4) * side;
    const dy = y - (j + 0.3 + hash(i, j, salt + 2) * 0.4) * side;
    return dx * dx + dy * dy <= Math.max(0.8, size / 5) ** 2;
  },
};

function modulo(value: number, by: number): number {
  return ((value % by) + by) % by;
}
