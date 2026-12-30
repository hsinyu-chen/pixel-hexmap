import type { BuiltForm, FormRule } from './bridge-forms.js';
import { putBeside, putSign, type Site } from './bridge-site.js';
import type { Stretch } from './bridge-stretch.js';
import { LIT, type BridgeLook } from './tile-look.js';
import { BLACK, mixed } from './tile-pixels.js';
import { clamp } from './tile-values.js';

/** How far in from the end of a bridge its pylons stand: `near` on a short one, else a share of its length up to a most; and about how far apart they are on a long one, and on a stretch of several. */
const PYLONS = { short: 60, near: 8, share: 0.2, most: 26, apart: 100, held: 90 } as const;
/** How high the cables of a bridge are over its deck where they hang the lowest. */
const LOWEST = 3.5;
/** How far apart what the deck hangs by is, and how much of what is behind it a thin line hides. */
const HANGERS = { apart: 4, thin: 0.5 } as const;
const LAMPS = { every: 12, clear: 5 } as const;

/** How far the blocks that pylons stand on go to either side along the bridge, and out from it. */
const BLOCK = { half: 4.6, out: 4.5 } as const;

/** The pylons of a stretch from one end to the other, with how high they are over the deck: at its holds, or in from where the bridge ends. */
interface Pylons {
  readonly at: readonly number[];
  readonly rises: number;
}

/** The places that part the way from one to another in `parts` even ones. */
const evenly = (from: number, to: number, parts: number) => Array.from({ length: parts - 1 }, (_, i) => from + (to - from) * (i + 1) / parts);

function pylonsOf({ from, to, length, ends, isHeld }: Stretch): Pylons {
  const inside = length < PYLONS.short ? PYLONS.near : Math.min(PYLONS.most, length * PYLONS.share);
  const [first, last] = [ends[0] === 'hold' ? from : from + inside, ends[1] === 'hold' ? to : to - inside];
  const parts = Math.max(1, Math.round((last - first) / (isHeld ? PYLONS.held : PYLONS.apart)));
  return { at: [first, ...evenly(first, last, parts), last], rises: clamp(9 + length * 0.24, 15, 30) };
}

/** The one of `places` nearest to another. */
const nearestOf = (places: readonly number[], at: number) => places.reduce((best, place) => (Math.abs(place - at) < Math.abs(best - at) ? place : best));

/** A deck that hangs between pylons: on a cable that hangs through from one to the next, or on straight ones from their tops. */
export function hangingRule({ form }: BridgeLook): FormRule {
  const hasStays = form === 'stays';
  return {
    shape: { rises: 10, ramp: 13 },
    railRises: hasStays ? 2 : 32,
    build: stretch => {
      const { from, to, ends, pixel, isLeaning, colors: { body, trim, trimDark, shines } } = stretch;
      const pylons = pylonsOf(stretch);
      const { at: stands } = pylons;
      // With few pixels, and along a bridge aslant, whose side is squeezed, lines close to each other would run together.
      const isTight = pixel > 1 || isLeaning;
      const cableAt = cableOf(stretch, pylons);
      const cable: BuiltForm['rail'] = (at, up) => {
        if ((at < from + 2 && ends[0] !== 'hold') || (at > to - 2 && ends[1] !== 'hold')) return null;
        if (!isTight) {
          const high = cableAt(at);
          if (Math.abs(up - high) < 0.9) return shines ?? trim;
          if (up < high && up > high - 2) return trimDark;
        }
        return up < pixel ? body : null;
      };
      return {
        ...girder(stretch, stands),
        rail: hasStays ? (_, up) => (up < pixel ? shines ?? (pixel > 1 ? trimDark : trim) : null) : cable,
        deck: (at, off, half, ground) => {
          const { inlay } = stretch.colors;
          const far = Math.abs(off);
          if (far > half - 2) return mixed(body, LIT, 0.1);
          // Of three bright lines beside each other one is enough where they would run together.
          if (far > half - 2 - pixel) return shines && pixel > 1 ? ground : shines ?? mixed(ground, LIT, 0.55);
          return inlay && far < 0.55 * pixel && stretch.isEvery(at, 7, 4) ? inlay : ground;
        },
        furnish: site => {
          if (hasStays) putStays(site, pylons, isTight);
          else putCables(site, pylons, cableAt, isTight);
          const [first, last] = [stands[0], stands[stands.length - 1]];
          for (const at of stands) if ((at !== first || ends[0] !== 'hold') && (at !== last || ends[1] !== 'hold')) putPylon(site, at, pylons.rises);
          for (let at = first + LAMPS.every; at < last - LAMPS.every / 2; at += LAMPS.every) if (Math.abs(at - nearestOf(stands, at)) > LAMPS.clear) putBeside(site, site.parts.lamp, at);
        },
        hold: (site, at) => putPylon(site, at, pylons.rises),
      };
    },
  };
}

/** A pylon: two legs with beams between them, which go on down to the water, and a sign on them where the bridge has those. */
function putPylon(site: Site, at: number, rises: number): void {
  const { build, half, look, parts, put, facingAt, stretch: { deckAt, length, colors: { light, body, dark, outline, shines } } } = site;
  const deck = deckAt(at);
  const { isLevel, eastOf } = facingAt(at);
  // Along the edge of a bridge that is not level a leg stands by itself, as bright as the beams.
  const front = isLevel ? body : light;
  for (const [low, high] of [[rises * 0.45, rises * 0.45 + 2.6], [rises - 3.2, rises]]) {
    build({
      from: at - 1, to: at + 1, half: half + 1, low: deck + low, high: () => deck + high, top: () => light,
      face: (_, __, up) => (up < deck + low + 1 ? outline : up > deck + high - 1 ? light : body),
    });
  }
  for (const side of [-1, 1]) {
    const middle = side * (half + 1.6);
    build({
      from: at - 1.7, to: at + 1.7, middle, half: 1.7, low: 1, high: () => deck + rises + 2, top: () => light,
      face: (place, off, up) => {
        const east = eastOf(place - at, off - middle);
        return up > deck + rises + 1 ? outline : east < -0.9 ? light : east > 0.7 ? dark : up > deck + rises - 2 && shines ? shines : front;
      },
    });
    if (parts.beacon) put(parts.beacon, at, side * (half + 1.8), deck + rises + 2);
  }
  if (look.middle === 'signs' && length > PYLONS.short) putSign(site, at, deck + rises * 0.5);
}

