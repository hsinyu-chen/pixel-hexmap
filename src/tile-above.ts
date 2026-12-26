import { hash, noise } from './tile-noise.js';
import { emptyPixels, layOver, type Ink, type Pixels, type Rgb } from './tile-pixels.js';
import { MAX_LEVEL, type AboveKind, type TileAbove } from './tile-recipe.js';
import { hideLight } from './tile-lights.js';
import { atSide, type PropSprite } from './tile-sprite.js';
import { SHADOW } from './tile-summits.js';

/** Lays `color` over the pixel `x`, `y` off the middle of a picture, hiding `share` of what is there; whether it shines under a filter with lights. */
type Put = (x: number, y: number, color: Rgb, share: number, shines?: boolean) => void;

/** How one kind of thing that floats over a terrain is strewn, and drawn; lengths in pixels at `TILE_SIDE` a cell. */
interface AboveRule {
  /** How far apart they are, across and down. */
  readonly apart: readonly [across: number, down: number];
  /** How far past its land they go, in cells. */
  readonly spreads: number;
  /** The share of them that goes behind what stands on the map. */
  readonly behind: number;
  /** Draws one of many pictures: `chance` gives its even values from 0 to 1, another for each number. */
  readonly draw: (put: Put, chance: (k: number) => number, colors: readonly Rgb[]) => void;
}

/** How strong a ribbon is: never so much that nothing shows through. */
const STRENGTHS = [0.75, 0.5, 0.3];
/** How far a haze goes around a ribbon, and how much it hides. */
const HAZES = [[3.6, 0.3], [6.3, 0.18], [9, 0.09]] as const;
const BIRDS = ['b.....b|.b...b.|..b.b..|...b...', 'bbb.bbb|...b...'];
const DRONE = 'l...l|bbbbb|..l..';
const DROP = '..d|..d|.d.|.d.|d..|d..';
const FLAKES = ['f.|.u', 'f.|.u', 'ff|fu'];
const LIGHT = '.aaa.|aaaaa|aalaa|aaaaa|.aaa.';

