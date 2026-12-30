import { put, type Canvas, type Rock } from './climb-canvas.js';
import { OPEN, insideOf, type Cover } from './climb-strip.js';
import type { Stop } from './climb-ways.js';
import { farFrom } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { glowAt } from './tile-lights.js';
import type { TileLook } from './tile-look.js';
import { noise } from './tile-noise.js';
import { mixed, type Rgb } from './tile-pixels.js';
import { SHADE } from './tile-summits.js';
import { BANK, WASH, bankAt, washAt } from './tile-water.js';

/** How dark the shade of the mountains over a water is, and how much of it lies on the pixel right below them and on the next. */
const SHADED = { dark: 0.45, first: 0.85, second: 0.4 } as const;
/** The white along the rocks and on the waves between them: from which noise on there is some, and how white it is. */
const FOAM = { salt: 156, shore: { from: 0.3, white: 0.85 }, wave: { from: 0.8, white: 0.6 } } as const;
/** How far among the mountains, of 1, the bank that a water has on flat land is all gone under the rocks. */
const NO_BANK = 0.75;

/** What a water has of its bank where it comes in from flat land, by pixel. */
export interface Bank {
  /** How much of it is left, from 0 to 1. */
  readonly leftAt: (at: number) => number;
  /** How far the land over it is, in pixels as close by, more by as much as the bank is narrower than on flat land; infinite far off. */
  readonly lip: Float32Array;
}

/** A water between mountains in the picture of its cell, which goes on in the `others` there; its bank null for none. */
export interface Stream {
  readonly water: Cover;
  readonly others: Cover;
  readonly look: TileLook;
  readonly rock: Rock;
  readonly bank: Bank | null;
}

/** The bank of a water along `stops`, in cells, on `to`: by where that and the `others` are, and what `terrainAt` has of `looks` at a pixel of the map; null where none of it comes near flat land. */
export function bankOf({ pixels: { width, height }, left, top, unit }: Canvas, { water, others }: Pick<Stream, 'water' | 'others'>, stops: readonly Stop[], side: number, looks: readonly TileLook[], terrainAt: (px: number, py: number) => number): Bank | null {
  if (stops.every(({ weight }) => insideOf(weight) >= NO_BANK)) return null;
  const spots = stops.map(({ x, y, weight }) => ({ x: x * side - left, y: y * side - top, share: Math.max(0, 1 - insideOf(weight) / NO_BANK) }));
  const leftAt = (at: number) => {
    const [x, y] = [at % width + 0.5, Math.floor(at / width) + 0.5];
    let share = 0;
    let least = Infinity;
    for (const spot of spots) {
      const square = (x - spot.x) ** 2 + (y - spot.y) ** 2;
      if (square >= least) continue;
      share = spot.share;
      least = square;
    }
    return share;
  };
  const lip = new Float32Array(width * height).fill(Infinity);
  /** By pixel: 1 for land, 2 for what is none, 0 for one not looked at yet. */
  const known = new Uint8Array(width * height);
  const isLand = (at: number) => {
    if (known[at] === 0) {
      const of = water.isCovered(at) || others.isCovered(at) ? UNSEEN : terrainAt(left + at % width, top + Math.floor(at / width));
      known[at] = of === UNSEEN || looks[of].liquid ? 2 : 1;
    }
    return known[at] === 1;
  };
  const farToLand = nearestWithin((BANK.thinFoam + 2 * WASH.width) * unit, width, height, isLand);
  for (let at = 0; at < width * height; at++) {
    const share = water.isCovered(at) ? leftAt(at) : 0;
    if (share > 0) lip[at] = farToLand(at % width, Math.floor(at / width)) / unit + BANK.foot * (1 - share);
  }
  return { leftAt, lip };
}

/** Tells how far the edge of the nearest pixel that `is` one, by its index in a picture, is from the middle of another; infinite where that is more than `most`. */
function nearestWithin(most: number, width: number, height: number, is: (at: number) => boolean): (i: number, j: number) => number {
  const room = Math.ceil(most);
  const across = 2 * room + 1;
  const steps = Array.from({ length: across * across }, (_, k) => ({ x: k % across - room, y: Math.floor(k / across) - room }))
    .map(step => ({ ...step, far: farFrom(step, { x: 0, y: 0 }) - 0.5 })).filter(({ far }) => far > 0 && far <= most).sort((a, b) => a.far - b.far);
  return (i, j) => steps.find(({ x, y }) => i + x >= 0 && i + x < width && j + y >= 0 && j + y < height && is((j + y) * width + i + x))?.far ?? Infinity;
}

