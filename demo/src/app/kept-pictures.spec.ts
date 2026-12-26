import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { KeptPictures, MOST_KEPT } from './kept-pictures';

describe('KeptPictures', () => {
  let pictures: KeptPictures;

  beforeEach(() => {
    pictures = TestBed.inject(KeptPictures);
  });

  /** One whose map has `share` of all the pixels that are kept. */
  function painterOf(share: number) {
    const dispose = vi.fn();
    return { dispose, snapshot: vi.fn(() => ({ pixelCount: MOST_KEPT * share, dispose })) };
  }

  it('keeps a snapshot, made once for a key', () => {
    const [first, second] = [painterOf(0.001), painterOf(0.002)];
    pictures.keep('a', first);
    pictures.keep('a', second);
    expect(pictures.find('a')).toBe(first.snapshot.mock.results[0].value);
    expect(second.snapshot).not.toHaveBeenCalled();
    expect(pictures.find('b')).toBeUndefined();
  });

  it('lets go of the ones longest unused once there are too many pixels', () => {
    const painters = ['a', 'b', 'c', 'd'].map(key => {
      const painter = painterOf(0.25);
      pictures.keep(key, painter);
      return painter;
    });
    for (const key of ['b', 'c', 'd', 'a']) pictures.find(key);
    pictures.keep('e', painterOf(0.5));
    expect(['a', 'b', 'c', 'd', 'e'].map(key => pictures.find(key) !== undefined)).toEqual([true, false, false, true, true]);
    expect(painters.map(({ dispose }) => dispose.mock.calls.length)).toEqual([0, 1, 1, 0]);
  });
});
