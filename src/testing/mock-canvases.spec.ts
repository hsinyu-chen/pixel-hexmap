// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mockCanvases, type CanvasPut } from './mock-canvases.js';

describe('mockCanvases', () => {
  let puts: CanvasPut[];

  beforeEach(() => {
    puts = mockCanvases();
  });

  afterEach(() => vi.restoreAllMocks());

  /** A canvas with one row of whole pixels, each of them `value` in all parts of its colour. */
  function filled(width: number, value: number) {
    const canvas = document.createElement('canvas');
    [canvas.width, canvas.height] = [width, 1];
    const context = canvas.getContext('2d')!;
    const fill = (to: number, left = 0) => {
      const image = context.createImageData(canvas.width - left, 1);
      image.data.fill(to);
      for (let at = 3; at < image.data.length; at += 4) image.data[at] = 255;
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
    expect(reds(puts[puts.length - 1])).toEqual([1, 1]);
  });

  it('lays a colour and a part of a canvas over what is there, as strong as it is told, and clears', () => {
    const { context } = filled(4, 100);
    context.globalAlpha = 0.5;
    context.fillStyle = '#c80000';
    context.fillRect(1, 0, 2, 1);
    expect(puts.at(-1)!.data).toEqual(Uint8ClampedArray.of(150, 50, 50, 255, 150, 50, 50, 255));
    context.drawImage(filled(3, 0).canvas, 1, 0, 2, 1, 2, 0, 2, 1);
    expect(puts.at(-1)).toMatchObject({ left: 2, width: 2 });
    expect(reds(puts.at(-1)!)).toEqual([75, 50]);
    context.clearRect(0, 0, 1, 1);
    expect([...puts.at(-1)!.data]).toEqual([0, 0, 0, 0]);
  });

  it.each([
    ['destination-out', [100, 100, 100, 128], 0],
    ['destination-in', [100, 100, 100, 128], 0],
    ['source-in', [0, 0, 0, 128], 0],
    ['source-atop', [50, 50, 50, 255], 0],
    ['source-over', [50, 50, 50, 255], 128],
  ] as const)('composes with "%s", on an empty canvas too', (how, over, onNothing) => {
    for (const [canvas, at] of [[filled(1, 100), over], [filled(1, 100), [0, 0, 0, onNothing]]] as const) {
      if (at !== over) canvas.context.clearRect(0, 0, 1, 1);
      canvas.context.globalAlpha = 0.5;
      canvas.context.globalCompositeOperation = how;
      canvas.context.fillRect(0, 0, 1, 1);
      expect([...puts.at(-1)!.data]).toEqual(at);
    }
  });

  it('clears all that nothing is drawn on with "destination-in", but for what is clipped away', () => {
    const [{ context }, one] = [filled(5, 100), filled(1, 7).canvas];
    context.save();
    context.beginPath();
    context.rect(1, 0, 3, 1);
    context.clip();
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(one, 2, 0);
    expect(puts.at(-1)).toMatchObject({ left: 1, width: 3 });
    expect(reds(puts.at(-1)!)).toEqual([0, 100, 0]);
    context.clearRect(0, 0, 3, 1);
    expect(reds(puts.at(-1)!)).toEqual([100, 0, 0]);
    context.restore();
    context.drawImage(one, 4, 0);
    expect(reds(puts.at(-1)!)).toEqual([7]);
    context.globalCompositeOperation = 'destination-in';
    context.drawImage(one, 0, 0);
    expect(reds(puts.at(-1)!)).toEqual([100, 0, 0, 0, 0]);
  });

  it('says which way of composing and which colour it does not know', () => {
    const { context } = filled(1, 1);
    context.fillStyle = 'red';
    expect(() => context.fillRect(0, 0, 1, 1)).toThrow('red');
    context.fillStyle = '#ff0000';
    context.globalCompositeOperation = 'multiply';
    expect(() => context.fillRect(0, 0, 1, 1)).toThrow('multiply');
  });

  it('takes the size of a canvas when it is called again with the one before still there', () => {
    const again = mockCanvases();
    filled(3, 5);
    expect(again.map(({ width }) => width)).toEqual([3]);
    vi.resetAllMocks();
    mockCanvases();
    expect(filled(4, 5).canvas.width).toBe(4);
  });

  it('says that it draws no canvas in another size', () => {
    expect(() => filled(2, 1).context.drawImage(filled(2, 5).canvas, 0, 0, 4, 2)).toThrow('own size');
  });
});
