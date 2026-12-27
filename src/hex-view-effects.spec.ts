// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { layLights, layersOf } from './filter-layers.js';
import type { HexMap } from './hex-map.js';
import { litScene, wholeBox } from './hex-scene.js';
import { FILTERS, areLitBy } from './map-filter.js';
import { emptyLike } from './map-canvases.js';
import { FakeGpu } from './testing/fake-gpu.js';
import { joinedPicture } from './testing/picture-compare.js';
import { SEA, SMALL, ViewBench, changedAt, eventually, seenAt, veil } from './testing/view-bench.js';
import { Land } from './tile-land.js';
import { mapPainter, waterPainter } from './tile-paint.js';
import type { Pixels } from './tile-pixels.js';

const { night } = FILTERS;

/** The part of a picture that shows on a page scrolled to `left`, `top`. */
function cut({ width, data }: Pixels, { left, top, right, bottom }: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number }): Uint8ClampedArray {
  const out = new Uint8ClampedArray((right - left) * (bottom - top) * 4);
  for (let y = top; y < bottom; y++) out.set(data.subarray((y * width + left) * 4, (y * width + right) * 4), (y - top) * (right - left) * 4);
  return out;
}

const farthest = (a: ArrayLike<number>, b: ArrayLike<number>) => Array.from(a, (value, i) => Math.abs(value - b[i])).reduce((most, by) => Math.max(most, by), 0);

