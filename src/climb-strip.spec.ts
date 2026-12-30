import { describe, expect, it } from 'vitest';
import { COVERED, Cover, OPEN, SHADED, stripOf as stripOn, type Strip } from './climb-strip.js';
import { boxAlong, type Stop } from './climb-ways.js';
import type { Box } from './tile-box.js';
import type { Rise } from './tile-cut.js';

const SIDE = 24;
const HALF = 0.125;
const LENGTH = 24;

/** A line of a cell's length that begins at a point, in cells, and goes to the east, or down the map. */
function lineFrom(x: number, y: number, { down = false, half = HALF, weightAt = () => 1, isShaded = false }: { down?: boolean; half?: number; weightAt?: (k: number) => number; isShaded?: boolean } = {}): readonly Stop[] {
  return Array.from({ length: LENGTH + 1 }, (_, k): Stop => ({ x: x + (down ? 0 : k / LENGTH), y: y + (down ? k / LENGTH : 0), half, weight: weightAt(k), order: 0, turn: 0, isShaded, along: k / LENGTH, buried: 0 }));
}

const stripOf = (stops: readonly Stop[], rise: Rise | null, side: number) => stripOn({ stops, box: boxAlong(stops), isMarked: false }, rise, side);

/** The number in a strip or a cover of `box` of the pixel in a column and a row of the map. */
const at = ({ left, top, right }: Box, column: number, row: number) => (row - top) * (right - left) + column - left;
const coveredIn = (strip: Strip) => strip.mask.reduce((count, noted) => count + (noted & COVERED ? 1 : 0), 0);

describe('the strip along a line', () => {
  it('covers the pixels as far off its middle as it is wide to either side, and knows how far off the others around are', () => {
    const strip = stripOf(lineFrom(5, 3), 'up', SIDE);
    const column = 5 * SIDE + 12;
    for (let row = 3 * SIDE - 12; row < 3 * SIDE + 12; row++) {
      const off = 3 * SIDE - (row + 0.5);
      const pixel = at(strip.box, column, row);
      expect(strip.off[pixel]).toBeCloseTo(Math.sign(off) * Math.hypot(off, 0.5), 4);
      expect(strip.mask[pixel]).toBe(Math.hypot(off, 0.5) <= HALF * SIDE ? COVERED : 0);
    }
  });

  it.each([SIDE, SIDE / 2])('knows of each pixel how far off the nearest of its stops is where it winds and widens, at %s pixels a cell', side => {
    const stops = lineFrom(5, 3).map((stop, k): Stop => ({ ...stop, x: 5 + Math.sin(k / 5) * 0.6, y: 3 + k / 30 + Math.sin(k / 3) * 0.1, half: HALF * (1 + k / LENGTH) }));
    const { box, off } = stripOf(stops, 'up', side);
    const counted = stops.filter((_, k) => k % (SIDE / side) === 0);
    const reach = side / 2 + HALF * side;
    let known = 0;
    for (let row = box.top; row < box.bottom; row++) for (let column = box.left; column < box.right; column++) {
      const least = Math.min(...counted.map(({ x, y }) => Math.hypot(column + 0.5 - x * side, row + 0.5 - y * side)));
      if (least > reach) continue;
      expect(Math.abs(off[at(box, column, row)])).toBeCloseTo(least, 4);
      known++;
    }
    expect(known).toBeGreaterThan(side * side);
  });

  it('knows a pixel that only the further of two stops is looked for at', () => {
    const [first, second] = [[100.95, 100], [101.05, 101]].map(([x, y]): Stop => ({ ...lineFrom(x / SIDE, y / SIDE)[0] }));
    for (const [stops, column, away] of [[[first, second], 85, 15.45], [[second, first].map(stop => ({ ...stop, x: 202 / SIDE - stop.x })), 116, 15.45]] as const) {
      const { box, off } = stripOf(stops, 1, SIDE);
      expect(Math.abs(off[at(box, column, 101)])).toBeCloseTo(Math.hypot(away, 1.5), 3);
    }
  });

  it.each<[Rise, boolean, readonly [number, number]]>([['up', false, [0, -5]], [1, true, [5, 0]], [-1, true, [-5, 0]]])('has the side that its mountain rises to above 0: %s', (rise, down, [aside, below]) => {
    const { box, off } = stripOf(lineFrom(5, 3, { down }), rise, SIDE);
    const [column, row] = down ? [5 * SIDE, 3 * SIDE + 12] : [5 * SIDE + 12, 3 * SIDE];
    expect(off[at(box, column + aside, row + below)]).toBeGreaterThan(4);
    expect(off[at(box, column - aside, row - below)]).toBeLessThan(-4);
  });

  it('tells how far south its edges look, whichever way it runs', () => {
    const southAt = (stops: readonly Stop[], column: number, row: number) => {
      const { box, nearest, edges } = stripOf(stops, 'up', SIDE);
      return edges[nearest[at(box, column, row)]].south;
    };
    for (const stops of [lineFrom(5, 3), [...lineFrom(5, 3)].reverse()]) expect([4, -5].map(below => southAt(stops, 5 * SIDE + 12, 3 * SIDE + below))).toEqual([1, -1]);
    expect([4, -5].map(aside => Math.abs(southAt(lineFrom(5, 3, { down: true }), 5 * SIDE + aside, 3 * SIDE + 12)))).toEqual([0, 0]);
  });

  it('notes where it lies in the shade, and where it goes over into what lies flat with the ground right beside that', () => {
    const { box, mask, nearest, edges } = stripOf(lineFrom(5, 3, { isShaded: true, weightAt: k => k / LENGTH }), 'up', SIDE);
    const [open, inside] = [1, 21].map(aside => at(box, 5 * SIDE + aside, 3 * SIDE));
    expect([mask[open], mask[inside]]).toEqual([COVERED | SHADED | OPEN, COVERED | SHADED]);
    expect([1, 21].map(aside => mask[at(box, 5 * SIDE + aside, 3 * SIDE + 4)])).toEqual([OPEN, 0]);
    expect(edges[nearest[open]].inside).toBe(0);
    expect(edges[nearest[inside]].inside).toBeGreaterThan(0.7);
  });

  it('covers as much from further away', () => {
    // With its middle along that of a row of pixels there.
    const [near, far] = [SIDE, SIDE / 2].map(side => coveredIn(stripOf(lineFrom(5, 3 + 1 / SIDE), 'up', side)));
    expect(Math.abs(far * 4 / near - 1)).toBeLessThan(0.15);
  });

  it('has rough edges along a water, which wander about those of a way', () => {
    const [way, water] = [stripOf(lineFrom(5, 3), 'up', SIDE), stripOf(lineFrom(5, 3), null, SIDE)];
    const widths = Array.from({ length: LENGTH }, (_, aside) => Array.from({ length: 16 }, (_, below) => water.mask[at(water.box, 5 * SIDE + aside, 3 * SIDE - 8 + below) ] & COVERED).reduce((sum, is) => sum + is));
    expect(new Set(widths).size).toBeGreaterThan(2);
    expect(Math.abs(coveredIn(water) / coveredIn(way) - 1)).toBeLessThan(0.35);
  });
});

