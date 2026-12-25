import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';
import { MapState } from './map-state';
import { packed, readShared, unpacked } from './share';

describe('a link', () => {
  const state = () => TestBed.inject(MapState);

  it('carries the map with all that decides how it looks', async () => {
    const one = state();
    one.styleId.set('parchment');
    one.change('forest', 'density', 'dense');
    one.change('town', 'set', 'gothic');
    one.fog.set(true);
    one.walk(40);
    one.ownText.set('{"ground": {"base": "#fff"}} 風車');
    const shared = one.shared();
    expect(await unpacked((await packed(shared))!)).toEqual(shared);
  });

  it('carries the recipe that is shown while another is half written', async () => {
    const one = state();
    one.ownText.set('{"ground": {"base": "#ff0000"}}');
    one.ownRecipe();
    one.ownText.set('{"ground": ');
    expect(JSON.parse((await unpacked((await packed(one.shared()))!))!.own)).toMatchObject({ ground: { base: '#ff0000' } });
  });

  it('is short enough to send', async () => {
    expect((await packed(state().shared()))!.length).toBeLessThan(1500);
  });

  it.each(['', '%%%', 'abc', 'eJwDAAAAAAE'])('gives nothing for %j', async text => {
    expect(await unpacked(text)).toBeNull();
  });

  it('gives nothing for a text that unpacks to more than any map takes', async () => {
    const linkOf = async (length: number) => {
      const map = JSON.stringify({ ...state().shared(), v: 1, cols: 1, rows: 1, cells: '0', own: ' '.repeat(length) });
      const bytes = await new Response(new Blob([map]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer();
      return btoa(String.fromCharCode(...new Uint8Array(bytes))).replaceAll('+', '-').replaceAll('/', '_');
    };
    expect(await unpacked(await linkOf(1000))).not.toBeNull();
    expect(await unpacked(await linkOf(300_000))).toBeNull();
    expect(await packed({ ...state().shared(), own: ' '.repeat(300_000) })).toBeNull();
  });

  describe('that somebody wrote', () => {
    const good = { v: 1, cols: 2, rows: 2, cells: '00qq', style: 'gothic', scale: 'village', changes: {}, own: '{}', gridLines: false, fog: false, walked: [3] };

    it.each<[string, object | null]>([
      ['nothing', null],
      ['another version', { ...good, v: 2 }],
      ['no columns', { ...good, cols: 0 }],
      ['too many cells', { ...good, cols: 1000, rows: 1000 }],
      ['too few cells', { ...good, cells: '000' }],
      ['a look that does not exist', { ...good, cells: '000r' }],
      ['a cell that is no look', { ...good, cells: '000-' }],
      ['a style that does not exist', { ...good, style: 'constructor' }],
    ])('is not read with %s', (_what, raw) => {
      expect(readShared(raw)).toBeNull();
    });

    it('is read without what is wrong in it where it can be drawn all the same', () => {
      const raw = { ...good, scale: 'town', walked: [9, -1, 'x', 1], changes: { forest: { density: 'dense', tone: 'loud' }, castle: { size: 'large' }, town: 7 } };
      expect(readShared(raw)).toMatchObject({ cells: [0, 0, 26, 26], scale: 'region', walked: [1], changes: { forest: { density: 'dense' }, town: {} } });
      expect(Object.keys(readShared(raw)!.changes)).toEqual(['forest', 'town']);
    });
  });
});
