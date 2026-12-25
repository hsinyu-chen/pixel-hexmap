import { hash, noise } from './tile-noise.js';
import { mixed, type Ink, type Rgb } from './tile-pixels.js';
import type { PeakShape } from './tile-recipe.js';
import { LIGHT, SHADE, type DrawnRoom, type Rise, type Summit } from './tile-summits.js';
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
/** Where the shadow under a peak falls on its row, off the ends of the row above, in pixels of the picture. */
const SHADOW_SHIFT = { left: -1, right: 2 };

/** How far past its slopes a summit is drawn, in pixels of the picture however few a cell has: its rough outline and its shadow, with its middle, its edges, its foot and its height rounded to whole pixels. */
export const PEAK_ROOM: DrawnRoom = {
  aside: ROUGHNESS / 2 + Math.max(-SHADOW_SHIFT.left, SHADOW_SHIFT.right) + 2,
  above: 1.5,
  below: 1.5,
};

/** How far the slopes of a summit reach at most to either side of its middle, in pixels at 24 a cell. */
export function peakHalfSpan({ width, blunt, leaning }: Summit): number {
  return width / 2 * (1 + blunt * BLUNT_WIDER) * (1 + (leaning ? LEAN.strong : LEAN.slight));
}

/** The colours of a peak, all of them from the recipe: of its lit and its shaded side from the ridge outward, of the veins in both, and of its top. */
export interface PeakTones {
  readonly lit: Rgb;
  readonly litFar: Rgb;
  readonly litVein: Rgb;
  readonly bright: Rgb;
  readonly shaded: Rgb;
  readonly shadedFar: Rgb;
  readonly shadedVein: Rgb;
  readonly line: Rgb;
  /** The ground its foot fades into. */
  readonly foot: Rgb;
  readonly top: { readonly lit: Rgb; readonly shaded: Rgb; readonly thin: Rgb } | null;
}

export function peakTones({ color, top }: Pick<PeakShape, 'color' | 'top'>, ground: Rgb, ink: Ink): PeakTones {
  const base = ink(color);
  const litFar = mixed(base, SHADE, 0.13);
  const topLit = top === undefined ? null : ink(top);
  return {
    lit: mixed(base, LIGHT, 0.2),
    litFar,
    litVein: mixed(base, SHADE, 0.27),
    bright: mixed(base, LIGHT, 0.4),
    shaded: mixed(base, SHADE, 0.45),
    shadedFar: mixed(base, SHADE, 0.59),
    shadedVein: mixed(base, SHADE, 0.69),
    line: mixed(base, SHADE, 0.73),
    foot: mixed(ground, SHADE, 0.22),
    top: topLit && {
      lit: topLit,
      shaded: [topLit[0] * TOP_SHADED[0], topLit[1] * TOP_SHADED[1], topLit[2] * TOP_SHADED[2]],
      thin: mixed(topLit, litFar, 0.33),
    },
  };
}

const SALT = { lean: 3, left: 5, right: 6, ridge: 7, top: 8, vein: 12, topEdge: 13 } as const;

/** A summit at the size it is drawn: where each row begins and ends and where its ridge is; the last row is its shadow on the ground. */
export class Peak implements Rise {
  readonly rows: number;
  readonly west: Int16Array;
  readonly east: Int16Array;
  private readonly ridge: Float32Array;
  private readonly height: number;
  private readonly seed: number;
  /** The row the coloured top ends about; 0 without one. */
  private readonly topRow: number;

  constructor(summit: Summit, private readonly tones: PeakTones, scale: number) {
    const { blunt, seed } = summit;
    const height = this.height = Math.max(1, Math.round(summit.height * scale));
    this.seed = seed;
    this.rows = height + 1;
    this.west = new Int16Array(this.rows);
    this.east = new Int16Array(this.rows);
    this.ridge = new Float32Array(this.rows);
    const lean = hash(seed, 1, SALT.lean) - 0.5;
    const tilt = summit.leaning ? Math.sign(lean) * (LEAN.strong - 0.1 + Math.abs(lean) * 0.2) : lean * 2 * LEAN.slight;
    const half = summit.width * scale / 2 * (1 + blunt * BLUNT_WIDER);
    let [west, east, ridge] = [0, 0, 0];
    for (let j = 0; j < height; j++) {
      const wide = half * (0.8 + 0.2 * j / height) * ((j + 0.5) / height) ** (1 - blunt * 0.62);
      west = Math.max(west, wide * (1 - tilt) + (hash(seed, j, SALT.left) - 0.5) * ROUGHNESS);
      east = Math.max(east, wide * (1 + tilt) + (hash(seed, j, SALT.right) - 0.5) * ROUGHNESS);
      ridge = clamp(ridge + (hash(seed, j, SALT.ridge) - 0.46) * 1.7, -west * 0.45, east * 0.55);
      this.west[j] = Math.round(west);
      this.east[j] = Math.round(east);
      this.ridge[j] = ridge;
    }
    this.west[height] = this.west[height - 1] + SHADOW_SHIFT.left;
    this.east[height] = this.east[height - 1] + SHADOW_SHIFT.right;
    this.topRow = tones.top && summit.height > LEAST_WITH_TOP
      ? height * (0.26 + Math.min(TALLEST, summit.height) / 190) * (1 - blunt * 0.5) + (hash(seed, 9, SALT.top) - 0.5) * 2
      : 0;
  }

  shareAt(): number {
    return 1;
  }

  colorAt(i: number, row: number): Rgb {
    const { tones, seed, height } = this;
    const [west, east, ridge] = [this.west[row], this.east[row], this.ridge[row]];
    if (row === 0 || i === -west || i === east || i < -this.west[row - 1] || i > this.east[row - 1]) return tones.line;
    const lit = i < ridge;
    const color = this.topAt(i, row, lit) ?? this.sideAt(lit, lit ? (ridge - i) / (west + ridge + 1) : (i - ridge) / (east - ridge + 1), noise((i - ridge) / 3 + seed, row / 5, SALT.vein));
    const low = row / height - 0.78;
    return low > 0 ? mixed(color, tones.foot, low * 2.2) : color;
  }

  /** The colour of the coloured top, which hangs down its sides in tongues; null below it. */
  private topAt(i: number, row: number, lit: boolean): Rgb | null {
    const { tones: { top }, topRow, height } = this;
    if (!top || topRow === 0) return null;
    const end = topRow + (noise((i + 40) / 2.4 + this.seed, 3, SALT.topEdge) - 0.5) * height * 0.3;
    if (row < end) return lit ? top.lit : top.shaded;
    return lit && row < end + 1.5 ? top.thin : null;
  }

  /** The colour of a side `out` of the way from the ridge to its edge; `vein` from 0 to 1 is in a vein at either end. */
  private sideAt(lit: boolean, out: number, vein: number): Rgb {
    const { tones } = this;
    const color = lit ? mixed(tones.lit, tones.litFar, out) : mixed(tones.shaded, tones.shadedFar, out);
    if (vein > 0.66) return mixed(color, lit ? tones.litVein : tones.shadedVein, 0.75);
    return vein < 0.24 && lit ? mixed(color, tones.bright, 0.6) : color;
  }
}
