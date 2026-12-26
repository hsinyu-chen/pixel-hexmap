import { describe, expect, it } from 'vitest';
import { Pages, indexInPage } from './tile-pages.js';

describe('Pages', () => {
  it('has a place of its own for each of a grid, on pages made when they are first asked for', () => {
    let made = 0;
    const pages = new Pages(300, 100, () => {
      made++;
      return new Map<number, string>();
    });
    expect(made).toBe(0);
    const places = [[0, 0], [299, 0], [127, 127], [128, 127], [127, 128], [128, 128], [299, 400], [0, 1]] as const;
    for (const [x, y] of places) pages.at(x, y).set(indexInPage(x, y), `${x},${y}`);
    for (const [x, y] of places) expect(pages.at(x, y).get(indexInPage(x, y))).toBe(`${x},${y}`);
    expect(made).toBe(6);
  });

  it('forgets them all once there are too many', () => {
    const pages = new Pages(1000, 2, () => ({ seen: false }));
    const see = (x: number) => {
      const page = pages.at(x, 0);
      const { seen } = page;
      page.seen = true;
      return seen;
    };
    expect([0, 1, 200, 0, 400, 400, 0, 200].map(see)).toEqual([false, true, false, true, false, true, false, false]);
  });
});
