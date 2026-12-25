import { hash, noise } from './tile-noise.js';
import { mixed } from './tile-pixels.js';
import { LIGHT, SHADE, TALLEST, drawRows, type RiseRule } from './tile-summits.js';

/** The outline is a bell with a flat top: the higher `flatness`, the flatter and the steeper beside it. It ends where all but `cut` of the height is under it. */
const BELL = { flatness: 2.8, cut: 0.1 };
/** How far the bell reaches at its foot, in the units it is counted in. */
const BELL_REACH = bell(1);
/** The part of its half width one side gives to the other at most. */
const LOPSIDED = 0.25;
/** How far either side wanders in all, as a share of its width, and how many rows it takes from one bump to the next. */
const UNEVEN = { share: 0.35, rows: 3 };
/** The part of the height, from the foot up, over which it fades into what is behind it, and the fewest rows: more than one, so that the last never hides all. */
const FADE = { share: 0.45, rows: 1.3 };
/** How much of what is behind it the outline hides. */
const LINE_SHARE = 0.55;
/** The share of the pixels that are darker for a tuft of grass, and of those that are lighter for one. */
const TUFTS = 0.04;

const SALT = { lean: 3, light: 12, tuft: 31, west: 41, east: 42 } as const;

/** How far the bell reaches `down` of the way from its top, 0, to its foot, 1. */
function bell(down: number): number {
  return (-Math.log(1 - (1 - BELL.cut) * down)) ** (1 / BELL.flatness);
}

/** A round, low hill that fades into the ground at its foot and casts no shadow. */
export const MOUND: RiseRule = {
  widest: 96,
  spread: 0.7,
  high: { least: 34 / TALLEST, perCell: 8 / TALLEST },
  low: { least: 16 / TALLEST, kept: 0.6 },
  keepsToLand: true,
  halfSpan: ({ width }) => width / 2 * (1 + LOPSIDED) * (1 + UNEVEN.share / 2),
  // Its middle and its edges rounded to whole pixels.
  aside: 2,
  drawer({ color }, _, ink) {
    const mid = ink(color);
    const [rim, light] = [0.43, 0.2].map(share => mixed(mid, LIGHT, share));
    const [edge, low, dark] = [0.54, 0.15, 0.3].map(share => mixed(mid, SHADE, share));
    return (summit, scale, pen) => {
      const { seed } = summit;
      const height = Math.max(1, Math.round(summit.height * scale));
      const lean = (hash(seed, 1, SALT.lean) - 0.5) * 2 * LOPSIDED;
      const bump = (row: number, salt: number) => 1 + (noise(row / UNEVEN.rows + seed * 3, seed, salt) - 0.5) * UNEVEN.share;
      drawRows(height, pen, row => {
        const wide = summit.width * scale / 2 * bell((row + 0.6) / height) / BELL_REACH;
        return [wide * (1 - lean) * bump(row, SALT.west), wide * (1 + lean) * bump(row, SALT.east)];
      }, (row, west, east) => {
        const share = Math.min(1, (1 - row / height) / Math.max(FADE.share, FADE.rows / height));
        return (i, isEdge) => {
          if (isEdge) return pen.put(i, height - row, i <= Math.round(east) * 0.15 ? rim : edge, share * LINE_SHARE);
          const out = -i / (Math.round(i < 0 ? west : east) + 1);
          const lit = out * 0.8 - (row / height - 0.4) * 0.5 + (noise(i / 5 + seed, row / 3, SALT.light) - 0.5) * 0.5;
          const tuft = hash(i + seed * 7, row, SALT.tuft);
          const [bright, dim] = tuft < TUFTS ? [low, dark] : tuft > 1 - TUFTS ? [light, mid] : [lit > 0.45 ? light : mid, lit > -0.4 ? low : dark];
          pen.put(i, height - row, lit > 0.05 ? bright : dim, share);
        };
      });
    };
  },
};
