import { vi } from 'vitest';
import { joinedPicture } from './picture-compare.js';

/** Pixels put on a canvas: where, how large, and their RGBA bytes. */
export interface CanvasPut {
  readonly canvas: HTMLCanvasElement;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/**
 * Gives every canvas a 2D context that only takes pixels and other canvases in their own size, and lists what it took in order, a canvas
 * as the pixels it has then; `vi.restoreAllMocks` takes it away. Setting the size of a canvas empties it, but takes nothing off the list.
 */
export function fakeCanvas(): CanvasPut[] {
  const puts: CanvasPut[] = [];
  /** By canvas: what was put on it since it was empty. */
  const shown = new WeakMap<HTMLCanvasElement, CanvasPut[]>();
  for (const side of ['width', 'height'] as const) {
    const setterOf = () => Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side)!.set!;
    // The setter of an earlier call that nobody took away would end up calling itself.
    if (vi.isMockFunction(setterOf())) vi.mocked(setterOf()).mockRestore();
    const set = setterOf();
    vi.spyOn(HTMLCanvasElement.prototype, side, 'set').mockImplementation(function (this: HTMLCanvasElement, value: number) {
      shown.delete(this);
      set.call(this, value);
    });
  }
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const put = ({ width, height, data }: Pick<CanvasPut, 'width' | 'height' | 'data'>, left: number, top: number) => {
      const added = { canvas: this, left, top, width, height, data };
      puts.push(added);
      const own = shown.get(this) ?? [];
      own.push(added);
      shown.set(this, own);
    };
    const context = {
      createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: put,
      drawImage: (from: HTMLCanvasElement, left: number, top: number, ...more: readonly number[]) => {
        if (!(from instanceof HTMLCanvasElement) || more.length > 0) throw new Error('The fake canvas only draws another canvas, in its own size.');
        put(joinedPicture(from, shown.get(from) ?? []), left, top);
      },
    };
    return context as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement['getContext']);
  return puts;
}
