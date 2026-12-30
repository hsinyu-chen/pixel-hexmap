import type { Facing } from './bridge-line.js';
import type { BridgeParts } from './bridge-parts.js';
import type { Stretch } from './bridge-stretch.js';
import { SIGN } from './library/bridge-parts.js';
import { LIT, type BridgeLook } from './tile-look.js';
import { BLACK, mixed, type Rgb } from './tile-pixels.js';
import type { Drawn } from './tile-sprite.js';

/** Something like a wall or a beam that stands on or over a bridge, over all places from `from` to `to` along it that are no further than `half` off its middle. */
export interface Solid {
  readonly from: number;
  readonly to: number;
  readonly half: number;
  /** How far off the middle of the bridge its own is; 0 without it. */
  readonly middle?: number;
  /** How high over the water it begins, and ends `at` a place and `off` the middle. */
  readonly low: number;
  readonly high: (at: number, off: number) => number;
  readonly top: (at: number, off: number) => Rgb;
  /** Its side at a height. */
  readonly face: (at: number, off: number, up: number) => Rgb;
}

export type Spot = readonly [at: number, off: number, up: number];

/** A stretch that is being furnished: what is put there stands on its deck, or `up` over the water. */
export interface Site {
  readonly stretch: Stretch;
  readonly look: BridgeLook;
  readonly parts: BridgeParts;
  /** Half the width of the deck. */
  readonly half: number;
  readonly facingAt: (at: number) => Facing;
  /** Whether the bridge goes on past a gate house at a place as it came to it. */
  readonly isStraightAt: (at: number) => boolean;
  /** Whether a place is in a cell to keep clear, where nothing stands but what is there at an end and what holds the bridge. */
  readonly isKeptClear: (at: number) => boolean;
  /** Puts a picture with its foot `off` the middle of the bridge at a place along it. */
  readonly put: (picture: Drawn, at: number, off: number, up?: number) => void;
  readonly build: (solid: Solid) => void;
  /** Draws a line that hides `share` of what is behind it; all of that without one. */
  readonly line: (from: Spot, to: Spot, color: Rgb, share?: number) => void;
}

/** Puts a picture on both sides at `at`; nothing where the bridge has none. */
export function putBeside({ half, put }: Site, picture: Drawn | null, at: number, off = half - 0.5, up?: number): void {
  if (picture) for (const side of [-1, 1]) put(picture, at, side * off, up);
}

/** Which of the characters, tiles or stones across the way one `off` the middle is on, counted from off the bridge. */
const across = (off: number, wide = 1) => Math.floor((off + 40) / wide);

/** A wall over the way, between two towers. */
function putWall({ build, half, stretch: { deckAt, colors: { body, light, dark, outline } } }: Site, at: number, isCrenellated: boolean): void {
  const deck = deckAt(at);
  build({
    from: at - 1.6, to: at + 1.6, half: half + 1, low: deck + 11,
    high: (_, off) => deck + (!isCrenellated || across(off, 2) % 2 === 0 ? 17.5 : 16),
    top: place => (Math.abs(place - at) < 0.8 ? light : body),
    face: (_, off, up) => (up < deck + 12 ? outline : up > deck + 16 ? light : Math.floor(up) % 3 === 0 || Math.abs(off) < 1 ? dark : body),
  });
}

/** A flat beam over the way, with a sign along it in the colour `mark`. */
function putBeam({ build, half, stretch: { deckAt, colors: { outline } } }: Site, at: number, low: number, high: number, color: Rgb, mark: Rgb | null): void {
  const deck = deckAt(at);
  build({
    from: at - 1.2, to: at + 1.2, half: half + 1.5, low: deck + low, high: () => deck + high, top: () => mixed(color, LIT, 0.3),
    face: (_, off, up) => (up < deck + low + 1 || up > deck + high - 0.9 ? outline : mark && Math.abs(off) < half - 2 && across(off) % 3 !== 0 ? mark : color),
  });
}

