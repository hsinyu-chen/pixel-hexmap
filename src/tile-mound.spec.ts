import { describe, expect, it } from 'vitest';
import { MOUND } from './tile-mound.js';
import { mixed, rgbOf } from './tile-pixels.js';
import type { MoundShape } from './tile-recipe.js';
import { FORM_KINDS, LIGHT, SHADE, summitsOf } from './tile-summits.js';
import { drawnRows } from './testing/drawn-rows.js';

const SHAPE: MoundShape = { kind: 'mound', x: 0, y: 0, w: 24, h: 7, color: '#808080' };
const CANVAS = { width: 24, height: 7 };
const draw = MOUND.drawer(SHAPE, [90, 90, 90], rgbOf);

const moundOf = (seed: number, height = 28, scale = 1) => drawnRows(draw, summitsOf(SHAPE, CANVAS, height / CANVAS.height, { seed, kind: 'horn', blunt: 0 })[0], scale);

describe('a mound', () => {
  it('stays within the span its summit is said to have, whatever makes it its own', () => {
    for (let seed = 0; seed < 300; seed++) {
      for (const summit of summitsOf(SHAPE, CANVAS, 6, { seed, kind: FORM_KINDS[seed % FORM_KINDS.length], blunt: 0 })) {
        for (const scale of [1, 1 / 3, 1 / 12]) {
          const { rows } = drawnRows(draw, summit, scale);
          expect(Math.max(...rows.flatMap(({ west, east }) => [west, east])) + 1.5).toBeLessThanOrEqual(MOUND.halfSpan(summit) * scale + MOUND.aside);
          expect(rows.length).toBe(Math.max(1, Math.round(summit.height * scale)));
        }
      }
    }
  });

  it('is round, no two sides and no two mounds the same', () => {
    const mounds = Array.from({ length: 20 }, (_, seed) => moundOf(seed).rows);
    for (const rows of mounds) {
      const widthAt = (row: number) => rows[row].pixels.length;
      // A pointed mountain is less than a third as wide a third of the way down as at its foot, and a twentieth at its tip.
      expect(widthAt(9) / widthAt(rows.length - 1)).toBeGreaterThan(0.4);
      expect(widthAt(1) / widthAt(rows.length - 1)).toBeGreaterThan(0.2);
    }
    const sides = mounds.map(rows => [rows.map(({ west }) => west).join(), rows.map(({ east }) => east).join()]);
    expect(new Set(sides.map(both => both.join(' '))).size).toBe(mounds.length);
    expect(sides.every(([west, east]) => west !== east)).toBe(true);
  });

  it('hides all behind its upper half but for the outline, and less and less down to its foot, with nothing for a shadow', () => {
    const { rows, shadow } = moundOf(3);
    const middle = rows.map(({ pixels }) => pixels.find(({ i }) => i === 0)!.share);
    expect(middle.slice(1, 14)).toEqual(Array(13).fill(1));
    const lower = middle.slice(16);
    expect(lower).toEqual([...lower].sort((a, b) => b - a));
    expect(lower.at(-1)).toBeLessThan(0.1);
    expect([middle[0], rows[5].pixels.at(-1)!.share].every(share => share > 0.3 && share < 0.7)).toBe(true);
    expect(shadow).toBeNull();
  });

  it('fades in its last row however low it is', () => {
    for (let height = 1; height <= 28; height++) {
      const { rows } = moundOf(0, height);
      expect(rows.at(-1)!.pixels.filter(({ share }) => share >= 1), `${height} high`).toEqual([]);
    }
  });

  it('is lighter on its west side than on its east side, in both its outline and what is inside', () => {
    const { rows } = moundOf(5);
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const lightOf = (side: (i: number) => boolean) => mean(rows.slice(0, 14).flatMap(({ pixels }) => pixels.filter(({ i }) => side(i)).map(({ color }) => color[0])));
    expect(lightOf(i => i < -2)).toBeGreaterThan(lightOf(i => i > 2) + 15);
    const grey = rgbOf(SHAPE.color);
    expect(rows[5].pixels[0].color).toEqual(mixed(grey, LIGHT, 0.43));
    expect(rows[5].pixels.at(-1)!.color).toEqual(mixed(grey, SHADE, 0.54));
  });
});
