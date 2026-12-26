import type { Course } from './tile-bands.js';
import { clamp } from './tile-values.js';

/** The planks that a strip goes over water on in a cell: along the straight way from where it comes into the cell to where it leaves it. In cells. */
export interface Deck {
  readonly terrain: number;
  readonly startX: number;
  readonly startY: number;
  /** The way it goes, of a length of 1. */
  readonly wayX: number;
  readonly wayY: number;
  /** How far along that the planks begin and end. */
  readonly from: number;
  readonly to: number;
  /** How far it goes to either side. */
  readonly half: number;
}

/** How far beside a strip the water it goes over is looked for, and how far from one place to the next along it, in cells. */
const LOOK = { beside: 0.08, step: 1 / 24 } as const;
/** How far on land the planks begin, in cells. */
const LANDING = 0.05;

/**
 * The planks of a strip of `terrain`, `half` as wide on either side, on its way through a cell: from the first water beside it to the last, on whichever
 * side; null unless both sides have some. `isWater` says whether there is any at a point.
 */
export function deckOf({ points }: Course, terrain: number, half: number, isWater: (x: number, y: number) => boolean): Deck | null {
  const [[startX, startY], [endX, endY]] = [points[0], points[points.length - 1]];
  const length = Math.hypot(endX - startX, endY - startY);
  // One cell alone has no way through it; its planks lie as those of most.
  const [wayX, wayY] = length > 0 ? [(endX - startX) / length, (endY - startY) / length] : [1, 0];
  const wet: [number[], number[]] = [[], []];
  const look = (x: number, y: number) => {
    const along = (x - startX) * wayX + (y - startY) * wayY;
    [-1, 1].forEach((side, i) => {
      const off = side * (half + LOOK.beside);
      if (isWater(x - wayY * off, y + wayX * off)) wet[i].push(along);
    });
  };
  // Past both ends too, for one that ends in the water.
  for (let past = half; past > 0; past -= LOOK.step) {
    look(startX - wayX * past, startY - wayY * past);
    look(endX + wayX * past, endY + wayY * past);
  }
  look(startX, startY);
  for (let i = 1; i < points.length; i++) {
    const [[fromX, fromY], [toX, toY]] = [points[i - 1], points[i]];
    const steps = Math.ceil(Math.hypot(toX - fromX, toY - fromY) / LOOK.step);
    for (let step = 1; step <= steps; step++) look(fromX + (toX - fromX) * step / steps, fromY + (toY - fromY) * step / steps);
  }
  if (wet.some(side => side.length === 0)) return null;
  const all = wet.flat();
  return { terrain, half, startX, startY, wayX, wayY, from: Math.min(...all) - LANDING, to: Math.max(...all) + LANDING };
}

/** How far along the nearest of `decks` that reach as far a point is, in cells; null where none does. */
export function alongPlanks(decks: readonly Deck[], x: number, y: number): number | null {
  const beside = decks.filter(deck => alongDeck(deck, x, y) > deck.from && alongDeck(deck, x, y) < deck.to);
  return beside.length === 0 ? null : alongDeck(beside.reduce((nearest, deck) => (offDeck(deck, x, y) < offDeck(nearest, x, y) ? deck : nearest)), x, y);
}

function alongDeck({ startX, startY, wayX, wayY }: Deck, x: number, y: number): number {
  return (x - startX) * wayX + (y - startY) * wayY;
}

/** How far a point is outside a deck, in cells; not over 0 on it. */
export function offDeck(deck: Deck, x: number, y: number): number {
  const along = clamp(alongDeck(deck, x, y), deck.from, deck.to);
  return Math.hypot(x - deck.startX - deck.wayX * along, y - deck.startY - deck.wayY * along) - deck.half;
}
