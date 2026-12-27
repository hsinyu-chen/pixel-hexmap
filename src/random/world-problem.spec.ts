import { describe, expect, it } from 'vitest';
import { sentenceOf, type MapProblem } from './world-problem.js';

describe('sentenceOf', () => {
  it.each<[MapProblem, string]>([
    [{ code: 'under-sea', of: 'lake', name: 'Mirror' }, 'Mirror is not on the map: the sea is there.'],
    [{ code: 'off-course', of: 'river', name: 'Beck' }, 'Beck does not go by all that it was to: other water is in its way.'],
    [{ code: 'no-mouth', of: 'river', name: 'Beck', into: 'sea' }, 'Beck does not come to the sea.'],
    [{ code: 'no-mouth', of: 'river', name: 'Beck', into: 'edge' }, 'Beck does not come to the edge of the map.'],
    [{ code: 'no-mouth', of: 'river', name: 'Beck' }, 'Beck does not come to any other water.'],
    [{ code: 'unknown-stop', of: 'river', name: 'Beck' }, 'Beck goes by something that is not on the map.'],
    [{ code: 'off-map', of: 'lake', name: 'Mirror' }, 'Mirror is outside of the map.'],
    [{ code: 'not-as-said', of: 'place', name: 'Mill', from: 'Keep' }, 'Mill is not where it is said to be from Keep.'],
    [{ code: 'unknown-size', of: 'land', name: 'The Downs', taken: 'medium' }, 'How large The Downs is cannot be read, so it is taken for medium.'],
    [{ code: 'unfit-cover', of: 'land', name: 'The Downs', taken: 'grass' }, 'What covers The Downs does not go with this map, so it is taken for grass.'],
    [{ code: 'no-strait', of: 'land', name: 'The Bar', from: 'The Downs' }, 'There is no room for water between The Bar, which is an island, and The Downs.'],
    [{ code: 'moved', of: 'place', name: 'Mill', units: 12.4 }, 'Mill is 12 from where it was to be: there is water, or another place, all around there.'],
  ])('says %o', (problem, sentence) => {
    expect(sentenceOf(problem)).toBe(sentence);
  });
});
