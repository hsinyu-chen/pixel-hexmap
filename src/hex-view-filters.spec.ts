// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HexMap } from './hex-map.js';
import { FILTERS, type MapFilter } from './map-filter.js';
import { firstDifference } from './testing/picture-compare.js';
import { pageTurn } from './page-turn.js';
import { SEA, SMALL, ViewBench, eventually, veil } from './testing/view-bench.js';

describe('setFilters of HexView', () => {
  let bench: ViewBench;

  beforeEach(() => {
    bench = new ViewBench();
  });

  afterEach(() => bench.dispose());

  it.each<[string, readonly MapFilter[]]>([
    ['the night, in which the sea has other colours', [FILTERS.night]],
    ['a region', [veil(2, 7)]],
    ['dusk with two regions, one over the other', [FILTERS.dusk, veil(0, 5), veil(3, 6)]],
  ])('lays filters over the map as if both were painted at once: %s', async (_case, filters) => {
    bench.open({ workers: 0 }, 24, SMALL);
    bench.view.setFilters(filters);
    await bench.view.show(SMALL);
    bench.expectShown(SMALL, 24, filters);
    bench.view.setFilters([]);
    await eventually(() => bench.expectShown(SMALL));
    bench.view.setFilters([null, ...filters]);
    await eventually(() => bench.expectShown(SMALL, 24, filters));
    bench.page.scrollTo(130, 80);
    await eventually(() => bench.expectShown(SMALL, 24, filters));
    bench.page.zoom(SMALL, 12);
    await eventually(() => bench.expectShown(SMALL, 12, filters));
  });

  it('changes a filter over the whole map at once, and paints nothing for it', async () => {
    bench.open({ workers: 0 }, 24, SMALL);
    bench.view.setFilters([FILTERS.dawn, veil(0, 5)]);
    await bench.view.show(SMALL);
    await bench.untilStill();
    const picture = bench.picture;
    const count = bench.puts.length;
    const filters = [{ ...FILTERS.dawn, opacity: 0.4 }, veil(0, 5)];
    bench.view.setFilters([filters[0], filters[1]]);
    expect(bench.puts.slice(count).some(({ canvas }) => canvas === picture)).toBe(false);
    await eventually(() => bench.expectShown(SMALL, 24, filters));
  });

  it('turns to the colours of the night all at once', async () => {
    bench.setWindow(500, 300);
    bench.open({ workers: 0, mostPixels: 0 }, 24, SEA);
    await bench.view.show(SEA);
    const [day, night] = [[], [FILTERS.night]].map(filters => bench.expected(SEA, 24, filters).map);
    const seen = new Set<string>();
    bench.view.setFilters([FILTERS.night]);
    for (let count = bench.puts.length; !seen.has('night'); count = bench.puts.length) {
      await pageTurn();
      if (!bench.puts.slice(count).some(({ canvas }) => canvas === bench.picture)) continue;
      const shown = bench.page.shownOn(bench.picture);
      seen.add(firstDifference(shown, day) === null ? 'day' : firstDifference(shown, night) === null ? 'night' : 'both');
    }
    expect(seen).not.toContain('both');
    bench.page.scrollTo(70, 30);
    expect(firstDifference(bench.page.shownOn(bench.picture), bench.expected(SEA, 24, [FILTERS.night]).map)).toBeNull();
  });

  it('shows the colours of the night chunk by chunk where it opens at night', async () => {
    bench.setWindow(500, 300);
    bench.open({ workers: 0 }, 24, SEA);
    bench.view.setFilters([FILTERS.night]);
    const goal = bench.expected(SEA, 24, [FILTERS.night]).map;
    const showing = bench.view.show(SEA);
    const picture = bench.picture;
    await vi.waitFor(() => expect(bench.puts.some(({ canvas }) => canvas === picture)).toBe(true), { timeout: 250_000, interval: 1 });
    expect(firstDifference(bench.page.shownOn(picture), goal)).not.toBeNull();
    await showing;
    bench.expectShown(SEA, 24, [FILTERS.night]);
  });

  it('goes on to another style while the sea takes on its colours of the night, and can go then', async () => {
    const gothic: HexMap = { ...SEA, looks: SEA.looks.map(() => 'sea'), style: 'gothic' };
    bench.open({ workers: 0 }, 24, SEA);
    await bench.view.show(SEA);
    const filters = [FILTERS.night];
    bench.view.setFilters(filters);
    expect(await bench.view.show(gothic)).toBe(true);
    await eventually(() => bench.expectShown(gothic, 24, filters));
    bench.view.setFilters([]);
    await bench.view.show(SEA);
    bench.view.setFilters(filters);
    const showing = bench.view.show(gothic);
    bench.view.dispose();
    expect(await showing).toBe(false);
  });

  it('goes on with filters over cells that change faster than they are painted', async () => {
    bench.open({ workers: 0 }, 24, SMALL);
    await bench.view.show(SMALL);
    const over = () => bench.page.canvases[bench.page.canvases.length - 1];
    let filters: readonly MapFilter[] = [];
    let seen = 0;
    for (let i = 0; i < 16 || (seen < 5 && i < 500); i++) {
      filters = [veil(i % 5, 8)];
      bench.view.setFilters(filters);
      await new Promise(resolve => setTimeout(resolve, 5));
      if (over().width > 0 && bench.page.shownOn(over()).data.some(value => value > 0)) seen++;
    }
    expect(seen).toBeGreaterThan(4);
    await eventually(() => bench.expectShown(SMALL, 24, filters));
  });
});
