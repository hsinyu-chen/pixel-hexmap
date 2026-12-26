import { clamp } from './tile-values.js';

/** How long a piece of work is meant to hold up the page: it may take 8 ms, and no piece foretells the next one exactly. */
const PIECE_MS = 6;
/** The pixels painted at first: until the browser has compiled the code, each takes up to ten times as long. */
export const FIRST_PIECE_PIXELS = 1_500;
/** The most pixels painted at once, for a browser whose clock is too coarse to time a piece. */
const MOST_PIECE_PIXELS = 48_000;

/** How many pixels the next piece of a picture has, and after how many milliseconds those painted show. */
export interface Pace {
  pixels: number;
  readonly showEvery: number;
}

/** The size of the next piece after one of `pixels` took `ms`: at most twice that, since a single time says little. */
export function pacedPixels(pixels: number, ms: number): number {
  return clamp(pixels * PIECE_MS / Math.max(ms, PIECE_MS / 2), FIRST_PIECE_PIXELS / 4, MOST_PIECE_PIXELS);
}

/** Runs `steps` to their end, giving the page a turn whenever they have held it up as long as a piece may; null once `stop` is aborted. */
export async function pacedSteps<T>(steps: Generator<void, T>, stop: AbortSignal): Promise<{ readonly result: T } | null> {
  for (let start = performance.now(); ;) {
    const step = steps.next();
    if (step.done) return { result: step.value };
    if (performance.now() - start < PIECE_MS) continue;
    await pageTurn();
    if (stop.aborted) return null;
    start = performance.now();
  }
}

/**
 * Resolves once the page had a turn for its next frame and for what the user did meanwhile. A timer set over and over
 * waits 4 ms each time, and `scheduler.yield` comes back before the frame is drawn.
 */
export function pageTurn(): Promise<void> {
  return new Promise(resolve => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}
