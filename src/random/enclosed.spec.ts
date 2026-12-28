import { describe, expect, it } from 'vitest';
import { enclosed } from './enclosed.js';
import { gridOf } from './grid.js';

const COSTS: Readonly<Record<string, number>> = { '#': 0, '~': 1, '.': 4, s: 4, o: 4 };
/** The rows with a `+` wherever something that is no start is shut in with the `s`; around the map and at each `o` is outside. */
const shutIn = (rows: string): string => {
  const lines = rows.trim().split('\n').map(row => row.trim().split(' '));
  const cells = lines.flat();
  const grid = gridOf({ cols: lines[0].length, rows: lines.length });
  const shut = enclosed(grid, [...cells.keys()].filter(cell => cells[cell] === 's'), { costOf: cell => COSTS[cells[cell]], isOut: cell => cells[cell] === 'o' || grid.neighbours[cell].length < 6 });
  return lines.map((line, row) => line.map((letter, col) => (letter !== 's' && shut.has(row * line.length + col) ? '+' : letter)).join(' ')).join('\n');
};
const picture = (rows: string) => rows.trim().split('\n').map(row => row.trim()).join('\n');

describe('enclosed', () => {
  it('is all that walls are around, and nothing of them or behind them', () => {
    expect(shutIn(`
      . . . . . . . . .
      . . # # # # # . .
      . . # s . . # . .
      . . # . ~ . # . .
      . . # # # # # . .
      . . . . . . . . .`)).toBe(picture(`
      . . . . . . . . .
      . . # # # # # . .
      . . # s + + # . .
      . . # + + + # . .
      . . # # # # # . .
      . . . . . . . . .`));
  });

  it('ends in the shortest line where the walls are open', () => {
    expect(shutIn(`
      . . . . . . . . . . .
      . . # # # # # # . . .
      . . # s s . . . . . .
      . . # s s . . . . . .
      . . # s . . . . . . .
      . . # # # # # # . . .
      . . . . . . . . . . .`)).toBe(picture(`
      . . . . . . . . . . .
      . . # # # # # # . . .
      . . # s s + . . . . .
      . . # s s + . . . . .
      . . # s + + . . . . .
      . . # # # # # # . . .
      . . . . . . . . . . .`));
  });

  it('ends at water sooner than on land, and beside a start that is next to the outside', () => {
    expect(shutIn(`
      . . . . . . . . . .
      . . # # # # # # . .
      . . # s . . . ~ . .
      . . # s . . . ~ . .
      . . # s . . . ~ . .
      . . # # # # # # . .
      . . . . . . . . . .`)).toBe(picture(`
      . . . . . . . . . .
      . . # # # # # # . .
      . . # s + + + + . .
      . . # s + + + + . .
      . . # s + + + + . .
      . . # # # # # # . .
      . . . . . . . . . .`));
    expect(shutIn('. . . . .\n. # # # .\n. # s o .\n. # # # .\n. . . . .')).toBe('. . . . .\n. # # # .\n. # s o .\n. # # # .\n. . . . .');
  });
});
