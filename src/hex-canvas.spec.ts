// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HexCanvas, WATER_CANVASES } from './hex-canvas.js';
import type { HexMap } from './hex-map.js';
import type { KeptMap } from './map-canvases.js';
import { pageTurn } from './page-turn.js';
import { fakeCanvas, type CanvasPut } from './testing/fake-canvas.js';
import { letterMap, seenAs } from './testing/letter-map.js';
import { countPageTurns, type PageTurns } from './testing/page-turns.js';
import { firstDifference, joinedPicture } from './testing/picture-compare.js';
import type { TileKind } from './terrain-tile.js';
import { movingBox } from './tile-change.js';
import { Land } from './tile-land.js';
import { paintMap, waterPainter } from './tile-paint.js';
import type { Pixels } from './tile-pixels.js';
import { hexScene, pictureSize, type PixelBox } from './tile-scene.js';

const SIZE = 20;
/** The row of the lake and its first column. */
const LAKE = { row: 9, col: 8 };

/** 20 × 20 cells of grass with a lake in the middle; `kind` is how the grass looks. */
function lakeIn(kind: TileKind = 'grass', lake = 'wwww'): HexMap {
  const wet = 'g'.repeat(LAKE.col) + lake + 'g'.repeat(SIZE - LAKE.col - lake.length);
  return letterMap(Array.from({ length: SIZE }, (_, row) => (row === LAKE.row ? wet : 'g'.repeat(SIZE))), { g: kind, w: 'lake' });
}

/** 10 × 10 cells of mountains but for lakes in `holes`. */
function mountains(...holes: readonly number[]): HexMap {
  return letterMap(Array.from({ length: 10 }, (_, r) => Array.from({ length: 10 }, (_, c) => (holes.includes(r * 10 + c) ? 'w' : 'm')).join('')), { m: 'mountain', w: 'lake' });
}

/** What a canvas shows after `puts` on it. */
const shown = (puts: readonly CanvasPut[]): Pixels => joinedPicture(puts[0].canvas, puts);

const pictures = new Map<string, Pixels>();
/** The whole picture of `map` painted at once, the one painted before for a map that is the same. */
function expected(map: HexMap): Pixels {
  const key = JSON.stringify(map);
  const picture = pictures.get(key) ?? paintMap(hexScene(map));
  pictures.set(key, picture);
  return picture;
}

