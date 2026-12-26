import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { WaterBeat } from './water-beat.js';

/** A window whose timer and frames come only when the test has them come. */
function windowWith() {
  const waiting = new Map<number, () => void>();
  const wait = (go: () => void) => {
    const id = waiting.size + 1;
    waiting.set(id, go);
    return id;
  };
  const drop = (id: number) => void waiting.delete(id);
  const own = { setTimeout: wait, requestAnimationFrame: wait, clearTimeout: drop, cancelAnimationFrame: drop };
  return {
    window: own as unknown as Window,
    waiting,
    comesOnce: () => {
      const [[id, go]] = waiting;
      waiting.delete(id);
      go();
    },
  };
}

describe('WaterBeat', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('goes by the timer and the frames of the window it runs in, and leaves none waiting in one it left', () => {
    const [here, there] = [windowWith(), windowWith()];
    const beats: number[] = [];
    const beat = new WaterBeat(frame => beats.push(frame));
    beat.run(here.window);
    expect(here.waiting.size).toBe(1);
    beat.run(there.window);
    expect(here.waiting.size).toBe(0);
    expect(beats).toHaveLength(2);

    there.comesOnce();
    expect(beats).toHaveLength(2);
    there.comesOnce();
    expect(beats).toHaveLength(3);

    beat.run(null);
    expect(there.waiting.size).toBe(0);
  });
});
