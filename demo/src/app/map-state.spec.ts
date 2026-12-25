import { TestBed } from '@angular/core/testing';
import { BUILTIN_TILE_IDS, UNSEEN } from 'pixel-hexmap';
import { describe, expect, it } from 'vitest';
import { MapState } from './map-state';

describe('MapState', () => {
  const state = () => TestBed.inject(MapState);

  it('takes a stroke back at once, and one that changed nothing with the one before it', () => {
    const one = state();
    const start = one.cells();
    one.take('snow');
    one.paint([1, 2], true);
    one.paint([3], false);
    one.paint([1], true);
    one.styleId.set('oasis');
    expect(one.cells()[2]).toBe(BUILTIN_TILE_IDS.indexOf('snow'));
    one.undo();
    expect(one.cells()).toBe(start);
    expect(one.canUndo()).toBe(false);
    expect(one.styleId()).toBe('oasis');
  });

  it('brings back the map that another took the place of', () => {
    const one = state();
    const [size, cells] = [one.size(), one.cells()];
    one.start('village');
    expect([one.scale(), one.size()]).not.toEqual(['region', size]);
    one.undo();
    expect([one.scale(), one.size(), one.cells()]).toEqual(['region', size, cells]);
  });

  it('brings back all that opening a link changed', () => {
    const one = state();
    one.ownText.set('{"ground": {"base": "#123456"}}');
    one.ownRecipe();
    one.ownText.set('half written');
    const before = one.shared();
    one.open({ ...before, cols: 1, rows: 1, cells: [0], style: 'space', changes: { sea: { tone: 'dark' } }, own: '{"ground": {"base": "#abcdef"}}', fog: true, walked: [0] });
    expect(one.ownRecipe().ground.base).toBe('#abcdef');
    one.undo();
    expect(one.shared()).toEqual(before);
    expect(one.ownText()).toBe('half written');
    expect(one.ownRecipe().ground.base).toBe('#123456');
  });

  it('keeps the last recipe that could be read while another is written', () => {
    const one = state();
    one.ownText.set('{"ground": {"base": "#123456"}}');
    expect(one.ownRecipe().ground.base).toBe('#123456');
    one.ownText.set('{"ground": {"base": "#12');
    expect(one.ownReading().problems).toHaveLength(1);
    expect(one.ownRecipe().ground.base).toBe('#123456');
  });

  it('edits a copy of a built-in look with what is changed of it', () => {
    const one = state();
    one.change('forest', 'tone', 'dark');
    one.copyToOwn('forest');
    expect(one.brush()).toBe('own');
    expect(one.ownReading().problems).toEqual([]);
    expect(one.ownRecipe().tone).toBe('dark');
  });

  it('hides under the fog what nobody came near, and walks until a brush is taken', () => {
    const one = state();
    one.fog.set(true);
    expect(one.tool()).toBe('explore');
    const seen = () => Array.from(one.map().cells).filter(look => look !== UNSEEN).length;
    const before = seen();
    one.walk(0);
    expect(seen()).toBeGreaterThan(before);
    expect(one.map().keepClear).toEqual([0]);
    expect(one.nameAt(0)).toBe('sea');
    expect(one.nameAt(one.cells().length - 1)).toBe('not seen yet');
    one.take('road');
    expect(one.tool()).toBe('paint');
  });
});
