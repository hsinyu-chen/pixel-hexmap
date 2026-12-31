// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HexCanvas, WATER_CANVASES } from './hex-canvas.js';
import type { HexMap } from './hex-map.js';
import { hexScene } from './hex-scene.js';
import type { MapSnapshot } from './map-canvases.js';
import { FILTERS, daylight, type MapFilter } from './map-filter.js';
import { pageTurn } from './page-turn.js';
import { letterMap } from './testing/letter-map.js';
import { mockCanvases, type CanvasPut } from './testing/mock-canvases.js';
import { joinedPicture } from './testing/picture-compare.js';
import { paintMap } from './tile-paint.js';
import type { Pixels } from './tile-pixels.js';
import type { TileRecipe } from './tile-recipe.js';

const { night, dusk, remembered } = FILTERS;
const COLS = 12;
const ROWS = ['ggggffff????', 'gggcccff????', 'ggcccgll????', 'gttggllg????', 'gtgglllg????', 'ggggglgg????', 'gggggggg????', 'gggggggg????'];
const LOOKS = { g: 'grass', f: 'forest', t: 'town', c: { kind: 'city', style: 'cyberpunk' }, l: { kind: 'river', style: 'infernal' } } as const;
const MAP = letterMap(ROWS, LOOKS);
/** {@link MAP} with two more columns seen, a lake of fire in them. */
const WIDER = letterMap(ROWS.map((row, r) => row.slice(0, 8) + (r > 2 ? 'll' : 'gg') + '??'), LOOKS);
const LARGER = letterMap([...ROWS, ...ROWS], LOOKS);
const cellsOf = (from: number, to: number) => [...MAP.cells as number[]].map((_, cell) => cell).filter(cell => cell % COLS >= from && cell % COLS < to);
const veil = (cells: readonly number[]): MapFilter => ({ ...remembered, cells });

/** The largest difference in a part of a colour between the filters on `layer` over `map` and what {@link paintMap} paints of the two at once. */
function mostApart(map: Pixels, layer: Pixels, goal: Pixels): number {
  expect([map.width, map.height, layer.width, layer.height]).toEqual([goal.width, goal.height, goal.width, goal.height]);
  let most = 0;
  for (let i = 0; i < goal.data.length; i++) {
    if (i % 4 === 3) continue;
    const share = layer.data[i - i % 4 + 3] / 255;
    most = Math.max(most, Math.abs(map.data[i] * (1 - share) + layer.data[i] * share - goal.data[i]));
  }
  return most;
}

