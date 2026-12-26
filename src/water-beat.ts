import { WATER_FRAMES } from './tile-water.js';

/** How long each frame of moving water shows. */
const FRAME_MS = 450;

/** Tells which frame of moving water is to show, at the same moments for all maps of a page; not while nobody can see the window it runs in, which gives no frames then. */
export class WaterBeat {
  private window: Window | null = null;
  private waiting = 0;
  private frame = 0;

  constructor(private readonly onBeat: (frame: number) => void) {}

  /** Has it go by the frames of `window`; null stops it, which takes no time of the page any more. */
  run(window: Window | null): void {
    if (window === this.window) return;
    this.window?.clearTimeout(this.waiting);
    this.window?.cancelAnimationFrame(this.frame);
    this.window = window;
    if (window) this.beat(window);
  }

  private beat(window: Window): void {
    const now = performance.now();
    this.onBeat(Math.floor(now / FRAME_MS) % WATER_FRAMES);
    this.waiting = window.setTimeout(() => {
      this.frame = window.requestAnimationFrame(() => this.beat(window));
    }, FRAME_MS - now % FRAME_MS);
  }
}
