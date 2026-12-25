import { describe, expect, it } from 'vitest';
import { LOOK_PROMPTS, lookQuestion } from './look-prompts.js';
import { TILE_PIECES } from './tile-pieces.js';

const WAYS = ['parts', 'shapes'] as const;

describe('LOOK_PROMPTS', () => {
  it('list every ready-made part with what it looks like', () => {
    const lines = LOOK_PROMPTS.parts.system.split('\n');
    expect(TILE_PIECES).toHaveLength(47);
    for (const part of TILE_PIECES) expect(lines.filter(line => line.startsWith(`- ${part}: `) && line.length > part.length + 4), part).toHaveLength(1);
  });

  it.each(WAYS)('ask about the ground before the things on it, in the order they were measured with (%s)', way => {
    const { required } = LOOK_PROMPTS[way].schema as { required: string[] };
    expect(required).toEqual(['look', 'ground_color', 'pattern', 'pattern_color', 'liquid', 'height', 'edge', 'things']);
  });

  it.each(WAYS)('ask for colours as digits, at most as long as those, and for the object alone (%s)', way => {
    const { system, schema } = LOOK_PROMPTS[way];
    expect(system).toContain('Every colour is a # and six hexadecimal digits, never a word.');
    expect(system.endsWith('The first character of your answer is {.')).toBe(true);
    const colours = [...JSON.stringify(schema).matchAll(/"(?:\w+_)?color":(\{[^}]*\})/g)].map(([, colour]) => JSON.parse(colour) as unknown);
    expect(colours).toEqual(Array.from({ length: 3 }, () => ({ type: 'string', maxLength: 7 })));
  });

  it.each(WAYS)('have no list of limited length inside another, which Gemini refuses (%s)', way => {
    const limits = JSON.stringify(LOOK_PROMPTS[way].schema).match(/"(?:min|max)Items"/g);
    expect(limits).toEqual(['"minItems"', '"maxItems"']);
  });
});

describe('lookQuestion', () => {
  it('names the terrain, and says what it is like and which parts it has now where that is given', () => {
    expect(lookQuestion({ name: 'Glass desert' })).toBe('Terrain: Glass desert');
    expect(lookQuestion({ name: 'Glass desert', desc: '', partsNow: [] })).toBe('Terrain: Glass desert');
    expect(lookQuestion({ name: 'Glass desert', desc: 'Sand melted into glass.' })).toBe('Terrain: Glass desert\nSand melted into glass.');
    expect(lookQuestion({ name: 'Glass desert', desc: 'Sand melted into glass.', partsNow: ['crystals', 'rock', 'crystals'] })).toBe('Terrain: Glass desert\nSand melted into glass.\n\nParts it has now: crystals, rock');
  });
});
