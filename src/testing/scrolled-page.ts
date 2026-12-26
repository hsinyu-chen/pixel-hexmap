import type { Outcome } from '../chunk-crew.js';
import { ChunkPainter, type News, type Question } from '../chunk-painter.js';
import { mapSpan, type GridSize } from '../hex-layout.js';
import type { PixelBox } from '../hex-scene.js';
import type { Pixels } from '../tile-pixels.js';
import type { CanvasPut } from './mock-canvases.js';

/** A page with a box for a map in something that scrolls, both of the sizes that are set: where no browser lays anything out. */
export class ScrolledPage {
  readonly scroller = document.createElement('div');
  readonly box = document.createElement('div');
  private readonly scrolled = { left: 0, top: 0 };

  /** `puts` are those of `mockCanvases`. */
  constructor(private readonly puts: readonly CanvasPut[], private readonly view = { width: 200, height: 160 }) {
    this.scroller.style.overflow = 'auto';
    this.scroller.append(this.box);
    document.body.replaceChildren(this.scroller);
    const rect = (left: number, top: number, width: number, height: number) => ({ left, top, width, height, right: left + width, bottom: top + height }) as DOMRect;
    this.scroller.getBoundingClientRect = () => rect(0, 0, this.view.width, this.view.height);
    this.box.getBoundingClientRect = () => rect(-this.scrolled.left, -this.scrolled.top, parseFloat(this.box.style.width) || 0, parseFloat(this.box.style.height) || 0);
    for (const [element, size] of [[this.scroller, this.view], [document.documentElement, { width: 1000, height: 1000 }]] as const) {
      Object.defineProperty(element, 'clientWidth', { configurable: true, get: () => size.width });
      Object.defineProperty(element, 'clientHeight', { configurable: true, get: () => size.height });
    }
  }

  /** Lays the box out for a map of `size` with cells `side` pixels wide; what is in it takes that size too. */
  zoom(size: GridSize, side: number): void {
    const { width, height } = mapSpan(size);
    Object.assign(this.box.style, { width: `${width * side}px`, height: `${height * side}px` });
    for (const frame of this.box.children) frame.getBoundingClientRect = () => this.box.getBoundingClientRect();
    window.dispatchEvent(new Event('resize'));
  }

  scrollTo(left: number, top: number): void {
    Object.assign(this.scrolled, { left, top });
    this.scroller.dispatchEvent(new Event('scroll'));
  }

  /** The pictures and the filters on the page from the lowest up. */
  get canvases(): readonly HTMLCanvasElement[] {
    return [...this.box.querySelectorAll('canvas')];
  }

  /** What of the box is in sight, in its pixels. */
  get sight(): PixelBox {
    const { left, top } = this.scrolled;
    const { width, height } = this.box.getBoundingClientRect();
    return { left, top, right: Math.min(width, left + this.view.width), bottom: Math.min(height, top + this.view.height) };
  }

  /** What a canvas whose pixels are as large as those of the page shows of what is in sight. */
  shownOn(canvas: HTMLCanvasElement): Pixels {
    const [, x, y, scale] = /translate\(([\d.]+)px, ([\d.]+)px\) scale\(([\d.]+)/.exec(canvas.style.transform)!.map(Number);
    if (Math.abs(scale - 1) > 1e-6) throw new Error(`The canvas is shown ${scale} times as large.`);
    const { left, top, right, bottom } = this.sight;
    const copy = document.createElement('canvas');
    [copy.width, copy.height] = [right - left, bottom - top];
    // Nothing is laid out in whole pixels; the shift of the sheets is far less than one.
    copy.getContext('2d')!.drawImage(canvas, left - Math.floor(x), top - Math.floor(y), copy.width, copy.height, 0, 0, copy.width, copy.height);
    return this.puts[this.puts.length - 1];
  }
}

/** A worker that does its work here, a turn of the page later, on copies of what it is told; `break` has it fail as one whose file is not there. */
export class WorkerHere extends EventTarget {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onmessageerror: ((event: Event) => void) | null = null;
  isEnded = false;
  /** What it was sent, in order. */
  readonly sent: (News | Question)[] = [];
  private readonly painter = new ChunkPainter();
  private isBroken = false;

  postMessage(message: News | Question): void {
    this.sent.push(message);
    const copy = structuredClone(message);
    setTimeout(() => {
      if (this.isEnded || this.isBroken) return;
      if (copy.kind === 'map' || copy.kind === 'regions') return this.painter.hear(copy);
      let outcome: Outcome;
      try {
        const steps = this.painter.answer(copy);
        let step = steps.next();
        while (!step.done) step = steps.next();
        outcome = step.value;
      } catch (error) {
        outcome = { kind: 'failed', error };
      }
      this.onmessage?.({ data: structuredClone(outcome) } as MessageEvent);
    });
  }

  break(): void {
    this.isBroken = true;
    this.onerror?.(new Event('error', { cancelable: true }));
  }

  terminate(): void {
    this.isEnded = true;
  }
}
