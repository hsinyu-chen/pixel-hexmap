import { WATER_FRAMES } from './tile-water.js';

/** How long each frame of moving water shows. */
const FRAME_MS = 450;

/** Tells which frame of moving water is to show, at the same moments for all maps of a page; not while nobody can see the page, which gives no frames then. */
export class WaterBeat {
  private waiting: ReturnType<typeof setTimeout> | undefined;
  private frame = 0;
  private isOn = false;

  constructor(private readonly onBeat: (frame: number) => void) {}

  /** Starts it, or stops it, which takes no time of the page any more. */
  run(isOn: boolean): void {
    if (isOn === this.isOn) return;
    this.isOn = isOn;
    if (isOn) return this.beat();
    clearTimeout(this.waiting);
    cancelAnimationFrame(this.frame);
  }

  private beat(): void {
    const now = performance.now();
    this.onBeat(Math.floor(now / FRAME_MS) % WATER_FRAMES);
    this.waiting = setTimeout(() => {
      this.frame = requestAnimationFrame(() => this.beat());
    }, FRAME_MS - now % FRAME_MS);
  }
}
