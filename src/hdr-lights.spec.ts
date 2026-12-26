// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { hdrOf } from './hdr-lights.js';
import { HexCanvas } from './hex-canvas.js';
import type { HexMap } from './hex-map.js';
import { hexScene, pictureSize, wholeBox } from './hex-scene.js';
import { FILTERS, daylight, type MapFilter } from './map-filter.js';
import { pageTurn } from './page-turn.js';
import { letterMap } from './testing/letter-map.js';
import { mockCanvases, type CanvasPut } from './testing/mock-canvases.js';
import { joinedPicture } from './testing/picture-compare.js';
import { regionPainter } from './tile-filter.js';
import { Land } from './tile-land.js';
import { mapPainter } from './tile-paint.js';

const { night, dusk, remembered } = FILTERS;
const LOOKS = { g: 'grass', c: { kind: 'city', style: 'cyberpunk' }, t: 'town', l: { kind: 'river', style: 'infernal' } } as const;
const MAP = letterMap(['gggccg??', 'gtgccg??', 'gtllgg??', 'gggllg??', 'ggggll??'], LOOKS);
const WIDER = letterMap(['gggccgt?', 'gtgccgt?', 'gtllggg?', 'gggllgg?', 'ggggll??'], LOOKS);
const LARGER = letterMap(Array(8).fill('ggtcclgggg') as string[], LOOKS);
const MEADOW = letterMap(['gggggggg', 'gggggggg', 'gggggggg', 'gggggggg', 'gggggggg'], LOOKS);
const veil = (cells: readonly number[]): MapFilter => ({ ...remembered, cells });

describe('hdrOf', () => {
  const at = { isHdrScreen: true, mostAlong: 8192, size: { width: 300, height: 200 }, shines: true };

  it.each([
    ['all is there', {}, true, true],
    ['nothing shines, as by day', { shines: false }, true, false],
    ['the screen has no HDR', { isHdrScreen: false }, false, false],
    ['nothing can draw it', { mostAlong: 0 }, false, false],
    ['the map is as large as can be', { size: { width: 8192, height: 10 } }, true, true],
    ['the map is too large', { size: { width: 10, height: 8193 } }, false, false],
  ])('where %s', (_case, other, isOn, isDrawn) => {
    expect(hdrOf({ ...at, ...other })).toEqual({ isOn, isDrawn });
  });
});

/** As much of WebGPU as is used here: what it is given, in order, and what shows. */
class FakeGpu {
  /** The most pixels along a side; the mode a canvas is configured in shows in what it says of that only where it `knowsModes`. */
  most = 8192;
  knowsModes = true;
  /** What throws. */
  broken: 'configure' | 'copy' | null = null;
  asked = 0;
  drawn = 0;
  brightness = 0;
  /** Of the last copy to a texture: from where, and its size. */
  copied: { readonly source: HTMLCanvasElement; readonly origin: readonly number[]; readonly size: readonly number[] } | null = null;
  textures = 0;
  readonly configured = new Set<HTMLCanvasElement>();
  private readonly contexts = new Map<HTMLCanvasElement, unknown>();
  private loses: () => void = () => undefined;
  adapter: () => Promise<unknown> = () => Promise.resolve({ limits: { maxTextureDimension2D: this.most }, requestDevice: () => Promise.resolve(this.device()) });

  requestAdapter(): Promise<unknown> {
    this.asked++;
    return this.adapter();
  }

  lose(): void {
    this.loses();
  }

  contextOf(canvas: HTMLCanvasElement): unknown {
    let mode: string | undefined;
    const context = this.contexts.get(canvas) ?? {
      configure: ({ toneMapping }: { toneMapping: { mode: string } }) => {
        if (this.broken === 'configure') throw new TypeError('format');
        mode = this.knowsModes ? toneMapping.mode : undefined;
        this.configured.add(canvas);
      },
      unconfigure: () => this.configured.delete(canvas),
      getConfiguration: () => ({ toneMapping: mode && { mode } }),
      getCurrentTexture: () => {
        if (!this.configured.has(canvas)) throw new Error('The canvas is not configured.');
        return { createView: () => ({}) };
      },
    };
    this.contexts.set(canvas, context);
    return context;
  }

