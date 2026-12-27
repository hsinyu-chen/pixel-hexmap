import { describe, expect, it } from 'vitest';
import { ACROSS, DOWN, turnAt, turnFrom, turnsIn, waveAt } from './climb-ways.js';

const KS = Array.from({ length: 400 }, (_, i) => i - 200);

describe.each([['across', ACROSS], ['down', DOWN]] as const)('the turns of ways %s the map', (_name, along) => {
  it('come one after another, to one side and then to the other, none of them slight', () => {
    for (const k of KS) {
      const [turn, next] = [turnAt(along, k), turnAt(along, k + 1)];
      expect(next.at - turn.at).toBeGreaterThan(along.every / 2);
      expect(Math.sign(next.value)).toBe(-Math.sign(turn.value));
      expect(Math.abs(turn.value)).toBeGreaterThanOrEqual(0.75);
      expect(Math.abs(turn.value)).toBeLessThanOrEqual(1);
    }
  });

  it('are found from anywhere', () => {
    for (const k of KS) {
      const { at } = turnAt(along, k);
      expect([at - 0.01, at, at + 0.01].map(from => turnFrom(along, from).k)).toEqual([k, k, k + 1]);
    }
  });

  it('are each in one cell of a row, wherever the first of its cells is', () => {
    for (const first of [-90.25, 0.5, 0.75, 1]) {
      const inCells = Array.from({ length: 180 }, (_, i) => turnsIn(along, first + i)).flat();
      expect(inCells.map(({ k }) => k)).toEqual(inCells.map((_, i) => inCells[0].k + i));
      expect(inCells.length).toBeGreaterThan(180 / along.every - 2);
      expect(inCells[0]).toEqual(turnFrom(along, first - 0.5));
    }
  });

  it('are the farthest off the line, which the way goes along smoothly between them', () => {
    for (const k of KS) {
      const [from, to] = [turnAt(along, k), turnAt(along, k + 1)];
      expect(waveAt(along, from.at)).toBeCloseTo(from.value, 9);
      const waves = Array.from({ length: 41 }, (_, i) => waveAt(along, from.at + (to.at - from.at) * i / 40));
      const steps = waves.slice(1).map((wave, i) => (wave - waves[i]) * Math.sign(to.value));
      expect(Math.min(...steps)).toBeGreaterThan(0);
      expect(Math.max(...steps)).toBeLessThan(0.1);
      expect(Math.max(steps[0], steps[39])).toBeLessThan(0.01);
    }
  });
});
