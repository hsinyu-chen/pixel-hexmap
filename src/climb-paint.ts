import { put, type Canvas, type Rock } from './climb-canvas.js';
import { OPEN, SHADED, type Cover } from './climb-strip.js';
import { isMarked } from './tile-bands.js';
import type { Rise } from './tile-cut.js';
import type { TileLook } from './tile-look.js';
import { hash, noise } from './tile-noise.js';
import { lightness, mixed, type Rgb } from './tile-pixels.js';
import { CELL_SIDE } from './tile-recipe.js';
import { LIGHT, SHADE } from './tile-summits.js';
import { clamp } from './tile-values.js';

/** How deep the rock that a way lies in falls off below it, in cells. */
const BED_DEEP = 0.38;
const SALT = { ragged: 155, bed: 156, stone: 157, rim: 158, tone: 159, verge: 160, grit: 164, pebble: 165, cliff: 166, rubble: 167, join: 168 } as const;

/** How a way is drawn: how dark it is in the shade, and along the side it is cut in; the share of its other side that stones lie over; the share of the rest of that that is not bright, and how bright the rest is, up close and from further away. */
const WAY = { shaded: 0.14, inner: 0.5, stones: 0.22, gaps: 0.28, rim: 0.62, farGaps: 0.12, farRim: 0.75 } as const;
/** The earth that has slid over the lower edge of a way: how much of the width of the way it covers and how far it lies below that, in pixels at {@link CELL_SIDE} a cell, both on the average; how long its waves are, and how much of it there is between two; from how far south an edge looks on it lies there, and there is as much as ever; how warm and how bright it is; how much of it is stones. */
const VERGE = { over: 0.25, below: 1.6, wave: 6, least: 0.35, south: [0.12, 0.45], warm: 0.34, bright: 190, stones: 0.16 } as const;
/** The rock over a way: how high it stands at least and at most, how much higher or lower one part of it is than the next, and how wide each is, in pixels at {@link CELL_SIDE} a cell; how dark its parts are; how much of its bright top is missing; and how many of the edges between its parts are cracks, and as many bright. */
const CLIFF = { least: 6, most: 14, steps: 3, wide: 4, tones: [0.28, 0.46, 0.62], gaps: 0.35, cracks: 0.22 } as const;
/** How far over the upper edge of a way that goes at most, in the same pixels. */
export const CLIFF_TOP = CLIFF.most + CLIFF.steps;
/** How far below its lower edge the earth on that goes at most, in the same pixels. */
export const VERGE_REACH = VERGE.below * 2;
/** How far off another a colour is that is as hard to tell from it as the same one, and one that is easy to tell from it, and how much lighter a way of the colour of the rock gets. */
const APART = { least: 20, enough: 70, lift: 0.2 } as const;
/** From how far among the mountains on, of 1, a way that comes in from flat land has all that lies along one there. */
const NEAR_FLAT = 0.5;
/** How far before the edge of a way of another kind one goes over into it, in pixels at {@link CELL_SIDE} a cell. */
const JOIN = 5;
/** The stone along the edge of a way, and the earth. */
const PALE: Rgb = [232, 232, 226];
const EARTH: Rgb = [206, 164, 108];

/** What is around a way in the picture of its cell. */
export interface Around {
  /** The other ways there, and those of them of its own kind and of others, null for none. */
  readonly others: Cover;
  readonly alike: Cover;
  readonly unlike: Cover | null;
  /** Whether a pixel of the picture is one of a water, on which no rock of the way lies. */
  readonly isWet: (at: number) => boolean;
  /** Whether a pixel of the picture is on a marking of one of its own kind that lies flat; null where none does. */
  readonly isOnFlatMark: (at: number) => boolean | null;
}

/** A way of another kind, on top of the one drawn, which goes over into it. */
export interface Joined {
  readonly cover: Cover;
  readonly look: TileLook;
}

