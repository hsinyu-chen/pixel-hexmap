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
    const letGo = vi.fn();
    return { letGo, copy: vi.fn(() => ({ pixels: MOST_KEPT * share, letGo })) };
  }

  it('keeps a copy, made once for a key', () => {
    const [first, second] = [painterOf(0.001), painterOf(0.002)];
    pictures.keep('a', first);
    pictures.keep('a', second);
    expect(pictures.find('a')).toBe(first.copy.mock.results[0].value);
    expect(second.copy).not.toHaveBeenCalled();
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
    expect(painters.map(({ letGo }) => letGo.mock.calls.length)).toEqual([0, 1, 1, 0]);
  });
});
