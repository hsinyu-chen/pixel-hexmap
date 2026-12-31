// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FAR_VIEWS } from './far-view.js';
import type { HexMap } from './hex-map.js';
import { litScene, wholeBox } from './hex-scene.js';
import { HexView, type HexViewOptions } from './hex-view.js';
import { FILTERS } from './map-filter.js';
import type { Errand } from './paint-shop.js';
import { LATE_MS } from './parted-map.js';
import { firstDifference } from './testing/picture-compare.js';
import { WorkerHere } from './testing/scrolled-page.js';
import { BROKEN, MAP, SMALL, ViewBench, cellAt, changedAt, eventually, mapOf, seenAt, veil } from './testing/view-bench.js';
import { applyFilters } from './tile-filter.js';
import { roughPainter, roughRegionPainter } from './tile-rough.js';

const aTurn = () => new Promise(resolve => { setTimeout(resolve); });

describe('HexView', () => {
  let bench: ViewBench;

  beforeEach(() => {
    bench = new ViewBench();
  });

  afterEach(() => bench.dispose());

  it('shows what is in sight as if it were painted at once, wherever that is scrolled to', async () => {
    bench.open();
    expect(await bench.view.show(MAP)).toBe(true);
    bench.expectShown(MAP);
    for (const [left, top] of [[90, 40], [300, 200], [530, 330], [0, 330], [30, 0]]) {
      bench.page.scrollTo(left, top);
      await eventually(() => bench.expectShown(MAP));
    }
  });

  it('paints nothing while it is scrolled a little, and moves the picture on only near its edge', async () => {
    bench.open();
    await bench.view.show(MAP);
    await bench.untilStill();
    const count = bench.puts.length;
    for (let left = 0; left < 60; left += 10) bench.page.scrollTo(left, 0);
    expect(bench.puts).toHaveLength(count);
    bench.expectShown(MAP);
  });

  it.each([24, 2])('has a rough picture of all of it under what is looked at, which is there first, with cells %i pixels wide', async side => {
    bench.open({ workers: 0 }, side);
    await bench.view.show(MAP);
    const [rough] = bench.page.canvases;
    expect([rough.width, rough.height]).toEqual([(MAP.cols + 0.5) * 2, (MAP.rows + 0.5) * 2]);
    expect(bench.puts[0].canvas).toBe(rough);
    const scene = seenAt(MAP, 2);
    expect(firstDifference(bench.puts[0], roughPainter(scene)(wholeBox(scene)).picture)).toBeNull();
  });

  it('has the rough picture of the next map too', async () => {
    bench.open();
    await bench.view.show(MAP);
    const map = changedAt(MAP, cellAt(2, 2), cellAt(26, 14));
    await bench.view.show(map);
    const [rough] = bench.page.canvases;
    const scene = seenAt(map, 2);
    const goal = roughPainter(scene)(wholeBox(scene)).picture;
    await eventually(() => {
      const copy = document.createElement('canvas');
      [copy.width, copy.height] = [rough.width, rough.height];
      copy.getContext('2d')!.drawImage(rough, 0, 0);
      expect(firstDifference(bench.puts.pop()!, goal)).toBeNull();
    });
  });

  it.each([[12, 12], [6, 6], [4, 4], [2, 2]])('shows cells %i pixels wide in a level of its own, with the one before under it until all of that is there', async (side, level) => {
    bench.open();
    await bench.view.show(MAP);
    const [picture] = bench.page.canvases.slice(-2);
    bench.page.zoom(MAP, side);
    expect(bench.page.canvases).toContain(picture);
    await eventually(() => {
      bench.expectShown(MAP, level);
      expect(bench.page.canvases).not.toContain(picture);
    });
    expect(bench.page.canvases).toHaveLength(4);
  });

  it('shows the same after it was zoomed out and in again and again', async () => {
    bench.open();
    const showing = bench.view.show(MAP);
    for (const side of [12, 6, 24, 4, 2, 12, 24]) {
      bench.page.zoom(MAP, side);
      await new Promise(resolve => setTimeout(resolve, 15));
    }
    expect(await showing).toBe(true);
    await eventually(() => {
      bench.expectShown(MAP);
      expect(bench.page.canvases).toHaveLength(4);
    });
  });

  describe('while its pieces take long', () => {
    /** Paints only what `go` lets it. */
    class SlowWorker extends WorkerHere {
      readonly held: Extract<Errand, { readonly kind: 'paint' }>[] = [];
      private isHeld = true;

      override postMessage(message: Errand): void {
        if (message.kind === 'paint' && this.isHeld) this.held.push(message);
        else super.postMessage(message);
      }

      go(count = Infinity): void {
        this.isHeld = false;
        for (const message of this.held.splice(0, count)) this.postMessage(message);
        this.isHeld = count < Infinity;
      }
    }

    const wait = (ms: number) => new Promise(resolve => { setTimeout(resolve, ms); });
    const top = () => bench.page.box.firstElementChild!.lastElementChild as HTMLElement;
    let worker: SlowWorker;
    const open = (side: number, options: HexViewOptions = {}) => {
      worker = new SlowWorker();
      bench.setWindow(700, 460);
      bench.open({ workers: 1, createWorker: () => worker as unknown as Worker, ...options }, side);
    };

    /** Lets a second go by for whoever waits that long. */
    const holdSeconds = () => {
      const [set, waiting] = [setTimeout, [] as (() => void)[]];
      vi.stubGlobal('setTimeout', (then: () => void, ms?: number) => (ms === LATE_MS ? waiting.push(then) && undefined : set(then, ms)));
      return () => { for (const then of waiting.splice(0)) then(); };
    };
    /** Has the first piece of the closest level painted. */
    const paintOne = async () => {
      const next = async () => {
        await eventually(() => expect(worker.held.length).toBeGreaterThan(0));
        return worker.held[0].spot.level;
      };
      // A worker that has something of the size before paints that first.
      while (await next() !== 0) worker.go(1);
      const count = bench.puts.length;
      worker.go(1);
      await eventually(() => expect(bench.puts.length).toBeGreaterThan(count));
    };

    it.each(['at once', 'while it is out of sight'])('shows a map that comes first piece by piece after a second, also where its size changes before anything of it is there: %s', async when => {
      open(12);
      const passSecond = holdSeconds();
      const [onFirst, onRough] = [vi.fn(), vi.fn()];
      const showing = bench.view.show(MAP, { onFirst, onRough });
      if (when !== 'at once') {
        bench.page.scrollTo(5000, 5000);
        await wait(100);
        bench.page.scrollTo(0, 0);
      }
      bench.page.zoom(MAP, 24);
      await paintOne();
      expect(top().style.opacity).toBe('0');
      passSecond();
      await wait(0);
      expect(top().style.opacity).toBe('');
      worker.go();
      await showing;
      await eventually(() => bench.expectShown(MAP));
      expect([onFirst.mock.calls.length, onRough.mock.calls.length]).toEqual([1, 1]);
    });

    it.each([24, 2])('has the rough picture there before anything else, under all of the filters, and tells so, with cells %i pixels wide', async side => {
      open(side);
      const fog = veil(4, 19, MAP);
      const filters = [FILTERS.night, fog];
      bench.view.setFilters(filters);
      const [onFirst, onRough] = [vi.fn(), vi.fn()];
      let isShown = false;
      const showing = bench.view.show(MAP, { onFirst, onRough }).then(() => { isShown = true; });
      await eventually(() => expect(worker.held.length).toBeGreaterThan(0));
      expect([onFirst, onRough].map(({ mock }) => mock.calls.length)).toEqual([0, 0]);
      expect(worker.held[0].spot.level).toBe(FAR_VIEWS.length);
      worker.go(1);
      await eventually(() => expect(onRough).toHaveBeenCalledOnce());
      expect([onFirst.mock.calls.length, isShown]).toEqual([1, false]);
      if (side === 2) {
        const scene = litScene(seenAt(MAP, 2));
        const box = wholeBox(scene);
        const { picture, ...guides } = roughPainter(scene)(box);
        const filtered = { ...picture, data: picture.data.slice() };
        const under = Uint8Array.from(MAP.cells, (_, cell) => (fog.cells!.includes(cell) ? 1 : 0));
        applyFilters(filtered, guides, filters, filter => roughRegionPainter(scene, filter, under)(box));
        bench.expectOn(bench.page.canvases, { map: picture, filtered });
      }
      worker.go();
      await showing;
      await eventually(() => bench.expectShown(MAP, side, filters));
      expect([onFirst, onRough].map(({ mock }) => mock.calls.length)).toEqual([1, 1]);
    });

    it('tells of the first piece only once there is one, for a box that has no size yet', async () => {
      open(0);
      const onFirst = vi.fn();
      await bench.view.show(MAP, { onFirst });
      await wait(50);
      expect(onFirst).not.toHaveBeenCalled();
      bench.page.zoom(MAP, 24);
      await wait(50);
      expect(onFirst).not.toHaveBeenCalled();
      worker.go();
      await eventually(() => expect(onFirst).toHaveBeenCalledOnce());
    });

    it('is zooming as long as the map from another distance stands in, whatever else changes meanwhile, and painting after that', async () => {
      const told: (string | null)[] = [];
      open(12, { onWork: work => told.push(work) });
      worker.go();
      await bench.view.show(MAP);
      await bench.untilStill();
      worker.go(0);
      bench.page.zoom(MAP, 24);
      await eventually(() => expect(worker.held.length).toBeGreaterThan(0));
      bench.page.scrollTo(40, 40);
      bench.view.setFilters([veil(2, 9, MAP)]);
      await wait(50);
      expect(told).toEqual(['painting', null, 'zooming']);
      worker.go();
      await eventually(() => expect(told).toEqual(['painting', null, 'zooming', null]));
      await bench.untilStill();
      worker.go(0);
      const showing = bench.view.show(changedAt(MAP, cellAt(4, 4)));
      await wait(50);
      expect(told.slice(4)).toEqual(['painting']);
      worker.go();
      await showing;
      expect(told.slice(4)).toEqual(['painting', null]);
    });

    it('is at nothing any more as soon as a map cannot be painted, however late that turns out', async () => {
      const told: (string | null)[] = [];
      open(24, { onWork: work => told.push(work) });
      const showing = bench.view.show(BROKEN).catch(() => 'failed');
      // Longer than it looks again by itself.
      await wait(500);
      expect(told).toEqual(['painting']);
      worker.go();
      expect(await showing).toBe('failed');
      await wait(20);
      expect(told).toEqual(['painting', null]);
    });

    it('keeps a whole picture without gaps until all of the next level is there', async () => {
      open(12);
      worker.go();
      await bench.view.show(MAP);
      await bench.untilStill();
      worker.go(0);
      bench.page.zoom(MAP, 24);
      await eventually(() => expect(worker.held.length).toBeGreaterThan(0));
      worker.go(1);
      await wait(LATE_MS + 300);
      expect(top().style.opacity).toBe('0');
      worker.go();
      await eventually(() => bench.expectShown(MAP));
    });
  });

  describe('what it is at', () => {
    const wait = (ms: number) => new Promise(resolve => { setTimeout(resolve, ms); });
    const told: (string | null)[] = [];
    const last = () => told[told.length - 1];
    const open = (options: HexViewOptions = {}, side = 12) => bench.open({ workers: 0, onWork: work => told.push(work), ...options }, side, SMALL);

    beforeEach(() => { told.length = 0; });

    it('is told each time that becomes another: a map, another distance, a filter and another map', async () => {
      open();
      await bench.view.show(SMALL);
      expect(told).toEqual(['painting', null]);
      bench.page.zoom(SMALL, 24);
      await eventually(() => expect(told).toEqual(['painting', null, 'zooming', null]));
      told.length = 0;
      bench.view.setFilters([veil(2, 6)]);
      await eventually(() => expect(told).toEqual(['painting', null]));
      await bench.view.show(changedAt(SMALL, 3));
      expect(told).toEqual(['painting', null, 'painting', null]);
    });

    it('is not told where nothing is to be painted: a filter over all of the map, a scroll to what is there', async () => {
      open();
      await bench.view.show(SMALL);
      await bench.untilStill();
      told.length = 0;
      bench.view.setFilters([FILTERS.remembered]);
      bench.page.scrollTo(8, 8);
      await wait(50);
      expect(told).toEqual([]);
    });

    it('is painting, not zooming, where no distance was whole yet', async () => {
      open();
      const showing = bench.view.show(SMALL);
      bench.page.zoom(SMALL, 24);
      await showing;
      await eventually(() => expect(last()).toBeNull());
      expect(told).toEqual(['painting', null]);
    });

    it('is nothing out of sight, after a failure and once it is disposed of', async () => {
      open();
      await bench.view.show(SMALL);
      bench.page.scrollTo(5000, 5000);
      bench.page.zoom(SMALL, 24);
      await wait(50);
      expect(last()).toBeNull();
      bench.page.scrollTo(0, 0);
      await eventually(() => expect(last()).toBeNull());
      await expect(bench.view.show({ ...SMALL, looks: BROKEN.looks })).rejects.toThrow();
      await eventually(() => expect(last()).toBeNull());
      const { length } = told;
      void bench.view.show(SMALL);
      bench.view.dispose();
      await wait(50);
      expect(told).toHaveLength(length);
    });
  });

  it('lays a filter over some cells once it is there for the rough picture in sight too', async () => {
    // One piece from close by and a rough one, so that each of two workers has one of them.
    const tiny = mapOf(['gfmw', 'wmfg']);
    let isHeld = false;
    const held: (() => void)[] = [];
    const createWorker = () => new class extends WorkerHere {
      override postMessage(message: Errand): void {
        if (isHeld && message.kind === 'paint' && message.spot.level === FAR_VIEWS.length) held.push(() => super.postMessage(message));
        else super.postMessage(message);
      }
    }() as unknown as Worker;
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
    bench.open({ workers: 2, createWorker }, 24, tiny);
    await bench.view.show(tiny);
    await bench.untilStill();
    isHeld = true;
    const fog = veil(1, 3, tiny);
    bench.view.setFilters([fog]);
    await eventually(() => expect(held).toHaveLength(1));
    await bench.untilStill();
    const over = bench.page.canvases[bench.page.canvases.length - 1];
    expect(over.width === 0 || bench.page.shownOn(over).data.every(part => part === 0)).toBe(true);
    held[0]();
    await eventually(() => bench.expectShown(tiny, 24, [fog]));
  });

  it('tells at once that the first piece shows where a map as large was there before, and of nothing where another map comes', async () => {
    bench.open();
    const [gone, first] = [vi.fn(), vi.fn()];
    void bench.view.show(SMALL, { onFirst: gone });
    await bench.view.show(MAP);
    const showing = bench.view.show(changedAt(MAP, 3), { onFirst: first });
    await aTurn();
    expect([gone.mock.calls.length, first.mock.calls.length]).toEqual([0, 1]);
    await showing;
    expect(first).toHaveBeenCalledOnce();
  });

  it('has another level fade in over those before once all of it in sight is there, and takes them away at the end', async () => {
    const fades: { readonly of: Element; onfinish?: () => void }[] = [];
    HTMLElement.prototype.animate = function (this: HTMLElement) {
      const fade = { of: this };
      fades.push(fade);
      return fade as unknown as Animation;
    };
    try {
      bench.open();
      await bench.view.show(MAP);
      await bench.untilStill();
      const sheets = () => [...bench.page.box.firstElementChild!.children] as HTMLElement[];
      const [coarse, close] = sheets();
      bench.page.zoom(MAP, 12);
      const [, , further] = sheets();
      expect([sheets().length, further.style.opacity, fades]).toEqual([3, '0', []]);
      await eventually(() => expect(fades.map(fade => fade.of)).toEqual([further]));
      expect([further.style.opacity, close.isConnected]).toEqual(['', true]);
      bench.page.zoom(MAP, 6);
      await eventually(() => expect(fades).toHaveLength(2));
      expect(sheets()).toEqual([coarse, close, further, fades[1].of]);
      fades[1].onfinish!();
      expect(sheets()).toEqual([coarse, fades[1].of]);
      fades[0].onfinish!();
      expect(sheets()).toEqual([coarse, fades[1].of]);
    } finally {
      Reflect.deleteProperty(HTMLElement.prototype, 'animate');
    }
  });

  it('paints only what differs of the next map, in two places far apart too', async () => {
    bench.open({ workers: 0, mostPixels: 0 });
    bench.page.scrollTo(400, 60);
    await bench.view.show(MAP);
    const map = changedAt(MAP, cellAt(20, 6), cellAt(2, 18), cellAt(29, 1));
    const from = bench.puts.length;
    expect(await bench.view.show(map)).toBe(true);
    bench.expectShown(map);
    expect(bench.puts.slice(from).length).toBeGreaterThan(0);
    const picture = bench.picture;
    const again = bench.puts.length;
    expect(await bench.view.show({ ...map, cells: [...map.cells as number[]] })).toBe(true);
    expect(bench.puts.slice(again).filter(({ canvas }) => canvas === picture)).toEqual([]);
  });

  it('has the picture over a town come and go with it from far away', async () => {
    const grass = { ...SMALL, cells: Array.from(SMALL.cells, () => 0) };
    const town = { ...grass, cells: grass.cells.map((_, cell) => (cell === 5 * SMALL.cols + 7 ? 4 : 0)) };
    bench.open({ workers: 0 }, 4, grass);
    for (const map of [grass, town, grass]) {
      await bench.view.show(map);
      bench.expectShown(map, 4);
    }
    expect(seenAt(town, 4).marks).toHaveLength(1);
  });

  it('paints a look that no cell had until now', async () => {
    const [grass, wall] = [{ ...SMALL, cells: Array.from(SMALL.cells, () => 0), looks: ['grass', 'mountain', 'wall'] as const }, 2];
    bench.open({ workers: 0 }, 24, grass);
    await bench.view.show(grass);
    bench.expectShown(grass);
    const map = { ...grass, cells: grass.cells.map((look, cell) => (cell % SMALL.cols === 4 ? wall : look)) };
    await bench.view.show(map);
    bench.expectShown(map);
  });

  it('ends with the last of many maps that come fast, and tells of those before that they are not all there', async () => {
    bench.open();
    await bench.view.show(MAP);
    let map = MAP;
    const shown: Promise<boolean>[] = [];
    for (let col = 1; col < 7; col++) {
      map = changedAt(map, cellAt(col, 2));
      shown.push(bench.view.show(map));
      await new Promise(resolve => setTimeout(resolve));
    }
    const last = await Promise.all(shown);
    expect(last.at(-1)).toBe(true);
    expect(last.slice(0, 3)).toEqual([false, false, false]);
    bench.expectShown(map);
  });

  it('goes over to a map of another size, before the first is there too', async () => {
        bench.open();
    const first = bench.view.show(MAP);
    bench.page.zoom(SMALL, 24);
    expect(await Promise.all([first, bench.view.show(SMALL)])).toEqual([false, true]);
    bench.expectShown(SMALL);
    bench.page.zoom(MAP, 24);
    expect(await bench.view.show(MAP)).toBe(true);
    bench.expectShown(MAP);
  });

  it('shows all of a map that is smaller than what it scrolls in', async () => {
    const tiny = mapOf(['gf', 'wm']);
    bench.open({ workers: 0 }, 24, tiny);
    expect(await bench.view.show(tiny)).toBe(true);
    expect(bench.page.sight).toEqual({ left: 0, top: 0, right: 60, bottom: 60 });
    bench.expectShown(tiny);
  });

  it('paints nothing in a box without a size, and what is in sight once it has one', async () => {
    bench.view = new HexView(bench.page.box, { workers: 0 });
    expect(await bench.view.show(MAP)).toBe(true);
    expect(bench.puts).toEqual([]);
    bench.page.zoom(MAP, 24);
    await eventually(() => bench.expectShown(MAP));
  });

  it('has the coarsest level however few pixels it may keep', async () => {
    bench.open({ workers: 0, mostPixels: 0 });
    await bench.view.show(MAP);
    await bench.untilStill();
    expect(bench.puts.some(({ canvas }) => canvas === bench.page.canvases[0])).toBe(true);
  });

  it.each([['the window', '', false], ['the body', 'hidden', true]])('goes by %s where the body has an overflow and the page has "%s"', async (_case, overflow, isCut) => {
    const { body, documentElement } = document;
    bench.open();
    body.style.overflow = 'hidden';
    documentElement.style.overflow = overflow;
    // The body is as high as the window, and scrolled out of it.
    vi.spyOn(body, 'getBoundingClientRect').mockReturnValue({ left: 0, top: -1000, right: 1000, bottom: 0, width: 1000, height: 1000 } as DOMRect);
    vi.spyOn(body, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(body, 'clientHeight', 'get').mockReturnValue(1000);
    try {
      expect(await bench.view.show(MAP)).toBe(true);
      expect(bench.page.canvases).toHaveLength(isCut ? 0 : 4);
    } finally {
      body.style.overflow = documentElement.style.overflow = '';
    }
  });

  it('keeps what is not near any more only as far as there is room for it', async () => {
    const wide = mapOf(Array.from({ length: 8 }, () => 'gfmw'.repeat(18)));
    const paintedAgain = async (mostPixels: number) => {
      const createWorker = vi.fn(() => new WorkerHere() as unknown as Worker);
      vi.stubGlobal('navigator', { hardwareConcurrency: 2 });
      bench.open({ createWorker, mostPixels }, 24, wide);
      await bench.view.show(wide);
      bench.page.scrollTo(1400, 0);
      await eventually(() => bench.expectShown(wide));
      await bench.untilStill();
      const { sent } = createWorker.mock.results[0].value as WorkerHere;
      const from = sent.length;
      bench.page.scrollTo(0, 0);
      await eventually(() => bench.expectShown(wide));
      bench.view.dispose();
      return sent.slice(from).some(message => message.kind === 'paint' && message.spot.level === 0 && message.spot.x === 0);
    };
    expect([await paintedAgain(0), await paintedAgain(10_000_000)]).toEqual([true, false]);
  });

  it('refuses a map and filters that are wrong, and goes on with those there are', async () => {
    bench.open();
    await bench.view.show(MAP);
    await expect(bench.view.show({ ...MAP, cells: [1] })).rejects.toThrow('entries');
    await expect(bench.view.show({ ...MAP, looks: ['nothing' as 'grass'] })).rejects.toThrow();
    expect(() => bench.view.setFilters([{ color: 'red', opacity: 1 }])).toThrow('#rrggbb');
    bench.page.scrollTo(300, 0);
    await eventually(() => bench.expectShown(MAP));
  });

  it('rejects a map that cannot be painted, and paints all of the next one', async () => {
    bench.open();
    await bench.view.show(MAP);
    await expect(bench.view.show(BROKEN)).rejects.toThrow();
    expect(await bench.view.show(MAP)).toBe(true);
    bench.expectShown(MAP);
  });

  it.each([['on the page', { workers: 0 }], ['in workers', { createWorker: () => new WorkerHere() as unknown as Worker }]])('paints %s a map with a look that is not there, and one right after another that cannot be painted', async (_case, options) => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
    bench.open(options);
    const bare: HexMap = { ...MAP, looks: [undefined, ...MAP.looks.slice(1)] };
    expect(await Promise.all([bench.view.show(BROKEN), bench.view.show(bare)])).toEqual([false, true]);
    bench.expectShown(bare);
    bench.page.scrollTo(300, 200);
    await eventually(() => bench.expectShown(bare));
  });

  it('hears of what scrolls in a shadow tree, and of what does around that', async () => {
    const [outer, host] = [document.createElement('div'), document.createElement('div')];
    bench.open();
    outer.append(host);
    document.body.append(outer);
    host.attachShadow({ mode: 'open' }).append(bench.page.scroller);
    await bench.view.show(MAP);
    bench.page.scrollTo(530, 330);
    await eventually(() => bench.expectShown(MAP));
    outer.style.overflow = 'hidden';
    const asked = vi.spyOn(outer, 'getBoundingClientRect');
    outer.dispatchEvent(new Event('scroll'));
    await eventually(() => expect(asked).toHaveBeenCalled());
  });

  it('goes along to another window, whose own sizes it goes by', async () => {
    const next = changedAt(MAP, cellAt(2, 2));
    const observed: Element[] = [];
    const ResizesThere = class extends ResizeObserver {
      override observe = (element: Element) => void observed.push(element);
    };
    const there = document.implementation.createHTMLDocument('Another window');
    Object.defineProperty(there, 'defaultView', { value: Object.create(window, { ResizeObserver: { value: ResizesThere } }) });
    for (const side of ['clientWidth', 'clientHeight']) Object.defineProperty(there.documentElement, side, { get: () => 1000 });
    bench.open({ workers: 0 });
    await bench.view.show(MAP);
    const left = vi.spyOn(ResizeObserver.prototype, 'disconnect');
    there.body.append(there.adoptNode(bench.page.scroller));
    await bench.view.show(next);
    expect(left).toHaveBeenCalledOnce();
    expect(observed).toContain(bench.page.box);
    bench.page.scrollTo(530, 330);
    await eventually(() => bench.expectShown(next));
  });

  it('has the level for the size of the box, whatever transform it is under, as in a dialog that opens', async () => {
    bench.open();
    const [frame] = bench.page.box.children;
    const { width, height } = bench.page.box.getBoundingClientRect();
    Object.assign((frame as HTMLElement).style, { width: `${width}px`, height: `${height}px` });
    frame.getBoundingClientRect = () => ({ left: 0, top: 0, right: width * 0.8, bottom: height * 0.8, width: width * 0.8, height: height * 0.8 }) as DOMRect;
    await bench.view.show(MAP);
    bench.expectShown(MAP);
  });

  it('goes on in another window it is put into later, and back in its own', async () => {
    const there = document.implementation.createHTMLDocument('Another window');
    Object.defineProperty(there, 'defaultView', { value: window });
    for (const side of ['clientWidth', 'clientHeight']) Object.defineProperty(there.documentElement, side, { get: () => 1000 });
    bench.open({ workers: 0 });
    await bench.view.show(MAP);
    for (const [body, left, top] of [[there.body, 530, 330], [document.body, 0, 330]] as const) {
      body.append(bench.page.scroller);
      await new Promise(resolve => setTimeout(resolve));
      bench.page.scrollTo(left, top);
      await eventually(() => bench.expectShown(MAP));
    }
  });

  it('shows what comes into sight by itself, as in a panel that slides in, until that is there', async () => {
    const entered: (() => void)[] = [];
    vi.stubGlobal('IntersectionObserver', class {
      constructor(onEnter: () => void) {
        entered.push(onEnter);
      }
      readonly observe = () => undefined;
      readonly disconnect = () => undefined;
    });
    bench.open({ workers: 0 });
    let isLeft = 5000;
    const { scroller } = bench.page;
    const slide = (element: Element) => {
      const lie = element.getBoundingClientRect.bind(element);
      element.getBoundingClientRect = () => {
        const { left, top, right, bottom, width, height } = lie();
        return { left: left + isLeft, top, right: right + isLeft, bottom, width, height } as DOMRect;
      };
    };
    for (const element of [scroller, bench.page.box.children[0]]) slide(element);
    expect(await bench.view.show(MAP)).toBe(true);
    expect(bench.puts).toEqual([]);
    isLeft = 1000 - 10;
    entered[0]();
    isLeft = 0;
    await eventually(() => bench.expectShown(MAP));
  });

  it('takes everything off the page and does nothing more once it is disposed of', async () => {
    bench.open();
    await bench.view.show(MAP);
    const { canvases } = bench.page;
    const showing = bench.view.show(changedAt(MAP, cellAt(2, 2)));
    bench.view.dispose();
    expect(await showing).toBe(false);
    expect([bench.page.box.childElementCount, ...canvases.map(({ width }) => width)]).toEqual([0, ...canvases.map(() => 0)]);
    const count = bench.puts.length;
    bench.page.zoom(MAP, 12);
    bench.view.setFilters([FILTERS.night]);
    expect(await bench.view.show(MAP)).toBe(false);
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(bench.puts).toHaveLength(count);
  });

  it('lies under what the page has in the box, and gives that a position if it has none', async () => {
    bench.page.box.append(document.createElement('svg'));
    bench.page.box.style.position = 'static';
    bench.open();
    await bench.view.show(MAP);
    expect([...bench.page.box.children].map(({ tagName }) => tagName.toLowerCase())).toEqual(['div', 'svg']);
    expect(bench.page.box.style.position).toBe('relative');
    const { zIndex, pointerEvents } = (bench.page.box.firstElementChild as HTMLElement).style;
    expect([zIndex, pointerEvents, bench.page.box.style.isolation]).toEqual(['-1', 'none', 'isolate']);
  });
});