describe('setFilters', () => {
  let puts: CanvasPut[];
  let canvas: HTMLCanvasElement;
  let over: HTMLCanvasElement;
  let hex: HexCanvas;

  beforeEach(() => {
    puts = mockCanvases();
    [canvas, over] = [document.createElement('canvas'), document.createElement('canvas')];
    hex = new HexCanvas(canvas);
  });

  afterEach(() => vi.restoreAllMocks());

  const show = (map: HexMap) => hex.show(hexScene(map));
  const lay = (...filters: readonly (MapFilter | null)[]) => hex.setFilters(over, filters);
  /** What a canvas shows after all that was put on it since it got its size. */
  const shownOn = (of: HTMLCanvasElement) => joinedPicture(of, puts.filter(put => put.canvas === of && put.left + put.width <= of.width && put.top + put.height <= of.height));
  const expectLaid = (map: HexMap, ...filters: readonly (MapFilter | null)[]) => expect(mostApart(shownOn(canvas), shownOn(over), paintMap(hexScene(map), filters))).toBeLessThan(2.5);

  /** Makes every look at the clock `ms` later than the one before. */
  function tickingClock(ms: number): void {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now += ms);
  }

  async function until(reached: () => boolean): Promise<void> {
    const start = Date.now();
    while (!reached() && Date.now() - start < 240_000) await pageTurn();
    expect(reached()).toBe(true);
  }

  it.each<[string, readonly (MapFilter | null)[]]>([
    ['the night', [night]],
    ['dusk with a part of the map long out of sight', [dusk, veil(cellsOf(0, 4)), veil(cellsOf(0, 2))]],
    ['a filter over some cells below the night', [null, veil(cellsOf(3, 9)), { ...night, lights: 0.5 }]],
    ['two over the whole map', [{ color: '#ff0000', opacity: 0.3 }, night]],
  ])('looks over the map as the two painted at once: %s', async (_case, filters) => {
    await show(MAP);
    expect(await lay(...filters)).toBe(true);
    expectLaid(MAP, ...filters);
  });

  it('comes with the map where it was called before it, in the same steps', async () => {
    tickingClock(30);
    expect(await lay(night, veil(cellsOf(0, 4)))).toBe(false);
    const painting = show(MAP);
    await until(() => puts.filter(put => put.canvas === canvas).length > 3);
    // Every part of the map that is there has its night over it.
    const [map, layer] = [canvas, over].map(shownOn);
    expect(map.data.filter((alpha, i) => i % 4 === 3 && alpha > 0).length).toBeGreaterThan(100);
    expect(map.data.every((alpha, i) => i % 4 !== 3 || (alpha > 0) === (layer.data[i] > 0))).toBe(true);
    expect(await painting).toBe(true);
    expectLaid(MAP, night, veil(cellsOf(0, 4)));
  });

  it('never covers a part of the canvas that no map is on', async () => {
    tickingClock(30);
    void lay(dusk);
    const painting = show(MAP);
    await until(() => puts.filter(put => put.canvas === canvas).length > 2);
    const laying = lay(night);
    const [map, layer] = [canvas, over].map(shownOn);
    expect(map.data.some((alpha, i) => i % 4 === 3 && alpha === 0)).toBe(true);
    expect(map.data.every((alpha, i) => i % 4 !== 3 || (alpha > 0) === (layer.data[i] > 0))).toBe(true);
    expect(await Promise.all([painting, laying])).toEqual([true, true]);
    expectLaid(MAP, night);
  });

  it('goes on lying over a map that changes, repainted only where that is', async () => {
    const filters = [{ ...night, lights: 0 }, veil(cellsOf(2, 10))];
    await show(MAP);
    await lay(...filters);
    const from = puts.length;
    tickingClock(30);
    const painting = show(WIDER);
    const bright: number[] = [];
    const seenBefore = shownOn(canvas).data.slice();
    while (await Promise.race([painting.then(() => false), pageTurn().then(() => true)])) {
      const [map, layer] = [canvas, over].map(shownOn);
      // A cell just seen is never there without the night over it.
      if (map.data.some((value, i) => i % 4 === 0 && value !== seenBefore[i] && layer.data[i + 3] < 128)) bright.push(puts.length);
    }
    expect(bright).toEqual([]);
    expectLaid(WIDER, ...filters);
    const repainted = puts.slice(from).filter(put => put.canvas === over);
    expect(Math.min(...repainted.map(({ left }) => left))).toBeGreaterThan(canvas.width / 4);
  });

  it.each<[string, readonly MapFilter[]]>([['the night', [night]], ['a filter over some cells', [veil(cellsOf(0, 7))]]])('lies whole over a map painted in many steps, and over one with a cell changed: %s', async (_case, filters) => {
    const changed = letterMap(ROWS.map((row, r) => (r === 6 ? 'ggtggggg????' : row)), LOOKS);
    tickingClock(30);
    void lay(...filters);
    await show(MAP);
    expectLaid(MAP, ...filters);
    const picture = hex.snapshot()!;
    await show(changed);
    expectLaid(changed, ...filters);
    await hex.restore(hexScene(MAP), picture);
    await show(changed);
    expectLaid(changed, ...filters);
  });

  it('follows to a map of another size, on which cells it does not have count for nothing', async () => {
    const filters = [night, veil(cellsOf(0, 5).concat(LARGER.cells.length - COLS))];
    await show(LARGER);
    await lay(...filters);
    expectLaid(LARGER, ...filters);
    await show(MAP);
    expectLaid(MAP, night, veil(cellsOf(0, 5)));
  });

  it('changes a filter over the whole map at once, without painting anything', async () => {
    const cells = cellsOf(0, 5);
    await show(MAP);
    await lay(daylight(20), veil(cells));
    const from = puts.length;
    for (const hour of [19, 19.5, 20]) void lay(daylight(hour), veil(cells));
    expect(new Set(puts.slice(from).map(put => put.canvas))).toEqual(new Set([over]));
    expectLaid(MAP, daylight(20), veil(cells));
    await lay();
    expect(shownOn(over).data.every(value => value === 0)).toBe(true);
  });

  it('keeps the filters over some cells that lie there until others are painted, while the hour goes on', async () => {
    await show(MAP);
    const [before, after] = [cellsOf(0, 4), cellsOf(2, 8)];
    await lay(night, veil(before));
    tickingClock(30);
    const laying = lay(dusk, veil(after));
    expectLaid(MAP, dusk, veil(before));
    expect(await laying).toBe(true);
    expectLaid(MAP, dusk, veil(after));
  });

  it('ends with the filters asked for last, however fast they come', async () => {
    await show(MAP);
    tickingClock(30);
    const cells = cellsOf(1, 7);
    const all: Promise<boolean>[] = [];
    for (let i = 0; i < 6; i++) {
      all.push(lay({ ...night, opacity: i / 10 }, veil(i < 3 ? cellsOf(0, i + 1) : cells)));
      await pageTurn();
      await pageTurn();
    }
    expect(await Promise.all(all)).toEqual([false, false, false, false, false, true]);
    expectLaid(MAP, { ...night, opacity: 0.5 }, veil(cells));
  });

  it('takes others while the map is painted, and ends with those', async () => {
    tickingClock(30);
    const first = lay(night, veil(cellsOf(0, 3)));
    const painting = show(MAP);
    await until(() => puts.length > 6);
    const second = lay(night, veil(cellsOf(3, 6)));
    expect(await Promise.all([first, painting, second])).toEqual([false, true, true]);
    expectLaid(MAP, night, veil(cellsOf(3, 6)));
  });

  it('says what is wrong with a filter, and leaves those that lie there', async () => {
    await show(MAP);
    await lay(night);
    const from = puts.length;
    await expect(lay(veil([-1]))).rejects.toThrow('has -1');
    await expect(lay({ ...night, opacity: 2 })).rejects.toThrow('`opacity` of filter 0 is 2');
    await expect(hex.setFilters(canvas, [night])).rejects.toThrow('another canvas');
    expect(puts).toHaveLength(from);
    expectLaid(MAP, night);
  });

  it.each([['larger', MAP, LARGER], ['smaller', LARGER, MAP]] as const)('can be given just before the %s map it is for', async (_case, before, after) => {
    await show(before);
    const last = veil(Array.from({ length: COLS }, (_, i) => LARGER.cells.length - 1 - i).concat(cellsOf(0, 4)));
    const laying = lay(night, last);
    expect(await show(after)).toBe(true);
    await laying;
    expectLaid(after, night, { ...last, cells: last.cells!.filter(cell => cell < after.cells.length) });
  });

  it('lies whole again after a map that could not be painted', async () => {
    await lay(night, veil(cellsOf(0, 4)));
    await show(MAP);
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementationOnce(() => { throw new Error('lost'); });
    await expect(show(WIDER)).rejects.toThrow('lost');
    expect(await show(WIDER)).toBe(true);
    expectLaid(WIDER, night, veil(cellsOf(0, 4)));
  });

  it('goes on without a picture where a canvas gives no 2D context', async () => {
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockReturnValue(null);
    expect(await show(MAP)).toBe(true);
    expect(await lay(night, veil([1, 2]))).toBe(true);
    expect(puts).toEqual([]);
  });

  describe('over a map painted without filters', () => {
    const isEmpty = (of: HTMLCanvasElement) => shownOn(of).data.every(value => value === 0);
    /** What was put since `from` on the canvases that nobody sees. */
    const unseenPuts = (from: number) => puts.slice(from).filter(put => put.canvas !== canvas && put.canvas !== over);

    it('has made no canvas for them until the first comes', async () => {
      const made = vi.spyOn(document, 'createElement');
      await show(MAP);
      expect(await lay(null)).toBe(true);
      await show(WIDER);
      expect(made).not.toHaveBeenCalled();
      await lay(night);
      expect(made).toHaveBeenCalledTimes(3);
    });

    it('lies there once what shines is painted, and is changed at once from then on', async () => {
      await show(MAP);
      const from = puts.length;
      tickingClock(30);
      const laying = lay(night, veil(cellsOf(0, 4)));
      await until(() => unseenPuts(from).length > 5);
      expect(isEmpty(over)).toBe(true);
      expect(await laying).toBe(true);
      expectLaid(MAP, night, veil(cellsOf(0, 4)));
      expect(puts.slice(from).some(put => put.canvas === canvas)).toBe(false);
      void lay(dusk);
      expectLaid(MAP, dusk);
    });

    it('comes once the map is painted, called while it is', async () => {
      tickingClock(30);
      const painting = show(MAP);
      await until(() => puts.length > 3);
      expect(await Promise.all([lay(night), painting])).toEqual([true, true]);
      expectLaid(MAP, night);
    });

    it('comes to lie there however often it is changed meanwhile', async () => {
      await show(MAP);
      tickingClock(30);
      const all: Promise<boolean>[] = [];
      for (let i = 0; i < 1000 && isEmpty(over); i++) {
        all.push(lay({ ...night, opacity: 0.5 + i % 2 / 10 }));
        await pageTurn();
      }
      const opacity = all.length % 2 ? 0.5 : 0.6;
      expect(all.length).toBeGreaterThan(5);
      expect((await Promise.all(all)).lastIndexOf(false)).toBeLessThan(all.length - 1);
      expectLaid(MAP, { ...night, opacity });
    });

    it.each([['changes', WIDER], ['has another size', LARGER]])('comes with the next map that %s before it lies there', async (_case, map) => {
      await show(MAP);
      const from = puts.length;
      tickingClock(30);
      const laying = lay(night, veil(cellsOf(2, 10)));
      await until(() => unseenPuts(from).length > 5);
      expect(await Promise.all([show(map), laying])).toEqual([true, true]);
      expectLaid(map, night, veil(cellsOf(2, 10)));
    });

    it('goes on from where it was when the same map is shown again', async () => {
      await show(MAP);
      const from = puts.length;
      tickingClock(30);
      const laying = lay(night);
      await until(() => unseenPuts(from).some(({ top }) => top > canvas.height / 2));
      expect(isEmpty(over)).toBe(true);
      const again = puts.length;
      expect(await Promise.all([laying, show(MAP)])).toEqual([true, true]);
      expectLaid(MAP, night);
      expect(Math.min(...unseenPuts(again).map(({ top }) => top))).toBeGreaterThan(canvas.height / 4);
    });

    it('lies there at once where one that hides nothing came with the map and stays among them', async () => {
      const clear = { color: '#000000', opacity: 0 };
      void lay(clear);
      await show(MAP);
      expect(isEmpty(over)).toBe(true);
      await show(WIDER);
      const from = puts.length;
      void lay(clear, night);
      expect(unseenPuts(from)).toEqual([]);
      expectLaid(WIDER, night);
    });

    it('leaves a map to be painted without them while there are none, and then waits for what changed alone', async () => {
      await show(MAP);
      await lay(night);
      const from = puts.length;
      expect(await lay()).toBe(true);
      await show(WIDER);
      expect(unseenPuts(from)).toEqual([]);
      expect(await lay(night)).toBe(true);
      expectLaid(WIDER, night);
      expect(Math.min(...unseenPuts(from).map(({ left }) => left))).toBeGreaterThan(canvas.width / 4);
    });

    it('is taken away at once while it is not there yet', async () => {
      await show(MAP);
      tickingClock(30);
      const laying = lay(night);
      await pageTurn();
      const from = puts.length;
      expect(await lay()).toBe(true);
      expect(await laying).toBe(false);
      expect(unseenPuts(from).length).toBeLessThan(5);
      expect(isEmpty(over)).toBe(true);
    });
  });

  describe('over a ground with a pattern of another colour at night', () => {
    const NEON = '#ff00c0';
    const sea: TileRecipe = { height: 0, liquid: true, ground: { base: '#203050', layers: [{ pattern: 'waves', color: '#506080', lit: NEON, size: 5, amount: 4 }] }, props: [] };
    const COAST_ROWS = ['gggggggssss', 'gggggggssss', 'ggggggttsss', 'ggggggttsss', 'ggggggggsss', 'ggggggggggs'];
    const LOOKS_BY_SEA = { ...LOOKS, s: sea };
    const COAST = letterMap(COAST_ROWS, LOOKS_BY_SEA);
    const FILLED = letterMap(COAST_ROWS.map((row, r) => (r === 1 ? 'gggggggssts' : row)), LOOKS_BY_SEA);
    const [day, dark] = [undefined, night].map(filter => paintMap(hexScene(COAST), filter && [filter]));
    const neonOf = (picture: Pixels) => picture.data.filter((value, i) => i % 4 === 0 && value === 255 && picture.data[i + 1] === 0 && picture.data[i + 2] === 192).length;
    /** How many of its pixels have that colour on the whole map, under a filter that hides nothing. */
    const paintedNeon = neonOf(paintMap(hexScene(COAST), [{ color: '#000000', opacity: 0, lights: 1 }]));
    const isNeon = () => neonOf(shownOn(canvas)) > 0;

    it('has that colour from half the lights on alone', () => {
      expect(neonOf(day)).toBe(0);
      const veiled = (lights: number) => paintMap(hexScene(COAST), [{ color: '#000000', opacity: 0, lights }]);
      expect(neonOf(veiled(0.49))).toBe(0);
      expect(neonOf(veiled(0.5))).toBeGreaterThan(50);
      expect(dark.data).not.toEqual(day.data);
    });

    it.each<[string, readonly (MapFilter | null)[]]>([['by day', []], ['in the evening', [daylight(17.5)]], ['at dusk', [dusk]], ['at night', [null, night, veil([1, 2, 3])]]])('looks as the map painted at once with it, %s, before and after', async (_case, filters) => {
      void lay(...filters);
      await show(COAST);
      expectLaid(COAST, ...filters);
      expect(await lay(night)).toBe(true);
      expectLaid(COAST, night);
      expect(isNeon()).toBe(true);
      expect(await lay(...filters)).toBe(true);
      expectLaid(COAST, ...filters);
    });

    it('takes on that colour only once the night lies over it, and paints nothing else anew', async () => {
      await show(COAST);
      const from = puts.length;
      tickingClock(30);
      const laying = lay(night);
      while (await Promise.race([laying.then(() => false), pageTurn().then(() => true)])) if (isNeon()) expect(shownOn(over).data[3]).toBeGreaterThan(100);
      const repainted = puts.slice(from).filter(put => put.canvas === canvas);
      expect(repainted.length).toBeGreaterThan(1);
      expect(Math.min(...repainted.map(({ left }) => left))).toBeGreaterThan(0);
      // The lights and the dark are as they were: the next night waits for nothing.
      await lay();
      expect(isNeon()).toBe(false);
      const again = puts.length;
      void lay(night);
      expect(new Set(puts.slice(again).map(put => put.canvas))).toEqual(new Set([over]));
      expect(shownOn(over).data[3]).toBeGreaterThan(100);
    });

    it('keeps the colours of the day on a map that comes while the first night is made ready', async () => {
      await show(COAST);
      tickingClock(30);
      const from = puts.length;
      const laying = lay(night);
      await until(() => puts.slice(from).filter(put => put.canvas !== canvas && put.canvas !== over).length > 3);
      const all = Promise.all([show(FILLED), laying]);
      while (await Promise.race([all.then(() => false), pageTurn().then(() => true)])) if (isNeon()) expect(shownOn(over).data[3]).toBeGreaterThan(100);
      expect(await all).toEqual([true, true]);
      expectLaid(FILLED, night);
    });

    it('stops taking on a colour that is no longer asked for, and goes on where it was when it is again', async () => {
      await lay(daylight(12), { ...night, lights: 0 });
      await show(COAST);
      tickingClock(30);
      void lay(night);
      await until(isNeon);
      expect(neonOf(shownOn(canvas))).toBeLessThan(paintedNeon / 2);
      const byDay = lay();
      let most = 0;
      while (await Promise.race([byDay.then(() => false), pageTurn().then(() => true)])) most = Math.max(most, neonOf(shownOn(canvas)));
      expect(most).toBeLessThan(paintedNeon);
      expectLaid(COAST);
      void lay(night);
      await until(isNeon);
      void lay();
      expect(await lay(night)).toBe(true);
      expectLaid(COAST, night);
    });

    it('is not painted anew where the lights go on on the same side of a half', async () => {
      await lay(night);
      await show(COAST);
      const from = puts.length;
      for (const hour of [21, 19, 18.5]) expect(await lay(daylight(hour))).toBe(true);
      expect(puts.slice(from).some(put => put.canvas === canvas)).toBe(false);
    });

    it('ends as it should however night and day and the map follow on each other', async () => {
      await show(COAST);
      tickingClock(30);
      const all: Promise<boolean>[] = [];
      for (const [i, filters] of [[night], [], [night], [dusk], [], [night]].entries()) {
        all.push(lay(...filters));
        for (let turn = 0; turn < 3 + i; turn++) await pageTurn();
        if (i === 2) all.push(show(FILLED));
        if (i === 4) all.push(show(COAST));
      }
      expect((await Promise.all(all)).at(-1)).toBe(true);
      expectLaid(COAST, night);
      const last = show(FILLED);
      const laying = lay();
      expect(await Promise.all([last, laying])).toEqual([true, true]);
      expectLaid(FILLED);
    });

    it('goes on from a map changed while its colours are', async () => {
      await lay(daylight(12), { ...night, lights: 0 });
      await show(COAST);
      tickingClock(30);
      const laying = lay(night);
      await until(isNeon);
      expect(await Promise.all([show(FILLED), laying])).toEqual([true, true]);
      expectLaid(FILLED, night);
    });

    it.each<[string, readonly MapFilter[], readonly MapFilter[]]>([['a night by day', [night], []], ['a day at night', [], [night]], ['a night at night', [night], [night]]])('comes back from a snapshot in the colours of the hour: %s', async (_case, then, now) => {
      void lay(...then);
      await show(COAST);
      const picture = hex.snapshot()!;
      await show(MAP);
      await lay(...now);
      expect(await hex.restore(hexScene(COAST), picture)).toBe(true);
      expectLaid(COAST, ...now);
      await show(FILLED);
      expectLaid(FILLED, ...now);
    });

    it('is told of again as water that moves, and moves in that colour', async () => {
      const told: unknown[] = [];
      hex = new HexCanvas(canvas, { onWater: box => told.push(box) });
      await show(COAST);
      const waves = Array.from({ length: WATER_CANVASES }, () => document.createElement('canvas'));
      expect(await hex.paintWater(waves)).toBe(true);
      expect(waves.some(wave => neonOf(shownOn(wave)) > 0)).toBe(false);
      await lay(night);
      expect(told).toHaveLength(2);
      expect(told[1]).toEqual(told[0]);
      expect(waves.map(({ width }) => width)).toEqual([0, 0, 0]);
      expect(await hex.paintWater(waves)).toBe(true);
      expect(waves.every(wave => neonOf(shownOn(wave)) > 0)).toBe(true);
      await lay(daylight(19.8));
      expect(told).toHaveLength(2);
    });
  });

  describe('over a restored map', () => {
    async function snapshotOf(map: HexMap, ...filters: readonly MapFilter[]): Promise<MapSnapshot> {
      const other = new HexCanvas(document.createElement('canvas'));
      void other.setFilters(document.createElement('canvas'), filters);
      await other.show(hexScene(map));
      return other.snapshot()!;
    }

    it('holds the lights and the dark too, and lies over it at once', async () => {
      const [picture, plain] = [await snapshotOf(WIDER, night), await snapshotOf(letterMap(['ggg', 'ggg'], LOOKS), night)];
      const { width, height } = paintMap(hexScene(WIDER));
      expect(picture.pixelCount).toBe(4 * width * height);
      expect(plain.pixelCount).toBe(paintMap(hexScene(letterMap(['ggg', 'ggg'], LOOKS))).data.length / 4);
      await show(MAP);
      await lay(night);
      const showing = hex.restore(hexScene(WIDER), picture);
      expectLaid(WIDER, night);
      expect(await showing).toBe(true);
    });

    it('has what shines painted where the snapshot is without, under the night all the while', async () => {
      const picture = await snapshotOf(WIDER);
      const { width, height } = paintMap(hexScene(WIDER));
      expect(picture.pixelCount).toBe(width * height);
      await show(MAP);
      await lay(night);
      tickingClock(30);
      const showing = hex.restore(hexScene(WIDER), picture);
      const [map, layer] = [canvas, over].map(shownOn);
      expect(map.data.every((alpha, i) => i % 4 !== 3 || (alpha > 0) === (layer.data[i] > 0))).toBe(true);
      expect(await showing).toBe(true);
      expectLaid(WIDER, night);
      expect(picture.pixelCount).toBe(width * height);
      expect(hex.snapshot()?.pixelCount).toBe(4 * width * height);
    });

    it('goes on from what shines on a snapshot taken before all of that was painted', async () => {
      await show(MAP);
      const from = puts.length;
      tickingClock(30);
      const laying = lay(night);
      await until(() => puts.slice(from).some(({ top }) => top > canvas.height / 2));
      const picture = hex.snapshot()!;
      expect(await laying).toBe(true);
      await show(WIDER);
      expect(await hex.restore(hexScene(MAP), picture)).toBe(true);
      expectLaid(MAP, night);
    });

    it('has the filters over some cells painted anew for it', async () => {
      const picture = await snapshotOf(WIDER, night);
      const filters = [night, veil(cellsOf(4, 11))];
      await show(MAP);
      await lay(...filters);
      expect(await hex.restore(hexScene(WIDER), picture)).toBe(true);
      expectLaid(WIDER, ...filters);
      await show(MAP);
      expectLaid(MAP, ...filters);
    });

    it('is ended by the next map', async () => {
      const picture = await snapshotOf(WIDER);
      await lay(night, veil(cellsOf(4, 11)));
      tickingClock(30);
      const showing = hex.restore(hexScene(WIDER), picture);
      const next = show(MAP);
      expect(await Promise.all([showing, next])).toEqual([false, true]);
      expectLaid(MAP, night, veil(cellsOf(4, 11)));
    });
  });
});
