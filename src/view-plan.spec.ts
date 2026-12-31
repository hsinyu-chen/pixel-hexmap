import { describe, expect, it } from 'vitest';
import { CHUNK_SIDE, ViewLevels, keyOf } from './view-levels.js';
import { chunksWanted, coarseAround } from './view-plan.js';

const SIZE = { cols: 300, rows: 200 };
const LEVELS = ViewLevels.ofMap(SIZE);
const ROUGH = LEVELS.all.length - 1;
/** What a window of 1200 × 800 pixels shows, cells 24 pixels wide, with its top left corner at a chunk. */
const { width, height } = LEVELS.sizeOf(0);
const part = { left: 2560 / width, top: 2560 / height, right: 3760 / width, bottom: 3360 / height };
const still = { part, dx: 0, dy: 0 };

describe('levelFor of ViewLevels', () => {
  it.each([[96, 24], [24, 24], [23.99, 24], [23, 12], [12, 12], [7, 6], [6, 6], [5, 4], [3, 2], [2, 2], [0.4, 2]])('takes for cells %f pixels of the screen wide those of %i', (side, painted) => {
    expect(LEVELS.sizeOf(LEVELS.levelFor(side)).width).toBe((SIZE.cols + 0.5) * painted);
  });
});

describe('ViewLevels of several sources', () => {
  const [near, far, farthest] = [{ cols: 1000, rows: 701 }, { cols: 200, rows: 141 }, { cols: 67, rows: 47 }];
  const levels = ViewLevels.ofSources([near, far, farthest]);

  it('has of each what is farther than the one before', () => {
    expect(levels.all.map(({ side, across, source }) => [side, across, source])).toEqual([[24, 1, 0], [12, 1, 0], [6, 1, 0], [4, 1, 0], [2, 1, 0], [6, 5, 1], [4, 5, 1], [2, 5, 1], [4, 15, 2], [2, 15, 2]]);
    expect([24, 2, 1.5, 0.5, 0.3, 0.1].map(side => levels.levelFor(side))).toEqual([0, 4, 5, 7, 8, 9]);
  });

  it('has the farther sources under one, the farthest the lowest, and asks for what is in sight of the next one before all else', () => {
    expect([0, 4, 5, 7, 8, 9].map(level => levels.under(level))).toEqual([[9, 7], [9, 7], [9], [9], [9], [9]]);
    const wanted = chunksWanted({ part: { left: 0.4, top: 0.4, right: 0.5, bottom: 0.5 }, dx: 0, dy: 0 }, 1, levels);
    expect([wanted[0].spot.level, wanted[0].why]).toEqual([7, 'under']);
    expect([wanted[1].spot.level, wanted[1].why]).toEqual([1, 'seen']);
  });

  it('lays the grids of all of them on each other', () => {
    const { left, top } = levels.pixelsOf({ left: 0.25 / 1000.5, top: 0.25 / 701.5, right: 1, bottom: 1 }, 7);
    expect(left).toBeCloseTo(0.25 * 2);
    expect(top).toBeCloseTo(0.25 * 2);
    const { right, bottom } = levels.pixelsOf({ left: 0, top: 0, right: 1000.25 / 1000.5, bottom: 1 }, 7);
    expect(right).toBeCloseTo(200.25 * 2);
    expect(bottom).toBeLessThanOrEqual(levels.sizeOf(7).height);
  });

  it('refuses sizes that do not follow from each other', () => {
    expect(() => ViewLevels.ofSources([near, { cols: 250, rows: 176 }])).toThrow('Level 1');
    expect(() => ViewLevels.ofSources([near, far, far])).toThrow('Level 2');
  });
});

describe('chunksWanted', () => {
  it('has what is in sight first, roughly and then as it is, then what is right around that, then the rest of the rough level', () => {
    const wanted = chunksWanted(still, 0, LEVELS);
    const isSeen = ({ x, y }: { x: number; y: number }) => x >= 10 && x <= 14 && y >= 10 && y <= 13;
    const isRough = ({ spot, why }: (typeof wanted)[number], as: string) => spot.level === ROUGH && why === as;
    expect(wanted.slice(0, 4).every(one => isRough(one, 'under'))).toBe(true);
    expect(wanted.slice(4, 24).every(({ spot, why }) => spot.level === 0 && isSeen(spot) && why === 'seen')).toBe(true);
    const others = wanted.slice(24).findIndex(({ why }) => why !== 'near') + 24;
    expect(wanted.slice(24, others).every(({ spot }) => spot.level === 0 && !isSeen(spot))).toBe(true);
    expect(wanted.slice(others, others + 2).every(one => isRough(one, 'coarse'))).toBe(true);
    expect(wanted.length).toBeGreaterThan(others + 2);
    expect(new Set(wanted.map(({ spot }) => keyOf(spot))).size).toBe(wanted.length);
  });

  it('has it so from the farthest too, where the rough level is as large', () => {
    const whole = { part: { left: 0, top: 0, right: 1, bottom: 1 }, dx: 0, dy: 0 };
    expect(chunksWanted(whole, ROUGH - 1, LEVELS).map(({ spot, why }) => `${spot.level} ${why}`)).toEqual([...Array(6).fill(`${ROUGH} under`), ...Array(6).fill(`${ROUGH - 1} seen`)]);
  });

  it('has the water near what is in sight after the rough level, where the cells are large enough to see it', () => {
    const flows = [0, 1, 2].map(level => {
      const [wanted, dry] = [true, false].map(isMoving => chunksWanted(still, level, LEVELS, isMoving));
      expect(wanted.filter(({ why }) => why !== 'water')).toEqual(dry);
      const water = wanted.filter(({ why }) => why === 'water').map(({ spot }) => keyOf(spot));
      if (water.length > 0) {
        expect(new Set(water)).toEqual(new Set(wanted.filter(({ why }) => why === 'seen' || why === 'near').map(({ spot }) => keyOf(spot))));
        expect(wanted[wanted.findIndex(({ why }) => why === 'water') - 1].why).toBe('coarse');
      }
      return water.length > 0;
    });
    expect(flows).toEqual([true, true, false]);
  });

  it('goes ahead the way that is scrolled, and leaves what lies behind', () => {
    const far = (dx: number) => {
      const columns = chunksWanted({ part, dx, dy: 0 }, 0, LEVELS).filter(({ spot }) => spot.level === 0).map(({ spot: { x } }) => x);
      return [Math.min(...columns), Math.max(...columns)];
    };
    const [west, east] = far(0);
    const perMs = (part.right - part.left) / 400;
    expect(far(perMs)[0]).toBeGreaterThan(west);
    expect(far(perMs)[1]).toBeGreaterThan(east);
    expect(far(-perMs)[0]).toBeLessThan(west);
    expect(far(-perMs)[1]).toBeLessThan(east);
    // However fast, it is no more than a few times what is in sight.
    expect((far(1000 * perMs)[1] - east) * CHUNK_SIDE).toBeLessThan(3 * 1200);
  });
});

describe('coarseAround', () => {
  it('is all of a map of up to a thousand cells, and as much around what is in sight of a larger one', () => {
    expect(coarseAround(part, ROUGH, LEVELS)).toEqual({ left: 0, top: 0, right: 601, bottom: 401 });
    const { left, right } = coarseAround({ left: 0.5, top: 0.5, right: 0.51, bottom: 0.51 }, ROUGH, ViewLevels.ofMap({ cols: 4000, rows: 4000 }));
    expect(right - left).toBeGreaterThan(2000);
    expect(right - left).toBeLessThan(3000);
  });
});
