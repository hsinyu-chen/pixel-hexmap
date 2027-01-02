// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapOfLevels } from './cell-source.js';
import type { MapPart } from './hex-layout.js';
import { FILTERS, type PartFilter } from './map-filter.js';
import { LAND, OTHER, ROWS, THIRD, WHOLE, cellsOf, changedAt, inParts, inWorkers, later, levelsOf, never, partAt } from './testing/levels-of-land.js';
import { WorkerHere } from './testing/scrolled-page.js';
import { ToldSource } from './testing/told-source.js';
import { ViewBench, eventually } from './testing/view-bench.js';

describe('HexView with a map of levels under a filter that gives its cells a part at a time', () => {
  let bench: ViewBench;
  let near: ToldSource;
  let map: MapOfLevels;

  beforeEach(() => {
    bench = new ViewBench();
    near = new ToldSource(LAND);
    map = { scale: LAND.scale, levels: [near] };
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
  });

  afterEach(() => bench.dispose());

  it.each([24, 6, 2])('looks as under one over the same cells of a whole map, with cells %i pixels wide', async side => {
    bench.open(inWorkers, side, LAND);
    bench.view.setFilters([FILTERS.night, inParts(WHOLE)]);
    await bench.view.show(map);
    bench.expectShown(LAND, side, [FILTERS.night, WHOLE]);
    bench.page.scrollTo(250 * side - 100, 0);
    await eventually(() => bench.expectShown(LAND, side, [FILTERS.night, WHOLE]));
  });

  it('asks once for each part, by its level, and paints nothing for the same function again', async () => {
    bench.open(inWorkers, 2 / 3, LAND);
    const asked: (MapPart & { readonly level: number })[] = [];
    const over = inParts(WHOLE);
    const filter: PartFilter = { ...over, cells: (part, level) => { asked.push({ ...part, level }); return over.cells(part, level); } };
    bench.view.setFilters([filter]);
    await bench.view.show(levelsOf(near));
    await bench.untilStill();
    expect(asked.map(({ level, west, north }) => `${level} ${west} ${north}`).sort()).toEqual(['1 0 0', '2 0 0']);
    bench.view.setFilters([{ ...filter }]);
    const count = bench.puts.length;
    await bench.view.show(levelsOf(near));
    await bench.untilStill();
    expect([asked.length, bench.puts.length]).toEqual([2, count]);
  });

  it('stays as it is until another one is there', async () => {
    bench.open(inWorkers, 24, LAND);
    bench.view.setFilters([inParts(WHOLE)]);
    await bench.view.show(map);
    let answerNow: () => void = () => undefined;
    const waiting = new Promise<void>(resolve => { answerNow = resolve; });
    bench.view.setFilters([inParts(OTHER, async cells => { await waiting; return cells; })]);
    await later(1500);
    bench.expectShown(LAND, 24, [WHOLE]);
    // Another one does not wait for one that is late.
    bench.view.setFilters([inParts(THIRD)]);
    await eventually(() => bench.expectShown(LAND, 24, [THIRD]));
    answerNow();
    await bench.untilStill();
    bench.expectShown(LAND, 24, [THIRD]);
  });

  it('comes in place of the one before after a second where it is there, and leaves that where it is late, wherever one scrolls', async () => {
    bench.open(inWorkers, 24, LAND);
    bench.page.scrollTo(5000, 0);
    const first = inParts(WHOLE);
    bench.view.setFilters([first]);
    await bench.view.show(map);
    await bench.untilStill();
    bench.view.setFilters([inParts(OTHER, () => never())]);
    await later(1500);
    bench.expectShown(LAND, 24, [WHOLE]);
    bench.page.scrollTo(3000, 0);
    await eventually(() => bench.expectShown(LAND, 24, [{ ...WHOLE, cells: [] }]));
    bench.page.scrollTo(5000, 0);
    await eventually(() => bench.expectShown(LAND, 24, [WHOLE]));
    bench.view.setFilters([inParts(THIRD)]);
    await eventually(() => bench.expectShown(LAND, 24, [THIRD]));
  });

  it.each([['the first one', false], ['one that came late', true]])('stays where it is still being painted when the next one comes, which is late: %s', async (_case, isSecond) => {
    let onPainting: (() => void) | null = null;
    bench.open({ createWorker: () => {
      const worker = new WorkerHere();
      const post = worker.postMessage.bind(worker);
      worker.postMessage = message => {
        post(message);
        if (message.kind !== 'paint' || !message.parts.some(name => name.startsWith('region'))) return;
        const then = onPainting;
        onPainting = null;
        if (then) queueMicrotask(then);
      };
      return worker as unknown as Worker;
    } }, 24, LAND);
    const setLate = () => bench.view.setFilters([inParts(THIRD, () => never())]);
    if (!isSecond) onPainting = setLate;
    bench.view.setFilters([inParts(WHOLE)]);
    const showing = bench.view.show(map);
    if (isSecond) {
      await showing;
      await bench.untilStill();
      onPainting = setLate;
      bench.view.setFilters([inParts(OTHER, async cells => { await later(1200); return cells; })]);
    }
    const last = [isSecond ? OTHER : WHOLE];
    await eventually(() => {
      expect(onPainting).toBeNull();
      bench.expectShown(LAND, 24, last);
    });
    await later(1500);
    bench.expectShown(LAND, 24, last);
  });

  it('lies there once where another one that is late comes under it', async () => {
    bench.open(inWorkers, 24, LAND);
    const fog = inParts(WHOLE);
    bench.view.setFilters([fog]);
    await bench.view.show(map);
    bench.view.setFilters([inParts(OTHER, () => never()), fog]);
    await later(300);
    bench.expectShown(LAND, 24, [WHOLE]);
    await later(1000);
    bench.expectShown(LAND, 24, [WHOLE]);
  });

  it('does not wait for ever for what is not in sight', async () => {
    bench.open(inWorkers, 24, LAND);
    bench.page.scrollTo(4000, 0);
    bench.view.setFilters([inParts(WHOLE)]);
    await bench.view.show(levelsOf(near));
    const other = inParts(OTHER);
    bench.view.setFilters([{ ...OTHER, cells: (part, level) => (level > 0 || part.west > 0 ? never() : other.cells(part, level)) }]);
    await eventually(() => bench.expectShown(LAND, 24, [OTHER]));
    bench.view.setFilters([inParts(THIRD)]);
    await eventually(() => bench.expectShown(LAND, 24, [THIRD]));
  });

  it('leaves the map in sight where one comes back to it from another level and it fails', async () => {
    bench.open(inWorkers, 24, LAND);
    bench.view.setFilters([inParts(WHOLE)]);
    await bench.view.show(levelsOf(near));
    bench.page.zoom(LAND, 4 / 3);
    await bench.untilStill();
    const other = inParts(OTHER);
    vi.stubGlobal('reportError', vi.fn());
    bench.view.setFilters([{ ...OTHER, cells: async (part, level) => { await later(300); if (level === 0) throw new Error('No fog.'); return other.cells(part, level); } }]);
    await bench.untilStill();
    bench.page.zoom(LAND, 24);
    await eventually(() => bench.expectShown(LAND, 24, [WHOLE]));
    await eventually(() => expect(reportError).toHaveBeenCalledOnce());
  });

  const callOff = () => Promise.reject(new DOMException('The next map comes.', 'AbortError'));

  it('has nobody told that its cells were called off once the map is there, and still tells what else goes wrong', async () => {
    bench.open(inWorkers, 24, LAND);
    await bench.view.show(levelsOf(near));
    vi.stubGlobal('reportError', vi.fn());
    const cells = vi.fn<PartFilter['cells']>(({ west }) => (west > 0 ? Promise.reject(new Error('No fog.')) : callOff()));
    bench.view.setFilters([{ ...OTHER, cells }]);
    await eventually(() => expect(cells).toHaveBeenCalled());
    await bench.untilStill();
    expect(reportError).not.toHaveBeenCalled();
    bench.page.scrollTo(400 * 24, 0);
    await eventually(() => expect(reportError).toHaveBeenCalledExactlyOnceWith(new Error('No fog.')));
  });

  it('tells what goes wrong with one that lies over another whose cells were called off', async () => {
    bench.open(inWorkers, 24, LAND);
    await bench.view.show(map);
    vi.stubGlobal('reportError', vi.fn());
    bench.view.setFilters([{ ...OTHER, cells: callOff }, { ...THIRD, cells: () => Promise.reject(new Error('No fog.')) }]);
    await eventually(() => expect(reportError).toHaveBeenCalledExactlyOnceWith(new Error('No fog.')));
  });

  it('is asked again on another map of the same size where it failed', async () => {
    let isBroken = true;
    bench.open(inWorkers, 24, LAND);
    bench.view.setFilters([inParts(WHOLE, cells => (isBroken ? Promise.reject(new Error('No fog.')) : cells))]);
    await expect(bench.view.show(map)).rejects.toThrow('No fog');
    isBroken = false;
    const next = changedAt(LAND, 5, 3);
    expect(await bench.view.show({ ...map, levels: [new ToldSource(next)] })).toBe(true);
    bench.expectShown(next, 24, [WHOLE]);
  });

  it('has a map shown to its end where it is taken away before it answered', async () => {
    bench.open(inWorkers, 24, LAND);
    await bench.view.show(map);
    bench.view.setFilters([inParts(WHOLE, () => never())]);
    const next = changedAt(LAND, 5, 3);
    const showing = bench.view.show({ ...map, levels: [new ToldSource(next)] });
    await later(300);
    bench.view.setFilters([]);
    expect(await showing).toBe(true);
    bench.expectShown(next);
  });

  it('is left out where it is later than a second, until it comes', async () => {
    let answerNow: () => void = () => undefined;
    const waiting = new Promise<void>(resolve => { answerNow = resolve; });
    bench.open(inWorkers, 24, LAND);
    bench.view.setFilters([inParts(WHOLE, async cells => { await waiting; return cells; })]);
    const start = performance.now();
    const showing = bench.view.show(map);
    await eventually(() => bench.expectShown(LAND, 24, [{ ...WHOLE, cells: [] }]));
    expect(performance.now() - start).toBeGreaterThan(950);
    answerNow();
    expect(await showing).toBe(true);
    bench.expectShown(LAND, 24, [WHOLE]);
  });

  it.each<[string, () => ReturnType<PartFilter['cells']>, RegExp]>([
    ['fails', () => Promise.reject(new Error('No fog.')), /No fog/],
    ['gives too few cells', () => [1, 0], /numbers/],
    ['gives something else than 0 or 1', () => Array(256 * ROWS).fill(2), /gave 2/],
    ['gives nothing for a cell', () => Array(256 * ROWS), /gave undefined/],
  ])('is left out where it %s, which is told once, and asked again where the map is renewed', async (_case, answer, message) => {
    let isBroken = true;
    bench.open(inWorkers, 24, LAND);
    bench.view.setFilters([inParts(WHOLE, cells => (isBroken ? answer() : cells))]);
    await expect(bench.view.show(map)).rejects.toThrow(message);
    await eventually(() => bench.expectShown(LAND, 24, [{ ...WHOLE, cells: [] }]));
    isBroken = false;
    bench.view.renew(partAt(5, 3));
    await eventually(() => bench.expectShown(LAND, 24, [WHOLE]));
  });

  it('is asked again for what is renewed, and painted where it is another', async () => {
    let filter = WHOLE;
    bench.open(inWorkers, 24, LAND);
    bench.view.setFilters([{ ...WHOLE, cells: part => cellsOf(filter, part) }]);
    await bench.view.show(map);
    filter = OTHER;
    near.map = changedAt(LAND, 5, 3);
    bench.view.renew(partAt(5, 3));
    await eventually(() => bench.expectShown(near.map, 24, [OTHER]));
  });

  it('stays where one is laid under it and taken away before that has answered', async () => {
    bench.open(inWorkers, 24, LAND);
    const fog = inParts(WHOLE);
    bench.view.setFilters([fog]);
    await bench.view.show(map);
    await bench.untilStill();
    bench.view.setFilters([inParts(OTHER, () => never()), fog]);
    bench.page.scrollTo(100, 0);
    await later(100);
    bench.view.setFilters([fog]);
    bench.expectShown(LAND, 24, [WHOLE]);
  });

  it('lies over levels alone, and one with a list of cells over whole maps alone', async () => {
    bench.open(inWorkers, 24, LAND);
    bench.view.setFilters([WHOLE, inParts(OTHER)]);
    await bench.view.show(map);
    bench.expectShown(LAND, 24, [OTHER]);
    await bench.view.show(LAND);
    bench.expectShown(LAND, 24, [WHOLE]);
    await bench.view.show(map);
    bench.expectShown(LAND, 24, [OTHER]);
  });
});
