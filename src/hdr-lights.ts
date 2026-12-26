import type { LightPainter } from './gpu-lights.js';
import type { PixelBox } from './hex-scene.js';
import { resized, type PictureSize } from './map-canvases.js';

/** Matches while the window is on a screen with HDR turned on. */
const HDR_SCREEN = '(dynamic-range: high)';

/** Whether the lights of a map are HDR, `isOn`, and whether any are there to be drawn. */
export function hdrOf({ isHdrScreen, mostAlong, size: { width, height }, shines }: {
  readonly isHdrScreen: boolean;
  /** The most pixels a picture can have along a side, 0 where nothing can draw it. */
  readonly mostAlong: number;
  readonly size: PictureSize;
  /** Something shines through the filters. */
  readonly shines: boolean;
}): { readonly isOn: boolean; readonly isDrawn: boolean } {
  const isOn = isHdrScreen && mostAlong > 0 && Math.max(width, height) <= mostAlong;
  return { isOn, isDrawn: isOn && shines };
}

/** Throws where `brightness` is not how many times as bright something can be. */
export function assertBrightness(brightness: number): void {
  if (!Number.isFinite(brightness) || brightness < 1) throw new Error(`\`brightness\` is ${String(brightness)}; it takes a number from 1.`);
}

/** A picture with filters over it. */
export interface LitPicture {
  readonly size: PictureSize;
  /** Something shines through the filters. */
  readonly shines: boolean;
  /** Lays on `canvas`, as large as the picture, what shines through them in its own colours, in `box` alone or everywhere. */
  layLights(canvas: HTMLCanvasElement, box?: PixelBox): void;
}

/** The lights of a map brighter than white, on a canvas over its filters that is empty wherever the screen or the browser cannot show them. Nothing that goes wrong with the graphics card reaches the map. */
export class HdrLights {
  /** The canvas they were last asked for on; null for none. */
  canvas: HTMLCanvasElement | null = null;
  private brightness = 1;
  private screen: MediaQueryList | null = null;
  private asking = new AbortController();
  private painter: LightPainter | null = null;
  private hasLostOne = false;
  /** What shines through the filters, in its own colours; null while nothing is drawn. */
  private lights: HTMLCanvasElement | null = null;

  /** Whoever changes `picture` or its filters calls {@link draw}. */
  constructor(private readonly picture: LitPicture) {}

  /** Draws them on `canvas` from now on, on none for null. Resolves to whether they are HDR there: not once it is called again. Rejects where the canvas is another kind of picture already. */
  async take(canvas: HTMLCanvasElement | null, brightness: number): Promise<boolean> {
    if (canvas && globalThis.navigator?.gpu && !canvas.getContext('webgpu')) throw new Error('HDR lights take a canvas of their own that nothing was drawn on: this one gave another context before.');
    this.asking.abort();
    const { signal } = this.asking = new AbortController();
    if (canvas !== this.canvas) this.release();
    [this.canvas, this.brightness, this.hasLostOne] = [canvas, brightness, false];
    this.screen = canvas?.ownerDocument.defaultView?.matchMedia(HDR_SCREEN) ?? null;
    this.screen?.addEventListener('change', () => void this.start(signal).catch(() => undefined), { signal });
    return this.start(signal);
  }

  dispose(): void {
    this.asking.abort();
    this.release();
  }

  private async start(signal: AbortSignal): Promise<boolean> {
    const { canvas } = this;
    if (canvas && !this.painter && this.screen?.matches) {
      const painterOf = await import('./gpu-lights.js').then(({ lightPainters }) => lightPainters()).catch(() => null);
      if (signal.aborted) return false;
      // The screen can have changed meanwhile, and another call have made it.
      try {
        if (!this.painter && painterOf) this.use(painterOf(canvas));
      } catch {
        return false;
      }
    }
    return this.draw();
  }

  private use(painter: LightPainter | null): void {
    this.painter = painter;
    void painter?.lost.then(() => {
      if (this.painter !== painter) return;
      this.empty();
      this.painter = null;
      if (this.hasLostOne) return;
      this.hasLostOne = true;
      void this.start(this.asking.signal).catch(() => undefined);
    });
  }

  /** Draws what there is, or what of it changed in `box`, or empties the canvas; returns whether the lights are HDR. */
  draw(box?: PixelBox): boolean {
    const { painter, canvas, picture } = this;
    const { size } = picture;
    const { isOn, isDrawn } = hdrOf({ isHdrScreen: this.screen?.matches ?? false, mostAlong: painter?.mostAlong ?? 0, size, shines: picture.shines });
    if (!painter || !canvas || !isDrawn) {
      this.empty();
      if (canvas) resized(canvas, size);
      return isOn;
    }
    const isNew = !this.lights;
    const lights = this.lights ??= canvas.ownerDocument.createElement('canvas');
    const part = resized(lights, size) || isNew ? undefined : box;
    picture.layLights(lights, part);
    try {
      painter.paint(lights, this.brightness, part);
      return true;
    } catch {
      this.empty();
      this.painter = null;
      return false;
    }
  }

  private empty(): void {
    if (!this.lights) return;
    this.painter?.clear();
    this.lights.width = 0;
    this.lights = null;
  }

  private release(): void {
    this.empty();
    this.painter = this.canvas = null;
  }
}
