import { describe, expect, it } from 'vitest';
import { wholeOf } from './hex-layout.js';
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
  const ground = shownGround(Int16Array.from(rows.join(''), id => ids.indexOf(id)), wholeOf({ cols, rows: rows.length }), Object.values(TERRAINS));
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

  it('goes only so many rings in where that is asked for, and as on the whole map on a part of it', () => {
    const rows = ['gttttttt', 'tttttttt', 'tttttttt', 'sttttttt'];
    const terrain = Int16Array.from(rows.join(''), id => ids.indexOf(id));
    const all = shownGround(terrain, wholeOf({ cols: 8, rows: 4 }), Object.values(TERRAINS), terrain, 3);
    expect(Array.from(all.subarray(0, 8), index => ids[index]).join('')).toBe('ggggtttt');
    const south = shownGround(terrain.slice(8), { cols: 8, rows: 3, west: 0, north: 1 }, Object.values(TERRAINS), terrain.slice(8), 1);
    expect(Array.from(south.subarray(8), index => ids[index]).join('')).toBe('sstttttt' + 'sstttttt');
    expect([...south.subarray(8)]).toEqual([...shownGround(terrain, wholeOf({ cols: 8, rows: 4 }), Object.values(TERRAINS), terrain, 1).subarray(16)]);
  });

  it('leaves it on its own ground beside water, what is built and cells never seen alone', () => {
    expect(groundOf('wtttw')).toEqual(['wtttw']);
    expect(groundOf('.tt.w')).toEqual(['.tt.w']);
    expect(groundOf('wtg')).toEqual(['wgg']);
  });
});
