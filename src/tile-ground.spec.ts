import { describe, expect, it } from 'vitest';
import { shownGround, type FootedTerrain } from './tile-ground.js';

const TERRAINS: Readonly<Record<string, FootedTerrain>> = {
  g: { footing: 'land', height: 5 },
  s: { footing: 'land', height: 4 },
  d: { footing: 'land', height: 5 },
  w: { footing: 'built', height: 1 },
  t: { footing: 'around', height: 4 },
  v: { footing: 'around', height: 6 },
};
const ids = Object.keys(TERRAINS);

/** The grounds that show on a map of `rows`, a point for a cell never seen. */
function groundOf(...rows: string[]): string[] {
  const cols = rows[0].length;
  const ground = shownGround(Int16Array.from(rows.join(''), id => ids.indexOf(id)), { cols, rows: rows.length }, Object.values(TERRAINS));
  return rows.map((_, r) => Array.from(ground.slice(r * cols, (r + 1) * cols), index => ids[index] ?? '.').join(''));
}

describe('shownGround', () => {
  it('shows the land around what stands on it, taken from the edge inwards', () => {
    expect(groundOf('ggg', 'gtg', 'ggg')).toEqual(['ggg', 'ggg', 'ggg']);
    expect(groundOf('gttttttd')).toEqual(['ggggdddd']);
    expect(groundOf('ggggggg', 'ttttttt', 'ttttttt', 'ttttttt')).toEqual(Array.from({ length: 4 }, () => 'ggggggg'));
  });

  it('takes what most of the cells beside it have, of two as many the lower one, and then the first one listed', () => {
    expect(groundOf('ssg', 'gtg', 'ggg')).toEqual(['ssg', 'ggg', 'ggg']);
    expect(groundOf('gts')).toEqual(['gss']);
    expect([groundOf('gtd'), groundOf('dtg')]).toEqual([['ggd'], ['dgg']]);
  });

  it('goes on through another terrain that stands on the land around it', () => {
    expect(groundOf('gvvtt')).toEqual(['ggggg']);
  });

  it('leaves it on its own ground beside water, what is built and cells never seen alone', () => {
    expect(groundOf('wtttw')).toEqual(['wtttw']);
    expect(groundOf('.tt.w')).toEqual(['.tt.w']);
    expect(groundOf('wtg')).toEqual(['wgg']);
  });
});
