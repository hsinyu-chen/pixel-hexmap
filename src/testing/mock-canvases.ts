import { vi } from 'vitest';

/** Where on a canvas something is, in pixels. */
interface Place {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** Pixels put on a canvas: where, how large, and their RGBA bytes. */
export interface CanvasPut extends Place {
  readonly canvas: HTMLCanvasElement;
  readonly data: Uint8ClampedArray;
}

/** How much of what is drawn and of what is there stays, by the alpha of both. */
const COMPOSITE: Readonly<Record<string, (drawn: number, there: number) => readonly [drawn: number, there: number]>> = {
  'source-over': drawn => [1, 1 - drawn],
  'source-in': (drawn, there) => [there, 0],
  'source-atop': (drawn, there) => [there, 1 - drawn],
  'destination-out': drawn => [0, 1 - drawn],
  'destination-in': drawn => [0, drawn],
};

/** The ways of composing that also change the pixels nothing is drawn on, as if nothing were drawn there. */
const EVERYWHERE: ReadonlySet<string> = new Set(['source-in', 'destination-in']);

/** The bytes of pixels whose colours are multiplied by their alpha, all from 0 to 1. */
function bytesOf(pixels: Float32Array): Uint8ClampedArray {
  return Uint8ClampedArray.from(pixels, (value, i) => {
    const alpha = pixels[i - i % 4 + 3];
    return i % 4 === 3 ? value * 255 : alpha > 0 ? value / alpha * 255 : 0;
  });
}

/** The colour of a pixel nothing is on. */
const NOTHING = new Float32Array(4);

function isIn({ left, top, width, height }: Place, x: number, y: number): boolean {
  return x >= left && y >= top && x < left + width && y < top + height;
}

/**
 * Gives every canvas a 2D context that takes pixels, clears and fills rectangles, and draws other canvases or a part of them in their own size, on whole pixels. It goes by `fillStyle`,
 * written `#rrggbb`, `globalAlpha`, `clip` to a single rectangle, and of the ways of `globalCompositeOperation` by `source-over`, `source-atop`, `destination-out`, and `source-in` and `destination-in`, which as in a
 * browser change all of the canvas that is not clipped away; it reckons more exactly than a browser, which rounds after each step. Lists in order what each call left in its place on the canvas; `vi.restoreAllMocks` takes it away. Setting the size of a canvas empties it, but takes nothing off the list.
 */
export function mockCanvases(): CanvasPut[] {
  const puts: CanvasPut[] = [];
  /** By canvas: its pixels since it was empty, their colours multiplied by their alpha, from 0 to 1, and its context. */
  const shown = new WeakMap<HTMLCanvasElement, Float32Array>();
  const contexts = new WeakMap<HTMLCanvasElement, unknown>();
  for (const side of ['width', 'height'] as const) {
    const setterOf = () => Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, side)!.set!;
    // The setter of an earlier call that nobody took away would end up calling itself.
    if (vi.isMockFunction(setterOf())) vi.mocked(setterOf()).mockRestore();
    const set = setterOf();
    vi.spyOn(HTMLCanvasElement.prototype, side, 'set').mockImplementation(function (this: HTMLCanvasElement, value: number) {
      shown.delete(this);
      contexts.delete(this);
      set.call(this, value);
    });
  }
  const pixelsOf = (canvas: HTMLCanvasElement) => {
    const pixels = shown.get(canvas) ?? new Float32Array(canvas.width * canvas.height * 4);
    shown.set(canvas, pixels);
    return pixels;
  };

