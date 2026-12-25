import { describe, expect, it } from 'vitest';
import { PEAK, TALLEST } from './tile-peak.js';
import { rgbOf } from './tile-pixels.js';
import type { PeakShape } from './tile-recipe.js';
import { FORM_KINDS, SHADOW, summitsOf, type FormKind, type Pen } from './tile-summits.js';
import { drawnRows, type DrawnRow } from './testing/drawn-rows.js';

const SHAPE: PeakShape = { kind: 'peak', x: 0, y: 0, w: 24, h: 15, color: '#808080', top: '#ff00ff' };
const CANVAS = { width: 24, height: 15 };
const draw = PEAK.drawer(SHAPE, [90, 90, 90], rgbOf);

const summits = (kind: FormKind, height: number, shape = SHAPE) => summitsOf(shape, CANVAS, height / CANVAS.height, { seed: 11, kind, blunt: 0 });

/** Whether a pixel of the lit top is in `row`. */
const hasTop = (row: DrawnRow) => row.pixels.some(({ color }) => color.join() === '255,0,255');

describe('summitsOf', () => {
  it('sets a lesser summit beside the main one of some kinds, but not on a small mountain', () => {
    expect(FORM_KINDS.map(kind => summits(kind, 40).length)).toEqual([1, 1, 2, 2, 2]);
    expect(FORM_KINDS.map(kind => summits(kind, 10).length)).toEqual([1, 1, 1, 1, 1]);
    const [lesser, main] = summits('left shoulder', 40);
    expect(lesser.x).toBeLessThan(main.x);
    expect(lesser.height).toBeLessThan(main.height);
  });

  it('keeps a mountain to its canvas, and draws none off it', () => {
    expect(summits('horn', 15, { ...SHAPE, x: -24, y: -10, w: 36, h: 20 })).toMatchObject([{ x: -6, foot: -5, width: 12, height: 10 }]);
    expect(summits('horn', 15, { ...SHAPE, y: 20 })).toEqual([]);
  });
});

describe('a peak', () => {
  it('stays within the span its summit is said to have, whatever makes it its own', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (const blunt of [0, 1]) {
        const [summit] = summitsOf(SHAPE, CANVAS, 4, { seed, kind: seed % 2 ? 'leaning' : 'horn', blunt });
        for (const scale of [1, 1 / 3, 1 / 12]) {
          const { rows, shadow } = drawnRows(draw, summit, scale);
          // Its middle, too, is up to half a pixel off, and its last pixel is one wide.
          const widest = Math.max(...[...rows, shadow!].flatMap(({ west, east }) => [west, east]));
          expect(widest + 1.5).toBeLessThanOrEqual(PEAK.halfSpan(summit) * scale + PEAK.aside);
          expect(rows.length).toBe(Math.max(1, Math.round(summit.height * scale)));
        }
      }
    }
  });

  it('has an outline all around, each row at least as wide as the one above it, and a shadow past its foot to the east', () => {
    const { rows, shadow } = drawnRows(draw, summits('horn', 45)[0]);
    const line = rows[0].pixels[0].color;
    for (const [at, { west, east, pixels }] of rows.entries()) {
      const above = rows[at - 1] ?? { west: -1, east: -1 };
      expect(west).toBeGreaterThanOrEqual(above.west);
      expect(east).toBeGreaterThanOrEqual(above.east);
      expect(pixels).toHaveLength(west + east + 1);
      expect(pixels.every(({ i }, at) => i === at - west)).toBe(true);
      expect(pixels.every(({ i, color, share }) => share === 1 && (color.join() === line.join()) === (i === -west || i === east || i < -above.west || i > above.east))).toBe(true);
    }
    const foot = rows[rows.length - 1];
    expect(shadow).toMatchObject({ west: foot.west - 1, east: foot.east + 2 });
    expect(shadow!.pixels.every(({ color, share }) => color.join() === SHADOW.join() && share === 0.3)).toBe(true);
  });

  it.each([
    ['of its middle', { west: -3, east: 9, low: 4, high: 30 }, 200],
    ['of its foot and its shadow', { west: -8, east: 40, low: -5, high: 2 }, 50],
    ['below its shadow, where nothing is', { west: -40, east: 40, low: -9, high: -1 }, 0],
  ])('is the same through a pen that reaches only a part %s', (_case, reach, least) => {
    const [summit] = summits('horn', 45);
    const all: string[] = [];
    const part: string[] = [];
    const noting = (into: string[]): Pen['put'] => (...pixel) => into.push(pixel.join());
    const isIn = (pixel: string) => {
      const [i, up] = pixel.split(',').map(Number);
      return i >= reach.west && i <= reach.east && up >= reach.low && up <= reach.high;
    };
    draw(summit, 1, { west: -Infinity, east: Infinity, low: 0, high: Infinity, put: noting(all) });
    draw(summit, 1, { ...reach, put: noting(part) });
    expect(part.length).toBeGreaterThanOrEqual(least);
    expect(part).toEqual(all.filter(isIn));
  });

  it('has a coloured top by how high it stands on the map, not by how many pixels a cell has', () => {
    const [[high], [low]] = [summits('horn', 45), summits('horn', 15)];
    const topPixels = (rows: readonly DrawnRow[]) => rows.flatMap(({ pixels }) => pixels).filter(({ color }) => color.join() === '255,0,255').length;
    expect(topPixels(drawnRows(draw, high, 1 / 3).rows)).toBeGreaterThan(2);
    expect(topPixels(drawnRows(draw, low).rows)).toBe(0);
    expect(topPixels(drawnRows(PEAK.drawer({ ...SHAPE, top: undefined }, [90, 90, 90], rgbOf), high).rows)).toBe(0);
  });

  it('has more of a higher mountain in its coloured top, but of one larger than normal no more than of the highest normal one', () => {
    /** The part of a mountain down to its lowest pixel of the lit top. */
    const share = (height: number) => (drawnRows(draw, summits('horn', height)[0]).rows.map(hasTop).lastIndexOf(true) + 1) / height;
    expect(share(TALLEST)).toBeGreaterThan(share(TALLEST / 2) + 0.1);
    expect(Math.abs(share(TALLEST * 1.5) - share(TALLEST))).toBeLessThan(0.03);
  });
});
