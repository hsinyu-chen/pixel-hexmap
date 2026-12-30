import type { TileLook } from './tile-look.js';
import { hash } from './tile-noise.js';
import type { Rgb } from './tile-pixels.js';

/** The pictures moving water goes through, over and over; the first, 0, is the map as it stands still. */
export const WATER_FRAMES = 4;

/** Widths along the land over a liquid, in pixels as close by: its bank, of two parts, and the foam on it. */
export const BANK = { wall: 1.6, foot: 2.6, foam: 3.8, thinFoam: 5.6 } as const;
/** How far the thin foam washes in and out, in the same pixels, and how much its gaps close and open with it. */
export const WASH = { width: 0.9, gaps: 0.15 } as const;

const SALT = { foam: 8, wash: 77 } as const;

/** How far something that swings once in {@link WATER_FRAMES} is off where it is in frame 0, from -2 to 2; `phase`, from 0 to 1, is how far through its swing that is. */
export function swayed(frame: number, phase: number): number {
  const swing = (at: number) => Math.sin((at / WATER_FRAMES + phase) * Math.PI * 2);
  return swing(frame) - swing(0);
}

/** How far the foam at a pixel of the picture has washed out in a frame, as {@link swayed} counts. */
export function washAt(px: number, py: number, frame: number): number {
  return frame === 0 ? 0 : swayed(frame, (hash(px >> 4, py >> 4, SALT.wash) - 0.5) / 2);
}

/** The colour of a liquid with the bank `colors`, `lip` pixels from the terrain over it, its thin foam washing in and out by the frame; null away from it. */
export function bankAt(colors: TileLook['bank'], lip: number, px: number, py: number, frame: number): Rgb | null {
  if (lip < BANK.wall) return colors.wall;
  if (lip < BANK.foot) return colors.foot;
  if (lip < BANK.foam) return colors.foam;
  if (lip >= BANK.thinFoam + 2 * WASH.width) return null;
  const wash = washAt(px, py, frame);
  return lip < BANK.thinFoam + wash * WASH.width && hash(px >> 2, py >> 1, SALT.foam) > 0.4 - wash * WASH.gaps ? colors.thinFoam : null;
}
