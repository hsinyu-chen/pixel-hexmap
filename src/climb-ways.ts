import { hash } from './tile-noise.js';

/** One of the two ways to go through the map that what climbs bends off its line along: how far apart its turns are, in cells, and by which salt they fall. */
export interface Along {
  readonly every: number;
  readonly salt: number;
}

/** Along the columns, where a way bends up and down the map, and along the rows, where it bends to either side. */
export const ACROSS: Along = { every: 1.3, salt: 151 };
export const DOWN: Along = { every: 1.9, salt: 152 };

/** A turn of a way: which one it is, where, in cells from the corner of the map, and how far off its line the way is there, from -1 to 1. */
export interface Turn {
  readonly k: number;
  readonly at: number;
  readonly value: number;
}

/** How far the turns are off even distances, as a share of those, and the least one bends. */
const UNEVEN = 0.45;
const LEAST = 0.75;

/** The turn `k`: to one side after the other, wherever a way runs there, so that all of them bend alike. */
export function turnAt({ every, salt }: Along, k: number): Turn {
  return { k, at: (k + (hash(k, 0, salt) - 0.5) * UNEVEN) * every, value: (k % 2 === 0 ? 1 : -1) * (LEAST + (1 - LEAST) * hash(k, 1, salt)) };
}

/** The first turn that does not come before `at`. */
export function turnFrom(along: Along, at: number): Turn {
  let turn = turnAt(along, Math.ceil(at / along.every) + 1);
  for (let last = turnAt(along, turn.k - 1); last.at >= at; last = turnAt(along, turn.k - 1)) turn = last;
  return turn;
}

/** The turns in the cell with its middle at `middle`. */
export function turnsIn(along: Along, middle: number): readonly Turn[] {
  const turns: Turn[] = [];
  for (let turn = turnFrom(along, middle - 0.5); turn.at < middle + 0.5; turn = turnAt(along, turn.k + 1)) turns.push(turn);
  return turns;
}

/** How far off its line a way is at `at`, from -1 to 1: smooth between the turns. */
export function waveAt(along: Along, at: number): number {
  const to = turnFrom(along, at);
  const from = turnAt(along, to.k - 1);
  const share = (1 - Math.cos(Math.PI * ((at - from.at) / (to.at - from.at)))) / 2;
  return from.value + (to.value - from.value) * share;
}