/** Draws a water in a frame of moving water: in the shade of the mountains along the north, white here and there along its rocks, with a dark line of those around it but where it goes over into flat land, from where its bank comes in under them. The line around the others is drawn with them: here it would lie on what stands in front of them. */
export function drawWater(to: Canvas, { water, others, look, rock, bank }: Stream, frame: number): void {
  const { pixels: { width, height }, left, top, unit } = to;
  const isIn = (i: number, j: number) => i >= 0 && j >= 0 && i < width && j < height;
  const isOwn = (i: number, j: number) => isIn(i, j) && water.isCovered(j * width + i);
  const isRock = (i: number, j: number) => !isIn(i, j) || !(water.isCovered(j * width + i) || others.isCovered(j * width + i) || water.mask[j * width + i] & OPEN);
  const shade = mixed(look.base, SHADE, SHADED.dark);
  /** The colour of a pixel by the rocks around it. */
  const amongRocks = (i: number, j: number): Rgb => {
    const [x, y] = [Math.floor((left + i + 0.5) / unit), Math.floor((top + j + 0.5) / unit)];
    const color = look.ground(x, y, frame);
    if (isRock(i, j - 1)) return mixed(color, shade, SHADED.first);
    if (unit === 1 && isRock(i, j - 2)) return mixed(color, shade, SHADED.second);
    const wash = washAt(left + i, top + j, frame);
    if (isRock(i, j + 1) || isRock(i - 1, j) || isRock(i + 1, j)) return noise(x / 2.2, y / 2.2, FOAM.salt) > FOAM.shore.from - wash * WASH.gaps ? mixed(color, look.bank.foam, FOAM.shore.white) : color;
    return noise(x / 5, (y - wash) / 1.4, FOAM.salt) > FOAM.wave.from ? mixed(color, look.bank.foam, FOAM.wave.white) : color;
  };
  for (let j = 0; j < height; j++) {
    for (let i = 0; i < width; i++) {
      const at = j * width + i;
      if (!water.isCovered(at)) {
        if (!isRock(i, j)) continue;
        if (isOwn(i, j + 1)) put(to, at, rock.line);
        else if (isOwn(i, j - 1) || isOwn(i - 1, j) || isOwn(i + 1, j)) put(to, at, rock.dim);
        continue;
      }
      const color = amongRocks(i, j);
      const onBank = bank && bankAt(look.bank, bank.lip[at], left + i, top + j, frame);
      put(to, at, onBank ? mixed(bank.lip[at] < BANK.foot ? rock.dim : color, onBank, bank.leftAt(at)) : color);
    }
  }
}

/** Draws how strongly a water shines, as the alpha of its colour, with its glow on what is around it: as far as on the bank that it has on flat land. */
export function shineOf(to: Canvas, { water, others, look: { shining, base }, bank }: Stream): void {
  if (!shining) return;
  const { pixels: { width, height }, left, top, unit } = to;
  const farToWater = nearestWithin(BANK.foot * unit, width, height, at => water.isCovered(at));
  for (let at = 0; at < width * height; at++) {
    const [i, j] = [at % width, Math.floor(at / width)];
    let strength = 0;
    if (water.isCovered(at)) {
      const lip = bank?.lip[at] ?? Infinity;
      strength = lip < BANK.foot ? glowAt(BANK.foot - lip) : shining(Math.floor((left + i + 0.5) / unit), Math.floor((top + j + 0.5) / unit));
    } else if (!others.isCovered(at)) {
      const far = farToWater(i, j) / unit;
      const past = far < BANK.foot && bank ? far + BANK.foot * bank.leftAt(at) : far;
      if (past < BANK.foot) strength = glowAt(past);
    }
    if (strength > 0) put(to, at, base, strength * 255);
  }
}