/** What can float over a terrain, by its kind. */
export const ABOVE: Readonly<Record<AboveKind, AboveRule>> = {
  ribbons: {
    apart: [44, 26],
    spreads: 2.8,
    behind: 0.5,
    draw: (put, chance, [light, middle = light, dark = middle, haze = middle]) => {
      const [half, turn, tall] = [22 + chance(1) * 30, 15 + chance(2) * 7, 1.2 + chance(3) * 0.8];
      const [from, lean, strength] = [chance(4) * 6.28, (chance(5) - 0.5) * 0.12, one(STRENGTHS, chance(6))];
      const thick = (x: number) => 2.6 * Math.sqrt(Math.max(0, 1 - (x / half) ** 2)) * (0.75 + 0.25 * Math.sin(x / 7 + from * 3));
      eachPixel(62, 17, (x, y) => {
        // How far below the middle of the wave: the ribbon lies about that, a thinner one 6 below it, and a haze around both.
        const off = y + 2 - Math.sin(x / turn * Math.PI + from) * tall - x * lean;
        const thickness = thick(x);
        const isUpper = off < -thickness * 0.15;
        const around = HAZES.find(([reach]) => Math.abs(x) <= half + reach && Math.abs(off - 2) <= thick(x * half / (half + reach)) + reach * 2 / 3);
        if (Math.abs(x) <= half && off >= -thickness - 0.25 && off <= thickness * 0.8 + 0.25) put(x, y, isUpper ? light : middle, strength * (isUpper ? 1 : 0.88));
        else if (Math.abs(x - 5) <= half * 0.72 && Math.abs(off - 6) <= thick(x - 5) * 0.35 + 0.25) put(x, y, dark, strength * 0.6);
        else if (around) put(x, y, haze, around[1] * strength / STRENGTHS[0]);
      });
    },
  },
  puffs: {
    apart: [42, 31],
    spreads: 1,
    behind: 0.25,
    draw: (put, chance, [light, middle = light, dark = middle, rim]) => {
      const [count, long] = [4 + Math.floor(chance(1) * 4), 0.45 + chance(2) * 0.5];
      const balls = Array.from({ length: count }, (_, k) => {
        const along = k / (count - 1) * 2 - 1;
        return { middle: along * 19 * long, r: (10 - along ** 2 * 6 + chance(10 + k) * 3) * long };
      });
      /** How light the cloud is, from 0 to 1; below 0 off it. */
      const lightAt = (x: number, y: number) => (y > 2 ? -1 : Math.max(...balls.map(({ middle, r }) => {
        const [dx, dy] = [x - middle, y + r * 0.35];
        return dx * dx + dy * dy * 1.25 > r * r ? -1 : 1 - Math.min(1, ((dx + r * 0.35) ** 2 + (dy + r * 0.45) ** 2 * 1.3) / (r * r * 1.9));
      })));
      eachPixel(41, 26, (x, y) => {
        if (lightAt(x - 7, y - 9) >= 0) put(x, y, SHADOW, 0.2);
        const lit = lightAt(x, y + 4);
        if (lit < 0) return;
        const isEdge = [lightAt(x + 1, y + 4), lightAt(x - 1, y + 4), lightAt(x, y + 5), lightAt(x, y + 3)].some(beside => beside < 0);
        put(x, y, rim && lightAt(x, y + 5) < 0 ? rim : lit > 0.62 ? light : lit > 0.34 ? middle : dark, isEdge ? 0.6 : 0.9);
      });
    },
  },
  streaks: {
    apart: [42, 31],
    spreads: 1,
    behind: 0.5,
    draw: (put, chance, [light, middle = light, dark = middle, rim = dark]) => {
      const [lines, long] = [3 + Math.floor(chance(1) * 3), 0.65 + chance(2) * 0.6];
      for (let line = 0; line < lines; line++) {
        const [half, from] = [(18 + chance(10 + line) * 22) * long, Math.round((chance(20 + line) - 0.5) * 34 * long)];
        for (let x = -Math.round(half); x <= half; x++) {
          const thick = 2.3 * long * (1 - (x / half) ** 2) * (0.5 + noise((from + x) / 7, line, 10));
          const y = Math.round((line - lines / 2) * 3.4 + Math.sin((from + x) / 9 + line) * 1.2);
          for (let off = -Math.round(thick); off <= thick; off++) put(from + x, y + off, off < -thick * 0.3 ? light : off < thick * 0.4 ? middle : dark, 0.62);
          put(from + x, y + Math.round(thick), rim, 0.55);
        }
      }
    },
  },
  rain: {
    apart: [12, 12],
    spreads: 0,
    behind: 0,
    draw: (put, chance, colors) => strewn(5, chance, (x, y, kind) => dots(put, DROP, x, y - 3, { d: [one(colors, kind), 0.55] })),
  },
  snow: {
    apart: [12, 12],
    spreads: 0,
    behind: 0,
    draw: (put, chance, [flake, under = SHADOW]) => strewn(4, chance, (x, y, kind) => dots(put, one(FLAKES, kind), x, y, { f: [flake, 1], u: [under, 0.5] })),
  },
  smoke: {
    apart: [18, 16],
    spreads: 0,
    behind: 0,
    draw: (put, chance, [light, dark = light]) => {
      for (let t = 0; t < 14; t++) {
        const [r, x, y] = [1.4 + t * 0.17, Math.round(t * 0.75 + Math.sin(t / 3 + chance(1) * 6) * 1.6), Math.round(8 - t * 1.15)];
        eachPixel(4, 4, (dx, dy) => dx * dx + dy * dy <= r * r && put(x + dx, y + dy, dx + dy < 0 ? light : dark, 0.36 * (1 - t / 15)));
      }
    },
  },
  birds: { apart: [19, 15], spreads: 0.6, behind: 0, draw: (put, chance, colors) => flying(put, one(BIRDS, chance(1)), colors) },
  drones: { apart: [19, 15], spreads: 0.6, behind: 0, draw: (put, _, colors) => flying(put, DRONE, colors) },
  lights: {
    apart: [15, 14],
    spreads: 0.4,
    behind: 0,
    draw: (put, chance, colors) => {
      const color = one(colors, chance(1));
      dots(put, LIGHT, -2, -2, { l: [color, 1, true], a: [color, 0.2, true] });
    },
  },
};

