import { hash, noise } from './tile-noise.js';
import { mixed, type Ink, type Rgb } from './tile-pixels.js';
import type { MoundShape } from './tile-recipe.js';
import { LIGHT, SHADE, type DrawnRoom, type Rise, type Summit } from './tile-summits.js';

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

/** How far past {@link moundHalfSpan} a mound is drawn: its middle, its edges, its foot and its height rounded to whole pixels. */
export const MOUND_ROOM: DrawnRoom = { aside: 2, above: 1.5, below: 1.5 };

/** The colours of a mound, all of them from the one of the recipe: of its outline toward the light and away from it, and of its side from the light to the shade. */
export interface MoundTones {
  readonly rim: Rgb;
  readonly edge: Rgb;
  readonly light: Rgb;
  readonly mid: Rgb;
  readonly low: Rgb;
  readonly dark: Rgb;
}

export function moundTones({ color }: Pick<MoundShape, 'color'>, ink: Ink): MoundTones {
  const mid = ink(color);
  return {
    rim: mixed(mid, LIGHT, 0.43),
    edge: mixed(mid, SHADE, 0.54),
    light: mixed(mid, LIGHT, 0.2),
    mid,
    low: mixed(mid, SHADE, 0.15),
    dark: mixed(mid, SHADE, 0.3),
  };
}

/** How far a mound reaches at most to either side of its middle, in pixels at 24 a cell. */
export function moundHalfSpan({ width }: Summit): number {
  return width / 2 * (1 + LOPSIDED) * (1 + UNEVEN.share / 2);
}

/** How far the bell reaches `down` of the way from its top, 0, to its foot, 1. */
function bell(down: number): number {
  return (-Math.log(1 - (1 - BELL.cut) * down)) ** (1 / BELL.flatness);
}

/** A round, low hill that fades into the ground at its foot and casts no shadow. */
export class Mound implements Rise {
  readonly rows: number;
  readonly west: Int16Array;
  readonly east: Int16Array;
  private readonly height: number;
  private readonly seed: number;

  constructor(summit: Summit, private readonly tones: MoundTones, scale: number) {
    const seed = this.seed = summit.seed;
    const height = this.height = Math.max(1, Math.round(summit.height * scale));
    this.rows = height + 1;
    this.west = new Int16Array(this.rows);
    this.east = new Int16Array(this.rows);
    const lean = (hash(seed, 1, SALT.lean) - 0.5) * 2 * LOPSIDED;
    const half = summit.width * scale / 2;
    const bump = (row: number, salt: number) => 1 + (noise(row / UNEVEN.rows + seed * 3, seed, salt) - 0.5) * UNEVEN.share;
    let [west, east] = [0, 0];
    for (let j = 0; j < height; j++) {
      const wide = half * bell((j + 0.6) / height) / BELL_REACH;
      west = Math.max(west, wide * (1 - lean) * bump(j, SALT.west));
      east = Math.max(east, wide * (1 + lean) * bump(j, SALT.east));
      this.west[j] = Math.round(west);
      this.east[j] = Math.round(east);
    }
    // Nothing is in the row of the shadow.
    this.east[height] = -1;
  }

  colorAt(i: number, row: number): Rgb {
    const { tones, seed, height } = this;
    const [west, east] = [this.west[row], this.east[row]];
    if (this.isOutline(i, row)) return i <= east * 0.15 ? tones.rim : tones.edge;
    const light = -i / ((i < 0 ? west : east) + 1) * 0.8 - (row / height - 0.4) * 0.5 + (noise(i / 5 + seed, row / 3, SALT.light) - 0.5) * 0.5;
    const tuft = hash(i + seed * 7, row, SALT.tuft);
    if (tuft < TUFTS) return light > 0.05 ? tones.low : tones.dark;
    if (tuft > 1 - TUFTS) return light > 0.05 ? tones.light : tones.mid;
    if (light > 0.05) return light > 0.45 ? tones.light : tones.mid;
    return light > -0.4 ? tones.low : tones.dark;
  }

  shareAt(i: number, row: number): number {
    const { height } = this;
    const share = Math.min(1, (1 - row / height) / Math.max(FADE.share, FADE.rows / height));
    return this.isOutline(i, row) ? share * LINE_SHARE : share;
  }

  private isOutline(i: number, row: number): boolean {
    return row === 0 || i < -this.west[row - 1] || i > this.east[row - 1];
  }
}