/** Draws the rock that a way lies in where no mountain carries it: rough, the further off the way and the nearer to flat land the less of it, and lit from the west. It stays off the other ways, and off what lies right beside those, which is drawn with them: it would lie on what stands in front of them. */
export function drawBed(to: Canvas, way: Cover, { others, isWet }: Around, rise: Rise | null, rock: Rock): void {
  const { pixels: { width, height }, left, top, unit } = to;
  /** Where the slope below faces: -1 to the light in the west, 1 to the east. */
  const facing = typeof rise === 'number' ? -rise : 0;
  for (let at = 0; at < width * height; at++) {
    const off = way.off[at];
    const far = Math.abs(off);
    if (off === Infinity || others.isCovered(at)) continue;
    const offOthers = Math.abs(others.off[at]);
    if (offOthers < far && offOthers - others.edgeAt(at).half < 2 * VERGE.below * unit) continue;
    const [x, y] = [(left + at % width) / unit, (top + Math.floor(at / width)) / unit];
    const { half, inside, buried } = way.edgeAt(at);
    const past = Math.max(0, far - half);
    // What has come down over the end of a way is one slope with that below it.
    const isAbove = off > 0 && buried < 0.5;
    const reach = Math.min(1, inside / NEAR_FLAT) * BED_DEEP * CELL_SIDE * unit * (isAbove || facing === 0 ? 0.5 : 1) * (0.2 + 1.2 * noise(x / 5, y / 5, SALT.ragged));
    if (past >= reach || isWet(at)) continue;
    const dark = isAbove ? 0.5 : 0.24 + 0.2 * facing;
    const color = past > 0 && past <= 1.5 * unit && isAbove ? rock.line : mixed(rock.color, SHADE, dark + 0.12 * Math.round(2 * noise(x / 3, y / 5, SALT.bed) - 1));
    put(to, at, color, past < reach * 0.6 ? 255 : 130);
  }
}

/**
 * Draws a way on a mountain: in the shade of that along the side it is cut in, with a broken bright rim and stones of the slope over it along the other, earth that has slid over its lower
 * edge, and a face of rock over its upper one. The last two are not on a bridge. All of that comes in little by little from where the way lies on flat land, whose edges stay to be seen there.
 */
export function drawWay(to: Canvas, way: Cover, { others, alike, unlike, isWet, isOnFlatMark }: Around, joined: Joined | null, look: TileLook, rock: Rock, isBridge: boolean): void {
  const { pixels: { width, height }, left, top, unit } = to;
  const isOnWay = (i: number, j: number) => i >= 0 && j >= 0 && i < width && j < height && (way.isCovered(j * width + i) || others.isCovered(j * width + i));
  const isAround = (i: number, j: number, by: number) => isOnWay(i, j - by) && isOnWay(i, j + by) && isOnWay(i - by, j) && isOnWay(i + by, j);
  const toneAt = toneOf(look, rock, joined, unit);
  /** Whether a pixel is on a marking: one along the nearest of the ways of its kind, or, past the side of the cell of that, one of the flat way that goes on there. */
  const isOnMark = (at: number, i: number, j: number): boolean => {
    const { mark } = (Math.abs(alike.off[at]) < Math.abs(way.off[at]) ? alike : way).edgeAt(at);
    if (!mark || !look.band) return false;
    const [dx, dy] = [left + i + 0.5 - mark.x, top + j + 0.5 - mark.y];
    const past = dx * mark.alongX + dy * mark.alongY;
    const along = mark.along + past * mark.perPixel;
    const isOnFlat = along < 0 || along > 1 ? isOnFlatMark(at) : null;
    if (isOnFlat !== null) return isOnFlat;
    const [offX, offY] = [dx - past * mark.alongX, dy - past * mark.alongY].map(off => off / unit / CELL_SIDE);
    return isMarked(look.band, offX, offY, () => clamp(along, 0, 1));
  };
  const line = look.band?.line;
  const [rimGaps, rim] = unit < 1 ? [WAY.farGaps, WAY.farRim] : [WAY.gaps, WAY.rim];
  /** The colour of a pixel of the way itself; null where the flat land under it shows. */
  const wayAt = (at: number, i: number, j: number): Rgb | null => {
    const [x, y] = [Math.floor((left + i + 0.5) / unit), Math.floor((top + j + 0.5) / unit)];
    const { half, inside } = way.edgeAt(at);
    const isEdge = !isAround(i, j, 1);
    const isByEdge = isEdge || (unit === 1 && !isAround(i, j, 2));
    const own = line && isOnMark(at, i, j) ? line : null;
    if (way.mask[at] & OPEN) return isByEdge ? null : own ?? look.ground(x, y, 0);
    const near = Math.min(1, inside / NEAR_FLAT);
    const tone = own ?? toneAt(x, y, inside, at);
    const plain = way.mask[at] & SHADED ? mixed(tone, SHADE, WAY.shaded * inside) : tone;
    if (way.off[at] > 0) {
      if (isEdge) return mixed(plain, SHADE, WAY.inner * near);
      return isByEdge && half - way.off[at] < 2 ? mixed(plain, SHADE, WAY.inner / 2 * near) : plain;
    }
    if (!isEdge) return plain;
    const stone = noise(x / 2.3, y / 2.3, SALT.stone);
    if (stone > 1 - WAY.stones * near) return stone > 1 - WAY.stones * 0.6 ? rock.lit : rock.dim;
    return noise(x / 4, y / 4, SALT.rim) > rimGaps ? mixed(plain, PALE, rim * near) : plain;
  };
  const earthAt = earthOf(look, rock, unit);
  const cliffAt = cliffOf(rock, unit);
  const rubbleAt = rubbleOf(rock, unit);
  for (let i = 0; i < width; i++) {
    /** The nearest pixel of a way below, and the row it is in. */
    let [foot, footRow] = [-1, height];
    for (let j = height - 1; j >= 0; j--) {
      const at = j * width + i;
      const isOwn = way.isCovered(at);
      const isWayHere = isOwn || others.isCovered(at);
      if (isWayHere) [foot, footRow] = [at, j];
      if (isWayHere && !isOwn) continue;
      const beside = isOwn ? alike : others;
      const near = Math.abs(beside.off[at]) < Math.abs(way.off[at]) ? beside : way;
      const earth = isBridge || way.mask[at] & OPEN || (isOwn && unlike?.isCovered(at)) ? null : earthAt(left + i, top + j, near, at);
      if (isOwn) {
        const color = rubbleAt(left + i, top + j, way.edgeAt(at).buried, earth ?? wayAt(at, i, j));
        if (color) put(to, at, color);
      } else if (earth) {
        if (near === way && !isWet(at)) put(to, at, earth);
      } else if (!isBridge && foot >= 0 && way.isCovered(foot) && !(way.mask[foot] & OPEN)) {
        const { inside, buried } = way.edgeAt(foot);
        const rockHere = cliffAt(left + i, top + j, footRow - j, inside * (1 - buried));
        if (rockHere && !isWet(at)) put(to, at, rockHere);
      }
    }
  }
}

