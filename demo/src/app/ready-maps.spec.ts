import { readLook } from 'pixel-hexmap';
import { closerWorld } from 'pixel-hexmap/random';
import { describe, expect, it } from 'vitest';
import { READY_MAP_IDS, isReadyMapId, whenReady } from './ready-maps';

describe('the ready-made maps', () => {
  it.each(READY_MAP_IDS)('gives %s whole, with looks that can all be read', async id => {
    const { cols, rows, cells, looks, id: itself } = await whenReady(id);
    expect([cells.length, itself]).toEqual([cols * rows, id]);
    expect([...new Set(Array.from(cells))].every(look => look < looks.length)).toBe(true);
    expect(looks.flatMap(look => readLook(look).problems)).toEqual([]);
  });

  it('gives the kingdom with towns that can be made from close up, and names in each language', async () => {
    const { cells, near } = await whenReady('kingdom');
    const { towns } = closerWorld(near!.settings);
    expect(towns).toHaveLength(near!.settings.towns!.length);
    const { places } = near!;
    expect(places.flatMap(({ town }) => town ?? [])).toEqual([...towns.keys()]);
    expect(places.every(({ cell }) => cell < cells.length)).toBe(true);
    const names = places.flatMap(({ name, quarters = [], grounds = [], buildings = [] }) => [name, ...[...quarters, ...grounds, ...buildings].flatMap(part => part.name ?? [])]);
    expect(names.length).toBeGreaterThan(places.length);
    expect(names.flatMap(name => [name.en, name['zh-TW']]).every(text => text.length > 0)).toBe(true);
  });

  it('knows its own names alone', () => {
    expect(['taiwan', 'constructor', '', null].map(isReadyMapId)).toEqual([true, false, false, false]);
  });
});
