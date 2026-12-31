import { describe, expect, it } from 'vitest';
import { drawn, kindIn } from '../testing/closer-parts.js';
import { crossingsOf } from './closer-crossings.js';
import { gridOf } from './grid.js';

describe('crossingsOf', () => {
  /** The bridges of a map with roads `=` on land and `X` over a river, each with its ends, by the columns of the row that they are in. */
  const crossingsIn = (rows: string) => {
    const map = drawn(rows, { g: 'grass', r: 'river', '=': 'road', X: 'bridge' });
    const over = new Set(Array.from(map.cells, (_, cell) => cell).filter(cell => kindIn(map, cell) === 'bridge'));
    const colOf = (cell: number) => cell % map.cols;
    return crossingsOf(gridOf(map), over, cell => ['road', 'bridge'].includes(kindIn(map, cell)!), cell => kindIn(map, cell) === 'river').map(({ over: cells, ends }) => [cells.map(colOf), ends.map(colOf)]);
  };

  it.each<[string, string, readonly unknown[]]>([
    ['one cell of a river', `
      g g r g g
      = = X = =
      g g r g g`, [[[2], [1, 3]]]],
    ['two rivers beside each other', `
      g r g r g g
      = X = X = =
      g r g r g g`, [[[1], [0, 2]], [[3], [2, 4]]]],
    ['a wide river', `
      g r r r g g
      = X X X = =
      g r r r g g`, [[[1, 2, 3], [0, 4]]]],
  ])('has a bridge over %s', (_, rows, bridges) => {
    expect(crossingsIn(rows)).toEqual(bridges);
  });

  it.each<[string, string]>([
    ['forks over it', `
      g g r = g
      = = X = =
      g g r g g`],
    ['ends in it', `
      g g r r g
      = = X r g
      g g r r g`],
    ['has it on one side alone', `
      g g g g g
      = = X = =
      g g r r g`],
    ['is over it for a cell that none of it can be seen beside', `
      g r g g g g
      = X X X = =
      g g g g r g`],
    ['goes along it', `
      g r r r r r r r r r r g
      = X X X X X X X X X = =
      g r r r r r r r r r r g`],
  ])('has none for a road that %s', (_, rows) => {
    expect(crossingsIn(rows)).toEqual([]);
  });
});
