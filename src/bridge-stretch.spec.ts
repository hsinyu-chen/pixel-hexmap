import { describe, expect, it } from 'vitest';
import { BridgeWalk, StretchLine, type StretchCells } from './bridge-line.js';
import { LANDING, Stretch, reachOf, type BridgeColors } from './bridge-stretch.js';
import { scenesOf } from './hex-scene.js';
import { bridgeAlong, straightDown, straightOn, turning } from './testing/bridge-maps.js';
import { Land } from './tile-land.js';
import { BLACK } from './tile-pixels.js';
import { CELL_SIDE } from './tile-terms.js';

const SHAPE = { rises: 13, ramp: 30, slopes: 0.42, sinks: 16 };
const COLORS: BridgeColors = { body: BLACK, light: BLACK, dark: BLACK, outline: BLACK, trim: BLACK, trimDark: BLACK, roof: BLACK, under: BLACK, low: BLACK, shines: null, lamp: null, inlay: null };

/** The stretches of the bridge on a way over the sea, from its first cell on, with what tells water off the middle of each. */
function stretchesOn(sides: readonly number[]): readonly { readonly cells: StretchCells; readonly stretch: Stretch; readonly isWater: (at: number, off: number) => boolean }[] {
  const land = new Land(scenesOf(bridgeAlong(sides, 'bridge'))(CELL_SIDE));
  const walk = new BridgeWalk(land.part, land.scene.bridges);
  const all = new Map(land.scene.bridges.flatMap(({ cell }) => walk.stretchesIn(cell)).map(cells => [JSON.stringify(cells.steps), cells]));
  return [...all.values()].map(cells => {
    const line = new StretchLine(land.part, cells);
    const isWater = (at: number, off: number) => land.showsWater(...line.beside(at, off).map(place => Math.floor(place * CELL_SIDE)) as [number, number]);
    return { cells, isWater, stretch: new Stretch(line, cells, reachOf(line, cells.ends, 'normal', isWater), SHAPE, COLORS, 1) };
  });
}

describe('Stretch', () => {
  it.each([[0], [1], [2], [3], [4], [5], [6]])('has its deck and the water as high at a hold as the next one, and hardly otherwise right beside that: bridge %i', seed => {
    const stretches = stretchesOn(turning(28, seed % 3, seed));
    const heights = new Map<number, number[][]>();
    for (const { cells: { steps, ends }, stretch } of stretches) for (const [end, at] of [stretch.from, stretch.to].entries()) {
      if (ends[end] !== 'hold') continue;
      const { cell } = steps[end === 0 ? 0 : steps.length - 1];
      const inside = end === 0 ? at + 1 : at - 1;
      expect(Math.abs(stretch.deckAt(at) - stretch.deckAt(inside))).toBeLessThan(0.3);
      heights.set(cell, [...heights.get(cell) ?? [], [stretch.deckAt(at), stretch.sunkAt(at)]]);
    }
    expect(heights.size).toBeGreaterThan(0);
    for (const [[deck, sunk], other] of heights.values()) {
      expect(other[0]).toBeCloseTo(deck);
      expect(other[1]).toBeCloseTo(sunk);
    }
  });

  it('parts what comes every so far evenly between holds, one of it at either end', () => {
    const held = stretchesOn(straightOn(30, 0)).map(({ stretch }) => stretch).find(({ ends }) => ends.every(end => end === 'hold'))!;
    for (const every of [5, 9, 22]) for (const at of [held.from, held.middle, held.to]) expect(held.isEvery(at, every, 1)).toBe(true);
    expect(held.length / held.pitch(9) % 2).toBeCloseTo(0);
  });
});

describe('reachOf', () => {
  const [land] = stretchesOn(straightOn(13, 0));
  const reachBy = (size: keyof typeof LANDING, wetFrom: (off: number) => number) => reachOf(land.stretch.line, ['shore', 'shore'], size, (at, off) => at >= wetFrom(off) && at <= land.stretch.line.length - wetFrom(off));

  it('takes as much land as its size says, before the corner of its end that is the furthest out over the water', () => {
    const { length } = land.stretch.line;
    for (const [size, landing] of Object.entries(LANDING) as [keyof typeof LANDING, number][]) {
      expect(reachBy(size, () => 30)).toEqual({ from: 30 - landing, to: length - 30 + landing, wetFrom: 30, wetTo: length - 30 });
    }
    expect(reachBy('small', off => 30 + off).from).toBeCloseTo(30 - 2.6 - LANDING.small);
    expect(reachBy('large', off => 30 + off).from).toBeCloseTo(30 - 4.6 - LANDING.large);
  });

  it('is over all but its ends where there is no water', () => {
    const { from, to } = reachBy('normal', () => Infinity);
    expect([from > 0, to < land.stretch.line.length, to > from]).toEqual([true, true, true]);
  });

  it.each([[1, 0], [2, 0], [3, 0], [5, 0], [1, 1], [3, 1], [5, 1], [1, 2], [2, 2], [5, 2]])('begins and ends a bridge on land, no further from the water beside it than the land it takes: %i cells by side %i', (count, side) => {
    for (const sides of [straightOn(count + 3, side), straightDown(count + 3)]) {
      const [{ stretch: { from, to }, isWater }] = stretchesOn(sides);
      for (const [at, on] of [[from, 1], [to, -1]]) {
        expect(isWater(at, 0)).toBe(false);
        const offs = Array.from({ length: 19 }, (_, i) => i - 9);
        expect(offs.some(off => Array.from({ length: LANDING.normal + 1 }, (_, far) => isWater(at + on * far, off)).some(is => is))).toBe(true);
      }
    }
  });
});
