import { describe, expect, it } from 'vitest';
import { Cut, type Rise, type WaySpot } from './tile-cut.js';
import type { Rgb } from './tile-pixels.js';

const HALF = 4;
const REACH = 40;
const MIDDLE: WaySpot = { x: 500, y: 300, half: HALF };
const ROCK: Rgb = [150, 140, 130];

/** A cut along a way of `length` pixels to either side of {@link MIDDLE}, `slope` pixels aside for each that it goes on, at a pixel `on` along it and `up` the mountain from the middle of the way there. */
function cutAlong(rise: Rise, { length = REACH + 10, slope = 0, side = 24, seed = 1 } = {}) {
  const spots = Array.from({ length: 2 * length + 1 }, (_, i): WaySpot => {
    const on = i - length;
    return rise === 'up' ? { x: MIDDLE.x + on, y: MIDDLE.y + slope * on, half: HALF } : { x: MIDDLE.x + slope * on, y: MIDDLE.y + on, half: HALF };
  });
  const cut = new Cut(spots, MIDDLE, rise, side, REACH, seed);
  const pixelAt = (on: number, up: number): [number, number] => (rise === 'up' ? [MIDDLE.x + on, MIDDLE.y + Math.round(slope * on) - up] : [MIDDLE.x + Math.round(slope * on) + rise * up, MIDDLE.y + on]);
  return { cut, pixelAt, pastAt: (on: number, up: number) => cut.pastWay(...pixelAt(on, up)) };
}

const ALONG = Array.from({ length: 61 }, (_, i) => i - 30);

describe.each<Rise>(['up', -1, 1])('the step of a way whose mountain rises to %s', rise => {
  it.each([0, 0.5])('has the mountain past the way on one side and before it on the other, going %s aside', slope => {
    const { pastAt } = cutAlong(rise, { slope });
    for (const on of ALONG) {
      expect([-2, 0, 2].map(up => Math.abs(pastAt(on, up)))).toEqual([0, 0, 0]);
      expect(pastAt(on, 12)).toBeGreaterThan(4);
      expect(pastAt(on, 12)).toBeLessThan(9);
      expect(pastAt(on, -12)).toBeLessThan(-4);
      expect(pastAt(on, 13) - pastAt(on, 12)).toBeCloseTo(1, 4);
    }
  });

  it('has the mountain past it further back and to one side, and more so for a way seen from further away', () => {
    const [near, far] = [24, 12].map(side => cutAlong(rise, { side }).cut.shift);
    const [back, aside] = rise === 'up' ? [-near.y, Math.abs(near.x)] : [near.x * rise, -near.y];
    expect([back, aside]).toEqual([14, 11]);
    expect(rise === 'up' ? -far.y : far.x * rise).toBe(11);
  });

  it('ends where the way does: nothing past there is on the way or in its shade', () => {
    const { cut, pastAt, pixelAt } = cutAlong(rise, { length: 12 });
    for (const on of [-35, 35]) {
      for (const up of [-60, -30, 30, 60]) {
        const past = pastAt(on, up);
        expect(Math.abs(past)).toBe(Infinity);
        expect(cut.shaded(ROCK, ...pixelAt(on, up), past)).toEqual(ROCK);
      }
    }
  });

  it('is dark where the mountain is cut, less so in the shade over that, and as it was further off and below', () => {
    const { cut, pastAt, pixelAt } = cutAlong(rise);
    const lightAt = (up: number) => ALONG.reduce((sum, on) => sum + cut.shaded(ROCK, ...pixelAt(on, up), pastAt(on, up))[0], 0) / ALONG.length;
    const [below, edge, over, far] = [-8, 5, 9, 20].map(lightAt);
    expect(edge).toBeLessThan(over - 10);
    expect(over).toBeLessThan(far - 5);
    expect([below, far]).toEqual([ROCK[0], ROCK[0]]);
  });

  it('has no snow right by the way', () => {
    const { cut, pastAt, pixelAt } = cutAlong(rise);
    const bareAt = (up: number) => ALONG.filter(on => cut.isBare(...pixelAt(on, up), pastAt(on, up))).length;
    expect([bareAt(5), bareAt(25)]).toEqual([ALONG.length, 0]);
    // Up the map the mountain below the way is all in front of it.
    expect(bareAt(-25)).toBe(rise === 'up' ? ALONG.length : 0);
  });
});

it('runs out up the slope past the lower end of a way with its mountain to one side, and down it past the other', () => {
  for (const rise of [-1, 1] as const) {
    const { pastAt } = cutAlong(rise, { length: 12 });
    expect([-35, 35].map(on => pastAt(on, 0))).toEqual([Infinity, -Infinity]);
  }
});
