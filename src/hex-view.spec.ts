// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HexMap } from './hex-map.js';
import { insideOf, litScene, scenesOf } from './hex-scene.js';
import { HexView, type HexViewOptions } from './hex-view.js';
import { FILTERS, areLitBy, type MapFilter } from './map-filter.js';
import { letterMap } from './testing/letter-map.js';
import { mockCanvases, type CanvasPut } from './testing/mock-canvases.js';
import { firstDifference } from './testing/picture-compare.js';
import { ScrolledPage, WorkerHere } from './testing/scrolled-page.js';
import { applyFilters, regionPainter } from './tile-filter.js';
import { Land } from './tile-land.js';
import { mapPainter } from './tile-paint.js';
import type { Pixels } from './tile-pixels.js';

const COLS = 30;
const ROWS = 20;
const LOOKS = { g: 'grass', f: 'forest', m: 'mountain', w: 'lake', t: 'town', r: 'road', c: { kind: 'city', style: 'cyberpunk' }, s: { kind: 'sea', style: 'cyberpunk' } } as const;
/** Pieces of four cells of one terrain after the other, with a road through them and a dark corner. */
const ROWS_OF_LAND = Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => (r > 16 && c > 24 ? '?' : r === 5 ? 'r' : 'gfmwtcsg'[(Math.floor(c / 4) + 3 * Math.floor(r / 4)) % 8])).join(''));
const MAP = letterMap(ROWS_OF_LAND, LOOKS);
/** A map that takes far less time to lay filters over, with all looks. */
const SMALL = letterMap(ROWS_OF_LAND.slice(1, 11).map(row => row.slice(8, 22)), LOOKS);
const cellAt = (col: number, row: number) => row * COLS + col;
const changedAt = (map: HexMap, ...cells: readonly number[]): HexMap => ({ ...map, cells: Array.from(map.cells, (look, at) => (cells.includes(at) ? (look + 1) % 8 : look)) });
/** A filter over some columns of a map. */
const veil = (from: number, to: number, { cols, rows } = SMALL): MapFilter => ({ ...FILTERS.remembered, cells: Array.from({ length: cols * rows }, (_, cell) => cell).filter(cell => cell % cols >= from && cell % cols < to) });

const NONE: readonly MapFilter[] = [];

