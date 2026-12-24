import { describe, expect, it } from 'vitest';
import { SHADES, UNSEEN, type HexMap } from './hex-map.js';
import { hexScene } from './tile-scene.js';

const MAP: HexMap = { cols: 3, rows: 2, cells: [0, 1, UNSEEN, 1, 0, 0], looks: ['forest', { kind: 'town', set: 'gothic' }] };

describe('hexScene', () => {
  it('keeps nothing of a cell never seen: neither its shade nor that its middle is to stay free', () => {
    const { terrain, shade, marked } = hexScene({ ...MAP, shades: [0, 1, 2, 2, 0, 0], keepClear: [1, 2] });
    expect([[...terrain], [...shade], [...marked]]).toEqual([[0, 1, UNSEEN, 1, 0, 0], [0, 1, 0, 2, 0, 0], [1]]);
  });

  it('shows every cell as seen now without shades', () => {
    expect([...hexScene(MAP).shade]).toEqual(Array(6).fill(SHADES.now));
  });

  it.each<[string, object, string]>([
    ['columns that are no whole number', { cols: 1.5 }, '`cols` is 1.5; it takes a whole number from 1.'],
    ['no rows', { rows: 0, cells: [] }, '`rows` is 0; it takes a whole number from 1.'],
    ['too few cells', { cells: [0, 1] }, '`cells` has 2 entries; the map has 6 cells.'],
    ['a cell of a look that does not exist', { cells: [0, 1, 2, 1, 0, 0] }, '`cells[2]` is 2; it takes the index of one of the 2 `looks`, or -1 for a cell never seen.'],
    ['too many shades', { shades: Array(7).fill(0) }, '`shades` has 7 entries; the map has 6 cells.'],
    ['a shade that does not exist', { shades: [0, 0, 0, 3, 0, 0] }, '`shades[3]` is 3; it takes one of `SHADES`.'],
    ['a cell to keep clear off the map', { keepClear: [6] }, '`keepClear` has the cell 6; the cells of the map go from 0 to 5.'],
    ['a look that does not exist', { looks: ['forest', 'castle'] }, '"castle": No tile has this name; there are plain, grass, '],
    ['a style that does not exist', { set: 'Gothic' }, '"Gothic": No style has this name; there are medieval, '],
    ['null for a style', { set: null }, '"null": No style has this name; there are medieval, '],
    ['a style of one look that does not exist', { looks: ['forest', { kind: 'town', set: 'goth' }] }, '"goth": No style has this name; there are medieval, '],
    ['a kind that does not exist in a style of its own', { set: { castle: null } }, '"castle", in a style of its own: No kind of terrain has this name; there are grass, '],
    ['a scale that does not exist', { scale: 'town' }, '"town": No scale has this name; there are region, village.'],
  ])('says what is wrong with %s', (_what, change, message) => {
    expect(() => hexScene({ ...MAP, ...change })).toThrow(message);
  });
});
