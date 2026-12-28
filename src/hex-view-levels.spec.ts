// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapOfLevels } from './cell-source.js';
import { fartherSource } from './farther-source.js';
import type { MapPart } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import { FILTERS, type MapFilter, type PartFilter } from './map-filter.js';
import { LATE_MS } from './parted-map.js';
import { firstDifference } from './testing/picture-compare.js';
import { WorkerHere } from './testing/scrolled-page.js';
import { ToldSource } from './testing/told-source.js';
import { SEA, ViewBench, eventually, mapOf } from './testing/view-bench.js';
import { noise } from './tile-noise.js';
import type { Pixels } from './tile-pixels.js';

const [COLS, ROWS] = [560, 60];
const LETTERS = ['m', 'm', 'g', 'f', 'c', 'g', 'w', 'w'];
/** Land of all kinds with a road and settlements, wider than two of the parts that are asked for. On a map of single houses nothing lies over the towns. */
const LAND: HexMap = {
  ...mapOf(Array.from({ length: ROWS }, (_, row) => Array.from({ length: COLS }, (_, col) => (row === 21 ? 'r' : col % 40 < 3 && row % 13 < 3 ? 't' : LETTERS[Math.min(7, Math.floor((noise(col / 6, row / 6, 3) * 1.4 - 0.2) * 8))] ?? 'g')).join(''))),
  scale: 'village',
};
const MOUNTAIN = 2;
/** `map` with another look in the cells from `col`, `row` on, two each way. */
const changedAt = (map: HexMap, col: number, row: number): HexMap => {
  const cells = Array.from(map.cells);
  for (const at of [0, 1, map.cols, map.cols + 1]) cells[row * map.cols + col + at] = MOUNTAIN;
  return { ...map, cells };
};
const partAt = (col: number, row: number): MapPart => ({ west: col, north: row, cols: 2, rows: 2 });
const later = (ms: number) => new Promise(resolve => { setTimeout(resolve, ms); });
const never = () => new Promise<never>(() => undefined);

