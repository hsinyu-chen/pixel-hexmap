import { describe, expect, it } from 'vitest';
import type { HexMap } from './hex-map.js';
import { isOtherAllOver } from './map-change.js';

const LARGE: HexMap = { cols: 100, rows: 80, cells: Array<number>(8000).fill(0), looks: ['grass', 'forest'] };
const withForest = (map: HexMap, isIn: (col: number, row: number) => boolean): HexMap => ({ ...map, cells: Array.from(map.cells, (look, cell) => (isIn(cell % map.cols, Math.floor(cell / map.cols)) ? 1 : look)) });

describe('isOtherAllOver', () => {
  it.each<[string, HexMap, boolean]>([
    ['nothing', LARGE, false],
    ['a piece of land', withForest(LARGE, (col, row) => col < 50 && row < 50), false],
    ['two cells far apart', withForest(LARGE, (col, row) => (col === 0 && row === 0) || (col === 99 && row === 79)), false],
    ['cells all over', withForest(LARGE, (col, row) => col % 9 === 0 && row % 9 === 0), true],
    ['nearly everything', withForest(LARGE, () => true), true],
    ['another look for the cells', { ...LARGE, looks: ['swamp', 'forest'] }, true],
    ['another look for none of them', { ...LARGE, looks: ['grass', 'swamp'] }, false],
    ['another style', { ...LARGE, style: 'gothic' }, true],
    ['another scale', { ...LARGE, scale: 'village' }, true],
  ])('tells whether to compare a large map with %s changed', (_what, map, isOther) => expect(isOtherAllOver(LARGE, map)).toBe(isOther));

  it('leaves a map of up to a few thousand cells to be compared, whatever changed', () => {
    const small = { ...LARGE, rows: 40, cells: Array<number>(4000).fill(0) };
    expect(isOtherAllOver(small, { ...small, style: 'gothic' })).toBe(false);
  });
});
