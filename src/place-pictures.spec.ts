import { describe, expect, it } from 'vitest';
import { BUILDING_KINDS } from './place-kinds.js';
import { buildingPicture } from './place-pictures.js';
import { STYLE_IDS } from './styles.js';

describe.each(STYLE_IDS)('buildingPicture in %s', style => {
  it('has another picture for each building, that fits on a map and can be drawn', () => {
    const pictures = BUILDING_KINDS.map(kind => ({ kind, ...buildingPicture(kind, style) }));
    expect(new Set(pictures.map(({ shapes }) => JSON.stringify(shapes))).size).toBe(BUILDING_KINDS.length);
    for (const { kind, width, height, shapes } of pictures) {
      expect(width, kind).toBeLessThanOrEqual(32);
      expect(height, kind).toBeLessThanOrEqual(36);
      for (const shape of shapes) {
        if (shape.kind !== 'pixels') continue;
        expect(new Set(shape.rows.map(row => row.length)).size, kind).toBe(1);
        expect([...new Set(shape.rows.join(''))].filter(letter => letter !== '.' && !(letter in shape.palette)), kind).toEqual([]);
      }
    }
  });
});
