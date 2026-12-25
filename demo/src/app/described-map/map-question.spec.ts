import { mapPrompt } from 'pixel-hexmap/prompt';
import { describe, expect, it } from 'vitest';
import { CASTLE_ANSWER, RIVER_ANSWER, WALL_ANSWER } from '../../../../src/testing/map-answers';
import { mapQuestion } from './map-question';

const { system, schema, text, read } = mapQuestion('A river.');

describe('mapQuestion', () => {
  it('asks for a map of the size of the page', () => {
    expect({ system, schema, text }).toEqual({ ...mapPrompt({ cols: 36, rows: 22 }), text: 'A river.' });
  });

  it.each([['river', RIVER_ANSWER, 'town'], ['castle', CASTLE_ANSWER, 'structure'], ['wall', WALL_ANSWER, 'town']])('begins at the first town or large building: %s', (_, answer, kind) => {
    const { map, plan } = read(answer)!;
    expect([map.cols, map.rows, map.cells.length, map.style, plan]).toEqual([36, 22, 36 * 22, 'medieval', answer.plan]);
    const [start] = map.walked!;
    expect(map.looks[map.cells[start]]).toBe(kind);
    expect(Array.from(map.cells).slice(0, start).map(look => map.looks[look])).not.toContain(kind);
  });

  it('begins on land where nobody lives, and anywhere without that', () => {
    const things = [{ what: 'isle', terrain: 'grass', shape: 'spot', points: [{ x: 20, y: 9 }] }];
    expect(read({ base: 'sea', things })!.map.walked).toEqual([9 * 36 + 20]);
    expect(read({ base: 'sea', things: [{ ...things[0], terrain: 'lake' }] })!.map.walked).toEqual([0]);
  });

  it('leaves the style as it is without one that can be read, and has no use for an answer without a map', () => {
    expect(read({ ...CASTLE_ANSWER, style: 'baroque' })!.map).not.toHaveProperty('style');
    expect([read({ ...CASTLE_ANSWER, things: [] }), read(undefined)]).toEqual([null, null]);
  });
});