describe('what strips cover together', () => {
  const box: Box = { left: 5 * SIDE, top: 2 * SIDE, right: 6 * SIDE, bottom: 4 * SIDE };
  const thin = stripOf(lineFrom(5, 3), 'up', SIDE);
  const wide = stripOf(lineFrom(5, 3.5, { half: 0.25 }), 'up', SIDE);
  const cover = new Cover(box, [thin, wide]);
  const pixelAt = (row: number) => at(box, 5 * SIDE + 12, row);

  it('has for each pixel the nearest of them, and how that is there', () => {
    expect([3 * SIDE + 1, 3.5 * SIDE + 1].map(row => cover.edgeAt(pixelAt(row)).half)).toEqual([HALF * SIDE, 0.25 * SIDE]);
    expect(Math.abs(cover.off[pixelAt(3 * SIDE + 5)])).toBeLessThan(5.6);
    expect([3 * SIDE, 3.5 * SIDE, 2 * SIDE].map(row => cover.isCovered(pixelAt(row)))).toEqual([true, true, false]);
  });

  it('is all out of reach where none is, and is the same as one alone where that is the only one', () => {
    expect([...new Cover(box, []).off].every(off => off === Infinity)).toBe(true);
    const alone = new Cover(thin.box, [thin]);
    expect([alone.mask, alone.off]).toEqual([thin.mask, thin.off]);
  });

  it('counts what is noted of the last that covers a pixel, and that one goes over into flat land beside it only where none does', () => {
    const [flat, shaded] = [stripOf(lineFrom(5, 3, { weightAt: () => 0 }), 'up', SIDE), stripOf(lineFrom(5, 3, { isShaded: true }), 'up', SIDE)];
    const [middle, beside] = [pixelAt(3 * SIDE), pixelAt(3 * SIDE + 4)];
    expect([[flat, shaded], [shaded, flat]].map(strips => new Cover(box, strips).mask).map(mask => [mask[middle], mask[beside]])).toEqual([[COVERED | SHADED, OPEN], [COVERED | OPEN, OPEN]]);
  });
});
