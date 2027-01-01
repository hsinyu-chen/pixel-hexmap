import { describe, expect, it } from 'vitest';
import { mapPrompt } from './map-prompts.js';
import { STYLE_IDS, kindsAt } from './styles.js';

interface Answer {
  readonly required: readonly string[];
  readonly properties: { readonly things: { readonly items: Answer & { readonly properties: { readonly points: { readonly items: { readonly properties: object } } } } } };
}

const { system, schema } = mapPrompt({ cols: 32, rows: 20 });

describe('mapPrompt', () => {
  it('lists every style and every kind of terrain of a region but the track, the bridge, the ferry, the city, the villas and the manor, once and with what it is, and snow as tundra', () => {
    const lines = system.split('\n');
    for (const name of [...STYLE_IDS, ...kindsAt('region'), 'tundra']) {
      expect(lines.filter(line => line.startsWith(`  ${name}: `) && line.length > name.length + 4), name).toHaveLength(['track', 'bridge', 'ferry', 'city', 'villas', 'manor', 'snow'].includes(name) ? 0 : 1);
    }
  });

  it('says how large the map is, to the model and in the schema', () => {
    for (const [cols, rows] of [[32, 20], [7, 45]]) {
      const asked = mapPrompt({ cols, rows });
      expect(asked.system).toContain(`a grid of ${cols} columns and ${rows} rows. x counts the columns from 0 in the west to ${cols - 1} in the east, y counts the rows from 0 in the north to ${rows - 1} in the south.`);
      expect((asked.schema as Answer).properties.things.items.properties.points.items.properties).toEqual({
        x: { type: 'integer', minimum: 0, maximum: cols - 1 }, y: { type: 'integer', minimum: 0, maximum: rows - 1 },
      });
    }
  });

  it('asks for the plan first, in the order it was measured with, and for the object alone', () => {
    const { required, properties } = schema as Answer;
    expect(required).toEqual(['plan', 'style', 'base', 'things']);
    expect(properties.things.items.required).toEqual(['what', 'terrain', 'shape', 'points']);
    expect(system.endsWith('The first character of your answer is {.')).toBe(true);
  });

  it('has no most for the points of a thing, with which Gemini refuses it', () => {
    expect(JSON.stringify(schema).match(/"maxItems":\d+/g)).toEqual(['"maxItems":24']);
  });

  it('says what is wrong with a size', () => {
    expect(() => mapPrompt({ cols: 0, rows: 20 })).toThrow('`cols` is 0; it takes a whole number from 1.');
    expect(() => mapPrompt({ cols: 32, rows: NaN })).toThrow('`rows` is NaN; it takes a whole number from 1.');
  });
});
