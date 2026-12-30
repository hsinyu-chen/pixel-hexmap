import { paved, type FormRule } from './bridge-forms.js';
import { INSIDE, putBeside, putEnds, putHouse, type Site } from './bridge-site.js';
import type { Stretch } from './bridge-stretch.js';
import { LIT, type BridgeLook } from './tile-look.js';
import { BLACK, mixed, type Rgb } from './tile-pixels.js';
import { clamp } from './tile-values.js';

/**
 * The openings of a bridge of stone, and of a large one: how far apart they are at best, how much water is left over beside them for that, how much narrower each next one from the middle on is, and at
 * most; how wide the piers between them are; how much of the masonry is left over them, how high they are at least, and how high the deck is beside them. There are two over less water than `few`.
 */
const ARCHES = {
  plain: { apart: 11, beside: 1, narrows: 1, narrowest: 1, pier: 3, crown: 1.6, least: 3, deck: 2.2, few: 40, squeezed: 1 },
  grand: { apart: 15, beside: 1.3, narrows: 0.84, narrowest: 0.6, pier: 4, crown: 3.4, least: 2.6, deck: 0, few: 0, squeezed: 0.5 },
} as const;
/** How many openings of a stretch between holds go from one of its main piers to the next. */
const TO_MAIN = 3;
/** How far off its middle, as a share of its half, the deck counts for the height of an opening. */
const UNDER = 0.6;
/** How far the feet of the piers of a large one stand out into the water, how high they are, and how wide. */
const CUTWATER = { out: 4.5, high: 5.5, half: 2.4 } as const;
/** How long a bridge is at least with what it has on its piers, how many cells it takes for more than two of that a side, and how far from its ends those are. */
const PIERS = { long: 60, more: 9, clear: 45 } as const;
/** How many cells more it takes for two more gate houses, how far they are from what stands at the ends and from each other at least, and about how far apart they are on a stretch of several. */
const HOUSES = { every: 9, clear: 17, apart: 40, held: 90 } as const;
/** How far from a gate house, and from what stands at the ends, there is room for anything else. */
const ROOM = { house: 11, end: 5 } as const;

/** What one looks through under a bridge of stone, with half a pier on either side: between them `half` as wide, and `top` high; closed with a `top` of 0. */
interface Opening {
  readonly from: number;
  readonly to: number;
  readonly middle: number;
  readonly half: number;
  readonly top: number;
}

/** The openings of a stretch from one end to the other: an odd number, the widest in the middle where the deck is the highest; with holds all alike, so that it goes on evenly past those. */
function openingsOf({ wetFrom, wetTo, lean, isHeld, deckAt }: Stretch, { apart, beside, narrows, narrowest, pier, crown, least, deck, few, squeezed }: (typeof ARCHES)['plain' | 'grand']): readonly Opening[] {
  const wide = (wetTo - wetFrom) / lean ** squeezed;
  const onEachSide = Math.max(0, Math.round((wide / apart - beside) / 2));
  const count = isHeld ? TO_MAIN * Math.max(1, Math.round(wide / apart / TO_MAIN)) : wide > 2 * apart && wide < few ? 2 : 2 * onEachSide + 1;
  const shares = Array.from({ length: count }, (_, i) => (isHeld ? 1 : Math.max(narrowest, narrows ** Math.abs(i - onEachSide))));
  const each = (wetTo - wetFrom) / shares.reduce((sum, share) => sum + share, 0);
  let to = wetFrom;
  return shares.map(share => {
    const from = to;
    to += share * each;
    const [middle, half] = [(from + to) / 2, (to - from - pier * lean) / 2];
    const lowest = (off: number) => Math.min(deckAt(middle - off * half), deckAt(middle + off * half));
    const top = lowest(UNDER) - crown;
    return { from, to, middle, half, top: top >= least && lowest(1) >= deck ? top : 0 };
  });
}

