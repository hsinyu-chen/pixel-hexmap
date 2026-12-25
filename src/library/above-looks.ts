import type { AboveKind, AboveWord, TileAbove } from '../tile-recipe.js';

type Words = Readonly<Record<Exclude<AboveWord, 'none'>, TileAbove>>;

const above = (kind: AboveKind, amount: number, ...colors: string[]): TileAbove => ({ kind, amount, colors });

/** What each word is where a style has nothing of its own for it. */
const USUAL: Words = {
  clouds: above('puffs', 5, '#ffffff', '#e8f1f8', '#c3d5e6'),
  rain: above('rain', 9, '#cde4fa'),
  snow: above('snow', 9, '#ffffff', '#6e82a0'),
  smoke: above('smoke', 9, '#c8c0b6', '#5c5450'),
  birds: above('birds', 6, '#fafcff', '#282e42'),
  lights: above('lights', 9, '#ffe26e'),
};

/** What `word` is; undefined for none. */
export function aboveIn(word: AboveWord): TileAbove | undefined {
  return word === 'none' ? undefined : USUAL[word];
}
