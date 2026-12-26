import { describe, expect, it } from 'vitest';
import { UNSEEN, type HexMap } from './hex-map.js';
import { hexScene } from './hex-scene.js';

const MAP: HexMap = { cols: 3, rows: 2, cells: [0, 1, UNSEEN, 1, 0, 0], looks: ['forest', { kind: 'town', style: 'gothic' }] };

describe('hexScene', () => {
  it('does not keep that the middle of a cell never seen is to stay free', () => {
    const { terrain, marked } = hexScene({ ...MAP, keepClear: [1, 2] });
    expect([[...terrain], [...marked]]).toEqual([[0, 1, UNSEEN, 1, 0, 0], [1]]);
  });

  it.each<[string, object, string]>([
    ['columns that are no whole number', { cols: 1.5 }, '`cols` is 1.5; it takes a whole number from 1.'],
    ['no rows', { rows: 0, cells: [] }, '`rows` is 0; it takes a whole number from 1.'],
    ['too few cells', { cells: [0, 1] }, '`cells` has 2 entries; the map has 6 cells.'],
    ['a cell of a look that does not exist', { cells: [0, 1, 2, 1, 0, 0] }, '`cells[2]` is 2; it takes the index of one of the 2 `looks`, or -1 for a cell never seen.'],
    ['a cell to keep clear off the map', { keepClear: [6] }, '`keepClear` has the cell 6; the cells of the map go from 0 to 5.'],
    ['a look that does not exist', { looks: ['forest', 'castle'] }, '"castle": No look has this name; there are plain, grass, '],
    ['a style that does not exist', { style: 'Gothic' }, '"Gothic": No style has this name; there are medieval, '],
    ['null for a style', { style: null }, '"null": No style has this name; there are medieval, '],
    ['a style of one look that does not exist', { looks: ['forest', { kind: 'town', style: 'goth' }] }, '"goth": No style has this name; there are medieval, '],
    ['a kind that does not exist in a style of its own', { style: { castle: null } }, '"castle", in a style of its own: No kind of terrain has this name; there are grass, '],
    ['a scale that does not exist', { scale: 'town' }, '"town": No scale has this name; there are region, village.'],
  ])('says what is wrong with %s', (_what, change, message) => {
    expect(() => hexScene({ ...MAP, ...change })).toThrow(message);
  });
});
