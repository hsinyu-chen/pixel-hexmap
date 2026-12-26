import { STYLE_IDS, TERRAIN_KINDS } from 'pixel-hexmap';
import { recipeOf } from 'pixel-hexmap/draw';
import { describe, expect, it } from 'vitest';
import { written } from './written';

describe('written', () => {
  it('is JSON of the same recipe', () => {
    for (const style of STYLE_IDS) {
      for (const kind of TERRAIN_KINDS) {
        const recipe = recipeOf(kind, { style });
        expect(JSON.parse(written(recipe))).toEqual(JSON.parse(JSON.stringify(recipe)));
      }
    }
  });

  it('puts fields on one line as far as they fit, and the rows of a picture under each other', () => {
    expect(written({ height: 4, liquid: false, ground: { base: '#9a8a55', layers: [] }, props: [{ rows: ['ab', 'ba'] }] })).toBe([
      '{',
      '  "height": 4, "liquid": false,',
      '  "ground": { "base": "#9a8a55", "layers": [] },',
      '  "props": [',
      '    {',
      '      "rows": [',
      '        "ab",',
      '        "ba"',
      '      ]',
      '    }',
      '  ]',
      '}',
    ].join('\n'));
  });
});
