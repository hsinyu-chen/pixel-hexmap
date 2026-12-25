import { describe, expect, it } from 'vitest';
import { MEDIEVAL_TILES } from './medieval-tiles.js';
import { grouped, standing } from './place-parts.js';
import { pixelPicture } from './tile-parts.js';

describe('standing', () => {
  it('gives what stands on a tile by its name, and says what there is where nothing has it', () => {
    expect(standing(MEDIEVAL_TILES.industry, 'headframe')).toBe(MEDIEVAL_TILES.industry.props[2]);
    expect(() => standing(MEDIEVAL_TILES.industry, 'mill')).toThrow('"mill": Nothing of this name stands on the tile; there are smelter, mine mouth, headframe.');
  });
});

describe('grouped', () => {
  it('lays pictures over each other on a canvas as large as all of them', () => {
    const [low, high] = [pixelPicture({ a: '#112233' }, ['aaa']), pixelPicture({ b: '#445566' }, ['b', 'b', 'b'])];
    const { width, height, shapes } = grouped([low, 0, 4], [high, 2, 1]);
    expect([width, height]).toEqual([3, 5]);
    expect(shapes).toEqual([{ ...low.shapes[0], x: 0, y: 4 }, { ...high.shapes[0], x: 2, y: 1 }]);
  });
});
