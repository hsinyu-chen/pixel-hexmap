// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { pageTurn } from '../page-turn.js';
import { FakeGpu } from '../testing/fake-gpu.js';
import { mockCanvases, type CanvasPut } from '../testing/mock-canvases.js';
import { drawFloor, type FloorPicture } from './draw-floor.js';
import { FloorLights } from './floor-lights.js';
import { housePlan } from './house.js';

const PLAN = housePlan({ rooms: [{ id: 'hall', kind: 'hall' }, { id: 'kitchen', kind: 'kitchen' }, { id: 'cellar', kind: 'storage', floor: -1 }] });
const [GROUND, CELLAR] = [0, -1].map(floor => drawFloor(PLAN, floor));

let puts: readonly CanvasPut[];
let gpu: FakeGpu;
let glow: HTMLCanvasElement;
let lights: FloorLights;

beforeEach(() => {
  puts = mockCanvases();
  gpu = new FakeGpu();
  glow = document.createElement('canvas');
  lights = new FloorLights();
});

afterEach(async () => {
  lights.dispose();
  // The next test asks for a device of its own.
  gpu.lose();
  await pageTurn();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Whether the lights of `picture` and no others were the last that were drawn. */
function expectShown({ lights: { width, height, data } }: FloorPicture): void {
  expect([glow.width, glow.height]).toEqual([width, height]);
  const { source } = gpu.copied!;
  const put = puts.filter(({ canvas }) => canvas === source).at(-1)!;
  expect([put.left, put.top, put.width, put.height]).toEqual([0, 0, width, height]);
  const isLit = (bytes: Uint8ClampedArray) => bytes.filter((_, i) => bytes[i - i % 4 + 3] > 0);
  expect(isLit(data).length).toBeGreaterThan(0);
  expect(isLit(put.data)).toEqual(isLit(data));
  expect(put.data.filter((_, i) => i % 4 === 3)).toEqual(data.filter((_, i) => i % 4 === 3));
}
const isEmpty = () => !gpu.configured.has(glow) && gpu.textures === 0;

it('shows the lights of one picture after the other, three times as bright unless it is told', async () => {
  lights.show(GROUND);
  expect(await lights.setHdrLights(glow)).toBe(true);
  expect(gpu.brightness).toBe(3);
  expectShown(GROUND);
  lights.show(CELLAR);
  expectShown(CELLAR);
  expect(await lights.setHdrLights(glow, { brightness: 5 })).toBe(true);
  expect(gpu.brightness).toBe(5);
});

it('waits for a picture, and is empty without one or without a light in it', async () => {
  expect(await lights.setHdrLights(glow)).toBe(true);
  expect(isEmpty()).toBe(true);
  lights.show(GROUND);
  expect(isEmpty()).toBe(false);
  lights.show({ ...GROUND, lights: { ...GROUND.lights, data: new Uint8ClampedArray(GROUND.lights.data.length) } });
  expect(isEmpty()).toBe(true);
  lights.show(GROUND);
  lights.show(null);
  expect(isEmpty()).toBe(true);
});

it('takes them off the canvas for null, and at the end', async () => {
  lights.show(GROUND);
  await lights.setHdrLights(glow);
  expect(await lights.setHdrLights(null)).toBe(false);
  expect(isEmpty()).toBe(true);
  await lights.setHdrLights(glow);
  expect(isEmpty()).toBe(false);
  lights.dispose();
  expect(isEmpty()).toBe(true);
});

it('shows none on a screen without HDR, and refuses a brightness that is none', async () => {
  gpu.screen.matches = false;
  lights.show(GROUND);
  expect(await lights.setHdrLights(glow)).toBe(false);
  expect(isEmpty()).toBe(true);
  await expect(lights.setHdrLights(glow, { brightness: 0 })).rejects.toThrow('brightness');
});
