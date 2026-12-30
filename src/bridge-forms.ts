import type { Site } from './bridge-site.js';
import type { DeckShape, Stretch } from './bridge-stretch.js';
import { LIT } from './tile-look.js';
import { BLACK, mixed, type Rgb } from './tile-pixels.js';

/** What a form of bridge is like; lengths in pixels at `CELL_SIDE` a cell. */
export interface FormRule {
  readonly shape: DeckShape;
  /** How high what stands along the edges of its deck is at most. */
  readonly railRises: number;
  /** It is made of planks across it, whatever else its look says. */
  readonly isPlanked?: boolean;
  readonly build: (stretch: Stretch) => BuiltForm;
}

/** A form as it is along one stretch, by the places along that. */
export interface BuiltForm {
  /** What its side is at a height over the water, with the deck at another: null where one looks through under it. */
  readonly side: (at: number, up: number, deck: number) => Rgb | null;
  /** From where to where along the bridge the pier goes that its side is one of at a place; null between two. */
  readonly pier?: (at: number) => readonly [from: number, to: number] | null;
  /** What stands along both edges of the deck at a height over that, `isNear` on the one in front of it; null for nothing. */
  readonly rail?: (at: number, up: number, isNear: boolean) => Rgb | null;
  /** What the deck is `off` the middle, over a `ground`; that itself without it. */
  readonly deck?: (at: number, off: number, half: number, ground: Rgb) => Rgb;
  /** What stands out into the water `out` pixels from its side, at a height, on the `side` that one sees, 1, or the other, -1; null for nothing. */
  readonly foot?: (at: number, out: number, up: number, deck: number, side: number) => Rgb | null;
  /** Whether a boat that carries it is `off` the middle. */
  readonly isBoat?: (at: number, off: number) => boolean;
  /** Puts up what stands between the ends of the stretch and where the bridge ends, and what stands at a hold. */
  readonly furnish?: (site: Site) => void;
  readonly hold?: (site: Site, at: number) => void;
}

/** The deck of a large bridge with a kerb along either side and, where it has one, a strip along its middle. */
export function paved(stretch: Stretch): BuiltForm['deck'] {
  const { pixel, colors: { body, inlay } } = stretch;
  return (at, off, half, ground) => {
    const [far, kerb] = [Math.abs(off), half - 2.6];
    if (far > kerb) return far <= kerb + pixel ? mixed(ground, BLACK, 0.28) : mixed(body, LIT, 0.16);
    if (!inlay) return ground;
    if (far < 1.6) return mixed(ground, inlay, stretch.isEvery(at, 6, 1) ? 0.6 : 0.85);
    return far < 1.6 + pixel && pixel <= 1 ? mixed(ground, BLACK, 0.18) : ground;
  };
}