describe('HexView', () => {
  let puts: CanvasPut[];
  let page: ScrolledPage;
  let view: HexView;

  beforeEach(() => {
    puts = mockCanvases();
    page = new ScrolledPage(puts);
  });

  afterEach(() => {
    view.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  function open(options: HexViewOptions = { workers: 0 }, side = 24, map = MAP): void {
    view = new HexView(page.box, options);
    page.zoom(map, side);
  }

  /** What is in sight of `map` with cells `side` pixels wide, painted at once: the map, and what it is under `filters`. */
  function expected(map: HexMap, side: number, filters: readonly MapFilter[] = []): { readonly map: Pixels; readonly filtered: Pixels } {
    const scene = scenesOf(map)(side);
    const land = new Land(areLitBy(filters) ? litScene(scene) : scene);
    const box = insideOf(page.sight, scene);
    const { picture, ...guides } = mapPainter(land)(box);
    const filtered = { ...picture, data: picture.data.slice() };
    applyFilters(filtered, guides, filters, filter => regionPainter(land, filter)(box));
    return { map: picture, filtered };
  }

  /** {@link expected} of what was asked last: painting it over and over would leave the page no time for the view. */
  let last: { readonly key: readonly unknown[]; readonly goal: ReturnType<typeof expected> } | null = null;
  function goalOf(map: HexMap, side: number, filters: readonly MapFilter[]): ReturnType<typeof expected> {
    const key = [map, side, filters, page, page.sight.left, page.sight.top];
    if (last?.key.some((part, i) => part !== key[i]) ?? true) last = { key, goal: expected(map, side, filters) };
    return last!.goal;
  }

  /** Expects the topmost picture and its filters to show `map` as if both were painted at once. */
  function expectShown(map: HexMap, side = 24, filters: readonly MapFilter[] = NONE): void {
    const [picture, over] = page.canvases.slice(-2);
    const goal = goalOf(map, side, filters);
    const shown = page.shownOn(picture);
    expect(firstDifference(shown, goal.map)).toBeNull();
    if (filters.length === 0) return expect(over.width).toBe(0);
    const layer = page.shownOn(over);
    const apart = shown.data.map((value, i) => {
      const share = layer.data[i - i % 4 + 3] / 255;
      return i % 4 === 3 ? 0 : Math.abs(value * (1 - share) + layer.data[i] * share - goal.filtered.data[i]);
    });
    expect(apart.reduce((most, by) => Math.max(most, by))).toBeLessThan(3);
  }
  /** Waits until nothing more was painted for a while. */
  async function untilStill(): Promise<void> {
    for (let before = -1; before < puts.length;) {
      before = puts.length;
      await new Promise(resolve => setTimeout(resolve, 600));
    }
  }
  const eventually = (check: () => void) => vi.waitFor(check, { timeout: 20_000, interval: 20 });

  it('shows what is in sight as if it were painted at once, wherever that is scrolled to', async () => {
    open();
    expect(await view.show(MAP)).toBe(true);
    expectShown(MAP);
    for (const [left, top] of [[90, 40], [300, 200], [530, 330], [0, 330], [30, 0]]) {
      page.scrollTo(left, top);
      await eventually(() => expectShown(MAP));
    }
  });

  it('paints nothing while it is scrolled a little, and moves the picture on only near its edge', async () => {
    open();
    await view.show(MAP);
    await untilStill();
    const count = puts.length;
    for (let left = 0; left < 60; left += 10) page.scrollTo(left, 0);
    expect(puts).toHaveLength(count);
    expectShown(MAP);
  });

  it('has the coarsest level under all of it, where nothing of the others is there yet', async () => {
    open();
    await view.show(MAP);
    await eventually(() => {
      const [coarse] = page.canvases;
      expect([coarse.width, coarse.height]).toEqual([(COLS + 0.5) * 2, (ROWS + 0.5) * 2]);
      const copy = document.createElement('canvas');
      [copy.width, copy.height] = [coarse.width, coarse.height];
      copy.getContext('2d')!.drawImage(coarse, 0, 0);
      const { data } = puts[puts.length - 1];
      expect(data.every((value, i) => i % 4 !== 3 || value === 255)).toBe(true);
    });
  });

  it.each([[12, 12], [6, 6], [4, 4], [2, 2]])('shows cells %i pixels wide in a level of its own, with the one before under it until all of that is there', async (side, level) => {
    open();
    await view.show(MAP);
    const [picture] = page.canvases.slice(-2);
    page.zoom(MAP, side);
    expect(page.canvases).toContain(picture);
    await eventually(() => {
      expectShown(MAP, level);
      expect(page.canvases).not.toContain(picture);
    });
    expect(page.canvases).toHaveLength(level === 2 ? 2 : 4);
  });

  it('shows the same after it was zoomed out and in again and again', async () => {
    open();
    const showing = view.show(MAP);
    for (const side of [12, 6, 24, 4, 2, 12, 24]) {
      page.zoom(MAP, side);
      await new Promise(resolve => setTimeout(resolve, 15));
    }
    expect(await showing).toBe(true);
    await eventually(() => {
      expectShown(MAP);
      expect(page.canvases).toHaveLength(4);
    });
  });

  it('paints only what differs of the next map, in two places far apart too', async () => {
    open({ workers: 0, mostPixels: 0 });
    page.scrollTo(400, 60);
    await view.show(MAP);
    const map = changedAt(MAP, cellAt(20, 6), cellAt(2, 18), cellAt(29, 1));
    const from = puts.length;
    expect(await view.show(map)).toBe(true);
    expectShown(map);
    expect(puts.slice(from).length).toBeGreaterThan(0);
    const picture = page.canvases[page.canvases.length - 2];
    const again = puts.length;
    expect(await view.show({ ...map, cells: [...map.cells as number[]] })).toBe(true);
    expect(puts.slice(again).filter(({ canvas }) => canvas === picture)).toEqual([]);
  });

  it('ends with the last of many maps that come fast, and tells of those before that they are not all there', async () => {
    open();
    await view.show(MAP);
    let map = MAP;
    const shown: Promise<boolean>[] = [];
    for (let col = 1; col < 7; col++) {
      map = changedAt(map, cellAt(col, 2));
      shown.push(view.show(map));
      await new Promise(resolve => setTimeout(resolve, 5));
    }
    const last = await Promise.all(shown);
    expect(last.at(-1)).toBe(true);
    expect(last.slice(0, 3)).toEqual([false, false, false]);
    expectShown(map);
  });

  it('goes over to a map of another size, before the first is there too', async () => {
    const small = letterMap(ROWS_OF_LAND.slice(0, 12).map(row => row.slice(10, 24)), LOOKS);
    open();
    const first = view.show(MAP);
    page.zoom(small, 24);
    expect(await Promise.all([first, view.show(small)])).toEqual([false, true]);
    expectShown(small);
    page.zoom(MAP, 24);
    expect(await view.show(MAP)).toBe(true);
    expectShown(MAP);
  });

  it('shows all of a map that is smaller than what it scrolls in', async () => {
    const tiny = letterMap(['gf', 'wm'], LOOKS);
    open({ workers: 0 }, 24, tiny);
    expect(await view.show(tiny)).toBe(true);
    expect(page.sight).toEqual({ left: 0, top: 0, right: 60, bottom: 60 });
    expectShown(tiny);
  });

  it('paints nothing in a box without a size, and what is in sight once it has one', async () => {
    view = new HexView(page.box, { workers: 0 });
    expect(await view.show(MAP)).toBe(true);
    expect(puts).toEqual([]);
    page.zoom(MAP, 24);
    await eventually(() => expectShown(MAP));
  });

  it.each<[string, readonly MapFilter[]]>([
    ['the night, in which the sea has other colours', [FILTERS.night]],
    ['a region', [veil(2, 7)]],
    ['dusk with two regions, one over the other', [FILTERS.dusk, veil(0, 5), veil(3, 6)]],
  ])('lays filters over the map as if both were painted at once: %s', async (_case, filters) => {
    open({ workers: 0 }, 24, SMALL);
    view.setFilters(filters);
    await view.show(SMALL);
    expectShown(SMALL, 24, filters);
    view.setFilters([]);
    await eventually(() => expectShown(SMALL));
    view.setFilters([null, ...filters]);
    await eventually(() => expectShown(SMALL, 24, filters));
    page.scrollTo(130, 80);
    await eventually(() => expectShown(SMALL, 24, filters));
    page.zoom(SMALL, 12);
    await eventually(() => expectShown(SMALL, 12, filters));
  });

  it('changes a filter over the whole map at once, and paints nothing for it', async () => {
    open({ workers: 0 }, 24, SMALL);
    view.setFilters([FILTERS.dawn, veil(0, 5)]);
    await view.show(SMALL);
    await untilStill();
    const picture = page.canvases[page.canvases.length - 2];
    const count = puts.length;
    const filters = [{ ...FILTERS.dawn, opacity: 0.4 }, veil(0, 5)];
    view.setFilters([filters[0], filters[1]]);
    expect(puts.slice(count).some(({ canvas }) => canvas === picture)).toBe(false);
    await eventually(() => expectShown(SMALL, 24, filters));
  });

  it('turns to the colours of the night all at once', async () => {
    const sea = letterMap(Array.from({ length: 14 }, () => 's'.repeat(24)), LOOKS);
    page = new ScrolledPage(puts, { width: 500, height: 300 });
    open({ workers: 0, mostPixels: 0 }, 24, sea);
    await view.show(sea);
    const [day, night] = [[], [FILTERS.night]].map(filters => expected(sea, 24, filters).map);
    const seen = new Set<string>();
    view.setFilters([FILTERS.night]);
    await eventually(() => {
      const shown = page.shownOn(page.canvases[page.canvases.length - 2]);
      seen.add(firstDifference(shown, day) === null ? 'day' : firstDifference(shown, night) === null ? 'night' : 'both');
      expect(seen).toContain('night');
    });
    expect(seen).not.toContain('both');
    page.scrollTo(70, 30);
    expect(firstDifference(page.shownOn(page.canvases[page.canvases.length - 2]), expected(sea, 24, [FILTERS.night]).map)).toBeNull();
  });

  it('shows the colours of the night chunk by chunk where it opens at night', async () => {
    const sea = letterMap(Array.from({ length: 14 }, () => 's'.repeat(24)), LOOKS);
    page = new ScrolledPage(puts, { width: 500, height: 300 });
    open({ workers: 0 }, 24, sea);
    view.setFilters([FILTERS.night]);
    const goal = expected(sea, 24, [FILTERS.night]).map;
    const showing = view.show(sea);
    const picture = page.canvases[page.canvases.length - 2];
    await vi.waitFor(() => expect(puts.some(({ canvas }) => canvas === picture)).toBe(true), { timeout: 5000, interval: 1 });
    expect(firstDifference(page.shownOn(picture), goal)).not.toBeNull();
    await showing;
    expectShown(sea, 24, [FILTERS.night]);
  });

  it('goes on to another style while the sea takes on its colours of the night, and can go then', async () => {
    const sea = letterMap(Array.from({ length: 14 }, () => 's'.repeat(24)), LOOKS);
    const gothic: HexMap = { ...sea, looks: sea.looks.map(() => 'sea'), style: 'gothic' };
    open({ workers: 0 }, 24, sea);
    await view.show(sea);
    const filters = [FILTERS.night];
    view.setFilters(filters);
    expect(await view.show(gothic)).toBe(true);
    await eventually(() => expectShown(gothic, 24, filters));
    view.setFilters([]);
    await view.show(sea);
    view.setFilters(filters);
    const showing = view.show(gothic);
    view.dispose();
    expect(await showing).toBe(false);
  });

  it('has the coarsest level however few pixels it may keep', async () => {
    open({ workers: 0, mostPixels: 0 });
    await view.show(MAP);
    await untilStill();
    expect(puts.some(({ canvas }) => canvas === page.canvases[0])).toBe(true);
  });

  it.each([['the window', '', false], ['the body', 'hidden', true]])('goes by %s where the body has an overflow and the page has "%s"', async (_case, overflow, isCut) => {
    const { body, documentElement } = document;
    open();
    body.style.overflow = 'hidden';
    documentElement.style.overflow = overflow;
    // The body is as high as the window, and scrolled out of it.
    vi.spyOn(body, 'getBoundingClientRect').mockReturnValue({ left: 0, top: -1000, right: 1000, bottom: 0, width: 1000, height: 1000 } as DOMRect);
    vi.spyOn(body, 'clientWidth', 'get').mockReturnValue(1000);
    vi.spyOn(body, 'clientHeight', 'get').mockReturnValue(1000);
    try {
      expect(await view.show(MAP)).toBe(true);
      expect(page.canvases).toHaveLength(isCut ? 0 : 4);
    } finally {
      body.style.overflow = documentElement.style.overflow = '';
    }
  });

  it('goes on with filters over cells that change faster than they are painted', async () => {
    open({ workers: 0 }, 24, SMALL);
    await view.show(SMALL);
    const over = () => page.canvases[page.canvases.length - 1];
    let seen = 0;
    let filters: readonly MapFilter[] = [];
    for (let i = 0; i < 40; i++) {
      filters = [veil(i % 5, 8)];
      view.setFilters(filters);
      await new Promise(resolve => setTimeout(resolve, 5));
      if (over().width > 0 && page.shownOn(over()).data.some(value => value > 0)) seen++;
    }
    expect(seen).toBeGreaterThan(10);
    await eventually(() => expectShown(SMALL, 24, filters));
  });

  it('keeps what is not near any more only as far as there is room for it', async () => {
    const wide = letterMap(Array.from({ length: 8 }, () => 'gfmw'.repeat(18)), LOOKS);
    const paintedAgain = async (mostPixels: number) => {
      const createWorker = vi.fn(() => new WorkerHere() as unknown as Worker);
      vi.stubGlobal('navigator', { hardwareConcurrency: 2 });
      open({ createWorker, mostPixels }, 24, wide);
      await view.show(wide);
      page.scrollTo(1400, 0);
      await eventually(() => expectShown(wide));
      await untilStill();
      const { sent } = createWorker.mock.results[0].value as WorkerHere;
      const from = sent.length;
      page.scrollTo(0, 0);
      await eventually(() => expectShown(wide));
      view.dispose();
      return sent.slice(from).some(message => message.kind === 'paint' && message.spot.level === 0 && message.spot.x === 0);
    };
    expect([await paintedAgain(0), await paintedAgain(10_000_000)]).toEqual([true, false]);
  });

  describe('in workers', () => {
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
      open({ createWorker });
      expect(workers).toHaveLength(3);
      const filters = [FILTERS.night, veil(3, 6, MAP)];
      view.setFilters(filters);
      expect(await view.show(MAP)).toBe(true);
      expectShown(MAP, 24, filters);
      const map = changedAt(MAP, cellAt(4, 3));
      expect(await view.show(map)).toBe(true);
      expectShown(map, 24, filters);
      expect(workers.every(({ sent }) => sent.some(({ kind }) => kind === 'paint'))).toBe(true);
    });

    it.each([[8, 5, 5], [3, undefined, 2], [1, undefined, 0]])('has on %i cores, asked for %s, %i of them', (hardwareConcurrency, asked, count) => {
      vi.stubGlobal('navigator', { hardwareConcurrency });
      open({ workers: asked, createWorker });
      expect(workers).toHaveLength(count);
    });

    it('paints on the page where none can be made', async () => {
      open({ createWorker: () => { throw new Error('Not here.'); } });
      expect(await view.show(MAP)).toBe(true);
      expectShown(MAP);
    });

    it.each([['at once', 0], ['while they paint', 60]])('paints on the page what those that fail %s did not', async (_case, ms) => {
      open({ createWorker });
      const filters = [veil(0, 6, MAP)];
      view.setFilters(filters);
      const showing = view.show(MAP);
      await new Promise(resolve => setTimeout(resolve, ms));
      for (const worker of workers) worker.break();
      expect(await showing).toBe(true);
      expect(workers.every(({ isEnded }) => isEnded)).toBe(true);
      expectShown(MAP, 24, filters);
      const map = changedAt(MAP, cellAt(4, 3));
      expect(await view.show(map)).toBe(true);
      expectShown(map, 24, filters);
    });

    it('goes on with those that are left when the one that compares two maps fails', async () => {
      open({ createWorker });
      await view.show(MAP);
      const map = changedAt(MAP, cellAt(4, 3));
      const showing = view.show(map);
      workers[0].break();
      expect(await showing).toBe(true);
      expect(workers.map(({ isEnded }) => isEnded)).toEqual([true, false, false]);
      expectShown(map);
    });

    it('paints the next map after one that all of them fail at, whenever they say so', async () => {
      vi.stubGlobal('reportError', vi.fn());
      open({ createWorker });
      const broken = { height: 3, liquid: false, ground: { base: '#808080', layers: [{ pattern: 'nothing' }] }, props: [] } as unknown as HexMap['looks'][number];
      await expect(view.show({ ...MAP, looks: [broken, ...MAP.looks.slice(1)] })).rejects.toThrow();
      expect(await view.show(MAP)).toBe(true);
      await untilStill();
      expect(reportError).not.toHaveBeenCalled();
      page.scrollTo(300, 200);
      await eventually(() => expectShown(MAP));
    });

    it('stops them when it is disposed of', async () => {
      open({ createWorker });
      const showing = view.show(MAP);
      view.dispose();
      expect(await showing).toBe(false);
      expect(workers.every(({ isEnded }) => isEnded)).toBe(true);
    });
  });

  it('refuses a map and filters that are wrong, and goes on with those there are', async () => {
    open();
    await view.show(MAP);
    await expect(view.show({ ...MAP, cells: [1] })).rejects.toThrow('entries');
    await expect(view.show({ ...MAP, looks: ['nothing' as 'grass'] })).rejects.toThrow();
    expect(() => view.setFilters([{ color: 'red', opacity: 1 }])).toThrow('#rrggbb');
    page.scrollTo(300, 0);
    await eventually(() => expectShown(MAP));
  });

  it('rejects a map that cannot be painted, and paints all of the next one', async () => {
    open();
    await view.show(MAP);
    const broken = { height: 3, liquid: false, ground: { base: '#808080', layers: [{ pattern: 'nothing' }] }, props: [] } as unknown as HexMap['looks'][number];
    await expect(view.show({ ...MAP, looks: [broken, ...MAP.looks.slice(1)] })).rejects.toThrow();
    expect(await view.show(MAP)).toBe(true);
    expectShown(MAP);
  });

  it.each([['on the page', { workers: 0 }], ['in workers', { createWorker: () => new WorkerHere() as unknown as Worker }]])('paints %s a map with a look that is not there, and one right after another that cannot be painted', async (_case, options) => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
    open(options);
    const bare: HexMap = { ...MAP, looks: [undefined, ...MAP.looks.slice(1)] };
    const broken = { height: 3, liquid: false, ground: { base: '#808080', layers: [{ pattern: 'nothing' }] }, props: [] } as unknown as HexMap['looks'][number];
    expect(await Promise.all([view.show({ ...MAP, looks: [broken, ...MAP.looks.slice(1)] }), view.show(bare)])).toEqual([false, true]);
    expectShown(bare);
    page.scrollTo(300, 200);
    await eventually(() => expectShown(bare));
  });

  it('takes everything off the page and does nothing more once it is disposed of', async () => {
    open();
    await view.show(MAP);
    const { canvases } = page;
    const showing = view.show(changedAt(MAP, cellAt(2, 2)));
    view.dispose();
    expect(await showing).toBe(false);
    expect([page.box.childElementCount, ...canvases.map(({ width }) => width)]).toEqual([0, ...canvases.map(() => 0)]);
    const count = puts.length;
    page.zoom(MAP, 12);
    view.setFilters([FILTERS.night]);
    expect(await view.show(MAP)).toBe(false);
    await new Promise(resolve => setTimeout(resolve, 100));
    expect(puts).toHaveLength(count);
  });

  it('lies under what the page has in the box, and gives that a position if it has none', async () => {
    page.box.append(document.createElement('svg'));
    page.box.style.position = 'static';
    open();
    await view.show(MAP);
    expect([...page.box.children].map(({ tagName }) => tagName.toLowerCase())).toEqual(['div', 'svg']);
    expect(page.box.style.position).toBe('relative');
  });
});