  const contextOf = (canvas: HTMLCanvasElement) => {
    let path: Place | null = null;
    let clipped: Place | null = null;
    const saved: (() => void)[] = [];
    /** Changes the pixels of a place that are in `within`, each by the index in the place, and lists what is there then. */
    const change = ({ left, top, width, height }: Place, within: Place | null, paint: (pixels: Float32Array, at: number, from: number) => void) => {
      if (![left, top, width, height].every(Number.isInteger)) throw new Error('The mock canvas only draws on whole pixels.');
      const pixels = pixelsOf(canvas);
      const part = new Float32Array(width * height * 4);
      for (let from = 0; from < width * height; from++) {
        const [x, y] = [left + from % width, top + Math.floor(from / width)];
        if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) continue;
        const at = (y * canvas.width + x) * 4;
        if (!within || isIn(within, x, y)) paint(pixels, at, from * 4);
        part.set(pixels.subarray(at, at + 4), from * 4);
      }
      puts.push({ canvas, left, top, width, height, data: bytesOf(part) });
    };
    const context = {
      fillStyle: '#000000',
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width * height * 4) }),
      putImageData: ({ width, height, data }: Pick<CanvasPut, 'width' | 'height' | 'data'>, left: number, top: number) => {
        change({ left, top, width, height }, null, (pixels, at, from) => {
          const alpha = data[from + 3] / 255;
          for (let k = 0; k < 4; k++) pixels[at + k] = k < 3 ? data[from + k] / 255 * alpha : alpha;
        });
      },
      clearRect: (left: number, top: number, width: number, height: number) => change({ left, top, width, height }, clipped, (pixels, at) => pixels.fill(0, at, at + 4)),
      save: () => {
        const { fillStyle, globalAlpha, globalCompositeOperation } = context;
        const clip = clipped;
        saved.push(() => {
          Object.assign(context, { fillStyle, globalAlpha, globalCompositeOperation });
          clipped = clip;
        });
      },
      restore: () => saved.pop()?.(),
      beginPath: () => {
        path = null;
      },
      rect: (left: number, top: number, width: number, height: number) => {
        if (path) throw new Error('The mock canvas only knows a path of one rectangle.');
        path = { left, top, width, height };
      },
      clip: () => {
        if (!path || clipped) throw new Error('The mock canvas only clips once, to a rectangle.');
        clipped = path;
      },
      fillRect: (left: number, top: number, width: number, height: number) => {
        if (!/^#[0-9a-f]{6}$/i.test(context.fillStyle)) throw new Error(`The mock canvas only fills with a colour written "#rrggbb", not with ${context.fillStyle}.`);
        const color = Float32Array.of(...[1, 3, 5].map(at => parseInt(context.fillStyle.slice(at, at + 2), 16) / 255), 1);
        lay({ left, top, width, height }, () => [color, 0]);
      },
      drawImage: (from: HTMLCanvasElement, ...places: readonly number[]) => {
        const isWhole = places.length === 2;
        const [fromLeft, fromTop, width, height, left, top, toWidth, toHeight] = isWhole ? [0, 0, from.width, from.height, ...places, from.width, from.height] : places;
        if (!(from instanceof HTMLCanvasElement) || width !== toWidth || height !== toHeight) throw new Error('The mock canvas only draws another canvas, in its own size.');
        if (from.width === 0 || from.height === 0) throw new Error('A canvas without a pixel cannot be drawn.');
        const pixels = pixelsOf(from);
        lay({ left, top, width, height }, (x, y) => (fromLeft + x < from.width && fromTop + y < from.height ? [pixels, ((fromTop + y) * from.width + fromLeft + x) * 4] : [NOTHING, 0]));
      },
    };
    /** Draws what `drawnAt` gives for each pixel of a box: some pixels, and where in them it is. */
    const lay = (box: Place, drawnAt: (x: number, y: number) => readonly [pixels: Float32Array, at: number]) => {
      const composite = COMPOSITE[context.globalCompositeOperation];
      if (!composite) throw new Error(`The mock canvas does not know "${context.globalCompositeOperation}".`);
      const { globalAlpha } = context;
      const place = EVERYWHERE.has(context.globalCompositeOperation) ? clipped ?? { left: 0, top: 0, width: canvas.width, height: canvas.height } : box;
      change(place, clipped, (pixels, at, from) => {
        const [x, y] = [place.left + from / 4 % place.width, place.top + Math.floor(from / 4 / place.width)];
        const [drawn, start] = isIn(box, x, y) ? drawnAt(x - box.left, y - box.top) : [NOTHING, 0];
        const [of, there] = composite(drawn[start + 3] * globalAlpha, pixels[at + 3]);
        for (let k = 0; k < 4; k++) pixels[at + k] = drawn[start + k] * globalAlpha * of + pixels[at + k] * there;
      });
    };
    return context;
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    const context = contexts.get(this) ?? contextOf(this);
    contexts.set(this, context);
    return context as CanvasRenderingContext2D;
  } as unknown as HTMLCanvasElement['getContext']);
  return puts;
}
