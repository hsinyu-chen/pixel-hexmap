// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HexMap } from './hex-map.js';
import { scenesOf, wholeBox } from './hex-scene.js';
import { HexView } from './hex-view.js';
import { FILTERS } from './map-filter.js';
import { firstDifference } from './testing/picture-compare.js';
import { WorkerHere } from './testing/scrolled-page.js';
import { BROKEN, MAP, SMALL, ViewBench, cellAt, changedAt, eventually, mapOf, seenAt } from './testing/view-bench.js';
import { Land } from './tile-land.js';
import { landPainter } from './tile-paint.js';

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

  it('has the coarsest level under all of it, without the pictures over towns, where nothing of the others is there yet', async () => {
    bench.open();
    await bench.view.show(MAP);
    const scene = scenesOf(MAP)(2, { ...seenAt(MAP, 2).view, marks: false });
    const goal = landPainter(new Land(scene))(wholeBox(scene));
    expect(seenAt(MAP, 2).view.marks).toBe(true);
    await eventually(() => {
      const [coarse] = bench.page.canvases;
      expect([coarse.width, coarse.height]).toEqual([(MAP.cols + 0.5) * 2, (MAP.rows + 0.5) * 2]);
      const copy = document.createElement('canvas');
      [copy.width, copy.height] = [coarse.width, coarse.height];
      copy.getContext('2d')!.drawImage(coarse, 0, 0);
      expect(firstDifference(bench.puts[bench.puts.length - 1], goal)).toBeNull();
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
    expect(new Land(seenAt(town, 4)).marks).toHaveLength(1);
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
      await new Promise(resolve => setTimeout(resolve, 5));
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
