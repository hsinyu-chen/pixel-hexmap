import { beforeEach, describe, expect, it } from 'vitest';
import type { ChunkPart } from './chunk-painter.js';
import { ChunkStore } from './chunk-store.js';
import { emptyPixels } from './tile-pixels.js';
import { ViewLevels } from './view-levels.js';

const LEVELS = ViewLevels.ofMap({ cols: 100, rows: 100 });
const partOf = (width: number, light = 0): ChunkPart => ({ picture: emptyPixels(width, 1), lights: light > 0 ? emptyPixels(light, 1) : null, shining: null, unseen: null, wave1: null, wave2: null, wave3: null });
const at = (x: number, y = 0, level = 0) => ({ level, x, y });

describe('ChunkStore', () => {
  let store: ChunkStore;

  beforeEach(() => {
    store = new ChunkStore();
  });

  it('gives the parts of a chunk in their order once all of them are there', () => {
    const [day, region] = [partOf(3), partOf(5)];
    store.add(at(1), 'day', day, 1);
    expect(store.partsOf(at(1), ['region 0', 'day'])).toBeNull();
    store.add(at(1), 'region 0', region, 1);
    expect(store.partsOf(at(1), ['region 0', 'day'])).toEqual([region, day]);
    expect(store.missing(at(1), ['day', 'lit'], () => 1)).toEqual(['lit']);
    expect(store.missing(at(1), ['day'], () => 2)).toEqual(['day']);
  });

  it('takes what is not in a changed box for that of the next map', () => {
    for (const spot of [at(0), at(1), at(2), at(0, 0, 4), at(0, 0, 2)]) store.add(spot, 'day', partOf(1), 1);
    store.add(at(3), 'day', partOf(1), 0);
    store.confirm(1, new Map([[0, [{ left: 200, top: 10, right: 256, bottom: 20 }, { left: 600, top: 0, right: 700, bottom: 5 }]], [4, []]]), LEVELS);
    const isNew = [at(0), at(1), at(2), at(3), at(0, 0, 4), at(0, 0, 2)].map(spot => store.missing(spot, ['day'], () => 2).length === 0);
    expect(isNew).toEqual([false, true, false, false, true, false]);
  });

  it('counts the pixels of all pictures, and lets the longest unused go that are not needed', () => {
    for (const x of [0, 1, 2, 3]) store.add(at(x), 'day', partOf(10, 5), 1);
    store.add(at(0), 'day', partOf(20), 2);
    expect(store.pixels).toBe(65);
    store.trim(65, [at(0), at(1), at(3)]);
    store.trim(65, [at(0), at(3)]);
    store.trim(40, [at(0)]);
    expect([0, 1, 2, 3].map(x => store.partsOf(at(x), ['day']) !== null)).toEqual([true, false, false, true]);
    store.trim(0, [at(0)]);
    expect(store.pixels).toBe(20);
    store.keep([['lit']]);
    expect(store.pixels).toBe(0);
  });
});
