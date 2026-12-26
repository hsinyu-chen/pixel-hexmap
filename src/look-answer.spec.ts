import { describe, expect, it } from 'vitest';
import { lookFromAnswer } from './look-answer.js';
import type { LookWay } from './look-prompts.js';
import { PARTS_ANSWER, SHAPES_ANSWER } from './testing/look-answers.js';
import { readTileRecipe, type WrittenRecipe } from './tile-recipe.js';

/** The look read from `answer`, which must give one that is a recipe without problems. */
function lookOf(way: LookWay, answer: object): WrittenRecipe {
  const planned = lookFromAnswer(answer, way);
  if (!planned) throw new Error('no look');
  const { recipe } = planned;
  expect(readTileRecipe(recipe)).toEqual({ recipe, problems: [] });
  return recipe;
}

/** The answer with only one thing, `width` × 6, of one shape in red unless `shape` says otherwise. */
const drawn = (width: number, shape: object) => ({ ...SHAPES_ANSWER, things: [{ name: 'thing', width, height: 6, amount: 'few', shapes: [{ kind: 'rect', x: 0, y: 0, w: width, h: 6, color: '#ff2200', glow: false, ...shape }] }] });

describe('lookFromAnswer', () => {
  it('reads parts by their names, on ground grained in shades of its colour', () => {
    expect(lookOf('parts', PARTS_ANSWER)).toEqual({
      height: 5,
      liquid: false,
      ground: {
        base: '#4a4a4a',
        layers: [
          { pattern: 'blotches', color: '#404040', size: 5, amount: 1 },
          { pattern: 'blotches', color: '#5e5e5c', size: 5, amount: 1 },
          { pattern: 'grains', color: '#404040', size: 1, amount: 2 },
          { pattern: 'grains', color: '#5e5e5c', size: 1, amount: 1 },
          { pattern: 'cracks', color: '#333333', size: 6, amount: 3 },
        ],
      },
      props: [
        { name: '', part: 'twisted_tree', color: '#2b2b2b', amount: 3 },
        { name: '', part: 'spore_pod', color: '#ffffff', amount: 5 },
        { name: '', part: 'fallen_trunk', color: '#e0e0e0', amount: 1 },
      ],
    });
  });

  it('reads drawn things, leaving out one as dark as the ground', () => {
    const { height, liquid, props } = lookOf('shapes', SHAPES_ANSWER);
    expect([height, liquid]).toEqual([2, true]);
    expect(props).toEqual([{ ...SHAPES_ANSWER.things[0], amount: 3, grows: false }]);
  });

  it('has straight edges only where the answer says so', () => {
    for (const [way, answer] of [['parts', PARTS_ANSWER], ['shapes', SHAPES_ANSWER]] as const) {
      expect(lookOf(way, { ...answer, edge: 'straight' }).edge).toBe('straight');
      for (const edge of ['normal', 'round', undefined]) expect(lookOf(way, { ...answer, edge }), String(edge)).not.toHaveProperty('edge');
    }
  });

  it('runs no pattern over a ground without one, or with one there is not', () => {
    for (const pattern of ['none', 'sparkles']) {
      const { ground } = lookOf('parts', { ...PARTS_ANSWER, pattern });
      expect(ground.layers.map(layer => layer.pattern)).toEqual(['blotches', 'blotches', 'grains', 'grains']);
    }
  });

  it('takes the usual height and amount for words that were not offered', () => {
    const { height, props } = lookOf('parts', { ...PARTS_ANSWER, height: 'constructor', things: [{ part: 'rock', color: '#ffffff', amount: 7 }] });
    expect([height, props]).toEqual([5, [{ name: '', part: 'rock', color: '#ffffff', amount: 5 }]]);
  });

  describe.each([['parts', PARTS_ANSWER], ['shapes', SHAPES_ANSWER]] as const)('from an answer for %s', (way, answer) => {
    it.each([
      ['nothing', undefined],
      ['null', null],
      ['text', JSON.stringify(answer)],
      ['a list', [answer]],
      ['empty', {}],
      ['without a ground', { ...answer, ground_color: undefined }],
      ['with a word for the ground colour', { ...answer, ground_color: 'brass' }],
    ])('gives none when it is %s', (_case, given) => {
      expect(lookFromAnswer(given, way)).toBeNull();
    });

    it('gives the ground alone when there is nothing on it that can be read', () => {
      for (const things of [undefined, 'rocks', [], [null, 'rock', {}], [{ part: 'coral', color: '#ff7f50', amount: 'many' }], [{ name: 'rock', shapes: 'round' }]]) {
        expect(lookOf(way, { ...answer, things }).props, JSON.stringify(things)).toEqual([]);
      }
    });
  });

  it.each([['  Black trees over ash. ', 'Black trees over ash.'], ['', ''], [undefined, ''], [7, '']])('says what the model saw: %j', (look, said) => {
    expect(lookFromAnswer({ ...PARTS_ANSWER, look }, 'parts')!.description).toBe(said);
  });

  it('leaves out a part there is not and keeps the others', () => {
    const [first] = PARTS_ANSWER.things;
    expect(lookOf('parts', { ...PARTS_ANSWER, things: [{ part: 'coral', color: '#ff7f50', amount: 'many' }, first] }).props).toHaveLength(1);
  });

  it('takes only things made the way that was asked for', () => {
    expect(lookOf('parts', { ...PARTS_ANSWER, things: SHAPES_ANSWER.things }).props).toEqual([]);
    expect(lookOf('shapes', { ...SHAPES_ANSWER, things: PARTS_ANSWER.things }).props).toEqual([]);
    const [first] = SHAPES_ANSWER.things;
    expect(lookOf('shapes', { ...SHAPES_ANSWER, things: [{ ...first, part: 'rock', grows: true }] }).props).toEqual(lookOf('shapes', SHAPES_ANSWER).props);
  });

  it('leaves parts as dark as the ground, which are shaded to be seen', () => {
    expect(lookOf('parts', { ...PARTS_ANSWER, ground_color: '#1a1a1a', things: [{ part: 'rock', color: '#1a1a1a', amount: 'some' }] }).props).toHaveLength(1);
  });

  it('takes only the shapes that were offered, and no more than were', () => {
    const [first] = SHAPES_ANSWER.things;
    const pixels = { kind: 'pixels', x: 0, y: 0, palette: { a: '#ffffff' }, rows: ['ab'] };
    const things = [{ ...first, shapes: [pixels, ...first.shapes] }, { ...first, shapes: [pixels] }];
    expect(lookOf('shapes', { ...SHAPES_ANSWER, things }).props).toEqual(lookOf('shapes', SHAPES_ANSWER).props);

    const shapes = Array.from({ length: 9 }, (_, x) => ({ ...first.shapes[0], x }));
    expect(lookOf('shapes', { ...SHAPES_ANSWER, things: [{ ...first, shapes }] }).props).toMatchObject([{ shapes: shapes.slice(0, 8) }]);
  });

  describe('drawn things', () => {
    const shown = (answer: object) => lookOf('shapes', answer).props.length;

    it('are gone when they do not stand out from the ground', () => {
      expect(shown(drawn(8, {}))).toBe(1);
      expect(shown(drawn(8, { color: '#333333' }))).toBe(0);
    });

    it('are gone when they have fewer than eight pixels, the light around them counted', () => {
      expect(shown(drawn(5, { x: 2, y: 2, w: 1, h: 1 }))).toBe(0);
      expect(shown(drawn(5, { x: 2, y: 2, w: 1, h: 1, glow: true }))).toBe(1);
      expect(shown(drawn(5, { x: 20, y: 2 }))).toBe(0);
    });
  });
});