interface Roof {
  /** Half its length along the bridge and half its width across that. */
  readonly long: number;
  readonly wide: number;
  readonly low: number;
  readonly rises: number;
}

/** A roof of tiles over the way with its ridge across that, its eaves turned up. */
function putRoof({ build, stretch: { colors: { outline, roof } } }: Site, at: number, { long, wide, low, rises }: Roof): void {
  build({
    from: at - long, to: at + long, half: wide, low,
    high: (place, off) => low + 1.5 + rises * (1 - Math.abs(place - at) / long) + Math.max(0, Math.abs(off) - wide + 3) * 0.7,
    top: (place, off) => {
      const far = Math.abs(place - at);
      return far > long - 0.8 ? outline : far < 0.7 ? mixed(roof, LIT, 0.5) : mixed(roof, BLACK, (place > at ? 0.2 : 0) + across(off, 1.5) % 2 * 0.2);
    },
    face: (_, off, up) => (up < low + 1.1 ? outline : mixed(roof, BLACK, across(off) % 2 === 0 ? 0.3 : 0.05)),
  });
}

/** A beam with a board in its middle, and carvings along the rest of it. */
function putCarvedBeam({ build, stretch: { colors: { trim, trimDark, outline } } }: Site, at: number, long: number, wide: number, [low, high]: readonly [low: number, high: number], board: Rgb): void {
  build({
    from: at - long, to: at + long, half: wide, low, high: () => high, top: () => trim,
    face: (_, off, up) => (up < low + 0.95 ? outline : Math.abs(off) < 3 ? board : across(off) % 4 === 0 ? trimDark : trim),
  });
}

/** What goes over the way between the posts of a gate, as one sees it from beside the bridge or built over that. */
function putGate(site: Site, at: number): void {
  const { half, parts, put, facingAt, stretch: { deckAt, colors: { inlay, outline } } } = site;
  const deck = deckAt(at);
  if (facingAt(at).isLevel) {
    put(parts.gateRoof, at, half + 2.5, deck + 15);
    return;
  }
  putCarvedBeam(site, at, 1, half + 3.5, [deck + 11, deck + 14], inlay ?? outline);
  putRoof(site, at, { long: 4.4, wide: half + 6, low: deck + 15.5, rises: 3 });
}

/** What goes over the way at an end by what stands beside it. */
const OVER: Readonly<Record<NonNullable<BridgeLook['ends']>, (site: Site, at: number) => void>> = {
  turrets: (site, at) => putWall(site, at, true),
  spires: (site, at) => putWall(site, at, false),
  domes: (site, at) => putWall(site, at, false),
  horns: (site, at) => putWall(site, at, true),
  gates: putGate,
  clocks: (site, at) => putBeam(site, at, 11, 16, site.stretch.colors.trim, site.stretch.colors.inlay),
  posts: (site, at) => putBeam(site, at, 13, 17.5, site.stretch.colors.body, site.stretch.colors.light),
  beacons: (site, at) => putBeam(site, at, 11, 15.5, site.stretch.colors.trim, site.stretch.colors.light),
  scrap: (site, at) => putBeam(site, at, 11, 16, site.stretch.colors.trim, site.stretch.colors.outline),
};

/** How far in from an end what stands there does. */
export const INSIDE = 4;

/** Puts up what a bridge has on both sides where it ends at a shore, and what goes over the way between two of that. */
export function putEnds(site: Site): void {
  const { stretch: { from, to, ends }, half, look, parts } = site;
  if (!look.ends) return;
  for (const [i, at] of [from + INSIDE, to - INSIDE].entries()) {
    if (ends[i] !== 'shore') continue;
    putBeside(site, parts.ends, at, half + 2.5);
    OVER[look.ends](site, at);
  }
}

