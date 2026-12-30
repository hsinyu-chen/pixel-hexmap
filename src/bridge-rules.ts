import type { BuiltForm, FormRule } from './bridge-forms.js';
import { hangingRule } from './bridge-hanging.js';
import { putEnds, type Site } from './bridge-site.js';
import { stoneRule } from './bridge-stone.js';
import { HALF, type Stretch } from './bridge-stretch.js';
import { trussRule } from './bridge-truss.js';
import type { BridgeForm } from './tile-terms.js';
import type { BridgeLook } from './tile-look.js';

/** The boats under a bridge: how far apart, how wide, and how far they stick out from under it on either side. */
const BOATS = { apart: 12, wide: 6.5, out: 7.5 } as const;
/** How high the posts that ropes are tied to stand over the deck, and how far in from the ends. */
const POSTS = { high: 7, in: 1.5 } as const;

/** The piers of a bridge of beams: how far apart, and how wide. */
const PIERS = { apart: 14, wide: 2.5 } as const;

/** A level deck on piers, with an opening in the middle, but where there are piers at the holds. */
function onPiers(stretch: Stretch): Pick<BuiltForm, 'side' | 'pier'> {
  const { wetFrom, wetTo, lean, pixel, isHeld, colors: { body, light, dark } } = stretch;
  const apart = PIERS.apart * Math.sqrt(lean);
  const by = isHeld ? 0 : apart / 2;
  const isWet = (at: number) => at > wetFrom && at < wetTo;
  const pier = (at: number) => {
    const found = isWet(at) ? stretch.everyAt(at + by, apart, PIERS.wide * lean) : null;
    return found && [found[0] - by, found[1] - by] as const;
  };
  return { pier, side: (at, up, deck) => (up > deck - Math.max(2, pixel) ? (up > deck - pixel ? light : body) : isWet(at) && !pier(at) ? null : dark) };
}

/** Puts up posts on both sides, from a height over the water on. */
function putPosts({ line, half, stretch: { deckAt, colors: { outline } } }: Site, at: number, low: number): void {
  for (const side of [-1, 1]) line([at, side * half, low], [at, side * half, deckAt(at) + POSTS.high], outline);
}

/** What each form of bridge is like, by how one is built. */
export const RULES: Readonly<Record<BridgeForm, (look: BridgeLook) => FormRule>> = {
  planks: () => ({
    shape: { rises: 2.4, ramp: 3 }, railRises: 0, isPlanked: true,
    build: stretch => {
      const { pixel, colors: { dark, outline } } = stretch;
      return { side: (at, up, deck) => (up > deck - pixel ? dark : stretch.isEvery(at, 7, Math.max(1.4, pixel)) ? outline : null), furnish: putEnds };
    },
  }),
  rope: () => ({
    shape: { rises: 5, ramp: 3, sags: 3.5 }, railRises: 3, isPlanked: true,
    build: stretch => {
      const { from, to, ends, pixel, deckAt, colors: { dark, trim, trimDark } } = stretch;
      return {
        side: (_, up, deck) => (up > deck - pixel ? dark : null),
        rail: (at, up) => (up > 3 - 0.9 * pixel ? trim : stretch.isEvery(at, 5, pixel) ? trimDark : null),
        furnish: site => {
          [from + POSTS.in, to - POSTS.in].forEach((at, i) => {
            if (ends[i] === 'shore') putPosts(site, at, deckAt(at));
          });
          putEnds(site);
        },
        hold: (site, at) => putPosts(site, at, 0),
      };
    },
  }),
  boats: ({ size }) => ({
    shape: { rises: 2.4, ramp: 3 }, railRises: 0, isPlanked: true,
    build: stretch => {
      const { middle, length, wetFrom, wetTo, ends, isHeld, pixel, slant, colors: { dark } } = stretch;
      const apart = stretch.pitch(BOATS.apart);
      // With a boat at a hold one is in the middle, and none where the bridge ends.
      const count = isHeld ? length / apart - 1 : Math.max(1, Math.round((wetTo - wetFrom - BOATS.wide) / BOATS.apart));
      const by = !isHeld && count % 2 === 0 ? apart / 2 : 0;
      return {
        side: (_, up, deck) => (up > deck - pixel ? dark : null),
        // They lie across the bridge, and under one aslant across the map, where they are the easiest to tell apart.
        isBoat: (at, off) => {
          const [place, share] = [at + off * slant, Math.abs(off) / (HALF[size] + BOATS.out)];
          const past = place - middle;
          if (share >= 1 || (ends[past < 0 ? 0 : 1] !== 'hold' && Math.abs(past) > count * apart / 2)) return false;
          return stretch.isEvery(place + by, BOATS.apart, BOATS.wide * (1 - share ** 2.2));
        },
        furnish: putEnds,
      };
    },
  }),
  arches: stoneRule,
  beams: () => ({
    shape: { rises: 6, ramp: 10, sinks: 12 }, railRises: 2.5,
    build: stretch => {
      const { pixel, colors: { trim, trimDark } } = stretch;
      return { ...onPiers(stretch), rail: (at, up) => (up > 2.5 - 0.9 * pixel ? trim : stretch.isEvery(at, 4, pixel) ? trimDark : null), furnish: putEnds };
    },
  }),
  truss: trussRule,
  cables: hangingRule,
  stays: hangingRule,
};