  private device(): unknown {
    return {
      lost: new Promise<void>(resolve => { this.loses = resolve; }),
      createShaderModule: () => ({}),
      createRenderPipeline: () => ({ getBindGroupLayout: () => ({}) }),
      createBuffer: () => ({}),
      createBindGroup: () => ({}),
      createTexture: ({ size: [width, height] }: { size: number[] }) => {
        this.textures++;
        return { width, height, createView: () => ({}), destroy: () => this.textures-- };
      },
      createCommandEncoder: () => ({ beginRenderPass: () => ({ setPipeline: () => undefined, setBindGroup: () => undefined, draw: () => this.drawn++, end: () => undefined }), finish: () => ({}) }),
      queue: {
        copyExternalImageToTexture: ({ source, origin }: { source: HTMLCanvasElement; origin: number[] }, _to: unknown, size: number[]) => {
          if (this.broken === 'copy') throw new Error('memory');
          this.copied = { source, origin, size };
        },
        writeBuffer: (_buffer: unknown, _at: number, [brightness]: Float32Array) => { this.brightness = brightness; },
        submit: () => undefined,
      },
    };
  }
}

describe('setHdrLights', () => {
  let puts: CanvasPut[];
  let gpu: FakeGpu;
  let screen: EventTarget & { matches: boolean };
  let [canvas, over, glow]: HTMLCanvasElement[] = [];
  let hex: HexCanvas;

  beforeEach(() => {
    puts = mockCanvases();
    const flat = vi.mocked(HTMLCanvasElement.prototype.getContext).getMockImplementation() as unknown as (this: HTMLCanvasElement) => unknown;
    const kinds = new WeakMap<HTMLCanvasElement, string>();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
      if ((kinds.get(this) ?? kind) !== kind) return null;
      kinds.set(this, kind);
      return (kind === 'webgpu' ? gpu.contextOf(this) : flat.call(this)) as never;
    } as never);
    gpu = new FakeGpu();
    vi.stubGlobal('navigator', { gpu });
    screen = Object.assign(new EventTarget(), { matches: true });
    vi.spyOn(window, 'matchMedia').mockImplementation(() => screen as unknown as MediaQueryList);
    [canvas, over, glow] = Array.from({ length: 3 }, () => document.createElement('canvas'));
    hex = new HexCanvas(canvas);
  });

  afterEach(async () => {
    hex.dispose();
    // The next test asks for a device of its own.
    gpu.lose();
    await pageTurn();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const show = (map: HexMap) => hex.show(hexScene(map));
  const lay = (...filters: readonly (MapFilter | null)[]) => hex.setFilters(over, filters);
  const turnScreen = async (matches: boolean) => {
    screen.matches = matches;
    screen.dispatchEvent(new Event('change'));
    await vi.dynamicImportSettled();
    for (let i = 0; i < 5; i++) await pageTurn();
  };
  const isEmpty = () => !gpu.configured.has(glow) && gpu.textures === 0;

  /** By pixel, what the lights over `map` are to be, their colours times their alpha, from 0 to 255. */
  function lightsOf(map: HexMap, filters: readonly MapFilter[]): Float32Array {
    const land = new Land(hexScene(map));
    const whole = wholeBox(land.scene);
    const { lights, shining, unseen } = mapPainter(land)(whole);
    const regions = filters.map(filter => (filter.cells ? regionPainter(land, filter)(whole) : null));
    const out = new Float32Array(whole.right * whole.bottom * 4);
    for (let at = 0; at < out.length; at += 4) {
      const hide = (share: number) => { for (let k = 0; k < 4; k++) out[at + k] *= 1 - share; };
      const add = (from: { readonly data: Uint8ClampedArray } | null, strength: number) => {
        const share = from ? from.data[at + 3] / 255 * strength : 0;
        hide(share);
        for (let k = 0; k < 4; k++) out[at + k] += (k < 3 ? from?.data[at + k] ?? 0 : 255) * share;
      };
      filters.forEach(({ opacity, lights: strength = 0, cells }, i) => {
        if (cells) return hide((regions[i]?.data[at + 3] ?? 0) / 255);
        hide(opacity);
        add(shining, 0.7 * strength);
        add(lights, strength);
      });
      hide((unseen?.data[at + 3] ?? 0) / 255);
    }
    return out;
  }

  function expectLights(map: HexMap, ...filters: readonly MapFilter[]): void {
    const { source } = gpu.copied!;
    expect({ width: source.width, height: source.height }).toEqual(pictureSize(hexScene(map)));
    expect([glow.width, glow.height]).toEqual([source.width, source.height]);
    const { data } = joinedPicture(source, puts.filter(put => put.canvas === source && put.left + put.width <= source.width && put.top + put.height <= source.height));
    const goal = lightsOf(map, filters);
    let most = 0;
    for (let i = 0; i < data.length; i++) most = Math.max(most, Math.abs((i % 4 === 3 ? data[i] : data[i] * data[i - i % 4 + 3] / 255) - goal[i]));
    expect(most).toBeLessThan(2);
    expect(isEmpty()).toBe(false);
  }

  it.each<[string, readonly MapFilter[]]>([
    ['the night', [night]],
    ['dusk', [dusk]],
    ['a region under the night, and fog over it', [veil([0, 1, 2, 3]), night, veil([3, 4, 11, 12]), veil([4])]],
    ['two filters with lights', [dusk, { ...night, lights: 0.6 }]],
  ])('draws what shines through %s, as far as those over it and the dark let it', async (_case, filters) => {
    await show(MAP);
    await lay(...filters);
    expect(await hex.setHdrLights(glow)).toBe(true);
    expect(gpu.brightness).toBe(3);
    expectLights(MAP, ...filters);
  });

  it('goes on with the next filters and maps, and copies only what changed of them', async () => {
    void lay(night, veil([1, 2, 3]));
    expect(await hex.setHdrLights(glow, { brightness: 5 })).toBe(true);
    expect(isEmpty()).toBe(true);
    await show(MAP);
    expect(gpu.brightness).toBe(5);
    expectLights(MAP, night, veil([1, 2, 3]));
    await lay(dusk);
    expectLights(MAP, dusk);
    await show(WIDER);
    expect(gpu.copied!.origin[0]).toBeGreaterThan(canvas.width / 4);
    expectLights(WIDER, dusk);
    const picture = hex.snapshot()!;
    await show(LARGER);
    expectLights(LARGER, dusk);
    await hex.restore(hexScene(WIDER), picture);
    expectLights(WIDER, dusk);
  });

  it('is empty by day, and where nothing shines, and gives its memory back', async () => {
    const made = vi.spyOn(document, 'createElement');
    await show(MAP);
    await lay(night);
    await hex.setHdrLights(glow);
    expect(isEmpty()).toBe(false);
    const { source } = gpu.copied!;
    expect(made.mock.results.some(({ value }) => value === source)).toBe(true);
    await lay(daylight(12));
    expect(isEmpty()).toBe(true);
    expect(source.width).toBe(0);
    expect(await hex.setHdrLights(glow)).toBe(true);
    await lay({ ...night, lights: 0 });
    expect(isEmpty()).toBe(true);
    await lay(night);
    expectLights(MAP, night);
    await show(letterMap(['gg', 'gg'], LOOKS));
    expect(isEmpty()).toBe(true);
    expect([glow.width, glow.height]).toEqual([canvas.width, canvas.height]);
    await show(MEADOW);
    expect(isEmpty()).toBe(true);
  });

  it('changes ten times a second without painting anything of the map', async () => {
    await show(MAP);
    await lay(night);
    await hex.setHdrLights(glow);
    const [from, { drawn, textures }] = [puts.length, gpu];
    for (let i = 0; i < 10; i++) void lay(daylight(20 - i / 10));
    expect(gpu.drawn).toBe(drawn + 10);
    expect(gpu.textures).toBe(textures);
    expect(new Set(puts.slice(from).map(put => put.canvas))).toEqual(new Set([over, gpu.copied!.source]));
    expectLights(MAP, daylight(19.1)!);
  });

  it('follows the screen, and loads and asks for nothing until that has HDR', async () => {
    screen.matches = false;
    await show(MAP);
    await lay(night);
    expect(await hex.setHdrLights(glow)).toBe(false);
    expect(gpu.asked).toBe(0);
    await turnScreen(true);
    expectLights(MAP, night);
    await turnScreen(false);
    expect(isEmpty()).toBe(true);
    await lay(dusk);
    expect(isEmpty()).toBe(true);
    await turnScreen(true);
    expectLights(MAP, dusk);
    expect(gpu.asked).toBe(1);
    await hex.setHdrLights(null);
    await turnScreen(true);
    expect(isEmpty()).toBe(true);
  });

  it.each<[string, () => void]>([
    ['without WebGPU', () => vi.stubGlobal('navigator', {})],
    ['without a graphics card', () => { gpu.adapter = () => Promise.resolve(null); }],
    ['with a card that gives no device', () => { gpu.adapter = () => Promise.resolve({ limits: { maxTextureDimension2D: 1 }, requestDevice: () => Promise.reject(new Error('no')) }); }],
    ['that does not know extended tone mapping', () => { gpu.knowsModes = false; }],
    ['whose card takes no picture as large', () => { gpu.most = 50; }],
    ['that does not take the canvas as it is to be', () => { gpu.broken = 'configure'; }],
    ['whose card cannot take the lights', () => { gpu.broken = 'copy'; }],
  ])('leaves the canvas empty in a browser %s', async (_case, set) => {
    set();
    await show(MAP);
    await lay(night);
    expect(await hex.setHdrLights(glow)).toBe(false);
    expect(isEmpty()).toBe(true);
    await lay(dusk);
    expect(isEmpty()).toBe(true);
  });

  it('leaves the map and its filters as they are when the graphics card fails later on, until it is called again', async () => {
    await show(MAP);
    await lay(night);
    await hex.setHdrLights(glow);
    gpu.broken = 'copy';
    expect(await lay(dusk)).toBe(true);
    expect(await show(WIDER)).toBe(true);
    expect(isEmpty()).toBe(true);
    gpu.broken = null;
    expect(await hex.setHdrLights(glow)).toBe(true);
    expectLights(WIDER, dusk);
  });

  it('gets another device once when it loses one, and gives up after that until it is called again', async () => {
    await show(MAP);
    await lay(night);
    await hex.setHdrLights(glow);
    const settled = async () => {
      gpu.lose();
      for (let i = 0; i < 5; i++) await pageTurn();
    };
    await settled();
    expect(gpu.asked).toBe(2);
    expectLights(MAP, night);
    await settled();
    expect(gpu.asked).toBe(2);
    expect(gpu.configured.has(glow)).toBe(false);
    await lay(dusk);
    expect(await hex.setHdrLights(glow)).toBe(true);
    expect(gpu.asked).toBe(3);
    expectLights(MAP, dusk);
  });

  it('is only what the last call says, and one that another ended resolves to false', async () => {
    await show(MAP);
    await lay(night);
    const other = document.createElement('canvas');
    const all = [hex.setHdrLights(glow), hex.setHdrLights(other), hex.setHdrLights(glow, { brightness: 2 })];
    expect(await Promise.all(all)).toEqual([false, false, true]);
    expect(gpu.brightness).toBe(2);
    expect(gpu.configured).toEqual(new Set([glow]));
    expect(gpu.asked).toBe(1);
    expect(await hex.setHdrLights(other)).toBe(true);
    expect(gpu.configured).toEqual(new Set([other]));
    expect(await Promise.all([hex.setHdrLights(glow), hex.setHdrLights(null)])).toEqual([false, false]);
    expect(isEmpty()).toBe(true);
  });

  it('keeps the canvas as it is until the new brightness shows', async () => {
    await show(MAP);
    await lay(night);
    await hex.setHdrLights(glow);
    void hex.setHdrLights(glow, { brightness: 4 });
    expect([gpu.brightness, isEmpty()]).toEqual([4, false]);
  });

  it('goes with `dispose`, also while it is still being made', async () => {
    await show(MAP);
    await lay(night);
    await hex.setHdrLights(glow);
    const { source } = gpu.copied!;
    hex.dispose();
    expect([isEmpty(), source.width]).toEqual([true, 0]);
    expect(await hex.setHdrLights(glow)).toBe(false);
    hex = new HexCanvas(document.createElement('canvas'));
    const asking = hex.setHdrLights(document.createElement('canvas'));
    hex.dispose();
    expect(await asking).toBe(false);
    await turnScreen(true);
    expect(gpu.configured.size).toBe(0);
  });

  it('says what is wrong with the canvas and the brightness, and leaves the lights as they are', async () => {
    await show(MAP);
    await lay(night);
    await hex.setHdrLights(glow);
    const used = document.createElement('canvas');
    used.getContext('2d');
    await expect(hex.setHdrLights(used)).rejects.toThrow('a canvas of their own that nothing was drawn on');
    for (const taken of [canvas, over]) await expect(hex.setHdrLights(taken)).rejects.toThrow('another canvas than the map and its filters');
    await expect(hex.setFilters(glow, [night])).rejects.toThrow('another canvas');
    for (const brightness of [0.5, NaN, Infinity, -1]) await expect(hex.setHdrLights(glow, { brightness })).rejects.toThrow(`\`brightness\` is ${brightness}`);
    expectLights(MAP, night);
  });
});
