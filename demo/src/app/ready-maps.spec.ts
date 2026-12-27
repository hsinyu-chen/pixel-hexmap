import { readLook } from 'pixel-hexmap';
import { describe, expect, it } from 'vitest';
import { READY_MAP_IDS, isReadyMapId, whenReady } from './ready-maps';

describe('the ready-made maps', () => {
  it.each(READY_MAP_IDS)('gives %s whole, with looks that can all be read', async id => {
    const { cols, rows, cells, looks, ready } = await whenReady(id);
    expect([cells.length, ready]).toEqual([cols * rows, id]);
    expect([...new Set(Array.from(cells))].every(look => look < looks.length)).toBe(true);
    expect(looks.flatMap(look => readLook(look).problems)).toEqual([]);
  });

  it('knows its own names alone', () => {
    expect(['taiwan', 'constructor', '', null].map(isReadyMapId)).toEqual([true, false, false, false]);
  });
});