/** The end of a way under what has come down over it: the colour of a pixel of which `buried` of what is there is hidden, first by earth and stones here and there, then by the rock around it, with null for that. */
function rubbleOf(rock: Rock, unit: number): (px: number, py: number, buried: number, color: Rgb | null) => Rgb | null {
  const [body, stone, dark] = [mixed(rock.color, EARTH, VERGE.warm), mixed(rock.lit, LIGHT, 0.2), mixed(rock.color, SHADE, 0.5)];
  return (px, py, buried, color) => {
    if (buried === 0) return color;
    const [x, y] = [(px + 0.5) / unit, (py + 0.5) / unit];
    const share = buried * 1.3 - noise(x / 3, y / 2.5, SALT.rubble);
    if (share < 0) return color;
    if (share > 0.4) return null;
    const isStone = (row: number) => hash(Math.floor((px + row) / 2), row, SALT.rubble) < 0.3;
    return isStone(py) ? stone : isStone(py - 1) ? dark : body;
  };
}

/** The rock that stands upright where a way is cut into its mountain, in the shade below its bright top and in parts of which each stands out a little more or less: the colour of a pixel `up` pixels over the upper edge of the way, `inside` as far among the mountains; null over its top. */
function cliffOf(rock: Rock, unit: number): (px: number, py: number, up: number, inside: number) => Rgb | null {
  const tones = CLIFF.tones.map(share => mixed(rock.color, SHADE, share));
  const edgeOf = (n: number) => (n + (hash(n, 0, SALT.cliff) - 0.5) * 0.9) * CLIFF.wide;
  return (px, py, up, inside) => {
    if (up > CLIFF_TOP * unit) return null;
    const [x, y] = [(px + 0.5) / unit, (py + 0.5) / unit];
    let n = Math.floor(x / CLIFF.wide);
    if (edgeOf(n) > x) n--;
    else if (edgeOf(n + 1) <= x) n++;
    const swell = clamp((noise(x / 14, y / 14, SALT.cliff) - 0.2) * 1.6, 0, 1);
    const high = Math.round(inside * unit * (CLIFF.least + (CLIFF.most - CLIFF.least) * swell + (hash(n, 1, SALT.cliff) - 0.5) * CLIFF.steps));
    if (up > high) return null;
    if (up === high) return hash(Math.floor(x / 2), n, SALT.cliff) < CLIFF.gaps ? rock.color : rock.lit;
    if (up === 1) return rock.line;
    const [chance, reach] = [hash(n, 4, SALT.cliff), hash(n, 3, SALT.cliff)];
    if (unit === 1 && x - edgeOf(n) < 1 && chance < 2 * CLIFF.cracks && up > high * (reach - 0.4) && up < high * (reach + 0.4)) return chance < CLIFF.cracks ? rock.line : rock.face;
    // Darker towards the way, and a bed here and there that stands out.
    const tone = 2 * noise(x / 7, y / 7, SALT.tone) + (up < high * 0.45 ? 0.8 : 0) - (noise(x / 4, y / 1.5, SALT.stone) > 0.6 ? 1 : 0);
    return tones[clamp(Math.floor(tone), 0, tones.length - 1)];
  };
}