describe('HexCanvas', () => {
  let puts: CanvasPut[];
  let turns: PageTurns;
  let canvas: HTMLCanvasElement;
  /** What it was told of the water, in order. */
  let told: (PixelBox | null)[];
  let hex: HexCanvas;

  beforeAll(() => {
    for (const map of [lakeIn(), mountains(), mountains(33), mountains(33, 76)]) expected(map);
  });

  beforeEach(() => {
    puts = fakeCanvas();
    turns = countPageTurns();
    canvas = document.createElement('canvas');
    told = [];
    hex = new HexCanvas(canvas, box => told.push(box));
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const show = (map: HexMap) => hex.show(hexScene(map));
  /** What was put on the canvas of the map alone. */
  const onCanvas = (from = 0) => puts.slice(from).filter(put => put.canvas === canvas);

  /** `map` painted on a canvas of its own, and kept. */
  async function kept(map: HexMap): Promise<KeptMap> {
    const other = new HexCanvas(document.createElement('canvas'));
    await other.show(hexScene(map));
    return other.copy();
  }

  /** Gives the page its turns, but for no longer than any picture here takes, until `reached`. */
  async function until(reached: () => boolean): Promise<void> {
    const start = Date.now();
    while (!reached() && Date.now() - start < 5000) await pageTurn();
    expect(reached()).toBe(true);
  }

  /** Makes every look at the clock `ms` later than the one before; returns what it says. */
  function tickingClock(ms: number): () => number {
    let now = 0;
    vi.spyOn(performance, 'now').mockImplementation(() => now += ms);
    return () => now;
  }

  it('paints the whole map piece by piece, leaving the page a turn after each', async () => {
    tickingClock(6);
    await show(lakeIn());
    expect(puts.length).toBeGreaterThan(10);
    expect(turns.asked).toBeGreaterThanOrEqual(puts.length);
    expect({ width: canvas.width, height: canvas.height }).toEqual(pictureSize(hexScene(lakeIn())));
    expect(firstDifference(shown(puts), expected(lakeIn()))).toBeNull();
  });

  it('shows what it painted every tenth of a second, not after each piece', async () => {
    const clock = tickingClock(6);
    const times: number[] = [];
    const add = puts.push.bind(puts);
    vi.spyOn(puts, 'push').mockImplementation((...put) => {
      times.push(clock());
      return add(...put);
    });
    await show(lakeIn());
    const shows = [...new Set(times)];
    expect(shows.length).toBeGreaterThan(3);
    expect(shows.slice(1, -1).every((time, i) => time - shows[i] >= 100)).toBe(true);
    expect(puts.length).toBeGreaterThan(5 * shows.length);
    expect(firstDifference(shown(puts), expected(lakeIn()))).toBeNull();
  });

  it('repaints only around what changed, and nothing when nothing did', async () => {
    await show(lakeIn());
    const first = puts.length;
    await show(lakeIn());
    expect(puts).toHaveLength(first);

    const drier = lakeIn('grass', 'www');
    await show(drier);
    const again = puts.slice(first);
    expect(again.reduce((sum, { width, height }) => sum + width * height, 0)).toBeLessThan(canvas.width * canvas.height / 10);
    expect(firstDifference(shown(puts), expected(drier))).toBeNull();
  });

  it('empties the canvas for a map of another size alone', async () => {
    const sized = vi.spyOn(HTMLCanvasElement.prototype, 'width', 'set');
    await show(mountains());
    await show(mountains(33));
    expect(sized).toHaveBeenCalledTimes(1);
    const first = puts.length;
    await show(lakeIn());
    expect(sized).toHaveBeenCalledTimes(2);
    expect(firstDifference(shown(puts.slice(first)), expected(lakeIn()))).toBeNull();
  });

  it('drops a picture half painted for the newer one, and still ends with all of that', async () => {
    tickingClock(30);
    const dropped = show(lakeIn());
    await until(() => puts.length > 2);
    const snow = seenAs(lakeIn('snow'), new Set([0, 1, (LAKE.row + 1) * SIZE]));
    await Promise.all([dropped, show(snow)]);
    expect(firstDifference(shown(onCanvas()), expected(snow))).toBeNull();
  });

  it('shows what is painted of a map when a newer one comes, however fast they come', async () => {
    await show(lakeIn());
    const first = puts.length;
    // Too slow a clock for a tenth of a second to go by.
    tickingClock(0.5);
    const seen: number[] = [];
    let last: Promise<unknown> = Promise.resolve();
    for (const lake of ['www', 'ww', 'w', '']) {
      last = show(lakeIn('snow', lake));
      const { asked } = turns;
      await until(() => turns.asked > asked + 12);
      seen.push(puts.length);
    }
    expect(seen[1]).toBeGreaterThan(first);
    expect(seen[3]).toBeGreaterThan(seen[1]);
    await last;
    expect(firstDifference(shown(puts), expected(lakeIn('snow', '')))).toBeNull();
  });

  it.each([
    ['the same', [33]],
    ['another', [33, 76]],
    ['the one painted', []],
  ])('ends with all of the newest map, %s, when it comes while the one before is still looked through for what differs', async (_case, newest) => {
    const showsAll = async (...holes: readonly number[]) => {
      await show(mountains(...holes));
      expect(firstDifference(shown(puts), expected(mountains(...holes)))).toBeNull();
    };
    await showsAll();
    const first = puts.length;
    tickingClock(10);
    const dropped = show(mountains(33));
    for (let i = 0; i < 5; i++) await pageTurn();
    expect(puts).toHaveLength(first);
    vi.mocked(performance.now).mockRestore();
    await showsAll(...newest);
    await dropped;
    await showsAll();
  });

  it('repaints with the lines between the cells once they are turned on, piece by piece', async () => {
    await show(lakeIn());
    const first = puts.length;
    tickingClock(6);
    const lined = { ...lakeIn(), gridLines: true };
    await show(lined);
    expect(puts.length - first).toBeGreaterThan(10);
    expect(firstDifference(shown(puts.slice(first)), expected(lined))).toBeNull();
  });

  it('says when a map could not be painted, and paints all of the next one', async () => {
    await show(lakeIn());
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementationOnce(() => { throw new Error('lost'); });
    await expect(show(lakeIn('grass', 'www'))).rejects.toThrow('lost');
    const first = puts.length;
    await show(lakeIn('grass', 'ww'));
    expect(firstDifference(shown(puts.slice(first)), expected(lakeIn('grass', 'ww')))).toBeNull();
  });

  it('leaves out what a canvas would not take of a map once the next one comes', async () => {
    await show(lakeIn());
    const snow = expected(lakeIn('snow')).data.slice(0, 3).join();
    const contextOf = vi.mocked(HTMLCanvasElement.prototype.getContext).getMockImplementation()!;
    vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementation(function (this: HTMLCanvasElement, ...args: unknown[]) {
      const context = Reflect.apply(contextOf, this, args) as unknown as CanvasRenderingContext2D;
      const put = context.putImageData.bind(context) as (image: ImageData, x: number, y: number) => void;
      return { ...context, putImageData: (image: ImageData, x: number, y: number) => {
        if (image.data.slice(0, 3).join() === snow) throw new Error('no snow');
        put(image, x, y);
      } } as never;
    });
    await expect(show(lakeIn('snow'))).rejects.toThrow('no snow');
    const first = puts.length;
    await show(lakeIn('grass', 'ww'));
    expect(firstDifference(shown(puts.slice(first)), expected(lakeIn('grass', 'ww')))).toBeNull();
  });

  it('paints all of the next map when a canvas would not take what was waiting', async () => {
    await show(lakeIn());
    const contextOf = vi.mocked(HTMLCanvasElement.prototype.getContext);
    // Too slow a clock for a tenth of a second to go by, so that pieces wait.
    tickingClock(0.5);
    const stopped = show(lakeIn('snow'));
    const { asked } = turns;
    await until(() => turns.asked > asked + 12);
    contextOf.mockImplementationOnce(() => { throw new Error('lost'); });
    await expect(show(lakeIn('snow', 'www'))).rejects.toThrow('lost');
    await stopped;
    await show(lakeIn('snow', 'ww'));
    expect(firstDifference(shown(puts), expected(lakeIn('snow', 'ww')))).toBeNull();
  });

  it('says whether all of a map is painted: not of one that was stopped, or ended by another or by the same map shown again', async () => {
    const first = show(lakeIn());
    const again = show(lakeIn());
    const other = show(lakeIn('grass', 'ww'));
    expect([await first, await again, await other]).toEqual([false, false, true]);
    expect(await show(lakeIn('grass', 'ww'))).toBe(true);
    const stopped = show(lakeIn('snow'));
    hex.stop();
    expect(await stopped).toBe(false);
  });

  it('stops at the next piece once it is told to', async () => {
    tickingClock(30);
    const painting = show(lakeIn());
    await until(() => puts.length > 2);
    const count = puts.length;
    hex.stop();
    await painting;
    expect(puts).toHaveLength(count);
    expect(told).toEqual([null]);
  });

  describe('with a picture kept from before', () => {
    it.each<[string, () => Promise<unknown>]>([
      ['a canvas nothing was painted on', () => Promise.resolve()],
      ['one with a map of the same size', () => show(lakeIn('snow'))],
      ['one with a map of another size', () => show(mountains())],
      ['one that was stopped half painted', async () => {
        tickingClock(30);
        const painting = show(lakeIn('snow'));
        await until(() => onCanvas().length > 1);
        hex.stop();
        await painting;
      }],
    ])('puts it on %s at once, and repaints from there only what differs', async (_case, before) => {
      const picture = await kept(lakeIn());
      await before();
      const first = puts.length;
      void hex.showKept(hexScene(lakeIn()), picture);
      expect(firstDifference(shown(onCanvas(first)), expected(lakeIn()))).toBeNull();
      expect(onCanvas(first)).toHaveLength(1);

      await show(lakeIn());
      expect(onCanvas(first)).toHaveLength(1);
      const drier = lakeIn('grass', 'www');
      await show(drier);
      const [, ...again] = onCanvas(first);
      expect(again.reduce((sum, { width, height }) => sum + width * height, 0)).toBeLessThan(canvas.width * canvas.height / 10);
      expect(firstDifference(shown(onCanvas(first)), expected(drier))).toBeNull();

      void hex.showKept(hexScene(lakeIn()), picture);
      expect(firstDifference(shown(onCanvas(first)), expected(lakeIn()))).toBeNull();
    });

    it('ends what is being painted, which puts nothing over it', async () => {
      const picture = await kept(lakeIn());
      tickingClock(30);
      const dropped = show(lakeIn('snow'));
      await until(() => onCanvas().length > 2);
      void hex.showKept(hexScene(lakeIn()), picture);
      const count = puts.length;
      await dropped;
      expect(puts).toHaveLength(count);
      expect(told.slice(-2)).toEqual([null, movingBox(new Land(hexScene(lakeIn())))]);
    });

    it('drops what is painted of the map before and does not show yet', async () => {
      const picture = await kept(lakeIn());
      // Too slow a clock for a tenth of a second to go by.
      tickingClock(0.5);
      const { asked } = turns;
      const dropped = show(lakeIn('snow'));
      await until(() => turns.asked > asked + 3);
      void hex.showKept(hexScene(lakeIn()), picture);
      const count = puts.length;
      await dropped;
      await show(lakeIn());
      expect(puts).toHaveLength(count);
    });

    it('does so too while a map is still looked through for what differs', async () => {
      const picture = await kept(mountains(33, 76));
      await show(mountains());
      tickingClock(10);
      const dropped = show(mountains(33));
      for (let i = 0; i < 5; i++) await pageTurn();
      void hex.showKept(hexScene(mountains(33, 76)), picture);
      await dropped;
      await show(mountains(33, 76));
      expect(firstDifference(shown(onCanvas()), expected(mountains(33, 76)))).toBeNull();
    });

    it('says how many pixels it holds, and is not taken any more once those are let go', async () => {
      const picture = await kept(lakeIn());
      expect(picture.pixels).toBe(expected(lakeIn()).width * expected(lakeIn()).height);
      picture.letGo();
      expect(picture.pixels).toBe(0);
      expect(() => hex.showKept(hexScene(lakeIn()), picture)).toThrow('The kept picture is 0 × ');
    });

    it('is made of a map that is all painted alone', async () => {
      expect(() => hex.copy()).toThrow('painted to its end');
      tickingClock(30);
      const painting = show(lakeIn());
      await until(() => puts.length > 2);
      expect(() => hex.copy()).toThrow('painted to its end');
      await painting;
      expect(hex.copy().pixels).toBeGreaterThan(0);
    });

    it('is nothing else than what `copy` gave', () => {
      expect(() => hex.showKept(hexScene(lakeIn()), canvas as never)).toThrow('what `copy` gave');
    });

    it('takes none of another size, and goes on painting', async () => {
      const [small, count] = [await kept(mountains()), puts.length];
      tickingClock(30);
      const painting = show(lakeIn());
      await until(() => puts.length > count + 2);
      const { width, height } = canvas;
      expect(() => hex.showKept(hexScene(lakeIn()), small)).toThrow(`${expected(mountains()).width} × ${expected(mountains()).height} pixels, that of the scene ${width} × ${height}`);
      await painting;
      expect(firstDifference(shown(onCanvas()), expected(lakeIn()))).toBeNull();
    });

    it('is all painted anew where it could not be put there', async () => {
      const picture = await kept(mountains());
      await show(mountains());
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementationOnce(() => { throw new Error('lost'); });
      expect(() => hex.showKept(hexScene(mountains()), picture)).toThrow('lost');
      const first = puts.length;
      await show(mountains());
      expect(firstDifference(shown(puts.slice(first)), expected(mountains()))).toBeNull();
    });
  });

  describe('the moving water', () => {
    const waves = () => Array.from({ length: WATER_CANVASES }, () => document.createElement('canvas'));

    /** The box of the water of `map`, and its later frames. */
    function expectedWater(map: HexMap) {
      const land = new Land(hexScene(map));
      const box = movingBox(land)!;
      return { box, frames: waterPainter(land)(box)! };
    }

    function expectFrames(canvases: readonly HTMLCanvasElement[], map: HexMap): void {
      const { box, frames } = expectedWater(map);
      expect(canvases).toHaveLength(frames.length);
      canvases.forEach((wave, i) => {
        expect([wave.width, wave.height]).toEqual([box.right - box.left, box.bottom - box.top]);
        expect(firstDifference(shown(puts.filter(put => put.canvas === wave)), frames[i]), `frame ${i + 1}`).toBeNull();
      });
    }

    it('is told with the last piece of the picture, and painted in all its later frames', async () => {
      tickingClock(30);
      const lastPieces: number[] = [];
      hex = new HexCanvas(canvas, box => {
        told.push(box);
        lastPieces.push(puts.length);
      });
      await show(lakeIn());
      expect(told).toEqual([null, expectedWater(lakeIn()).box]);
      expect(lastPieces).toEqual([0, puts.length]);
      const canvases = waves();
      expect(await hex.moveWater(canvases)).toBe(true);
      expectFrames(canvases, lakeIn());
    });

    it('moves over a kept picture as over a painted one, and that of the one before is stopped', async () => {
      await show(lakeIn('grass', 'www'));
      const old = waves();
      await hex.moveWater(old);
      const picture = await kept(lakeIn());
      told = [];
      void hex.showKept(hexScene(lakeIn()), picture);
      expect(told).toEqual([null, expectedWater(lakeIn()).box]);
      expect(old.map(({ width }) => width)).toEqual([0, 0, 0]);
      const canvases = waves();
      expect(await hex.moveWater(canvases)).toBe(true);
      expectFrames(canvases, lakeIn());
    });

    const isByLake = (col: number, row: number) => col >= LAKE.col - 1 && col <= LAKE.col + 4 && Math.abs(row - LAKE.row) <= 1;
    it.each([
      ['a map without water', () => lakeIn('grass', '')],
      ['one without water ever seen', () => seenAs(lakeIn(), new Set([...Array(SIZE * SIZE).keys()].filter(i => !isByLake(i % SIZE, Math.floor(i / SIZE)))))],
      ['one with cells too small for waves', () => letterMap(['w'.repeat(700)], { w: 'sea' })],
    ])('is none on %s', async (_case, map) => {
      await show(map());
      expect(told).toEqual([null, null]);
      expect(await hex.moveWater(waves())).toBe(false);
    });

    it('is stopped before the picture changes, its pixels let go, and is the new one once that is done', async () => {
      await show(lakeIn());
      const old = waves();
      await hex.moveWater(old);
      told = [];
      const count = puts.length;
      tickingClock(30);
      const next = lakeIn('snow', 'www');
      const painting = show(next);
      await until(() => puts.length > count);
      expect(told).toEqual([null]);
      expect(old.map(({ width }) => width)).toEqual([0, 0, 0]);
      expect(await hex.moveWater(waves())).toBe(false);
      vi.mocked(performance.now).mockRestore();
      await painting;
      expect(told).toEqual([null, expectedWater(next).box]);
      const canvases = waves();
      expect(await hex.moveWater(canvases)).toBe(true);
      expectFrames(canvases, next);
    });

    it('is not painted while the map goes on changing', async () => {
      const canvases = waves();
      const isPainted = () => canvases.every(wave => puts.some(put => put.canvas === wave));
      for (const kind of ['grass', 'snow', 'grass'] as const) {
        await show(lakeIn(kind));
        void hex.moveWater(canvases);
        await new Promise(resolve => setTimeout(resolve, 150));
        expect(isPainted()).toBe(false);
      }
      await until(isPainted);
    });

    it('goes on through a map that shows the same', async () => {
      await show(lakeIn());
      const canvases = waves();
      const moving = hex.moveWater(canvases);
      await show(lakeIn());
      expect(await moving).toBe(true);
      expect(told).toHaveLength(2);
      expectFrames(canvases, lakeIn());
    });

    it.each([
      ['it', () => hex.stopWater()],
      ['all', () => hex.stop()],
    ])('can be stopped half painted by stopping %s, and starts anew after', async (_case, stop) => {
      await show(lakeIn());
      const canvases = waves();
      tickingClock(30);
      const moving = hex.moveWater(canvases);
      const count = puts.length;
      await until(() => puts.length > count);
      stop();
      expect(canvases.map(({ width }) => width)).toEqual([0, 0, 0]);
      expect(await moving).toBe(false);
      const again = waves();
      expect(await hex.moveWater(again)).toBe(true);
      expectFrames(again, lakeIn());
    });
  });
});
