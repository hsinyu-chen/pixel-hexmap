import { describe, expect, it } from 'vitest';
import { MOUND_ROOM, Mound, moundHalfSpan, moundTones } from './tile-mound.js';
import { rgbOf } from './tile-pixels.js';
import type { MoundShape } from './tile-recipe.js';
import { FORM_KINDS, summitsOf } from './tile-summits.js';

const SHAPE: MoundShape = { kind: 'mound', x: 0, y: 0, w: 24, h: 7, color: '#808080' };
const CANVAS = { width: 24, height: 7 };
const TONES = moundTones(SHAPE, rgbOf);

const moundOf = (seed: number, height = 28, scale = 1) => new Mound(summitsOf(SHAPE, CANVAS, height / CANVAS.height, { seed, kind: 'horn', blunt: 0 })[0], TONES, scale);
const across = (mound: Mound, row: number) => Array.from({ length: mound.west[row] + mound.east[row] + 1 }, (_, i) => i - mound.west[row]);

describe('Mound', () => {
  it('stays within the span its summit is said to have, whatever makes it its own', () => {
    for (let seed = 0; seed < 300; seed++) {
      for (const summit of summitsOf(SHAPE, CANVAS, 6, { seed, kind: FORM_KINDS[seed % FORM_KINDS.length], blunt: 0 })) {
        for (const scale of [1, 1 / 3, 1 / 12]) {
          const mound = new Mound(summit, TONES, scale);
          expect(Math.max(...mound.west, ...mound.east) + 1.5).toBeLessThanOrEqual(moundHalfSpan(summit) * scale + MOUND_ROOM.aside);
          expect(mound.rows).toBeLessThanOrEqual(summit.height * scale + MOUND_ROOM.above + 0.5);
        }
      }
    }
  });

  it('is round, no two sides and no two mounds the same', () => {
    const mounds = Array.from({ length: 20 }, (_, seed) => moundOf(seed));
    for (const mound of mounds) {
      const widthAt = (row: number) => across(mound, row).length;
      // A pointed mountain is less than a third as wide a third of the way down as at its foot, and a twentieth at its tip.
      expect(widthAt(9) / widthAt(mound.rows - 2)).toBeGreaterThan(0.4);
      expect(widthAt(1) / widthAt(mound.rows - 2)).toBeGreaterThan(0.2);
    }
    expect(new Set(mounds.map(({ west, east }) => `${west} ${east}`)).size).toBe(mounds.length);
    expect(mounds.every(({ west, east }) => west.join() !== east.join())).toBe(true);
  });

  it('hides all behind its upper half but for the outline, and less and less down to its foot, with nothing for a shadow', () => {
    const mound = moundOf(3);
    const middle = Array.from({ length: mound.rows - 1 }, (_, row) => mound.shareAt(0, row));
    expect(middle.slice(1, 14)).toEqual(Array(13).fill(1));
    const lower = middle.slice(16);
    expect(lower).toEqual([...lower].sort((a, b) => b - a));
    expect(lower.at(-1)).toBeLessThan(0.1);
    expect([mound.shareAt(0, 0), mound.shareAt(mound.east[5], 5)].every(share => share > 0.3 && share < 0.7)).toBe(true);
    expect(across(mound, mound.rows - 1)).toEqual([]);
  });

  it('fades in its last row however low it is', () => {
    for (let height = 1; height <= 28; height++) {
      const mound = moundOf(0, height);
      const last = mound.rows - 2;
      expect(across(mound, last).filter(i => mound.shareAt(i, last) >= 1), `${height} high`).toEqual([]);
    }
  });

  it('is lighter on its west side than on its east side, in both its outline and what is inside', () => {
    const mound = moundOf(5);
    const mean = (values: number[]) => values.reduce((sum, value) => sum + value, 0) / values.length;
    const lightOf = (side: (i: number) => boolean) => mean(Array.from({ length: 14 }, (_, row) => row).flatMap(row => across(mound, row).filter(side).map(i => mound.colorAt(i, row)[0])));
    expect(lightOf(i => i < -2)).toBeGreaterThan(lightOf(i => i > 2) + 15);
    expect(mound.colorAt(-mound.west[5], 5)).toEqual(TONES.rim);
    expect(mound.colorAt(mound.east[5], 5)).toEqual(TONES.edge);
  });
});
