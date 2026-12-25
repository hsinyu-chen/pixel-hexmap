// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeCanvas, type CanvasPut } from './fake-canvas.js';

describe('fakeCanvas', () => {
  let puts: CanvasPut[];

  beforeEach(() => {
    puts = fakeCanvas();
  });

  afterEach(() => vi.restoreAllMocks());

  /** A canvas with one row of pixels, each of them `value` in all its parts. */
  function filled(width: number, value: number) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [width, 1];
    const context = canvas.getContext('2d')!;
    const fill = (to: number, left = 0) => {
      const image = context.createImageData(canvas.width - left, 1);
      image.data.fill(to);
      context.putImageData(image, left, 0);
    };
    fill(value);
    return { canvas, context, fill };
  }

  const reds = ({ data }: CanvasPut) => [...data].filter((_, i) => i % 4 === 0);

  it('draws a canvas as it is then, whatever is put on that later', () => {
    const from = filled(3, 5);
    from.fill(6, 2);
    const { canvas, context } = filled(9, 1);
    context.drawImage(from.canvas, 4, 0);
    from.fill(7);
    const drawn = puts.filter(put => put.canvas === canvas)[1];
    expect(drawn).toMatchObject({ left: 4, top: 0, width: 3, height: 1 });
    expect(reds(drawn)).toEqual([5, 5, 6]);
  });

  it('draws nothing of what was on a canvas before it got its size', () => {
    const from = filled(4, 5);
    from.canvas.width = 2;
    filled(2, 1).context.drawImage(from.canvas, 0, 0);
    expect(reds(puts[puts.length - 1])).toEqual([0, 0]);
  });

  it('takes the size of a canvas when it is called again with the one before still there', () => {
    const again = fakeCanvas();
    filled(3, 5);
    expect(again.map(({ width }) => width)).toEqual([3]);
    vi.resetAllMocks();
    fakeCanvas();
    expect(filled(4, 5).canvas.width).toBe(4);
  });

  it('says that it draws no canvas in another size', () => {
    expect(() => filled(2, 1).context.drawImage(filled(2, 5).canvas, 0, 0, 4, 2)).toThrow('own size');
  });
});
