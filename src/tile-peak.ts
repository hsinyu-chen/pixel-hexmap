import { hash, noise } from './tile-noise.js';
import { mixed, type Rgb } from './tile-pixels.js';
import { LIGHT, SHADE, SHADOW, drawRows, type RiseRule } from './tile-summits.js';
import { clamp } from './tile-values.js';

/** What is left of each part of a peak's `top` colour on its shaded side. */
const TOP_SHADED = [0.75, 0.79, 0.84] as const;
/** The least height of a peak with a coloured top. */
const LEAST_WITH_TOP = 17;
/** How high a peak of normal size stands at most; a higher one has no more of it in its coloured top. */
export const TALLEST = 66;

/** How far a summit tilts at most: the part of its half width one side gives to the other. */
const LEAN = { slight: 0.075, strong: 0.44 };
/** How much wider the roundest summit is than the most pointed one. */
const BLUNT_WIDER = 0.18;
/** How far the rough outline of a summit wanders in all, in pixels of the picture. */
const ROUGHNESS = 0.9;
/** The shadow under a peak: how far it goes past the row above it to either side, in pixels of the picture, and how much of the ground it hides. */
const CAST = { west: -1, east: 2, share: 0.3 };

const SALT = { lean: 3, left: 5, right: 6, ridge: 7, top: 8, vein: 12, topEdge: 13 } as const;

export const PEAK: RiseRule = {
  widest: 132,
  spread: 0.4,
  high: { least: 16 / 66, perCell: 18 / 66 },
  low: { least: 6 / 66, kept: 1 },
  keepsToLand: false,
  halfSpan: ({ width, blunt, leaning }) => width / 2 * (1 + blunt * BLUNT_WIDER) * (1 + (leaning ? LEAN.strong : LEAN.slight)),
  // Its rough outline and its shadow, with its middle and its edges rounded to whole pixels.
  aside: ROUGHNESS / 2 + CAST.east + 2,
  drawer({ color, top }, ground, ink) {
    const base = ink(color);
    const [lit, bright] = [0.2, 0.4].map(share => mixed(base, LIGHT, share));
    const [litFar, litVein, shaded, shadedFar, shadedVein, line] = [0.13, 0.27, 0.45, 0.59, 0.69, 0.73].map(share => mixed(base, SHADE, share));
    const foot = mixed(ground, SHADE, 0.22);
    const topLit = top === undefined ? null : ink(top);
    const topShaded: Rgb | null = topLit && [topLit[0] * TOP_SHADED[0], topLit[1] * TOP_SHADED[1], topLit[2] * TOP_SHADED[2]];
    const topThin = topLit && mixed(topLit, litFar, 0.33);
    /** The colour of a side `out` of the way from the ridge to its edge; `vein` from 0 to 1 is in a vein at either end. */
    const sideAt = (isLit: boolean, out: number, vein: number) => {
      const side = isLit ? mixed(lit, litFar, out) : mixed(shaded, shadedFar, out);
      if (vein > 0.66) return mixed(side, isLit ? litVein : shadedVein, 0.75);
      return vein < 0.24 && isLit ? mixed(side, bright, 0.6) : side;
    };
    return ({ width, height: tall, blunt, leaning, seed }, scale, pen) => {
      const height = Math.max(1, Math.round(tall * scale));
      const lean = hash(seed, 1, SALT.lean) - 0.5;
      const tilt = leaning ? Math.sign(lean) * (LEAN.strong - 0.1 + Math.abs(lean) * 0.2) : lean * 2 * LEAN.slight;
      const half = width * scale / 2 * (1 + blunt * BLUNT_WIDER);
      // The row the coloured top ends about.
      const topRow = topLit && tall > LEAST_WITH_TOP
        ? height * (0.26 + Math.min(TALLEST, tall) / 190) * (1 - blunt * 0.5) + (hash(seed, 9, SALT.top) - 0.5) * 2
        : 0;
      /** The colour of the coloured top, which hangs down its sides in tongues; null below it. */
      const topAt = (i: number, row: number, isLit: boolean) => {
        if (topRow === 0) return null;
        const end = topRow + (noise((i + 40) / 2.4 + seed, 3, SALT.topEdge) - 0.5) * height * 0.3;
        if (row < end) return isLit ? topLit : topShaded;
        return isLit && row < end + 1.5 ? topThin : null;
      };
      let ridge = 0;
      const [west, east] = drawRows(height, pen, row => {
        const wide = half * (0.8 + 0.2 * row / height) * ((row + 0.5) / height) ** (1 - blunt * 0.62);
        const rough = (salt: number) => (hash(seed, row, salt) - 0.5) * ROUGHNESS;
        return [wide * (1 - tilt) + rough(SALT.left), wide * (1 + tilt) + rough(SALT.right)];
      }, (row, toWest, toEast) => {
        ridge = clamp(ridge + (hash(seed, row, SALT.ridge) - 0.46) * 1.7, -toWest * 0.45, toEast * 0.55);
        const [first, last] = [-Math.round(toWest), Math.round(toEast)];
        const low = Math.max(0, row / height - 0.78) * 2.2;
        return (i, isEdge) => {
          const isLit = i < ridge;
          const out = isLit ? (ridge - i) / (ridge - first + 1) : (i - ridge) / (last - ridge + 1);
          const color = isEdge || i === first || i === last
            ? line
            : mixed(topAt(i, row, isLit) ?? sideAt(isLit, out, noise((i - ridge) / 3 + seed, row / 5, SALT.vein)), foot, low);
          pen.put(i, height - row, color, 1);
        };
      });
      if (pen.low > 0 || pen.high < 0) return;
      for (let i = Math.max(pen.west, -west - CAST.west); i <= Math.min(pen.east, east + CAST.east); i++) pen.put(i, 0, SHADOW, CAST.share);
    };
  },
};