/** Posts on both sides of the way that carry what goes over it. */
function putPosts({ build, half, stretch: { deckAt, colors: { outline } } }: Site, at: number, long: number, high: number, color: Rgb, dark: Rgb): void {
  const deck = deckAt(at);
  for (const side of [-1, 1]) {
    for (const end of [-1, 1]) {
      const [place, middle] = [at + end * long, side * half];
      build({ from: place - 1.2, to: place + 1.2, middle, half: 1.2, low: deck, high: () => deck + high, top: () => color, face: (_, off) => (off > middle + 0.5 ? dark : off < middle - 0.7 ? outline : color) });
    }
  }
}

/** A gate house with two roofs across the bridge, under which the way goes on. */
function putPavilion(site: Site, at: number): void {
  const { half, build, stretch: { deckAt, colors: { trim, trimDark, outline, lamp, inlay, body } } } = site;
  const deck = deckAt(at);
  putPosts(site, at, 3, 11, trim, trimDark);
  putCarvedBeam(site, at, 3.6, half + 2, [deck + 9.5, deck + 12.5], lamp ?? inlay ?? outline);
  putRoof(site, at, { long: 5.4, wide: half + 5, low: deck + 12.5, rises: 3 });
  build({
    from: at - 2.4, to: at + 2.4, half: half - 2, low: deck + 15.5, high: () => deck + 20.5, top: () => trim,
    face: (_, off) => (Math.floor(off + 41.5) % 3 === 0 ? trimDark : lamp ?? mixed(body, BLACK, 0.4)),
  });
  putRoof(site, at, { long: 4.2, wide: half + 1.5, low: deck + 20.5, rises: 3.5 });
}

/** A dome over the way on four posts. */
function putKiosk(site: Site, at: number): void {
  const { half, parts, build, put, stretch: { deckAt, pixel, colors: { light, body, dark, outline, roof } } } = site;
  const deck = deckAt(at);
  const [long, wide] = [5.4, half + 2];
  putPosts(site, at, long - 1.8, 12, roof, dark);
  build({
    from: at - long, to: at + long, half: wide, low: deck + 11, high: () => deck + 14.5,
    top: (place, off) => (Math.abs(place - at) > long - pixel || Math.abs(off) > wide - pixel ? light : body),
    face: (_, off, up) => (up < deck + 11.9 ? outline : up > deck + 13.6 ? light : across(off) % 2 === 0 ? roof : dark),
  });
  put(parts.dome, at, 0, deck + 14.5);
}

/** What stands over the way in the middle of a bridge of stone, where that is not seen from beside it. */
const MIDDLE = { pavilion: putPavilion, kiosk: putKiosk } as const;

/** Puts up the gate house or the like that the bridge has. */
export function putHouse(site: Site, at: number): void {
  const { look: { middle }, parts, half, facingAt, isKeptClear, put } = site;
  if ((middle !== 'pavilion' && middle !== 'kiosk') || isKeptClear(at)) return;
  if (facingAt(at).isLevel) put(parts.middle!, at, half - 0.5);
  else MIDDLE[middle](site, at);
}

/** Puts up a sign on the pylon at a place: over the way, or on the side of that where one sees the bridge from there. */
export function putSign({ build, half, facingAt, stretch: { colors: { shines, trim, lamp, outline, body } } }: Site, at: number, low: number): void {
  const { isLevel, eastOf } = facingAt(at);
  const wide = SIGN[0].length / 2;
  const paint = (place: number, off: number, up: number): Rgb => {
    const letter = SIGN[SIGN.length - 1 - Math.floor(up - low)]?.[Math.floor(eastOf(place - at, off) + wide)];
    return letter === 'N' ? shines ?? trim : letter === 'n' ? lamp ?? shines ?? trim : mixed(body, BLACK, 0.8);
  };
  const board = { low, high: () => low + SIGN.length, top: () => outline };
  if (isLevel) build({ ...board, from: at - wide, to: at + wide, middle: half + 3.4, half: 0.6, face: paint });
  else build({ ...board, from: at - 1.4, to: at + 1.4, half: wide, face: paint });
}
