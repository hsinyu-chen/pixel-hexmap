import { afterEach, describe, expect, it, vi } from 'vitest';
import { pacedPixels, pacedSteps, pageTurn } from './page-turn.js';

describe('pacedPixels', () => {
  it('fits the next piece into the time a piece is meant to take', () => {
    expect(pacedPixels(6000, 12)).toBe(3000);
    expect(pacedPixels(6000, 4)).toBe(9000);
  });

  it('grows at most twofold, and stays between a few and the most pixels', () => {
    expect(pacedPixels(1500, 0)).toBe(3000);
    expect(pacedPixels(1500, 5000)).toBe(375);
    expect(pacedPixels(40_000, 1)).toBe(48_000);
  });
});

describe('pacedSteps', () => {
  afterEach(() => vi.restoreAllMocks());

  function* counted(steps: number, count: () => void): Generator<void, string> {
    for (let i = 0; i < steps; i++) {
      count();
      yield;
    }
    return 'done';
  }
  const tick = (ms: number) => {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now += ms);
  };

  it('ends short work without a turn of the page between', async () => {
    tick(0);
    const turned = vi.fn();
    void pageTurn().then(turned);
    expect(await pacedSteps(counted(500, () => undefined), new AbortController().signal)).toEqual({ result: 'done' });
    expect(turned).not.toHaveBeenCalled();
  });

  it('gives the page a turn after each part of long work, and goes no further once stopped', async () => {
    tick(4);
    const stop = new AbortController();
    const count = vi.fn();
    const run = pacedSteps(counted(100, count), stop.signal);
    const first = count.mock.calls.length;
    expect(first).toBeLessThan(5);
    await pageTurn();
    await pageTurn();
    expect(count.mock.calls.length).toBeGreaterThan(first);
    stop.abort();
    expect(await run).toBeNull();
    expect(count.mock.calls.length).toBeLessThan(20);
  });
});

describe('pageTurn', () => {
  it('resolves in a later task, after the promises already waiting', async () => {
    let resolved = false;
    const turn = pageTurn().then(() => { resolved = true; });
    await Promise.resolve();
    await Promise.resolve();
    expect(resolved).toBe(false);
    await turn;
    expect(resolved).toBe(true);
  });
});
