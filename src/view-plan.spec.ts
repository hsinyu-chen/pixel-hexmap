import { describe, expect, it } from 'vitest';
import { CHUNK_SIDE, COARSEST, keyOf, levelFor, levelSize } from './view-levels.js';
import { chunksWanted, coarseAround } from './view-plan.js';

const SIZE = { cols: 300, rows: 200 };
/** What a window of 1200 × 800 pixels shows, cells 24 pixels wide, with its top left corner at a chunk. */
const { width, height } = levelSize(SIZE, 0);
const part = { left: 2560 / width, top: 2560 / height, right: 3760 / width, bottom: 3360 / height };
const still = { part, dx: 0, dy: 0 };

describe('levelFor', () => {
  it.each([[96, 24], [24, 24], [23.99, 24], [23, 12], [12, 12], [7, 6], [6, 6], [5, 4], [3, 2], [2, 2], [0.4, 2]])('takes for cells %f pixels of the screen wide those of %i', (side, painted) => {
    expect(levelSize(SIZE, levelFor(side)).width).toBe((SIZE.cols + 0.5) * painted);
  });
});

describe('chunksWanted', () => {
  it('has what is in sight first, then what is right around that, then the coarsest level', () => {
    const wanted = chunksWanted(still, 0, SIZE);
    const isSeen = ({ x, y }: { x: number; y: number }) => x >= 10 && x <= 14 && y >= 10 && y <= 13;
    expect(wanted.slice(0, 20).every(({ spot, why }) => isSeen(spot) && why === 'seen')).toBe(true);
    const others = wanted.slice(20).findIndex(({ why }) => why !== 'near') + 20;
    expect(wanted.slice(20, others).every(({ spot }) => spot.level === 0 && !isSeen(spot))).toBe(true);
    expect(wanted.slice(others, others + 6).map(({ spot }) => spot.level)).toEqual(Array(6).fill(COARSEST));
    expect(wanted.length).toBeGreaterThan(others + 6);
    expect(new Set(wanted.map(({ spot }) => keyOf(spot))).size).toBe(wanted.length);
  });

  it('has the water near what is in sight after the coarsest level, where the cells are large enough to see it', () => {
    const flows = [0, 1, 2].map(level => {
      const [wanted, dry] = [true, false].map(isMoving => chunksWanted(still, level, SIZE, isMoving));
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
      const columns = chunksWanted({ part, dx, dy: 0 }, 0, SIZE).filter(({ spot }) => spot.level === 0).map(({ spot: { x } }) => x);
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
    expect(coarseAround(part, SIZE)).toEqual({ left: 0, top: 0, right: 601, bottom: 401 });
    const { left, right } = coarseAround({ left: 0.5, top: 0.5, right: 0.51, bottom: 0.51 }, { cols: 4000, rows: 4000 });
    expect(right - left).toBeGreaterThan(2000);
    expect(right - left).toBeLessThan(3000);
  });
});
