import { TestBed } from '@angular/core/testing';
import { fakeCanvas, type CanvasPut } from 'pixel-hexmap/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { KeptPictures, MOST_KEPT } from './kept-pictures';

describe('KeptPictures', () => {
  let puts: CanvasPut[];
  let pictures: KeptPictures;

  beforeEach(() => {
    puts = fakeCanvas();
    pictures = TestBed.inject(KeptPictures);
  });

  afterEach(() => vi.restoreAllMocks());

  /** A canvas a pixel high, `share` of all that is kept wide. */
  function canvasOf(share: number): HTMLCanvasElement {
    return Object.assign(document.createElement('canvas'), { width: MOST_KEPT * share, height: 1 });
  }

  it('keeps a copy, made once for a key', () => {
    const canvas = canvasOf(0.001);
    pictures.keep('a', canvas);
    pictures.keep('a', canvasOf(0.002));
    const kept = pictures.find('a')!;
    expect(kept).not.toBe(canvas);
    expect([kept.width, kept.height]).toEqual([canvas.width, 1]);
    expect(puts.map(put => put.canvas)).toEqual([kept]);
    expect(pictures.find('b')).toBeUndefined();
  });

  it('lets go of the ones longest unused once there are too many pixels', () => {
    for (const key of ['a', 'b', 'c', 'd']) pictures.keep(key, canvasOf(0.25));
    const [a, b, c] = ['a', 'b', 'c'].map(key => pictures.find(key)!);
    pictures.keep('a', a);
    pictures.keep('e', canvasOf(0.5));
    expect(['a', 'b', 'c', 'd', 'e'].map(key => pictures.find(key) !== undefined)).toEqual([true, false, true, false, true]);
    expect([a, b, c].map(({ width }) => width > 0)).toEqual([true, false, true]);
  });
});
