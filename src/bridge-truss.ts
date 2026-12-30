import { paved, type BuiltForm, type FormRule } from './bridge-forms.js';
import { INSIDE, putBeside, putEnds, type Site } from './bridge-site.js';
import type { Stretch } from './bridge-stretch.js';
import type { BridgeLook } from './tile-look.js';
import { hash } from './tile-noise.js';
import { BLACK, mixed } from './tile-pixels.js';
import type { Drawn } from './tile-sprite.js';

/** How long a panel of a truss is, how high it is at its ends and at most, and at most in front of the way, which it would hide; and how much of its height it takes to rise by a pixel. */
const TRUSS = { panel: 9, least: 4.5, most: 10.5, near: 6, slope: 0.42 } as const;
/** How far from where the bridge ends nothing stands on a truss. */
const CLEAR = 14;
/** How far apart the piers of one of steel are, and the posts of one of wood. */
const PIERS = { steel: 22, wood: 8 } as const;
const SALT = 172;

/** A deck between two trusses, of wood with posts at its ends, and mended with plates among scrap. */
export function trussRule({ isGrand, ends }: BridgeLook): FormRule {
  return {
    shape: isGrand ? { rises: 9, ramp: 12 } : { rises: 5, ramp: 8 },
    railRises: TRUSS.most,
    build: stretch => {
      /** How high the upper chord is over the deck: a bow from one end of the bridge to the other. */
      const chordAt = (at: number, most: number = TRUSS.most) => {
        const inside = stretch.insideAt(at) - INSIDE;
        return inside < 0 ? -1 : Math.min(most, TRUSS.least + inside * TRUSS.slope);
      };
      const putOn = (site: Site, picture: Drawn | null, at: number) => putBeside(site, picture, at, site.half, stretch.deckAt(at) + Math.max(0, chordAt(at)) - 1);
      return {
        side: ends === 'posts' ? onTrestle(stretch) : onBlocks(stretch),
        rail: trussOf(stretch, chordAt, ends === 'scrap'),
        ...(isGrand && {
          deck: paved(stretch),
          furnish: site => furnish(site, chordAt, putOn),
          hold: (site, at) => putOn(site, pierOrLamp(site, at), at),
        }),
      };
    },
  };
}

/** What stands on both trusses in the middle of a stretch and at a hold: a lamp where the bridge has nothing else for that, and nothing else in a cell to keep clear. */
function pierOrLamp({ parts, isKeptClear }: Site, at: number): Drawn | null {
  return parts.piers ? (isKeptClear(at) ? null : parts.piers) : parts.lamp;
}

function trussOf(stretch: Stretch, chordAt: (at: number, most: number) => number, isPatched: boolean): BuiltForm['rail'] {
  const { middle, pixel, colors: { body, light, trim, trimDark, outline, inlay } } = stretch;
  const long = stretch.pitch(TRUSS.panel);
  return (at, up, isNear) => {
    const chord = chordAt(at, isNear ? TRUSS.near : TRUSS.most);
    if (up > chord) return null;
    const panel = Math.floor((at - middle) / long);
    const t = (at - middle) / long - panel;
    if (up > chord - 1.1 * pixel) return light;
    if (up > chord - 2.1 * pixel) return trim;
    if (isNear && pixel > 1) return null;
    if (up < 1.1 * pixel) return trim;
    if (pixel <= 1 && up < 2.1) return Math.floor(at) % 3 === 0 ? light : trimDark;
    if (t < 1.7 / long * Math.max(1, pixel)) return pixel <= 1 && (up < 3.4 || up > chord - 3.2) ? light : trimDark;
    if (isPatched && hash(panel, 0, SALT) < 0.42) {
      if (up > chord - 3) return outline;
      return hash(panel, 1, SALT) < 0.5 ? (Math.floor(at) % 2 === 0 ? trim : trimDark) : up > 3 && up < 4 ? outline : inlay ?? body;
    }
    // The struts lean towards the middle from both ends.
    const rise = (panel < 0 ? t : 1 - t) * (chord - 2);
    return Math.abs(up - 1.5 - rise) < 0.75 * pixel ? trim : null;
  };
}

/** The side of a deck with rivets along it, over what `below` says carries it in the water. */
function riveted({ wetFrom, wetTo, pixel, colors: { body, light, dark, outline } }: Stretch, below: BuiltForm['side']): BuiltForm['side'] {
  return (at, up, deck) => {
    if (up > deck - pixel) return light;
    if (up > deck - 3.6) return pixel <= 1 && up > deck - 2.6 && up < deck - 1.5 && Math.floor(at) % 3 === 0 ? light : up < deck - 2.6 ? outline : body;
    return at < wetFrom || at > wetTo ? dark : below(at, up, deck);
  };
}

/** On upright posts with braces across. */
function onTrestle(stretch: Stretch): BuiltForm['side'] {
  const { middle, pixel, colors: { body, dark, under } } = stretch;
  const apart = stretch.pitch(PIERS.wood);
  return riveted(stretch, (at, up, deck) => {
    const t = ((at - middle) / apart % 1 + 1) % 1;
    const share = up / Math.max(1, deck - 3.6);
    if (t < 0.22 * Math.max(1, pixel * 0.8)) return t < 0.12 ? body : dark;
    const between = (t - 0.22) / 0.78;
    return pixel <= 1 && (Math.abs(between - share) < 0.1 || Math.abs(between - 1 + share) < 0.1) ? dark : mixed(under, BLACK, 0.2 * share);
  });
}

/** On piers with braces from them out to the deck. */
function onBlocks(stretch: Stretch): BuiltForm['side'] {
  const { middle, colors: { body, dark, outline, under } } = stretch;
  const apart = stretch.pitch(PIERS.steel);
  return riveted(stretch, (at, up, deck) => {
    const off = (at - middle) / apart + 0.5;
    const far = Math.abs(off - Math.floor(off) - 0.5) * apart;
    if (far < 2.6) return far > 1.6 ? dark : up < 1 ? outline : body;
    return up > deck - 3.6 - (6.5 - far) && far < 6.5 ? outline : mixed(under, BLACK, 0.25 * up / deck);
  });
}

/** Puts up the struts from one truss to the other over the way, and what stands on those between them. */
function furnish(site: Site, chordAt: (at: number) => number, putOn: (site: Site, picture: Drawn | null, at: number) => void): void {
  const { build, half, parts, stretch } = site;
  const { from, to, middle, ends, deckAt, colors: { trim, trimDark } } = stretch;
  putEnds(site);
  const panel = stretch.pitch(TRUSS.panel);
  for (let n = 0; middle + n * panel < to; n++) {
    const isLamp = n % 2 === 0;
    // At a hold stands a lamp, so that none is a single panel off that.
    const clear = panel * (isLamp ? 1.5 : 0.5);
    const isIn = (at: number) => at - from >= (ends[0] === 'hold' ? clear : CLEAR) && to - at >= (ends[1] === 'hold' ? clear : CLEAR);
    for (const at of [...new Set([middle - n * panel, middle + n * panel])].filter(isIn)) {
      if (isLamp) {
        putOn(site, n === 0 ? pierOrLamp(site, at) : parts.lamp, at);
        continue;
      }
      const top = deckAt(at) + chordAt(at);
      build({ from: at - 0.5, to: at + 0.5, half, low: top - 1, high: () => top, top: () => trim, face: () => trimDark });
    }
  }
}
