import { describe, expect, it } from 'vitest';
import type { TerrainLook } from './hex-map.js';
import { hexScene, recipeOf } from './tile-scene.js';

describe('hexScene', () => {
  const looksOf = (cols: number, ...looks: TerrainLook[]) => hexScene({ cols, rows: 1, cells: Array<number>(cols).fill(0), looks }).looks;

  it('makes a look ready once for each recipe and size of a cell', () => {
    const own = { ...recipeOf('forest'), height: 3 };
    const [forest, mine] = looksOf(1, 'forest', own);
    expect(looksOf(2, 'grass', 'forest', own).slice(1)).toEqual([forest, mine]);
    expect(looksOf(2, 'forest')[0]).toBe(forest);
    expect(looksOf(2, own)[0]).toBe(mine);
    expect(looksOf(1000, 'forest')[0]).not.toBe(forest);
    expect(looksOf(1, { ...own })[0]).not.toBe(mine);
  });
});