/** How high the cable is over the deck at a place: it goes straight down to the ends past the pylons. */
function cableOf({ from, to }: Stretch, { at: stands, rises }: Pylons): (at: number) => number {
  const [first, last] = [stands[0], stands[stands.length - 1]];
  return at => {
    if (at < first) return rises * (at - from) / (first - from);
    if (at > last) return rises * (to - at) / (to - last);
    const next = Math.max(1, stands.findIndex(place => place >= at));
    const t = (2 * at - stands[next - 1] - stands[next]) / Math.max(1, stands[next] - stands[next - 1]);
    return LOWEST + (rises - LOWEST) * t * t;
  };
}

/** The side of a girder with struts in it, and the blocks that the pylons stand on in the water. */
function girder({ line, middle, wetFrom, wetTo, pixel, colors: { body, light, dark, outline, under, shines } }: Stretch, stands: readonly number[]): Pick<BuiltForm, 'side' | 'foot'> {
  return {
    side: (at, up, deck) => {
      if (up > deck - pixel) return pixel > 1 ? light : shines ?? light;
      const low = deck - 4.6;
      if (up > low) {
        if (pixel > 1) return up > low + pixel ? body : dark;
        if (up < low + 1 || up > deck - 2) return body;
        const t = Math.abs((at - middle) / 4 % 2);
        return Math.abs((up - low - 1) / 2.6 - (t < 1 ? t : 2 - t)) < 0.34 ? light : mixed(under, BLACK, 0.3);
      }
      const off = Math.abs(at - nearestOf(stands, at));
      if (off < 3) return off > 2 ? dark : body;
      return at < wetFrom || at > wetTo ? (up < 1 ? outline : dark) : null;
    },
    foot: (at, out, up, _, side) => {
      const off = at - nearestOf(stands, at);
      const wide = BLOCK.half - Math.max(0, out - BLOCK.out + 2) * 1.2;
      if (out > BLOCK.out || Math.abs(off) > wide || up > 3.2) return null;
      const { isLevel, eastOf } = line.facingAt(at);
      return up < 1 ? outline : up > 2.2 ? light : eastOf(off, (out - BLOCK.out / 2) * side) > (isLevel ? wide : BLOCK.out / 2) - 2 ? dark : body;
    },
  };
}

/** What the deck hangs on the cables by, and those too where they are lines. */
function putCables({ line, half, stretch }: Site, { at: stands }: Pylons, cableAt: (at: number) => number, isThin: boolean): void {
  const { from, to, middle, length, ends, lean, pixel, deckAt, colors: { trim, trimDark, shines } } = stretch;
  const apart = stretch.pitch(isThin ? 2 * HANGERS.apart * lean : HANGERS.apart);
  const topAt = (at: number) => deckAt(at) + cableAt(at);
  const count = Math.floor((length / 2 - 2) / apart);
  for (let n = -count; n <= count; n++) {
    const at = middle + n * apart;
    for (const side of [-1, 1]) line([at, side * half, topAt(at) - (isThin ? 0 : 2)], [at, side * half, deckAt(at) + pixel], mixed(trimDark, trim, 0.25), isThin ? HANGERS.thin : 1);
  }
  if (!isThin) return;
  const stops = [...(ends[0] === 'hold' ? [] : [from + 2]), stands[0], ...stands.slice(1).flatMap((last, i) => [...evenly(stands[i], last, 12), last]), ...(ends[1] === 'hold' ? [] : [to - 2])];
  for (let i = 1; i < stops.length; i++) for (const side of [-1, 1]) line([stops[i - 1], side * half, topAt(stops[i - 1])], [stops[i], side * half, topAt(stops[i])], shines ?? trim);
}

/** Straight cables from the tops of a pylon to the deck on both sides of it, like a fan. */
function putStays({ line, half, stretch: { from, to, ends, lean, pixel, deckAt, colors: { trim, trimDark, shines } } }: Site, { at: stands, rises }: Pylons, isThin: boolean): void {
  for (const [i, at] of stands.entries()) {
    const before = i > 0 ? (stands[i - 1] + at) / 2 + 1.5 : ends[0] === 'hold' ? null : from + 1;
    const after = i < stands.length - 1 ? (at + stands[i + 1]) / 2 - 1.5 : ends[1] === 'hold' ? null : to - 1;
    for (const end of [before, after]) {
      if (end === null) continue;
      const count = Math.max(pixel > 1 ? 1 : 2, Math.round(Math.abs(end - at) / (7 * lean * pixel ** 1.5)));
      for (let n = 1; n <= count; n++) {
        const foot = at + (end - at) * n / count;
        for (const side of [-1, 1]) line([at, side * (half + 1.2), deckAt(at) + rises - (count - n) * 2.4], [foot, side * half, deckAt(foot) + 1], n === count ? shines ?? trim : side < 0 ? trimDark : trim, isThin && (n < count || side < 0) ? HANGERS.thin : 1);
      }
    }
  }
}
