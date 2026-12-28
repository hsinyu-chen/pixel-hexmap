// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NOTHING, isMap, isWater, type ChunkPart } from './chunk-painter.js';
import { ChunkSheet, type ShownChunk } from './chunk-sheet.js';
import type { HexMap } from './hex-map.js';
import { FILTERS, type MapFilter, type PartFilter } from './map-filter.js';
import type { Errand } from './paint-shop.js';
import { LATE_MS } from './parted-map.js';
import { OwnClock } from './testing/own-clock.js';
import { ToldSource } from './testing/told-source.js';
import { ViewBench } from './testing/view-bench.js';
import { hash } from './tile-noise.js';
import { ViewLevels, keyOf, type ChunkSpot } from './view-levels.js';

const [COLS, ROWS, SIDE] = [300, 12, 24];
/** How many pixels a chunk is across. */
const ACROSS = 256;
/** The land before somebody sees what is there, which is dark, and what is there. */
const LANDS = [0, 1].map((look): HexMap => ({ cols: COLS, rows: ROWS, scale: 'village', looks: ['mountain', { kind: 'city', style: 'cyberpunk' }], cells: Array<number>(COLS * ROWS).fill(look) }));

/** What somebody has a view show: a land, which of the fogs lie over all of it, and those of them that are laid. */
interface Goal {
  readonly land: number;
  readonly over: readonly boolean[];
  readonly laid: readonly number[];
}

const LEVELS = ViewLevels.ofSources([LANDS[0]]);
const isBright = ({ land, over, laid }: Goal) => land === 1 && !laid.some(fog => over[fog]);

/** What is painted, by the picture of it: whether that is of the bright land, or of a filter that lies there. */
const painted = new WeakMap<ChunkPart, boolean>();
/** What the sheets on the page show: of a chunk whether the land there is the bright one, and which of its filters lie over it. */
const shown = new Map<ChunkSheet, { laid: number; readonly chunks: Map<string, readonly boolean[]> }>();

/** When a worker was told to paint something, of which level, and what. */
const errands: { readonly at: number; readonly level: number; readonly parts: readonly string[] }[] = [];
/** Chunks that were put on the page with other than one picture for each filter over some cells, which hides a filter or its neighbours. */
const uneven: string[] = [];

/** Paints in no time what it says it does, some ms after it is asked and in that order. */
class QuickWorker {
  onmessage: ((event: { readonly data: unknown }) => void) | null = null;
  private readyAt = 0;
  private version = 0;

  constructor(private readonly delay: () => number) {}

  postMessage(errand: Errand): void {
    if (errand.kind === 'sources') this.version = errand.version;
    if (errand.kind !== 'room' && errand.kind !== 'paint') return;
    if (errand.kind === 'paint') errands.push({ at: performance.now(), level: errand.spot.level, parts: errand.parts });
    this.readyAt = Math.max(this.readyAt, performance.now() + this.delay());
    setTimeout(() => this.onmessage?.({ data: errand.kind === 'room' ? { kind: 'room', version: this.version, level: errand.level, room: 2 } : this.chunkOf(errand) }), this.readyAt - performance.now());
  }

  terminate(): void {
    this.onmessage = null;
  }

  private chunkOf({ spot, parts, land }: Extract<Errand, { readonly kind: 'paint' }>): unknown {
    const { cells, under, part, version } = land!;
    const middle = Math.min(Math.max(Math.round((spot.x + 0.5) * ACROSS / LEVELS.all[spot.level].side), part.west), part.west + part.cols - 1) - part.west;
    const made = parts.map((name): [string, ChunkPart] => {
      const one = { ...NOTHING };
      painted.set(one, (isMap(name) || isWater(name) ? cells : under.get(name)!)[middle] === 1);
      return [name, one];
    });
    return { kind: 'chunk', version, spot, parts: new Map(made), blocks: [] };
  }
}

