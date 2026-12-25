import { BUILTIN_TILE_IDS } from 'pixel-hexmap';
import { hexScene } from 'pixel-hexmap/draw';
import { describe, expect, it } from 'vitest';
import { besides, randomMap } from './random-map';

describe('randomMap', () => {
  const seeds = Array.from({ length: 40 }, (_, seed) => seed * 7919);

  it('is the same for the same seed, and another for another', () => {
    expect(randomMap(5)).toEqual(randomMap(5));
    expect(randomMap(5).cells).not.toEqual(randomMap(6).cells);
  });

  it.each(seeds)('is an island whose rivers go down to the sea: seed %i', seed => {
    const map = randomMap(seed);
    expect(() => hexScene({ ...map, looks: BUILTIN_TILE_IDS })).not.toThrow();
    const kindOf = (cell: number) => BUILTIN_TILE_IDS[map.cells[cell]];
    expect(map.cells.filter((_, cell) => kindOf(cell) !== 'sea').length).toBeGreaterThan(100);

    // A road over a river is a bridge, so the water goes on under it.
    const reached = new Set(map.cells.map((_, cell) => cell).filter(cell => kindOf(cell) === 'sea'));
    const open = [...reached];
    for (let cell = open.pop(); cell !== undefined; cell = open.pop()) {
      for (const next of besides(cell)) {
        if (reached.has(next) || !['river', 'road', 'structure', 'town'].includes(kindOf(next))) continue;
        reached.add(next);
        open.push(next);
      }
    }
    expect(map.cells.map((_, cell) => cell).filter(cell => kindOf(cell) === 'river' && !reached.has(cell))).toEqual([]);
  });
});
