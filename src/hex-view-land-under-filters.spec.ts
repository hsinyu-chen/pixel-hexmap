// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MapOfLevels } from './cell-source.js';
import type { HexMap } from './hex-map.js';
import { FILTERS, type PartFilter } from './map-filter.js';
import { LATE_MS } from './parted-map.js';
import { COLS, LAND, MOUNTAIN, THIRD, WHOLE, cellsOf, inParts, inWorkers, isUnder, later, never, partAt } from './testing/levels-of-land.js';
import { WorkerHere } from './testing/scrolled-page.js';
import { ToldSource } from './testing/told-source.js';
import { ViewBench, eventually } from './testing/view-bench.js';

describe('HexView with a map of levels that is another one now, under a filter that gives its cells a part at a time', () => {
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
});