describe('HexView with fogs over a map of levels, whatever comes when', () => {
  let bench: ViewBench;
  let clock: OwnClock;

  beforeEach(() => {
    bench = new ViewBench();
    clock = new OwnClock();
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
    const { take, place, dispose } = ChunkSheet.prototype;
    const of = (sheet: ChunkSheet) => shown.get(sheet) ?? shown.set(sheet, { laid: 0, chunks: new Map() }).get(sheet)!;
    vi.spyOn(ChunkSheet.prototype, 'lay').mockReturnValue();
    vi.spyOn(ChunkSheet.prototype, 'put').mockImplementation(function (this: ChunkSheet, spot: ChunkSpot, { parts: [map, ...regions] }: ShownChunk) {
      const { laid, chunks } = of(this);
      if (laid !== regions.length) uneven.push(`${keyOf(spot)} at ${performance.now()}: ${laid} filters, ${regions.length} pictures`);
      chunks.set(keyOf(spot), [map, ...laid > 0 ? regions : []].map(part => painted.get(part) ?? false));
    });
    vi.spyOn(ChunkSheet.prototype, 'take').mockImplementation(function (this: ChunkSheet, filters: readonly (MapFilter | PartFilter)[]) {
      const sheet = of(this);
      sheet.laid = filters.filter(({ cells }) => cells).length;
      if (filters.length === 0) for (const [spot, [land]] of sheet.chunks) sheet.chunks.set(spot, [land]);
      take.call(this, filters);
    });
    vi.spyOn(ChunkSheet.prototype, 'place').mockImplementation(function (this: ChunkSheet, box) {
      of(this).chunks.clear();
      place.call(this, box);
    });
    vi.spyOn(ChunkSheet.prototype, 'dispose').mockImplementation(function (this: ChunkSheet) {
      dispose.call(this);
      shown.delete(this);
    });
  });

  afterEach(() => {
    bench.dispose();
    shown.clear();
    errands.length = uneven.length = 0;
  });

  /** What somebody sees every quarter of a chunk along what is in sight: whether the land there is the bright one, and which of the filters lie over it; null where nothing shows. */
  const seen = (): readonly (readonly boolean[] | null)[] => {
    const { left, right } = bench.page.sight;
    const { width } = bench.page.box.getBoundingClientRect();
    const sheets = [...shown].filter(([{ root: { style } }]) => style.opacity !== '0').sort(([a], [b]) => (a.root.compareDocumentPosition(b.root) & Node.DOCUMENT_POSITION_FOLLOWING ? 1 : -1));
    return Array.from({ length: Math.ceil((right - left) / 64) }, (_, i) => {
      const at = (left + i * 64 + 32) / width;
      for (const [{ level }, { chunks }] of sheets) {
        const chunk = chunks.get(keyOf({ level, x: Math.floor((LEVELS.startOf(level) + at * LEVELS.spanOf(level).width) / ACROSS), y: 0 }));
        if (chunk) return chunk;
      }
      return null;
    });
  };

  /**
   * One view that somebody has show other things at times that `seed` tells: what showed too bright after one change of a map at rest, what in the end was wrong, and how often something could have been too bright.
   * While several changes overlap, and of what is scrolled back into sight, land can show for a moment as it was under a fog that is gone.
   */
  const tried = async (seed: number) => {
    let count = 0;
    const random = () => hash(++count, seed, 1);
    const oneOf = <T>(...all: readonly T[]): T => all[Math.floor(random() * all.length)];
    const later = <T>(value: T): Promise<T> | T => {
      const ms = oneOf(0, 10, 60, 150, 1300);
      return ms === 0 ? value : new Promise(resolve => { setTimeout(() => resolve(value), ms); });
    };
    let goal: Goal = { land: 0, over: [true, true, true], laid: [0] };
    const fogs = [0, 1, 2].map((fog): PartFilter => ({ ...FILTERS.remembered, cells: ({ cols, rows }) => later(new Uint8Array(cols * rows).fill(goal.over[fog] ? 1 : 0)) }));
    let source: ToldSource;
    const show = () => {
      source = new ToldSource(LANDS[goal.land]);
      source.answer = (_, cells) => later(cells);
      void bench.view.show({ scale: 'village', levels: [source] });
    };
    let isNight = false;
    const lay = () => bench.view.setFilters([isNight ? FILTERS.night : null, ...goal.laid.map(fog => fogs[fog])]);
    const places = [0, 20 * ACROSS, 23 * ACROSS];
    const change = async (look: () => void) => {
      const kind = oneOf('fogs', 'fogs', 'renewed', 'renewed', 'shown', 'both', 'both', 'night', 'scrolled', 'zoomed');
      const land = oneOf(0, 1);
      const over = goal.over.map(is => (random() < 0.6 ? !is : is));
      const laid = oneOf([0], [1], [2], [0, 1], [1, 0], [2, 0], []);
      if (kind === 'fogs') goal = { ...goal, laid };
      if (kind === 'renewed') goal = { ...goal, land, over };
      if (kind === 'shown') goal = { ...goal, land };
      if (kind === 'both') goal = { land, over, laid };
      if (kind === 'night') isNight = !isNight;
      if (kind === 'shown') show();
      if (kind === 'renewed' || kind === 'both') {
        source.map = LANDS[goal.land];
        bench.view.renew({ west: 0, north: 0, cols: COLS, rows: ROWS });
      }
      if (kind === 'fogs' || kind === 'night' || kind === 'both') lay();
      if (kind === 'scrolled') bench.page.scrollTo(oneOf(...places), 0);
      if (kind === 'zoomed') {
        bench.page.zoom(LANDS[0], SIDE / 2);
        await clock.go(oneOf(20, 100), look);
        bench.page.zoom(LANDS[0], SIDE);
      }
      return kind;
    };

    bench.setWindow(700, 160);
    bench.open({ createWorker: () => new QuickWorker(() => oneOf(3, 20, 40)) as unknown as Worker }, SIDE, LANDS[0]);
    lay();
    show();
    await clock.go(3000);
    const [bright, wrong] = [[] as string[], [] as string[]];
    let chances = 0;
    for (let turn = 0; turn < 4; turn++) {
      const before = goal;
      const done: string[] = [];
      const start = performance.now();
      let isTooBright = false;
      const look = () => {
        // What is late is shown with what there is.
        if (performance.now() - start < LATE_MS && seen().some(one => one?.[0] && !one.includes(true, 1))) isTooBright = true;
      };
      const changes = oneOf(1, 1, 2, 3, 5);
      for (let i = 0; i < changes; i++) {
        done.push(await change(look));
        look();
        await clock.go(oneOf(0, 10, 50, 120), look);
      }
      await clock.go(4000, look);
      const name = `${seed}.${turn}: ${done.join()}`;
      if (changes === 1 && done[0] !== 'scrolled' && done[0] !== 'zoomed' && !isBright(before) && !isBright(goal) && (before.land === 1 || goal.land === 1)) {
        chances++;
        if (isTooBright) bright.push(name);
      }
      const right = JSON.stringify([goal.land === 1, ...goal.laid.map(fog => goal.over[fog])]);
      if (seen().some(one => JSON.stringify(one) !== right)) wrong.push(name);
    }
    return { bright, wrong, chances };
  };

  it('shows no land brighter than it was and will be, and in the end what it was told last', async () => {
    const all = { bright: [] as string[], wrong: [] as string[], chances: 0 };
    for (let seed = 0; seed < 200; seed++) {
      const { bright, wrong, chances } = await tried(seed);
      all.bright.push(...bright);
      all.wrong.push(...wrong);
      all.chances += chances;
      bench.view.dispose();
    }
    expect(all.chances).toBeGreaterThan(50);
    expect([all.bright, all.wrong, uneven]).toEqual([[], [], []]);
  });

  /** A fog over all of the land that answers after `ms`. */
  const fogAfter = (ms: number): PartFilter => ({ ...FILTERS.remembered, cells: ({ cols, rows }) => new Promise(resolve => { if (ms < Infinity) setTimeout(() => resolve(new Uint8Array(cols * rows).fill(1)), ms); }) });
  const begin = async (filters: readonly PartFilter[]): Promise<ToldSource> => {
    bench.setWindow(700, 160);
    bench.open({ createWorker: () => new QuickWorker(() => 0) as unknown as Worker }, SIDE, LANDS[0]);
    const source = new ToldSource(LANDS[1]);
    bench.view.setFilters(filters);
    void bench.view.show({ scale: 'village', levels: [source] });
    await clock.go(5000);
    return source;
  };

  it.each([false, true])('shows one of two new fogs after a second where the other never answers, also where the water moves: %s', async isMoving => {
    await begin([]);
    bench.view.moveWater(isMoving);
    await clock.go(2000);
    expect(errands.some(({ parts }) => parts.some(isWater))).toBe(isMoving);
    bench.view.setFilters([fogAfter(0), fogAfter(Infinity)]);
    await clock.go(LATE_MS + 100);
    expect(seen().every(one => one?.[1])).toBe(true);
  });

  it('has a fog that is laid twice lie there twice, however often it is laid', async () => {
    const fog = fogAfter(0);
    await begin([fog, fog]);
    for (const filters of [[fog, fog], [fogAfter(500), fog, fog], [fog, fog]]) {
      bench.view.setFilters(filters);
      await clock.go(100);
      expect(seen().every(one => one!.filter((is, i) => i > 0 && is).length >= 2)).toBe(true);
      await clock.go(4000);
      expect(seen().map(one => one!.slice(1))).toEqual(seen().map(() => filters.map(() => true)));
    }
    expect(uneven).toEqual([]);
  });

  it('has land wait anew for the fog that is laid after one was painted without it', async () => {
    const source = await begin([fogAfter(0)]);
    source.answer = (_, cells) => new Promise(resolve => { setTimeout(() => resolve(cells), 5000); });
    source.map = LANDS[0];
    bench.view.renew({ west: 0, north: 0, cols: COLS, rows: ROWS });
    bench.view.setFilters([fogAfter(0)]);
    await clock.go(4900);
    const [start, count] = [performance.now(), errands.length];
    bench.view.setFilters([fogAfter(500)]);
    await clock.go(3000);
    const [first] = errands.slice(count);
    expect(first.at - start).toBeGreaterThanOrEqual(500);
    expect([first.parts.some(isMap), first.parts.some(name => !isMap(name))]).toEqual([true, true]);
  });

  it('has land wait for its fog also where the water was painted anew before', async () => {
    let ms = 0;
    const source = await begin([{ ...FILTERS.remembered, cells: ({ cols, rows }) => new Promise(resolve => { setTimeout(() => resolve(new Uint8Array(cols * rows).fill(1)), ms === 0 ? 0 : ms + 400); }) }]);
    source.answer = (_, cells) => new Promise(resolve => { setTimeout(() => resolve(cells), ms); });
    bench.view.moveWater(true);
    await clock.go(2000);
    ms = 8000;
    source.map = LANDS[0];
    const start = performance.now();
    bench.view.renew({ west: 0, north: 0, cols: COLS, rows: ROWS });
    await clock.go(500);
    bench.page.scrollTo(10 * ACROSS, 0);
    await clock.go(12_000);
    const after = errands.filter(({ at, parts }) => at >= start + ms && !parts.every(isWater));
    expect(after[0].at - start).toBeGreaterThanOrEqual(ms + 400);
  });

  it.each([
    ['a map without fogs, also while it is asked for again', false, true, 0],
    ['a map at rest under fogs', true, false, 0],
    ['a map under fogs that is asked for again, for a second', true, true, LATE_MS],
  ])('waits for what can be another by now as long as it has to: %s', async (_case, hasFog, isRenewed, ms) => {
    bench.setWindow(700, 160);
    bench.open({ createWorker: () => new QuickWorker(() => 0) as unknown as Worker }, SIDE, LANDS[0]);
    const source = new ToldSource(LANDS[1]);
    bench.view.setFilters(hasFog ? [{ ...FILTERS.remembered, cells: ({ cols, rows }) => new Uint8Array(cols * rows).fill(1) }] : []);
    void bench.view.show({ scale: 'village', levels: [source] });
    await clock.go(3000);
    source.answer = () => new Promise(() => undefined);
    if (isRenewed) bench.view.renew({ west: 0, north: 0, cols: COLS, rows: ROWS });
    const [start, count] = [performance.now(), errands.length];
    bench.page.zoom(LANDS[0], SIDE / 2);
    await clock.go(4000);
    const { at, level } = errands[count];
    expect(errands.slice(0, count).every(errand => errand.level !== level)).toBe(true);
    expect(at - start).toBe(ms);
  });
});
