// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Answer } from './chunk-painter.js';
import { FILTERS } from './map-filter.js';
import { WorkerHere } from './testing/scrolled-page.js';
import { BROKEN, MAP, SEA, ViewBench, cellAt, changedAt, eventually, veil } from './testing/view-bench.js';

describe('HexView in workers', () => {
  let bench: ViewBench;

  beforeEach(() => {
    bench = new ViewBench();
  });

  afterEach(() => bench.dispose());

  let workers: WorkerHere[];

  beforeEach(() => {
    workers = [];
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
  });

  const createWorker = () => {
    const worker = new WorkerHere();
    workers.push(worker);
    return worker as unknown as Worker;
  };

  it('shows the same as without', async () => {
    bench.open({ createWorker });
    expect(workers).toHaveLength(3);
    const filters = [FILTERS.night, veil(3, 6, MAP)];
    bench.view.setFilters(filters);
    expect(await bench.view.show(MAP)).toBe(true);
    bench.expectShown(MAP, 24, filters);
    const map = changedAt(MAP, cellAt(4, 3));
    expect(await bench.view.show(map)).toBe(true);
    bench.expectShown(map, 24, filters);
    expect(workers.every(({ sent }) => sent.some(({ kind }) => kind === 'paint'))).toBe(true);
  });

  it.each([[8, 5, 5], [3, undefined, 2], [1, undefined, 0]])('has on %i cores, asked for %s, %i of them', (hardwareConcurrency, asked, count) => {
    vi.stubGlobal('navigator', { hardwareConcurrency });
    bench.open({ workers: asked, createWorker });
    expect(workers).toHaveLength(count);
  });

  it('paints on the page where none can be made', async () => {
    bench.open({ createWorker: () => { throw new Error('Not here.'); } });
    expect(await bench.view.show(MAP)).toBe(true);
    bench.expectShown(MAP);
  });

  it.each([['at once', 0], ['while they paint', 60]])('paints on the page what those that fail %s did not', async (_case, ms) => {
    bench.open({ createWorker });
    const filters = [veil(0, 6, MAP)];
    bench.view.setFilters(filters);
    const showing = bench.view.show(MAP);
    await new Promise(resolve => setTimeout(resolve, ms));
    for (const worker of workers) worker.break();
    expect(await showing).toBe(true);
    expect(workers.every(({ isEnded }) => isEnded)).toBe(true);
    bench.expectShown(MAP, 24, filters);
    const map = changedAt(MAP, cellAt(4, 3));
    expect(await bench.view.show(map)).toBe(true);
    bench.expectShown(map, 24, filters);
  });

  it('goes on with those that are left when the one that compares two maps fails', async () => {
    bench.open({ createWorker });
    await bench.view.show(MAP);
    const map = changedAt(MAP, cellAt(4, 3));
    const showing = bench.view.show(map);
    workers[0].break();
    expect(await showing).toBe(true);
    expect(workers.map(({ isEnded }) => isEnded)).toEqual([true, false, false]);
    bench.expectShown(map);
  });

  it('has the water move all over where that is asked for while two maps take long to compare', async () => {
    bench.setWindow(500, 300);
    bench.open({ createWorker: () => {
      const worker = new WorkerHere();
      let hear: ((event: MessageEvent<Answer>) => void) | null = null;
      Object.defineProperty(worker, 'onmessage', {
        get: () => (event: MessageEvent<Answer>) => void setTimeout(() => hear?.(event), event.data.kind === 'changes' ? 1000 : 0),
        set: next => { hear = next; },
      });
      return worker as unknown as Worker;
    } }, 24, SEA);
    await bench.view.show(SEA);
    await bench.untilStill();
    const map = changedAt(SEA, 2 * SEA.cols + 2);
    const showing = bench.view.show(map);
    bench.view.moveWater(true);
    await showing;
    await eventually(() => expect(bench.waves).toHaveLength(3));
    await bench.untilStill();
    const { data, width } = bench.page.shownOn(bench.waves[0]);
    const moves = (from: number, to: number) => data.some((value, i) => i % 4 === 3 && value > 0 && (i >> 2) % width >= from && (i >> 2) % width < to);
    expect([moves(0, 256), moves(256, 500)]).toEqual([true, true]);
  });

  it('paints the next map after one that all of them fail at, whenever they say so', async () => {
    vi.stubGlobal('reportError', vi.fn());
    bench.open({ createWorker });
    await expect(bench.view.show(BROKEN)).rejects.toThrow();
    expect(await bench.view.show(MAP)).toBe(true);
    await bench.untilStill();
    expect(reportError).not.toHaveBeenCalled();
    bench.page.scrollTo(300, 200);
    await eventually(() => bench.expectShown(MAP));
  });

  it('stops them when it is disposed of', async () => {
    bench.open({ createWorker });
    const showing = bench.view.show(MAP);
    bench.view.dispose();
    expect(await showing).toBe(false);
    expect(workers.every(({ isEnded }) => isEnded)).toBe(true);
  });
});
