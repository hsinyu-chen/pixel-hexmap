import { putPixels, resized } from '../canvases.js';
import { HdrLights, assertBrightness } from '../hdr-lights.js';
import type { Pixels } from '../tile-pixels.js';
import type { FloorPicture } from './draw-floor.js';

const NONE = { width: 0, height: 0 };

/** The lamps, fires and screens of a floor brighter than white, on a canvas right over its picture. */
export class FloorLights {
  private lights: Pixels | null = null;
  private readonly hdr: HdrLights;

  constructor() {
    const lights = () => this.lights;
    this.hdr = new HdrLights({
      get size() {
        return lights() ?? NONE;
      },
      get shines() {
        return !!lights()?.data.some((value, i) => i % 4 === 3 && value > 0);
      },
      layLights: canvas => {
        const shown = lights();
        if (!shown) return;
        resized(canvas, shown);
        putPixels(canvas, shown, 0, 0);
      },
    });
  }

  /** Shows the lights of `picture` from now on, or none for null. */
  show(picture: FloorPicture | null): void {
    this.lights = picture?.lights ?? null;
    this.hdr.draw();
  }

  /**
   * Draws them on `canvas`, which nothing was drawn on before and which then is as large as the picture, `brightness` times as bright as they are in it; on none for null. Resolves to whether they are
   * HDR there, and goes by the screen from then on, both as `setHdrLights` of `HexCanvas` does.
   */
  async setHdrLights(canvas: HTMLCanvasElement | null, { brightness = 3 }: { readonly brightness?: number } = {}): Promise<boolean> {
    assertBrightness(brightness);
    return this.hdr.take(canvas, brightness);
  }

  /** Ends it, and empties the canvas. */
  dispose(): void {
    this.hdr.dispose();
  }
}
