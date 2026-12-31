// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapOfLevels } from './cell-source.js';
import { fartherSource } from './farther-source.js';
import type { HexMap } from './hex-map.js';
import { FILTERS, type MapFilter } from './map-filter.js';
import { COLS, LAND, MOUNTAIN, ROWS, changedAt, inWorkers, later, levelsOf, never, partAt } from './testing/levels-of-land.js';
import { firstDifference } from './testing/picture-compare.js';
import { WorkerHere } from './testing/scrolled-page.js';
import { ToldSource } from './testing/told-source.js';
import { SEA, ViewBench, eventually, mapOf } from './testing/view-bench.js';
import type { Pixels } from './tile-pixels.js';

describe('HexView with a map of levels', () => {
  let bench: ViewBench;
  let near: ToldSource;
  let map: MapOfLevels;

  beforeEach(() => {
    bench = new ViewBench();
    near = new ToldSource(LAND);
    map = levelsOf(near);
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
  });

  afterEach(() => bench.dispose());

  const sheets = () => [...bench.page.box.firstElementChild!.children] as HTMLElement[];

  it.each([24, 12, 6, 4, 2])('shows the same as one that is there as a whole, with cells %i pixels wide', async side => {
    bench.open(inWorkers, side, LAND);
    expect(await bench.view.show(map)).toBe(true);
    bench.expectShown(LAND, side);
    for (const col of [250, 500]) {
      bench.page.scrollTo(col * side - 100, 0);
      await eventually(() => bench.expectShown(LAND, side));
    }
  });

  it('asks for parts of 256 cells counted from the corner, once for each', async () => {
    bench.open(inWorkers, 24, LAND);
    await bench.view.show({ ...map, levels: [near] });
    bench.page.scrollTo(255 * 24, 0);
    await eventually(() => bench.expectShown(LAND));
    await bench.untilStill();
    expect(near.asked.map(({ west, north, cols, rows }) => [west, north, cols, rows]).sort(([a], [b]) => a - b)).toEqual([[0, 0, 256, 60], [256, 0, 256, 60], [512, 0, 48, 60]]);
  });

  it('shows the farther sources from farther away, each in its place', async () => {
    const plain = mapOf(Array.from({ length: 90 }, (_, row) => (row >= 36 && row < 45 ? 'w' : 'g').repeat(300)));
    const source = new ToldSource(plain);
    bench.open(inWorkers, 2, plain);
    const far = fartherSource(source, 3);
    await bench.view.show({ levels: [source, far, fartherSource(far, 3)] });
    /** Where the lake begins and ends in the closest cells, by the picture that shows. */
    const lakeOn = (canvas: HTMLCanvasElement) => {
      const [, , y, , scale] = /translate\(([-\d.]+)px, ([-\d.]+)px\) scale\(([\d.e-]+), ([\d.e-]+)/.exec(canvas.style.transform)!.map(Number);
      const copy = document.createElement('canvas');
      [copy.width, copy.height] = [1, canvas.height];
      copy.getContext('2d')!.drawImage(canvas, 40, 0, 1, canvas.height, 0, 0, 1, canvas.height);
      const { data } = bench.puts[bench.puts.length - 1];
      const wet = Array.from({ length: canvas.height }, (_, at) => at).filter(at => data[at * 4 + 2] > data[at * 4] + 20 && data[at * 4 + 2] > data[at * 4 + 1]);
      return [wet[0], wet[wet.length - 1] + 1].map(at => y + at * scale);
    };
    for (const [side, level] of [[2, 0], [4 / 3, 1], [2 / 3, 1], [4 / 9, 2], [2 / 9, 2]]) {
      bench.page.zoom(plain, side);
      await bench.view.show({ levels: [source, far, fartherSource(far, 3)] });
      await eventually(() => expect(sheets().length).toBe(level === 0 ? 3 : 2));
      const [top, bottom] = lakeOn(bench.picture).map(at => at / side);
      expect(Math.abs(top - 36.25) * side).toBeLessThan(2);
      expect(Math.abs(bottom - 45.25) * side).toBeLessThan(2);
    }
  });

  it('goes from the farthest to the closest over a source that never answers, and shows what those farther away have', async () => {
    const mute = new ToldSource(LAND);
    mute.answer = never;
    const [, far, farther] = map.levels;
    bench.open(inWorkers, 2 / 9, LAND);
    expect(await bench.view.show({ ...map, levels: [mute, far, farther] })).toBe(true);
    for (const side of [4 / 9, 2 / 3, 4 / 3, 2, 4, 6, 12, 24]) {
      bench.page.zoom(LAND, side);
      await later(40);
    }
    await eventually(() => expect(sheets().length).toBeLessThanOrEqual(4));
    await bench.untilStill();
    const under = bench.page.canvases.filter(({ width }) => width > 0);
    expect(under.length).toBeGreaterThan(1);
    expect(under.some(({ style }) => style.imageRendering === 'auto')).toBe(true);
    // Once it answers after all, all of it is there.
    mute.answer = (_, cells) => cells;
    const showing = bench.view.show({ ...map, levels: [mute, far, farther] });
    expect(await showing).toBe(true);
    bench.expectShown(LAND);
  });

  it('tells as soon as something shows everywhere, before the closest cells are there, and once', async () => {
    let answerNow: () => void = () => undefined;
    const slow = new ToldSource(LAND);
    slow.answer = (_, cells) => new Promise(resolve => { answerNow = () => resolve(cells); });
    const [, far, farther] = map.levels;
    bench.open(inWorkers, 24, LAND);
    const onRough = vi.fn();
    let isShown = false;
    const showing = bench.view.show({ ...map, levels: [slow, far, farther] }, { onRough }).then(() => { isShown = true; });
    expect(onRough).not.toHaveBeenCalled();
    await eventually(() => expect(onRough).toHaveBeenCalledOnce());
    expect(isShown).toBe(false);
    answerNow();
    await showing;
    expect(onRough).toHaveBeenCalledOnce();
    // Another map comes before anything of it is there.
    const [first, second] = [vi.fn(), vi.fn()];
    void bench.view.show(SEA, { onRough: first });
    await bench.view.show(LAND, { onRough: second });
    expect([first, second].map(({ mock }) => mock.calls.length)).toEqual([0, 1]);
  });

  it('does not take the map before for one of another size, while that is still compared with the one it came in place of', async () => {
    bench.open(inWorkers, 24, SEA);
    await bench.view.show(SEA);
    void bench.view.show(changedAt(SEA, 3, 3));
    let sizes: readonly number[] = [];
    const before = bench.picture;
    const showing = bench.view.show(LAND, { onRough: () => { sizes = [bench.page.canvases.length, bench.page.canvases.includes(before) ? 1 : 0]; } });
    bench.page.scrollTo(30, 0);
    await showing;
    expect(sizes).toEqual([bench.page.canvases.length, 0]);
  });

  it('goes on where whoever is told that something shows shows another map, or fails', async () => {
    const reported = vi.fn();
    vi.stubGlobal('queueMicrotask', (then: () => void) => void Promise.resolve().then(then).catch(reported));
    bench.open({ workers: 0 }, 24, SEA);
    expect(await bench.view.show(SEA, { onRough: () => { throw new Error('Not mine.'); } })).toBe(true);
    expect(reported).toHaveBeenCalledOnce();
    let showing: Promise<boolean> | null = null;
    const map = changedAt(SEA, 3, 3);
    expect(await bench.view.show(SEA, { onRough: () => { showing = bench.view.show(map); } })).toBe(false);
    expect(await showing!).toBe(true);
    bench.expectShown(map);
  });

  it('shows what there is of a level after a second, over the one before until all of it is there', async () => {
    let answerLate: () => void = () => undefined;
    const slow = new ToldSource(LAND);
    slow.answer = (part, cells) => (part.west === 256 ? new Promise(resolve => { answerLate = () => resolve(cells); }) : cells);
    const [, far, farther] = map.levels;
    bench.setWindow(700, 160);
    bench.open(inWorkers, 2 / 3, LAND);
    await bench.view.show({ ...map, levels: [slow, far, farther] });
    const before = bench.picture.parentElement!;
    bench.page.zoom(LAND, 2);
    const last = () => sheets()[sheets().length - 1];
    const start = performance.now();
    expect(last().style.opacity).toBe('0');
    await eventually(() => expect(last().style.opacity).toBe(''));
    expect(performance.now() - start).toBeGreaterThan(950);
    expect(before.isConnected).toBe(true);
    answerLate();
    await eventually(() => bench.expectShown(LAND, 2));
    await eventually(() => expect(before.isConnected).toBe(false));
  });

  it('paints again only what a renewed part changed, and shows what was there until then', async () => {
    bench.open(inWorkers, 24, LAND);
    await bench.view.show(map);
    await bench.untilStill();
    const next = changedAt(LAND, 5, 3);
    near.map = next;
    const from = bench.puts.length;
    const waiting: (() => void)[] = [];
    near.answer = (_, cells) => new Promise(resolve => { waiting.push(() => resolve(cells)); });
    bench.view.renew(partAt(5, 3));
    await later(100);
    bench.expectShown(LAND);
    const { picture } = bench;
    expect(bench.puts.slice(from).filter(({ canvas }) => canvas === picture)).toEqual([]);
    near.answer = (_, cells) => cells;
    for (const answer of waiting) answer();
    await eventually(() => bench.expectShown(next));
    expect(bench.picture).toBe(picture);
    await bench.untilStill();
    // The same again changes nothing.
    const again = bench.puts.length;
    bench.view.renew(partAt(5, 3));
    await bench.untilStill();
    expect(bench.puts.slice(again).filter(({ canvas }) => canvas === picture)).toEqual([]);
  });

  it('asks for a part once more for however many renewals while it is on its way', async () => {
    bench.open(inWorkers, 24, LAND);
    await bench.view.show({ ...map, levels: [near] });
    await bench.untilStill();
    near.answer = async (_, cells) => { await later(30); return cells; };
    const count = near.asked.length;
    for (let i = 0; i < 20; i++) bench.view.renew(partAt(5, 3));
    near.map = changedAt(LAND, 5, 3);
    await eventually(() => bench.expectShown(near.map));
    await bench.untilStill();
    expect(near.asked.length - count).toBe(2);
  });

  it('renews what the farther sources make of a part too', async () => {
    bench.open(inWorkers, 2 / 3, LAND);
    await bench.view.show(map);
    await bench.untilStill();
    const from = bench.puts.length;
    near.map = { ...LAND, cells: Array.from(LAND.cells, (look, cell) => (cell % COLS < 60 ? MOUNTAIN : look)) };
    bench.view.renew({ west: 0, north: 0, cols: 60, rows: ROWS });
    const goal = new ViewBenchPicture(bench);
    await eventually(() => expect(bench.puts.length).toBeGreaterThan(from));
    await bench.untilStill();
    const shown = goal.now();
    await bench.view.show(levelsOf(near));
    await bench.untilStill();
    expect(firstDifference(goal.now(), shown)).toBeNull();
  });

  it.each<[string, ToldSource['answer'], RegExp]>([
    ['fails', () => Promise.reject(new Error('No such part.')), /No such part/],
    ['throws', () => { throw new Error('Not today.'); }, /Not today/],
    ['gives too few cells', () => [0, 1], /entries/],
    ['gives a terrain that is not there', part => Array(part.cols * part.rows).fill(99), /it takes the index/],
  ])('goes on where a part %s, tells that once, and asks for it again when it comes into sight anew', async (_case, answer, message) => {
    vi.stubGlobal('reportError', vi.fn());
    near.answer = (part, cells) => (part.west === 0 ? answer(part, cells) : cells);
    bench.open(inWorkers, 24, LAND);
    await expect(bench.view.show({ ...map, levels: [near] })).rejects.toThrow(message);
    bench.page.scrollTo(400 * 24, 0);
    await eventually(() => bench.expectShown(LAND));
    bench.page.scrollTo(0, 0);
    await bench.untilStill();
    near.answer = (_, cells) => cells;
    bench.page.scrollTo(400 * 24, 0);
    bench.page.scrollTo(0, 0);
    await eventually(() => bench.expectShown(LAND));
    expect(reportError).not.toHaveBeenCalled();
  });

  it('gives up on a chunk that cannot be painted until its cells are others', async () => {
    const createWorker = () => {
      const worker = new WorkerHere();
      const post = worker.postMessage.bind(worker);
      worker.postMessage = message => {
        if (message.kind !== 'paint' || message.spot.level !== 0 || message.spot.x !== 0 || !isBroken) return post(message);
        setTimeout(() => worker.onmessage?.({ data: { kind: 'failed', error: new Error('Out of paint.') } } as MessageEvent));
      };
      return worker as unknown as Worker;
    };
    let isBroken = true;
    bench.open({ createWorker }, 24, LAND);
    await expect(bench.view.show(map)).rejects.toThrow('Out of paint');
    isBroken = false;
    near.map = changedAt(LAND, 5, 3);
    bench.view.renew(partAt(5, 3));
    await eventually(() => bench.expectShown(near.map));
  });

  it('rejects a map with a look nobody can paint, and shows the next one', async () => {
    const broken = { ...LAND, looks: LAND.looks.map(look => (look === 'forest' ? { height: 3, liquid: false, ground: { base: '#808080', layers: [{ pattern: 'nothing' }] }, props: [] } as unknown as HexMap['looks'][number] : look)) };
    bench.open(inWorkers, 24, LAND);
    await expect(bench.view.show(levelsOf(new ToldSource(broken)))).rejects.toThrow();
    expect(await bench.view.show(map)).toBe(true);
    bench.expectShown(LAND);
  });

  it('takes the answers in whatever order they come', async () => {
    const waiting: (() => void)[] = [];
    near.answer = (_, cells) => new Promise(resolve => { waiting.push(() => resolve(cells)); });
    bench.setWindow(700, 160);
    bench.open(inWorkers, 2, LAND);
    const showing = bench.view.show({ ...map, levels: [near] });
    await eventually(() => expect(waiting.length).toBeGreaterThan(1));
    for (let last = waiting.pop(); last; last = waiting.pop()) {
      last();
      await later(20);
    }
    expect(await showing).toBe(true);
    bench.expectShown(LAND, 2);
  });

  it('goes over to another map while the first is still read, and to one that is there as a whole and back', async () => {
    const slow = new ToldSource(LAND);
    slow.answer = async (_, cells) => { await later(100); return cells; };
    bench.open(inWorkers, 24, LAND);
    const first = bench.view.show(levelsOf(slow));
    await later(20);
    const next = changedAt(LAND, 5, 3);
    const second = bench.view.show(levelsOf(new ToldSource(next)));
    expect(await Promise.all([first, second])).toEqual([false, true]);
    bench.expectShown(next);
    await later(200);
    bench.expectShown(next);
    expect(await bench.view.show(LAND)).toBe(true);
    bench.expectShown(LAND);
    expect(() => bench.view.renew(partAt(0, 0))).toThrow('levels');
    expect(await bench.view.show(levelsOf(new ToldSource(next)))).toBe(true);
    bench.expectShown(next);
  });

  it('keeps the picture while it goes over to a map of the same size with other cells, or other looks', async () => {
    bench.open(inWorkers, 24, LAND);
    await bench.view.show(map);
    const { picture } = bench;
    const next = changedAt(LAND, 5, 3);
    expect(await bench.view.show(levelsOf(new ToldSource(next)))).toBe(true);
    bench.expectShown(next);
    const snowy: HexMap = { ...next, looks: next.looks.map(look => (look === 'grass' ? 'snow' : look)) };
    const showing = bench.view.show(levelsOf(new ToldSource(snowy)));
    bench.expectShown(next);
    expect(await showing).toBe(true);
    bench.expectShown(snowy);
    expect(bench.picture).toBe(picture);
  });

  it.each(['levels after a whole map', 'a whole map after levels'])('shows %s where the workers turn out not to start in between', async order => {
    const createWorker = () => {
      const worker = { postMessage: () => undefined, terminate: () => undefined } as unknown as Worker;
      setTimeout(() => worker.onerror?.(new Event('error') as ErrorEvent), 60);
      return worker;
    };
    bench.open({ createWorker }, 24, LAND);
    const maps = order.startsWith('levels') ? [LAND, map] : [map, LAND];
    const first = bench.view.show(maps[0]);
    await later(20);
    expect(await Promise.all([first, bench.view.show(maps[1])])).toEqual([false, true]);
    bench.expectShown(LAND);
  });

  it.each(['at once', 'later'])('goes over to the lights of the night where some of it never comes, %s', async when => {
    near.answer = (part, cells) => (part.west === 256 ? never() : cells);
    bench.setWindow(700, 160);
    bench.open(inWorkers, 6, LAND);
    bench.page.scrollTo(600, 0);
    void bench.view.show(map);
    const leftOf = ({ data, width }: Pixels) => Array.from({ length: 200 }, (_, x) => [...data.subarray((width * 80 + x) * 4, (width * 80 + x) * 4 + 4)].join());
    const untilLeftIs = (filters: readonly MapFilter[]) => {
      const goal = leftOf(bench.expected(LAND, 6, filters).map);
      return eventually(() => expect(leftOf(bench.page.shownOn(bench.picture))).toEqual(goal));
    };
    if (when === 'later') await untilLeftIs([]);
    bench.view.setFilters([FILTERS.night]);
    await untilLeftIs([FILTERS.night]);
  });

  it('refuses levels that do not fit together, with nothing changed', async () => {
    bench.open(inWorkers, 24, LAND);
    await bench.view.show(map);
    await expect(bench.view.show({ levels: [] })).rejects.toThrow('empty');
    await expect(bench.view.show({ levels: [near, new ToldSource(SEA)] })).rejects.toThrow('Level 1');
    await expect(bench.view.show({ ...map, style: 'nothing' as 'gothic' })).rejects.toThrow();
    bench.page.scrollTo(300, 0);
    await eventually(() => bench.expectShown(LAND));
    expect(() => bench.view.renew({ west: 559, north: 0, cols: 2, rows: 1 })).toThrow('column');
  });

  it('has moving water and the night as a whole map has', async () => {
    const wet = new ToldSource(SEA);
    bench.open(inWorkers, 24, SEA);
    bench.view.setFilters([FILTERS.night]);
    bench.view.moveWater(true);
    await bench.view.show({ levels: [wet] });
    bench.expectShown(SEA, 24, [FILTERS.night]);
    await eventually(() => expect(bench.waves).toHaveLength(3));
  });
});

/** What shows on a page, for one with a level that nothing else says how it looks. */
class ViewBenchPicture {
  constructor(private readonly bench: ViewBench) {}

  now() {
    const { picture, puts } = this.bench;
    const copy = document.createElement('canvas');
    [copy.width, copy.height] = [picture.width, picture.height];
    copy.getContext('2d')!.drawImage(picture, 0, 0);
    return puts[puts.length - 1];
  }
}
