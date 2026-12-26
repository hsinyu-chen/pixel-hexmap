import { CELL_SIDE } from './tile-recipe.js';

/** How a map is drawn for somebody that far away: what would be too small to see is drawn larger than it is. Everything lies where it is all the same. */
export interface FarView {
  /** How many times as large what stands on the ground is, and as far apart, so that it covers as much of the land. It can lie over a cell to keep clear that has no other of its land beside it. */
  readonly grows: number;
  /** The same for mountains and hills: larger than what is around them as they are, they need less of it. */
  readonly rises: number;
  /** How many times as wide rivers, ways and walls are, and as high the walls with their towers and gates. */
  readonly widens: number;
  /** What floats over the terrains shows. */
  readonly floats: boolean;
  /** Liquids have a bank and foam along their shores; else one pale line. */
  readonly banks: boolean;
  /** Each town has a picture over it that says so. */
  readonly marks: boolean;
}

/** From where all has its own size. */
export const CLOSE: FarView = { grows: 1, rises: 1, widens: 1, floats: true, banks: true, marks: false };

/** The sides of a cell in pixels, even, that a map is drawn at one after the other when somebody goes away from it, and how it is drawn then. */
export const FAR_VIEWS: readonly { readonly side: number; readonly view: FarView }[] = [
  { side: CELL_SIDE, view: CLOSE },
  { side: 12, view: { grows: 1.4, rises: 1.1, widens: 1.2, floats: true, banks: true, marks: false } },
  { side: 6, view: { grows: 2.2, rises: 1.3, widens: 1.5, floats: false, banks: true, marks: true } },
  { side: 4, view: { grows: 3, rises: 1.5, widens: 1.8, floats: false, banks: true, marks: true } },
  { side: 2, view: { grows: 5, rises: 2.2, widens: 2.2, floats: false, banks: false, marks: true } },
];
