import { describe, expect, it } from 'vitest';
import { PEAK_ROOM, Peak, TALLEST, peakHalfSpan, peakTones } from './tile-peak.js';
import { rgbOf } from './tile-pixels.js';
import type { PeakShape } from './tile-recipe.js';
import { FORM_KINDS, summitsOf, type FormKind } from './tile-summits.js';

const SHAPE: PeakShape = { kind: 'peak', x: 0, y: 0, w: 24, h: 15, color: '#808080', top: '#ff00ff' };
const CANVAS = { width: 24, height: 15 };
const TONES = peakTones(SHAPE, [90, 90, 90], rgbOf);

const summits = (kind: FormKind, height: number, shape = SHAPE) => summitsOf(shape, CANVAS, height / CANVAS.height, { seed: 11, kind, blunt: 0 });

/** How many pixels of the lit top `peak` has. */
function topPixels(peak: Peak): number {
  let count = 0;
  for (let row = 0; row < peak.rows - 1; row++) {
    for (let i = -peak.west[row]; i <= peak.east[row]; i++) count += peak.colorAt(i, row).join() === '255,0,255' ? 1 : 0;
  }
  return count;
}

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

describe('Peak', () => {
  it('stays within the span its summit is said to have, whatever makes it its own', () => {
    for (let seed = 0; seed < 200; seed++) {
      for (const blunt of [0, 1]) {
        const [summit] = summitsOf(SHAPE, CANVAS, 4, { seed, kind: seed % 2 ? 'leaning' : 'horn', blunt });
        for (const scale of [1, 1 / 3, 1 / 12]) {
          const peak = new Peak(summit, TONES, scale);
          // Its middle, too, is up to half a pixel off, and its last pixel is one wide.
          expect(Math.max(...peak.west, ...peak.east) + 1.5).toBeLessThanOrEqual(peakHalfSpan(summit) * scale + PEAK_ROOM.aside);
          expect(peak.rows).toBeLessThanOrEqual(summit.height * scale + PEAK_ROOM.above + 0.5);
        }
      }
    }
  });

  it('has a coloured top by how high it stands on the map, not by how many pixels a cell has', () => {
    const [[high], [low]] = [summits('horn', 45), summits('horn', 15)];
    expect(topPixels(new Peak(high, TONES, 1 / 3))).toBeGreaterThan(2);
    expect(topPixels(new Peak(low, TONES, 1))).toBe(0);
    expect(topPixels(new Peak(high, peakTones({ ...SHAPE, top: undefined }, [90, 90, 90], rgbOf), 1))).toBe(0);
  });

  it('has more of a higher mountain in its coloured top, but of one larger than normal no more than of the highest normal one', () => {
    /** The part of a mountain down to its lowest pixel of the lit top. */
    const share = (height: number) => {
      const peak = new Peak(summits('horn', height)[0], TONES, 1);
      const rows = Array.from({ length: peak.rows - 1 }, (_, row) => row);
      const hasTop = (row: number) => Array.from({ length: peak.west[row] + peak.east[row] + 1 }, (_, i) => peak.colorAt(i - peak.west[row], row).join()).includes('255,0,255');
      return (Math.max(...rows.filter(hasTop)) + 1) / height;
    };
    expect(share(TALLEST)).toBeGreaterThan(share(TALLEST / 2) + 0.1);
    expect(Math.abs(share(TALLEST * 1.5) - share(TALLEST))).toBeLessThan(0.03);
  });
});