/** How high an arch is at `t`, from -1 at one of its sides to 1 at the other, as a share of its height: a round one with a flatter top and more upright sides the more it leans. */
function archAt(t: number, lean: number, isPointed: boolean): number {
  if (Math.abs(t) >= 1) return 0;
  return isPointed ? (1 - Math.abs(t) ** lean) ** 0.62 : Math.sqrt(1 - Math.abs(t) ** (2 * lean));
}

/** Arches of stone; a large one with gates at its ends goes up all the way to its middle. */
export function stoneRule({ isGrand, ends, piers: onPiers }: BridgeLook): FormRule {
  const kind = ARCHES[isGrand ? 'grand' : 'plain'];
  const isPointed = isGrand && (ends === 'domes' || ends === 'spires');
  return {
    shape: !isGrand ? { rises: 8, ramp: 11, sinks: 14 } : { ...(ends === 'gates' ? { rises: 15, ramp: 60, slopes: 0.5 } : { rises: 13, ramp: 30, slopes: 0.42 }), sinks: 16 },
    railRises: isGrand ? 4 : 2,
    build: stretch => {
      const { lean, isLeaning, pixel, colors } = stretch;
      const { body, light, dark, outline, trim, under } = colors;
      const openings = openingsOf(stretch, kind);
      const piers = [...(stretch.ends[0] === 'hold' ? [stretch.from] : []), ...openings.slice(1).map(({ from }) => from), ...(stretch.ends[1] === 'hold' ? [stretch.to] : [])];
      const pierWithin = (at: number, far: number) => piers.find(pier => Math.abs(at - pier) < far);
      const openingAt = (at: number) => openings.find(({ from, to }) => at >= from && at < to);

      const plainSide = (at: number, up: number): Rgb | null => {
        const opening = openingAt(at);
        const high = opening ? opening.top * archAt((at - opening.middle) / opening.half, lean, isPointed) : 0;
        if (up < high) return null;
        return high > 0 && up < high + pixel ? light : Math.floor(up) % 3 === 2 ? dark : body;
      };
      const courses = (at: number, up: number) => {
        const course = Math.floor(up / 3);
        return up - course * 3 > 2 || Math.floor(at + course * 3) % 7 === 0 ? mixed(body, dark, 0.55) : body;
      };
      const grandSide = (at: number, up: number, deck: number): Rgb | null => {
        if (up > deck - pixel) return light;
        if (up > deck - 2 * pixel) return dark;
        const opening = openingAt(at);
        if (!opening || opening.top === 0) return courses(at, up);
        const { middle, half, top } = opening;
        const highAt = (wide: number) => top * archAt((at - middle) / wide, lean, isPointed);
        if (up < highAt(half)) return isLeaning ? null : mixed(under, BLACK, 0.45 * clamp(up / top, 0, 1));
        // The stones around an opening, light and dark in turn.
        if (up < highAt(half + 1.5) + 1.4 * Math.max(1, pixel)) return pixel <= 1 && Math.floor(Math.atan2(up, at - middle) * 5.2) % 2 !== 0 ? mixed(light, dark, 0.35) : light;
        return up < 1.2 && Math.abs(at - middle) >= half ? outline : courses(at, up);
      };
      return {
        side: isGrand ? grandSide : plainSide,
        pier: at => {
          const half = kind.pier * lean / 2;
          const pier = pierWithin(at, half);
          return pier === undefined ? null : [pier - half, pier + half];
        },
        rail: isGrand
          ? (at, up) => (up > 4 - 0.9 * pixel ? trim : stretch.isEvery(at, 3, 1.5) ? mixed(body, LIT, 0.2) : pixel > 1 ? dark : mixed(dark, outline, 0.5))
          : (_, up) => (up > 2 - 0.9 * pixel ? trim : body),
        ...(isGrand && {
          deck: paved(stretch),
          foot: (at, out, up, deck) => {
            const pier = pierWithin(at, CUTWATER.half);
            if (pier === undefined || out > CUTWATER.out || isLeaning) return null;
            const off = at - pier;
            const high = Math.min(CUTWATER.high, deck - 2) - out * 0.55;
            if (Math.abs(off) > CUTWATER.half * (1 - (out / CUTWATER.out) ** 1.5) || up > high) return null;
            return up < 1 ? outline : up > high - 1.1 ? light : off < 0 ? body : dark;
          },
          furnish: site => furnish(site, openings, piers),
          hold: (site, at) => {
            if (hasHouseAt(site, at)) putHouse(site, at);
            else if (onPiers) putPier(site, at);
            else putBeside(site, site.parts.lamp, at);
          },
        }),
      };
    },
  };
}

