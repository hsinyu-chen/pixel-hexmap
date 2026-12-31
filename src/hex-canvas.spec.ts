// @vitest-environment happy-dom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { HexCanvas, WATER_CANVASES } from './hex-canvas.js';
import { centerIn } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import type { MapSnapshot } from './map-canvases.js';
import { FILTERS } from './map-filter.js';
import { pageTurn } from './page-turn.js';
import { mockCanvases, type CanvasPut } from './testing/mock-canvases.js';
import { letterMap, seenAs } from './testing/letter-map.js';
import { countPageTurns, type PageTurns } from './testing/page-turns.js';
import { firstDifference, joinedPicture } from './testing/picture-compare.js';
import type { LookKind } from './looks.js';
import { movingBox } from './tile-change.js';
import { Land } from './tile-land.js';
import { frontPainter, paintMap, waterPainter } from './tile-paint.js';
import { emptyPixels, type Pixels } from './tile-pixels.js';
import { hexScene, pictureSize, type PixelBox } from './hex-scene.js';

const SIZE = 20;
/** The row of the lake and its first column. */
const LAKE = { row: 9, col: 8 };

/** 20 × 20 cells of grass with a lake in the middle; `kind` is how the grass looks. */
function lakeIn(kind: LookKind = 'grass', lake = 'wwww'): HexMap {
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
    puts = mockCanvases();
    turns = countPageTurns();
    canvas = document.createElement('canvas');
    told = [];
    hex = new HexCanvas(canvas, { onWater: box => told.push(box) });
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const show = (map: HexMap) => hex.show(hexScene(map));
  /** What was put on the canvas of the map alone. */
  const onCanvas = (from = 0) => puts.slice(from).filter(put => put.canvas === canvas);

  /** A snapshot of `map`, painted on a canvas of its own. */
  async function snapshotOf(map: HexMap): Promise<MapSnapshot> {
    const other = new HexCanvas(document.createElement('canvas'));
    await other.show(hexScene(map));
    return other.snapshot()!;
  }

  /** Gives the page its turns until `reached`, for a little less than a test may take: painting is slow on a computer that is busy with something else. */
  async function until(reached: () => boolean): Promise<void> {
    const start = Date.now();
    while (!reached() && Date.now() - start < 240_000) await pageTurn();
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

  it('says whether all of a map is painted: not of one that was ended by another or by the same map shown again', async () => {
    const first = show(lakeIn());
    const again = show(lakeIn());
    const other = show(lakeIn('grass', 'ww'));
    expect([await first, await again, await other]).toEqual([false, false, true]);
    expect(await show(lakeIn('grass', 'ww'))).toBe(true);
  });

  describe('once disposed of', () => {
    const over = () => document.createElement('canvas');
    const region = { ...FILTERS.remembered, cells: [0, 1, 2] };

    it('stops at the next piece, and leaves what is painted', async () => {
      tickingClock(30);
      const painting = show(lakeIn());
      await until(() => puts.length > 2);
      const [count, { width, height }] = [puts.length, canvas];
      hex.dispose();
      expect(await painting).toBe(false);
      expect(puts).toHaveLength(count);
      expect([canvas.width, canvas.height]).toEqual([width, height]);
      expect(told).toEqual([]);
    });

    it('holds no pixels any more but those of the map and its filters, which stay as they are', async () => {
      const made = vi.spyOn(document, 'createElement');
      const [filters, waves] = [over(), Array.from({ length: WATER_CANVASES }, over)];
      made.mockClear();
      const lit = lakeIn('city');
      void hex.setFilters(filters, [FILTERS.night, region]);
      await show(lit);
      await hex.paintWater(waves);
      const own = made.mock.results.map(({ value }) => value as HTMLCanvasElement);
      expect(own.length).toBeGreaterThan(1);
      expect([...own, ...waves].every(({ width }) => width > 0)).toBe(true);
      const count = puts.length;

      hex.dispose();
      hex.dispose();
      expect([...own, ...waves].map(({ width }) => width)).toEqual([...own, ...waves].map(() => 0));
      const { width, height } = expected(lit);
      expect([canvas, filters].map(of => [of.width, of.height])).toEqual([[width, height], [width, height]]);
      expect(puts).toHaveLength(count);
    });

    it('paints nothing any more, and says so', async () => {
      const picture = await snapshotOf(lakeIn('snow'));
      await show(lakeIn());
      told = [];
      const count = puts.length;
      hex.dispose();
      expect(await Promise.all([show(lakeIn('snow')), hex.restore(hexScene(lakeIn('snow')), picture), hex.setFilters(over(), [FILTERS.night]), hex.paintWater([over(), over(), over()])])).toEqual([false, false, false, false]);
      expect(hex.snapshot()).toBeNull();
      hex.clearWater();
      expect(puts).toHaveLength(count);
      expect(told).toEqual([]);
    });

    it('ends all that is still to come', async () => {
      await show(lakeIn());
      tickingClock(30);
      const laying = hex.setFilters(over(), [FILTERS.night, region]);
      const painting = show(lakeIn('snow'));
      hex.dispose();
      expect(await Promise.all([laying, painting])).toEqual([false, false]);
    });
  });

  describe('with a snapshot', () => {
    it.each<[string, () => Promise<unknown>]>([
      ['a canvas nothing was painted on', () => Promise.resolve()],
      ['one with a map of the same size', () => show(lakeIn('snow'))],
      ['one with a map of another size', () => show(mountains())],
    ])('puts it on %s at once, and repaints from there only what differs', async (_case, before) => {
      const picture = await snapshotOf(lakeIn());
      await before();
      const first = puts.length;
      void hex.restore(hexScene(lakeIn()), picture);
      expect(firstDifference(shown(onCanvas(first)), expected(lakeIn()))).toBeNull();
      expect(onCanvas(first)).toHaveLength(1);

      await show(lakeIn());
      expect(onCanvas(first)).toHaveLength(1);
      const drier = lakeIn('grass', 'www');
      await show(drier);
      const [, ...again] = onCanvas(first);
      expect(again.reduce((sum, { width, height }) => sum + width * height, 0)).toBeLessThan(canvas.width * canvas.height / 10);
      expect(firstDifference(shown(onCanvas(first)), expected(drier))).toBeNull();

      void hex.restore(hexScene(lakeIn()), picture);
      expect(firstDifference(shown(onCanvas(first)), expected(lakeIn()))).toBeNull();
    });

    it('ends what is being painted, which puts nothing over it', async () => {
      const picture = await snapshotOf(lakeIn());
      tickingClock(30);
      const dropped = show(lakeIn('snow'));
      await until(() => onCanvas().length > 2);
      void hex.restore(hexScene(lakeIn()), picture);
      const count = puts.length;
      await dropped;
      expect(puts).toHaveLength(count);
      expect(told).toEqual([movingBox(new Land(hexScene(lakeIn())))]);
    });

    it.each<[string, () => void, HexMap | null]>([
      ['disposes of the canvas', () => hex.dispose(), null],
      ['shows another map', () => void show(lakeIn('snow')), lakeIn('snow')],
    ])('leaves the word to whoever %s when told of the water', async (_case, react, next) => {
      const picture = await snapshotOf(lakeIn());
      hex = new HexCanvas(canvas, {
        onWater: box => {
          told.push(box);
          if (told.length === 1) react();
        },
      });
      told = [];
      expect(await hex.restore(hexScene(lakeIn()), picture)).toBe(false);
      await until(() => told.length === (next ? 2 : 1));
      if (next) expect(firstDifference(shown(onCanvas()), expected(next))).toBeNull();
    });

    it('drops what is painted of the map before and does not show yet', async () => {
      const picture = await snapshotOf(lakeIn());
      // Too slow a clock for a tenth of a second to go by.
      tickingClock(0.5);
      const { asked } = turns;
      const dropped = show(lakeIn('snow'));
      await until(() => turns.asked > asked + 3);
      void hex.restore(hexScene(lakeIn()), picture);
      const count = puts.length;
      await dropped;
      await show(lakeIn());
      expect(puts).toHaveLength(count);
    });

    it('does so too while a map is still looked through for what differs', async () => {
      const picture = await snapshotOf(mountains(33, 76));
      await show(mountains());
      tickingClock(10);
      const dropped = show(mountains(33));
      for (let i = 0; i < 5; i++) await pageTurn();
      void hex.restore(hexScene(mountains(33, 76)), picture);
      await dropped;
      await show(mountains(33, 76));
      expect(firstDifference(shown(onCanvas()), expected(mountains(33, 76)))).toBeNull();
    });

    it('says how many pixels it holds, and cannot be restored once it is disposed of', async () => {
      const picture = await snapshotOf(lakeIn());
      expect(picture.pixelCount).toBe(expected(lakeIn()).width * expected(lakeIn()).height);
      picture.dispose();
      expect(picture.pixelCount).toBe(0);
      expect(() => hex.restore(hexScene(lakeIn()), picture)).toThrow('The snapshot is 0 × ');
    });

    it('is made of a map that is all painted alone', async () => {
      expect(hex.snapshot()).toBeNull();
      tickingClock(30);
      const painting = show(lakeIn());
      await until(() => puts.length > 2);
      expect(hex.snapshot()).toBeNull();
      await painting;
      expect(hex.snapshot()?.pixelCount).toBeGreaterThan(0);
    });

    it('waits for a map that takes on its colours of the night', async () => {
      const neon = letterMap(Array<string>(10).fill('ssssssssssssss'), { s: { kind: 'sea', style: 'cyberpunk' } });
      const over = document.createElement('canvas');
      await hex.setFilters(over, [FILTERS.dawn]);
      expect(await show(neon)).toBe(true);
      expect(hex.snapshot()).not.toBeNull();
      tickingClock(30);
      const count = onCanvas().length;
      const night = hex.setFilters(over, [FILTERS.night]);
      await until(() => onCanvas().length > count);
      expect(hex.snapshot()).toBeNull();
      expect(await night).toBe(true);
      expect(hex.snapshot()).not.toBeNull();
    });

    it('is nothing else than what `snapshot` gave', () => {
      expect(() => hex.restore(hexScene(lakeIn()), canvas as never)).toThrow('what `snapshot` gave');
    });

    it('takes none of another size, and goes on painting', async () => {
      const [small, count] = [await snapshotOf(mountains()), puts.length];
      tickingClock(30);
      const painting = show(lakeIn());
      await until(() => puts.length > count + 2);
      const { width, height } = canvas;
      expect(() => hex.restore(hexScene(lakeIn()), small)).toThrow(`${expected(mountains()).width} × ${expected(mountains()).height} pixels, the picture of the scene ${width} × ${height}`);
      await painting;
      expect(firstDifference(shown(onCanvas()), expected(lakeIn()))).toBeNull();
    });

    it('is all painted anew where it could not be put there', async () => {
      const picture = await snapshotOf(mountains());
      await show(mountains());
      vi.mocked(HTMLCanvasElement.prototype.getContext).mockImplementationOnce(() => { throw new Error('lost'); });
      expect(() => hex.restore(hexScene(mountains()), picture)).toThrow('lost');
      const first = puts.length;
      await show(mountains());
      expect(firstDifference(shown(puts.slice(first)), expected(mountains()))).toBeNull();
    });
  });

  describe('what is in front of somebody', () => {
    /** A bit of everything that stands or floats, with a cell kept clear and some never seen. */
    const crowded = seenAs(letterMap(['mmhhffff', 'mmhfffcc', 'gwggtccc', 'gwwkwwwc', 'ffgrgwss', 'ffgrgwss'], {
      m: 'mountain', h: 'hills', f: 'forest', g: 'grass', c: 'city', t: 'town', w: 'wall', k: 'gate', r: 'road', s: 'snow',
    }, [[5, 0], [4, 2]]), new Set(Array.from({ length: 46 }, (_, i) => i)));
    let front: HTMLCanvasElement;

    beforeEach(() => {
      front = document.createElement('canvas');
    });

    /** What `paintInFront` left on the canvas; null where it says that nothing is there. */
    const frontOf = (box: PixelBox, feet: number) => (hex.paintInFront(front, box, feet) ? puts.at(-1)! : null);

    it('cannot be told from the map it is laid back over, wherever it is, over the edge too', async () => {
      await show(crowded);
      const map = shown(onCanvas());
      let covered = 0;
      for (const box of [{ left: -9, top: -7, right: 60, bottom: 50 }, { left: 40, top: 20, right: 88, bottom: 84 }, { left: 100, top: 60, right: 220, bottom: 170 }]) {
        for (const feet of [-1000, box.top + 20.5, box.bottom]) {
          const { data, width } = frontOf(box, feet) ?? { data: [], width: 0 };
          for (let at = 0; at < data.length; at += 4) {
            if (data[at + 3] === 0) continue;
            covered++;
            const from = ((box.top + Math.floor(at / 4 / width)) * map.width + box.left + at / 4 % width) * 4;
            const share = data[at + 3] / 255;
            for (let k = 0; k < 3; k++) expect(Math.abs(data[at + k] * share + map.data[from + k] * (1 - share) - map.data[from + k])).toBeLessThanOrEqual(2);
          }
        }
      }
      expect(covered).toBeGreaterThan(5000);
    });

    it('is of the map that is there now, a restored one too, and gives its canvas the size of the box', async () => {
      const box = { left: 30, top: 30, right: 46, bottom: 54 };
      expect(frontOf(box, 0)).toBeNull();
      expect({ width: front.width, height: front.height }).toEqual({ width: 16, height: 24 });
      await show(mountains());
      const before = frontOf(box, 0)!.data;
      expect(before.some(part => part > 0)).toBe(true);
      expect(front.getContext('2d')!.globalCompositeOperation).toBe('source-over');
      const snapshot = hex.snapshot()!;
      await show(letterMap(Array<string>(10).fill('w'.repeat(10)), { w: 'lake' }));
      expect(frontOf(box, 0)).toBeNull();
      void hex.restore(hexScene(mountains()), snapshot);
      expect(frontOf(box, 0)!.data).toEqual(before);
      hex.dispose();
      expect(frontOf(box, 0)).toBeNull();
    });

    it('goes by the way up a mountain that they are on, with their feet under the middle of the box', async () => {
      const map = letterMap(['mmmmmmmm', 'mmmmmmmm', 'mmmmmmmm', 'mmrrrrmm', 'mmmmmmmm', 'mmmmmmmm'], { m: 'mountain', r: { kind: 'road', climb: 'natural' } });
      await show(map);
      const land = new Land(hexScene(map));
      const boxAt = (middle: number, feet: number) => ({ left: middle - 8, top: feet - 24, right: middle + 8, bottom: feet });
      const alphasOf = ({ data }: { data: Uint8ClampedArray }) => data.filter((_, at) => at % 4 === 3);
      const hiddenOn = (box: PixelBox, feet: number, onWay: number | null) => alphasOf(frontPainter(land)(box, feet, onWay) ?? emptyPixels(box.right - box.left, box.bottom - box.top));
      const { x: west, y } = centerIn(land.scene, 3 * 8 + 2);
      const feet = Math.round(y * 24);
      // In the first cell of the way and in its last one, each with one side of the box past it.
      for (const middle of [Math.round(west * 24) - 6, Math.round((west + 3) * 24) + 6]) {
        const box = boxAt(middle, feet);
        expect(alphasOf(frontOf(box, feet) ?? emptyPixels(16, 24))).toEqual(hiddenOn(box, feet, y + 1));
        expect(hiddenOn(box, feet, y + 1)).not.toEqual(hiddenOn(box, feet, null));
        // A picture can have room under the feet.
        const lower = { ...box, bottom: feet + 30 };
        expect(alphasOf(frontOf(lower, feet)!)).toEqual(hiddenOn(lower, feet, y + 1));
        expect(hiddenOn(lower, feet, y + 1)).not.toEqual(hiddenOn(lower, feet, null));
        const north = boxAt(middle, feet - 36);
        expect(alphasOf(frontOf(north, feet - 36)!)).toEqual(hiddenOn(north, feet - 36, null));
      }
    });

    it('goes by the bridge that they are on, with their feet under the middle of the box', async () => {
      const map = letterMap(['ggwwwwgg', 'ggwwwwgg', 'rrbbbbrr', 'ggwwwwgg', 'ggwwwwgg'], { g: 'grass', w: 'river', r: 'road', b: 'bridge' });
      await show(map);
      const land = new Land(hexScene(map));
      const { x, y } = centerIn(land.scene, 2 * 8 + 3);
      const [middle, feet] = [x, y].map(at => Math.round(at * 24));
      const box = { left: middle - 8, top: feet - 24, right: middle + 8, bottom: feet };
      const alphasOf = ({ data }: { data: Uint8ClampedArray }) => data.filter((_, at) => at % 4 === 3);
      const [on, off] = (['bridge', null] as const).map(onWay => alphasOf(frontPainter(land)(box, feet, onWay)!));
      expect(alphasOf(frontOf(box, feet)!)).toEqual(on);
      expect(on).not.toEqual(off);
    });

    it('is empty where the map is not painted yet', async () => {
      tickingClock(200);
      const painting = hex.show(hexScene(mountains()));
      await until(() => onCanvas().length > 0);
      const { height } = canvas;
      expect(frontOf({ left: 0, top: height - 40, right: 200, bottom: height }, 0)!.data.some(part => part > 0)).toBe(false);
      await painting;
    });

    it('is asked for in whole pixels, and on a canvas of its own', async () => {
      await show(mountains());
      const box = { left: 0, top: 0, right: 16, bottom: 24 };
      for (const wrong of [{ ...box, left: 0.5 }, { ...box, right: 0 }, { ...box, top: 24 }, { ...box, bottom: NaN }]) expect(() => hex.paintInFront(front, wrong, 24)).toThrow('whole pixels');
      for (const feet of [NaN, Infinity]) expect(() => hex.paintInFront(front, box, feet)).toThrow('feet');
      expect(() => hex.paintInFront(canvas, box, 24)).toThrow('another canvas');
      expect(canvas.width).toBe(pictureSize(hexScene(mountains())).width);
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
      hex = new HexCanvas(canvas, {
        onWater: box => {
          told.push(box);
          lastPieces.push(puts.length);
        },
      });
      await show(lakeIn());
      expect(told).toEqual([expectedWater(lakeIn()).box]);
      expect(lastPieces).toEqual([puts.length]);
      const canvases = waves();
      expect(await hex.paintWater(canvases)).toBe(true);
      expectFrames(canvases, lakeIn());
    });

    it('moves over a restored map as over a painted one, and that of the one before is cleared', async () => {
      await show(lakeIn('grass', 'www'));
      const old = waves();
      await hex.paintWater(old);
      const picture = await snapshotOf(lakeIn());
      told = [];
      void hex.restore(hexScene(lakeIn()), picture);
      expect(told).toEqual([expectedWater(lakeIn()).box]);
      expect(old.map(({ width }) => width)).toEqual([0, 0, 0]);
      const canvases = waves();
      expect(await hex.paintWater(canvases)).toBe(true);
      expectFrames(canvases, lakeIn());
    });

    const isByLake = (col: number, row: number) => col >= LAKE.col - 1 && col <= LAKE.col + 4 && Math.abs(row - LAKE.row) <= 1;
    it.each([
      ['a map without water', () => lakeIn('grass', '')],
      ['one without water ever seen', () => seenAs(lakeIn(), new Set([...Array(SIZE * SIZE).keys()].filter(i => !isByLake(i % SIZE, Math.floor(i / SIZE)))))],
      ['one with cells too small for waves', () => letterMap(['w'.repeat(700)], { w: 'sea' })],
    ])('is none on %s', async (_case, map) => {
      await show(map());
      expect(told).toEqual([null]);
      expect(await hex.paintWater(waves())).toBe(false);
    });

    it('is cleared before the picture changes, without a word, and told anew once that is done', async () => {
      await show(lakeIn());
      const old = waves();
      await hex.paintWater(old);
      told = [];
      const count = puts.length;
      tickingClock(30);
      const next = lakeIn('snow', 'www');
      const painting = show(next);
      await until(() => puts.length > count);
      expect(told).toEqual([]);
      expect(old.map(({ width }) => width)).toEqual([0, 0, 0]);
      expect(await hex.paintWater(waves())).toBe(false);
      vi.mocked(performance.now).mockRestore();
      await painting;
      expect(told).toEqual([expectedWater(next).box]);
      const canvases = waves();
      expect(await hex.paintWater(canvases)).toBe(true);
      expectFrames(canvases, next);
    });

    /** A lake with two cells of forest far from it, or nearer by one with every step. */
    const wooded = (step: number, lake = 'wwww'): HexMap => {
      const map = lakeIn('grass', lake);
      return { ...map, looks: [...map.looks, 'forest'], cells: Array.from(map.cells, (look, cell) => (cell === step || cell === step + 1 ? map.looks.length : look)) };
    };

    it.each<[string, HexMap, HexMap]>([
      ['changed far from the water', lakeIn(), wooded(0)],
      ['whose lake was filled in', lakeIn(), lakeIn('grass', '')],
      ['that had no water before either', lakeIn('grass', ''), wooded(0, '')],
      ['that got a lake', lakeIn('grass', ''), lakeIn()],
    ])('is told once of a map %s, and painted waves are empty from its start', async (_case, before, after) => {
      await show(before);
      const old = waves();
      const hadWater = await hex.paintWater(old);
      told = [];
      const count = puts.length;
      const painting = show(after);
      await until(() => puts.length > count);
      if (hadWater) expect(old.map(({ width }) => width)).toEqual([0, 0, 0]);
      await painting;
      expect(told).toEqual([movingBox(new Land(hexScene(after)))]);
    });

    it('is told once, with the last map, however fast one follows on another', async () => {
      await show(lakeIn());
      told = [];
      tickingClock(30);
      const all: Promise<boolean>[] = [];
      for (let step = 0; step < 6; step++) {
        const count = puts.length;
        all.push(show(wooded(step, step % 2 ? 'www' : '')));
        await until(() => puts.length > count);
      }
      expect(await Promise.all(all)).toEqual([false, false, false, false, false, true]);
      expect(told).toEqual([expectedWater(wooded(5, 'www')).box]);
    });

    it('is not painted while the map goes on changing', async () => {
      const canvases = waves();
      const isPainted = () => canvases.every(wave => puts.some(put => put.canvas === wave));
      for (const kind of ['grass', 'snow', 'grass'] as const) {
        await show(lakeIn(kind));
        void hex.paintWater(canvases);
        await new Promise(resolve => setTimeout(resolve, 150));
        expect(isPainted()).toBe(false);
      }
      await until(isPainted);
    });

    it('goes on through a map that shows the same', async () => {
      await show(lakeIn());
      const canvases = waves();
      const moving = hex.paintWater(canvases);
      await show(lakeIn());
      expect(await moving).toBe(true);
      expect(told).toHaveLength(1);
      expectFrames(canvases, lakeIn());
    });

    it('can be cleared half painted, and starts anew after', async () => {
      await show(lakeIn());
      const canvases = waves();
      tickingClock(30);
      const moving = hex.paintWater(canvases);
      const count = puts.length;
      await until(() => puts.length > count);
      hex.clearWater();
      expect(canvases.map(({ width }) => width)).toEqual([0, 0, 0]);
      expect(await moving).toBe(false);
      const again = waves();
      expect(await hex.paintWater(again)).toBe(true);
      expectFrames(again, lakeIn());
    });
  });
});
