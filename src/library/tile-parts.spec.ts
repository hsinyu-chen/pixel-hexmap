import { describe, expect, it } from 'vitest';
import { recipeOf } from '../hex-scene.js';
import { STYLE_IDS } from '../styles.js';
import { BRIDGE_MIDDLE_PARTS, GATE_ROOF } from './bridge-parts.js';
import { fromEndToEnd } from './tile-parts.js';

describe('fromEndToEnd', () => {
  it('has the nearer end over all else, and the same as the other but for where it is', () => {
    const [end, between] = [{ x: 2, y: 3, rows: ['a'] }, { x: 0, y: 9, rows: ['b'] }];
    expect(fromEndToEnd(end, 16, between)).toEqual([end, between, { x: 2, y: 19, rows: ['a'] }]);
  });

  it('is what the gates of all styles down the map are of, and the gate houses and the roofs over a bridge', () => {
    for (const style of STYLE_IDS) {
      const [far, , near, ...more] = recipeOf('gate', { style }).gate!.down!.shapes;
      expect([near, more.length], style).toEqual([{ ...far, y: 16 }, 0]);
    }
    for (const [far, , near] of [BRIDGE_MIDDLE_PARTS.pavilion, GATE_ROOF]) expect(near).toEqual({ ...far, y: near.y });
  });
});