/** The one of `list` that `chance`, from 0 to 1, falls on. */
export function one<T>(list: readonly T[], chance: number): T {
  return list[Math.floor(chance * list.length)];
}

/** Calls `visit` for every pixel up to `w` and `h` off the middle. */
function eachPixel(w: number, h: number, visit: (x: number, y: number) => void): void {
  for (let y = -h; y <= h; y++) {
    for (let x = -w; x <= w; x++) visit(x, y);
  }
}

/** Calls `draw` for `count` places in half a cell around the middle, each with a chance of its own for what is there. */
function strewn(count: number, chance: (k: number) => number, draw: (x: number, y: number, kind: number) => void): void {
  for (let k = 0; k < count; k++) draw(Math.round(chance(k) * 12 - 6), Math.round(chance(k + 10) * 12 - 6), chance(k + 20));
}

/** Puts `rows` of dots with their upper left one at `x`, `y`, each in the colour and as strong as `inks` has it by its letter. */
function dots(put: Put, rows: string, x: number, y: number, inks: Readonly<Record<string, readonly [color: Rgb, share: number, shines?: boolean]>>): void {
  rows.split('|').forEach((row, j) => [...row].forEach((dot, i) => {
    if (dot in inks) put(x + i, y + j, ...inks[dot]);
  }));
}

/** Something that flies: its `rows` with its shadow on the ground, and darker below; its lamps shine where they have a colour of their own. */
function flying(put: Put, rows: string, [body, under = SHADOW, light]: readonly Rgb[]): void {
  dots(put, rows, 1, 5, { b: [SHADOW, 0.28], l: [SHADOW, 0.28] });
  dots(put, rows, -3, -3, { b: [under, 0.65], l: [under, 0.65] });
  dots(put, rows, -3, -4, { b: [body, 1], l: [light ?? body, 1, light !== undefined] });
}

/** What floats over a terrain, made ready to draw. */
export interface AboveLook {
  /** The same for terrains with the same thing over them, which has no border where they touch. */
  readonly key: string;
  /** Tells its places and its pictures from those of another. */
  readonly salt: number;
  readonly rule: AboveRule;
  /** How many of its places have one, from 0 to 1. */
  readonly share: number;
  /** What each of them is drawn with one of, all of one size. */
  readonly pictures: readonly PropSprite[];
}

/** How many pictures of one thing a map has. */
const PICTURES = 16;

/** `above` in `ink`, at `side` pixels a cell. */
export function aboveLook({ kind, amount, colors }: TileAbove, ink: Ink, side: number): AboveLook {
  const rule = ABOVE[kind];
  const inked = colors.map(ink);
  const key = JSON.stringify([kind, amount, inked]);
  let [across, down] = [0, 0];
  const drawn = Array.from({ length: PICTURES }, (_, n) => {
    const pixels: Parameters<Put>[] = [];
    rule.draw((x, y, color, share, shines) => {
      [across, down] = [Math.max(across, Math.abs(x)), Math.max(down, Math.abs(y))];
      pixels.push([x, y, color, share, shines]);
    }, k => hash(n, k, 9), inked);
    return pixels;
  });
  return {
    key,
    salt: [...key].reduce((sum, char) => Math.imul(sum, 31) + char.charCodeAt(0) | 0, 7),
    rule,
    share: amount / MAX_LEVEL,
    pictures: drawn.map(dots => {
      const pixels = emptyPixels(2 * across + 2, 2 * down + 2);
      let lit: Pixels | null = null;
      for (const [x, y, color, share, shines] of dots) {
        const at = (y + down + 1) * pixels.width + x + across + 1;
        layOver(pixels, at, color, share);
        if (shines) layOver(lit ??= emptyPixels(pixels.width, pixels.height), at, color, share);
        else if (lit) hideLight(lit, at, share);
      }
      return atSide({ pixels, rim: 0, lit }, side);
    }),
  };
}