/** Whether a gate house or the like stands at a hold: not where the bridge bends. */
const hasHouseAt = ({ look: { middle }, isStraightAt }: Site, at: number) => middle !== undefined && isStraightAt(at);

/** Where gate houses and the like stand between the ends of a stretch: on straight pieces of it, as near as they come to parting it evenly. */
function housesOf({ look, isStraightAt, stretch: { from, to, length, ends, cells, isHeld } }: Site): readonly number[] {
  if (!look.middle || cells <= 1 || ends.some(end => end !== 'shore' && end !== 'hold')) return [];
  const parts = isHeld ? Math.round(length / HOUSES.held) : 2 * Math.floor(cells / HOUSES.every) + 2;
  const straightNear = (place: number) => {
    for (let far = 0; far <= length; far++) {
      const found = [place - far, place + far].find(at => Math.min(at - from, to - at) >= HOUSES.clear && isStraightAt(at));
      if (found !== undefined) return [found];
    }
    return [];
  };
  return Array.from({ length: parts - 1 }, (_, i) => from + length * (i + 1) / parts).flatMap(straightNear).filter((at, i, all) => i === 0 || at - all[i - 1] > HOUSES.apart);
}

/** Puts what a bridge has on its piers on both sides of one; towers go down along it. */
function putPier(site: Site, at: number): void {
  const { look, parts, half, isKeptClear, stretch } = site;
  if (isKeptClear(at)) return;
  if (look.piers === 'turrets') putBeside(site, parts.piers, at, half + 1.5, Math.max(3, stretch.deckAt(at) - 10));
  else putBeside(site, parts.piers, at);
}

/** Puts up what stands between the ends of a large bridge of stone: its gate houses, and on the piers what it has there and lamps. */
function furnish(site: Site, openings: readonly Opening[], piers: readonly number[]): void {
  const { look, parts, stretch: { from, to, length, middle, ends, cells, isHeld } } = site;
  putEnds(site);
  const houses = housesOf(site);
  for (const at of houses) putHouse(site, at);
  const taken = [...houses, ...[from, to].filter((at, i) => ends[i] === 'hold' && hasHouseAt(site, at))];
  const offEnds = (at: number) => Math.min(at - from, to - at);
  const isFree = (at: number) => offEnds(at) >= INSIDE + ROOM.end && taken.every(house => Math.abs(at - house) >= ROOM.house);
  // With few piers the lamps have room over the openings.
  if (openings.length < 4) for (const opening of openings) if (isFree(opening.middle)) putBeside(site, parts.lamp, opening.middle);
  /** Whether what it has on its piers stands on one, the `nth` from the middle: towers on those next to that and on a long one on every third, anything else on every other one. */
  const isMain = (at: number, nth: number) => (look.piers !== 'turrets' ? nth % 2 === 0 : nth === 0 || (cells >= PIERS.more && nth % TO_MAIN === 0 && offEnds(at) > PIERS.clear));
  for (const at of piers.filter(isFree)) {
    const nth = openings.filter(opening => Math.abs(opening.middle - middle) < Math.abs(at - middle)).length;
    const isPicture = parts.piers !== null && length > PIERS.long && (isHeld ? openings.findIndex(opening => opening.from === at) % TO_MAIN === 0 : isMain(at, nth >> 1));
    if (isPicture) putPier(site, at);
    else putBeside(site, parts.lamp, at);
  }
}
