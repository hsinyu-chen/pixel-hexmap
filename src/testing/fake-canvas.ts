import { vi } from 'vitest';

/** Pixels put on a canvas: where, how large, and their RGBA bytes. */
export interface CanvasPut {
  readonly canvas: HTMLCanvasElement;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** Gives every canvas a 2D context that only takes pixels, and lists them in order; `vi.restoreAllMocks` takes it away. */
export function fakeCanvas(): CanvasPut[] {
  const puts: CanvasPut[] = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const context = {
      createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: ({ width, height, data }: ImageData, left: number, top: number) => puts.push({ canvas: this, left, top, width, height, data }),
    };
    return context as unknown as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement['getContext']);
  return puts;
}