describe('HexView', () => {
  let bench: ViewBench;

  beforeEach(() => {
    bench = new ViewBench();
  });

  afterEach(() => bench.dispose());

  describe('moveWater', () => {
    const waves = () => bench.waves;
    const shownWaves = () => waves().map(({ style }) => style.visibility === 'visible');

    /** What differs in each later frame of a map painted at once, which takes too long to do again each time one waits for it. */
    const goals = new Map<HexMap, Map<string, readonly Pixels[]>>();
    function goalOf(map: HexMap, side: number, isLit: boolean): readonly Pixels[] {
      const known = goals.get(map) ?? new Map<string, readonly Pixels[]>();
      goals.set(map, known);
      const scene = seenAt(map, side);
      const goal = known.get(`${side} ${isLit}`) ?? waterPainter(new Land(isLit ? litScene(scene) : scene))(wholeBox(scene))!;
      known.set(`${side} ${isLit}`, goal);
      return goal;
    }

    function expectWaves(map: HexMap, side = 24, isLit = false): void {
      const goal = goalOf(map, side, isLit);
      expect(waves()).toHaveLength(3);
      waves().forEach((wave, i) => expect(farthest(bench.page.shownOn(wave).data, cut(goal[i], bench.page.sight))).toBe(0));
    }

    it('lays what moves over the map that stands still, wherever that is scrolled to', async () => {
      bench.open({ workers: 0 }, 24, SMALL);
      bench.view.moveWater(true);
      await bench.view.show(SMALL);
      expect(waves()).toEqual([]);
      await eventually(() => expectWaves(SMALL));
      bench.expectShown(SMALL);
      for (const [left, top] of [[130, 80], [0, 90]]) {
        bench.page.scrollTo(left, top);
        await eventually(() => expectWaves(SMALL));
      }
      bench.page.zoom(SMALL, 12);
      await eventually(() => expectWaves(SMALL, 12));
    });

    it('shows one frame after the other, all chunks at once, and goes on where the picture moves on', async () => {
      bench.open({ workers: 0 }, 24, SEA);
      bench.view.moveWater(true);
      await bench.view.show(SEA);
      await eventually(() => expect(waves()).toHaveLength(3));
      const seen = new Set<string>();
      for (let last = performance.now(); seen.size < 4;) {
        const [now, shown] = [performance.now(), shownWaves().map(Number).join('')];
        // It goes by the clock, so a busy page leaves frames out; it can take a moment to have the next one.
        const frames = [last - 100, now].map(ms => Math.floor(ms / 450));
        expect(Array.from({ length: frames[1] - frames[0] + 1 }, (_, i) => ['000', '100', '010', '001'][(frames[0] + i) % 4])).toContain(shown);
        seen.add(shown);
        last = now;
        await new Promise(resolve => setTimeout(resolve, 10));
      }
      await bench.untilStill();
      await eventually(() => expect(shownWaves()).toContain(true));
      bench.page.scrollTo(350, 100);
      expect(shownWaves()).toContain(true);
    });

    it('stands still where the map changes until that is painted anew, and goes on elsewhere', async () => {
      bench.setWindow(500, 300);
      bench.open({ workers: 0 }, 24, SEA);
      bench.view.moveWater(true);
      await bench.view.show(SEA);
      await eventually(() => expectWaves(SEA));
      const map = changedAt(SEA, 2 * SEA.cols + 2);
      await bench.view.show(map);
      const wave = bench.page.shownOn(waves()[0]);
      const isMoving = (from: number, to: number) => cut(wave, { left: from, top: 0, right: to, bottom: 256 }).some(value => value > 0);
      expect([isMoving(0, 256), isMoving(256, 500)]).toEqual([false, true]);
      await eventually(() => expectWaves(map));
    });

    it('takes the colours of the night with the map', async () => {
      bench.open({ workers: 0 }, 24, SEA);
      bench.view.moveWater(true);
      await bench.view.show(SEA);
      await eventually(() => expectWaves(SEA));
      bench.view.setFilters([night]);
      await eventually(() => expectWaves(SEA, 24, true));
    });

    it('has none where the cells are too small, where there is none, before it is asked for and once it is no more', async () => {
      const wakes = vi.spyOn(globalThis, 'requestAnimationFrame');
      bench.open({ workers: 0 }, 6, SMALL);
      bench.view.moveWater(true);
      await bench.view.show(SMALL);
      await bench.untilStill();
      const dry: HexMap = { ...SMALL, looks: SMALL.looks.map(() => 'grass') };
      await bench.view.show(dry);
      bench.page.zoom(dry, 24);
      await bench.untilStill();
      expect(waves()).toEqual([]);
      expect(wakes).not.toHaveBeenCalled();
      await bench.view.show(SMALL);
      await eventually(() => expect(waves()).toHaveLength(3));
      const all = waves();
      bench.view.moveWater(false);
      expect([waves().length, ...all.map(({ width }) => width)]).toEqual([0, 0, 0, 0]);
      await new Promise(resolve => setTimeout(resolve, 100));
      wakes.mockClear();
      await new Promise(resolve => setTimeout(resolve, 600));
      expect(wakes).not.toHaveBeenCalled();
    });

    it('stands still for somebody whose system asks for less motion, from the moment it does', async () => {
      const less = Object.assign(new EventTarget(), { matches: false });
      const { matchMedia } = window;
      vi.spyOn(window, 'matchMedia').mockImplementation(query => (query.includes('reduced-motion') ? less as unknown as MediaQueryList : matchMedia.call(window, query)));
      const turn = (matches: boolean) => {
        less.matches = matches;
        less.dispatchEvent(new Event('change'));
      };
      bench.open({ workers: 0 }, 24, SEA);
      bench.view.moveWater(true);
      await bench.view.show(SEA);
      await eventually(() => expect(waves()).toHaveLength(3));
      turn(true);
      expect(waves()).toEqual([]);
      turn(false);
      await eventually(() => expectWaves(SEA));
    });

    it('takes no time while nothing of the map is in sight', async () => {
      bench.open({ workers: 0 }, 24, SEA);
      bench.view.moveWater(true);
      await bench.view.show(SEA);
      await eventually(() => expect(waves()).toHaveLength(3));
      bench.page.zoom({ cols: 0, rows: 0 }, 0);
      const wakes = vi.spyOn(globalThis, 'requestAnimationFrame');
      await new Promise(resolve => setTimeout(resolve, 600));
      expect(wakes).not.toHaveBeenCalled();
      bench.page.zoom(SEA, 24);
      await eventually(() => expect(wakes).toHaveBeenCalled());
    });
  });

  describe('setHdrLights', () => {
    let gpu: FakeGpu;

    beforeEach(() => {
      gpu = new FakeGpu();
      vi.stubGlobal('navigator', { gpu, hardwareConcurrency: 1 });
    });

    afterEach(() => gpu.lose());

    /** The canvas of the lights: the last there is. */
    const glow = () => bench.page.canvases[bench.page.canvases.length - 1];

    /** Expects the lights to be those of `map` painted at once, in the place of the picture. */
    function expectLights(map: HexMap, filters = [night], side = 24): void {
      const scene = seenAt(map, side);
      const whole = wholeBox(scene);
      const { picture, ...guides } = mapPainter(new Land(areLitBy(filters) ? litScene(scene) : scene))(whole);
      const canvases = Object.fromEntries(Object.entries(guides).map(([name, pixels]) => [name, pixels && canvasOf(pixels)]));
      const goal = document.createElement('canvas');
      [goal.width, goal.height] = [picture.width, picture.height];
      layLights(goal, canvases as never, layersOf(filters, []));
      const lights = bench.puts.at(-1)!;
      const { source } = gpu.copied!;
      const shown = joinedPicture(source, bench.puts.filter(({ canvas, left, top, width, height }) => canvas === source && left + width <= source.width && top + height <= source.height));
      const copy = emptyLike(source);
      copy.getContext('2d')!.putImageData(new ImageData(shown.data as Uint8ClampedArray<ArrayBuffer>, shown.width, shown.height), 0, 0);
      copy.style.transform = glow().style.transform;
      expect(farthest(bench.page.shownOn(copy).data, cut({ ...picture, data: lights.data }, bench.page.sight))).toBeLessThan(3);
      expect([glow().width, glow().height, glow().style.transform]).toEqual([source.width, source.height, bench.page.canvases[bench.page.canvases.length - 3].style.transform]);
    }

    function canvasOf(pixels: Pixels): HTMLCanvasElement {
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = [pixels.width, pixels.height];
      canvas.getContext('2d')!.putImageData(new ImageData(pixels.data as Uint8ClampedArray<ArrayBuffer>, pixels.width, pixels.height), 0, 0);
      return canvas;
    }

    it('draws what shines where the picture is, wherever that is scrolled to, and in another level', async () => {
      bench.open({ workers: 0 }, 24, SMALL);
      const filters = [night];
      bench.view.setFilters(filters);
      expect(await bench.view.setHdrLights(true)).toBe(true);
      await bench.view.show(SMALL);
      expect(gpu.brightness).toBe(3);
      expectLights(SMALL);
      bench.page.scrollTo(130, 80);
      await bench.untilStill();
      expectLights(SMALL);
      bench.page.zoom(SMALL, 12);
      await bench.untilStill();
      expectLights(SMALL, filters, 12);
      const map = changedAt(SMALL, 40, 41);
      await bench.view.show(map);
      await bench.untilStill();
      expectLights(map, filters, 12);
    });

    it('is empty by day, and off the page once it is no more', async () => {
      bench.open({ workers: 0 }, 24, SMALL);
      expect(await bench.view.setHdrLights(true, { brightness: 5 })).toBe(true);
      await bench.view.show(SMALL);
      expect(gpu.configured.size).toBe(0);
      bench.view.setFilters([night, veil(0, 3)]);
      await eventually(() => expect(gpu.configured.size).toBe(1));
      expect(gpu.brightness).toBe(5);
      const count = bench.page.canvases.length;
      expect(await bench.view.setHdrLights(false)).toBe(false);
      expect([gpu.configured.size, gpu.textures, bench.page.canvases.length]).toEqual([0, 0, count - 1]);
      expect(await bench.view.setHdrLights(true)).toBe(true);
      expect(gpu.configured.size).toBe(1);
      bench.view.dispose();
      expect([gpu.configured.size, gpu.textures]).toEqual([0, 0]);
      expect(await bench.view.setHdrLights(true)).toBe(false);
    });

    it('is told what is wrong with the brightness, and is not HDR on a screen without that', async () => {
      gpu.screen.matches = false;
      bench.open({ workers: 0 }, 24, SMALL);
      await expect(bench.view.setHdrLights(true, { brightness: 0 })).rejects.toThrow('brightness');
      expect(await bench.view.setHdrLights(true)).toBe(false);
      expect(gpu.asked).toBe(0);
    });
  });
});