describe('HexView with a map of levels', () => {
  let bench: ViewBench;
  let near: ToldSource;
  let map: MapOfLevels;

  /** The map in the closest cells, and in those 3 and 9 times as large. */
  const levelsOf = (source: ToldSource): MapOfLevels => {
    const far = fartherSource(source, 3);
    return { scale: LAND.scale, levels: [source, far, fartherSource(far, 3)] };
  };

  beforeEach(() => {
    bench = new ViewBench();
    near = new ToldSource(LAND);
    map = levelsOf(near);
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
  });

  afterEach(() => bench.dispose());

  const inWorkers = { createWorker: () => new WorkerHere() as unknown as Worker };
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

  describe('under a filter that gives its cells a part at a time', () => {
    const isUnder = (col: number, row: number) => (col + row) % 60 < 25;
    const over = (isIn: typeof isUnder): MapFilter => ({ ...FILTERS.remembered, cells: Array.from(LAND.cells, (_, cell) => cell).filter(cell => isIn(cell % COLS, Math.floor(cell / COLS))) });
    const WHOLE = over(isUnder);
    const THIRD = over((_, row) => row % 10 < 5);
    const OTHER = over(col => col % 40 < 20);
    let asked: (MapPart & { readonly level: number })[];
    const cellsOf = (filter: MapFilter, { west, north, cols, rows }: MapPart) => {
      const under = new Set(filter.cells);
      return Uint8Array.from({ length: cols * rows }, (_, cell) => (under.has((north + Math.floor(cell / cols)) * COLS + west + cell % cols) ? 1 : 0));
    };
    const inParts = (filter: MapFilter, answer: (cells: Uint8Array) => ReturnType<PartFilter['cells']> = cells => cells): PartFilter => ({
      ...filter,
      cells: (part, level) => {
        asked.push({ ...part, level });
        return answer(cellsOf(filter, part));
      },
    });

    beforeEach(() => {
      asked = [];
      map = { ...map, levels: [near] };
    });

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
      const filter = inParts(WHOLE);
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

    /** What showed of each chunk beside each other, one state after the other, looked at whenever a worker has answered. */
    class Watched {
      private readonly states: number[][];
      private isOn = false;

      constructor(chunks: number, land = LAND) {
        this.states = Array.from({ length: chunks }, () => []);
        bench.setWindow(chunks * 256 - 100, 160);
        bench.open({ createWorker: () => {
          const worker = new WorkerHere();
          let hear: ((event: MessageEvent) => void) | null = null;
          Object.defineProperty(worker, 'onmessage', {
            get: () => (event: MessageEvent) => {
              hear?.(event);
              if (this.isOn) this.look();
            },
            set: next => { hear = next; },
          });
          return worker as unknown as Worker;
        } }, 24, land);
      }

      /** From now on the second after which nobody waits any more does not end: the workers here take that long, and hold up the page, which others do not. */
      begin(): void {
        this.isOn = true;
        this.look();
        const { setTimeout: set } = globalThis;
        vi.stubGlobal('setTimeout', (then: () => void, ms: number) => set(then, ms === LATE_MS ? 100_000 : ms));
        vi.spyOn(performance, 'now').mockReturnValue(performance.now());
      }

      look(): void {
        const { page, picture } = bench;
        const over = page.canvases[page.canvases.length - 1];
        const { data, width } = page.shownOn(picture);
        const layer = over.width > 0 ? page.shownOn(over).data : null;
        this.states.forEach((seen, chunk) => {
          let hash = 0;
          for (let i = 0; i < data.length; i++) {
            if ((i >> 2) % width >> 8 !== chunk) continue;
            const share = (layer?.[i - i % 4 + 3] ?? 0) / 255;
            hash = (hash * 31 + Math.round(data[i] * (1 - share) + (layer?.[i] ?? 0) * share)) % 1e9;
          }
          if (hash !== seen[seen.length - 1]) seen.push(hash);
        });
      }

      get counts(): readonly number[] {
        return this.states.map(({ length }) => length);
      }
    }

    /** `land` with mountains wherever `WHOLE` lies. */
    const raised = (land: HexMap): HexMap => ({ ...land, cells: Array.from(land.cells, (look, cell) => (isUnder(cell % COLS, Math.floor(cell / COLS)) ? MOUNTAIN : look)) });

    it.each([
      ['another function', 'after it', 0, 300], ['another function', 'long after it', 1300, 400],
      ['the same function', 'after it', 0, 300], ['no filter before', 'after it', 0, 300],
    ])('comes with the land that it lies over by now, with %s and an answer %s', async (kind, _when, ofLand, ofFilter) => {
      const watched = new Watched(2);
      const next = raised(LAND);
      let [filter, isLate] = [THIRD, false];
      const fogs = (): PartFilter => ({ ...WHOLE, cells: async part => { const [now, wait] = [filter, isLate]; if (wait) await later(ofLand + ofFilter); return cellsOf(now, part); } });
      const fog = fogs();
      bench.view.setFilters([FILTERS.night, kind === 'no filter before' ? null : fog]);
      await bench.view.show(map);
      await bench.untilStill();
      const goal = [FILTERS.night, WHOLE];
      // What it is compared with takes seconds to paint, which would hold up the page later.
      expect(() => bench.expectShown(next, 24, goal)).toThrow();
      watched.begin();
      [near.map, filter, isLate] = [next, WHOLE, true];
      near.answer = async (_, given) => { await later(ofLand); return given; };
      bench.view.renew(partAt(5, 3));
      if (kind !== 'the same function') bench.view.setFilters([FILTERS.night, fogs()]);
      watched.look();
      await eventually(() => bench.expectShown(next, 24, goal));
      watched.look();
      expect(watched.counts).toEqual([2, 2]);
    });

    it('comes at once over all in sight where the land stays, the first one too', async () => {
      const watched = new Watched(3);
      await bench.view.show(map);
      await bench.untilStill();
      watched.begin();
      bench.view.setFilters([inParts(WHOLE)]);
      watched.look();
      const goal = [WHOLE];
      await eventually(() => bench.expectShown(LAND, 24, goal));
      watched.look();
      expect(watched.counts).toEqual([2, 2, 2]);
    });

    it('lies over the land it hides until other land is there, with other colours at night too', async () => {
      const neon: HexMap = { ...LAND, style: 'cyberpunk' };
      const watched = new Watched(2, neon);
      const source = new ToldSource(neon);
      bench.view.setFilters([inParts(WHOLE)]);
      await bench.view.show({ ...map, style: 'cyberpunk', levels: [source] });
      await bench.untilStill();
      watched.begin();
      const next = raised(neon);
      source.map = next;
      bench.view.renew(partAt(5, 3));
      bench.view.setFilters([FILTERS.night, inParts(THIRD)]);
      watched.look();
      const goal = [FILTERS.night, THIRD];
      await eventually(() => bench.expectShown(next, 24, goal));
      watched.look();
      // The night lies there at once.
      expect(watched.counts).toEqual([3, 3]);
    });

    it('does not hold back land that is renewed again and again for more than a second', async () => {
      bench.open(inWorkers, 24, LAND);
      let isMute = false;
      bench.view.setFilters([inParts(WHOLE, cells => (isMute ? never() : cells))]);
      await bench.view.show(map);
      isMute = true;
      near.map = raised(LAND);
      const goal = [WHOLE];
      const renewing = setInterval(() => bench.view.renew(partAt(5, 3)), 300);
      try {
        await eventually(() => bench.expectShown(near.map, 24, goal));
      } finally {
        clearInterval(renewing);
      }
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