/** The earth and stones that have slid over the lower edge of a way in waves: the colour of a pixel, by the edge of `near` there; null where nothing lies. */
function earthOf({ base }: TileLook, rock: Rock, unit: number): (px: number, py: number, near: Cover, at: number) => Rgb | null {
  const body = mixed(rock.color, EARTH, VERGE.warm);
  // Lighter than the rock, so that it draws the line of the way, but not than a pale way.
  const bright = lightness(base) > 170 ? Math.min(VERGE.bright, lightness(base) - 45) : VERGE.bright;
  const rim = mixed(body, LIGHT, clamp((bright - lightness(body)) / (255 - lightness(body)), 0, 0.8));
  const [dark, stone] = [mixed(body, SHADE, 0.38), mixed(rock.lit, LIGHT, 0.3)];
  return (px, py, near, at) => {
    const { half, south, inside, buried } = near.edgeAt(at);
    const share = clamp((south - VERGE.south[0]) / (VERGE.south[1] - VERGE.south[0]), 0, 1) * inside * (1 - buried);
    const past = Math.abs(near.off[at]) - half;
    if (share === 0 || past > VERGE_REACH * unit) return null;
    const [x, y] = [px / unit / VERGE.wave, py / unit / VERGE.wave];
    const swell = clamp((noise(x, y, SALT.verge) - 0.25) * 2, 0, 1);
    const over = share * 2 * half * VERGE.over * (VERGE.least + 2 * (1 - VERGE.least) * swell);
    const below = share * VERGE.below * unit * 2 * noise(x, y, SALT.pebble);
    if (past < -over || past > below) return null;
    if (past < 1 - over) return rim;
    // Stones two pixels wide, with their shade under them.
    const isStone = (row: number) => unit === 1 && hash(Math.floor((px + row) / 2), row, SALT.grit) < VERGE.stones;
    if (isStone(py)) return stone;
    if (isStone(py - 1)) return dark;
    return past > below - 1 && hash(px, py, SALT.grit) < 0.6 ? dark : body;
  };
}

/** How hard it is to tell a colour from another: from 0 to 1. */
function likeness(color: Rgb, other: Rgb): number {
  const off = Math.hypot(...color.map((part, k) => part - other[k]));
  return 1 - clamp((off - APART.least) / (APART.enough - APART.least), 0, 1);
}

/** The colours of a way on a mountain, `inside` as far among them: its own, lighter where it is hard to tell from the rock or from that in the shade, and here and there those of the one it is `joined` to, the nearer to that the more. */
function toneOf({ base, rim, ground }: TileLook, rock: Rock, joined: Joined | null, unit: number): (x: number, y: number, inside: number, at: number) => Rgb {
  const lift = APART.lift * likeness(base, rock.color);
  // On one as dark as the shade over it even the dark line between them does not show.
  const lost = likeness(base, rock.dim) * likeness(base, rock.line);
  const own = (x: number, y: number, inside: number) => mixed(mixed(ground(x, y, 0), rim, lost * inside), PALE, lift * inside);
  if (!joined) return own;
  const { cover } = joined;
  const other = toneOf(joined.look, rock, null, unit);
  return (x, y, inside, at) => {
    const past = (Math.abs(cover.off[at]) - cover.edgeAt(at).half) / unit;
    return noise(x / 1.8, y / 1.8, SALT.join) > past / JOIN ? other(x, y, inside, at) : own(x, y, inside);
  };
}
