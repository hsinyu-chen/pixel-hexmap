// @vitest-environment happy-dom
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { UNSEEN, centerOf, daylight } from 'pixel-hexmap';
import { WATER_CANVASES, hexScene, paintMap, type Pixels } from 'pixel-hexmap/draw';
import { LOOK_PROMPTS, mapPrompt } from 'pixel-hexmap/prompt';
import { firstDifference, joinedPicture, mockCanvases, type CanvasPut } from 'pixel-hexmap/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ISLAND, VILLAGE } from '../examples/maps.ts';
import { PARTS_ANSWER } from '../src/testing/look-answers.ts';
import { CASTLE_ANSWER } from '../src/testing/map-answers.ts';

/** Painting the island takes a slow machine many seconds. */
const PATIENCE = { timeout: 50_000 };

describe('the examples', () => {
  let puts: CanvasPut[];

  beforeEach(() => {
    puts = mockCanvases();
  });

  afterEach(() => {
    vi.restoreAllMocks();
    document.body.replaceChildren();
  });

  const shownOn = (canvas: HTMLCanvasElement): Pixels => joinedPicture(canvas, puts.filter(put => put.canvas === canvas));

  it('browser: puts a map on a canvas of the page', async () => {
    await import('../examples/browser.ts');
    const canvas = document.querySelector('body > canvas') as HTMLCanvasElement;
    expect([canvas.width, canvas.height]).toEqual([12.5 * 24, 8.5 * 24]);
    expect(shownOn(canvas).data.every((value, i) => i % 4 !== 3 || value === 255)).toBe(true);
  });

  it('node: writes a map to a PNG file', async () => {
    const before = process.cwd();
    const folder = mkdtempSync(join(tmpdir(), 'pixel-hexmap-'));
    process.chdir(folder);
    try {
      await import('../examples/node.ts');
    } finally {
      process.chdir(before);
    }
    const { width, height } = PNG.sync.read(readFileSync(join(folder, 'map.png')));
    expect([width, height]).toEqual([10.5 * 24, 7.5 * 24]);
  });

  it('looks: has a recipe without problems and a map with it', async () => {
    const { problems, scene } = await import('../examples/looks.ts');
    expect(problems).toEqual([]);
    expect(paintMap(scene).width).toBe(3.5 * 24);
  });

  it('model: asks for a look and for a map, reads them from between other words and draws them', async () => {
    const said = (answer: object) => Response.json({ choices: [{ message: { content: `Here it is:\n\`\`\`json\n${JSON.stringify(answer)}\n\`\`\`` } }] });
    const send = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(said(PARTS_ANSWER)).mockResolvedValueOnce(said(CASTLE_ANSWER));
    const log = vi.spyOn(console, 'log').mockReturnValue();
    const { glass, planned, scene, winter } = await import('../examples/model.ts');
    expect(send.mock.calls.map(([url]) => url)).toEqual(Array(2).fill('http://localhost:8080/v1/chat/completions'));
    const [forLook, forMap] = send.mock.calls.map(([, init]) => JSON.parse(init?.body as string) as unknown);
    const asked = ({ system, schema }: { system: string; schema: object }, content: string) => ({
      max_tokens: 4096, messages: [{ content: system }, { content }], response_format: { type: 'json_schema', json_schema: { schema } },
    });
    expect(forLook).toMatchObject(asked(LOOK_PROMPTS.parts, 'Terrain: Glass desert\nSand melted into glass that glows at night.'));
    expect(glass?.recipe.props).toHaveLength(3);
    expect(glass?.description).toBe(PARTS_ANSWER.look);
    expect(paintMap(scene).width).toBe(3.5 * 24);
    expect(forMap).toMatchObject(asked(mapPrompt({ cols: 32, rows: 20 }), 'A snowy plain with a lone castle in the north-east corner. A road runs from the castle to a small town in the south-west.'));
    expect(log).toHaveBeenCalledWith(CASTLE_ANSWER.plan);
    expect(planned?.map.looks).toEqual(expect.arrayContaining(['snow', 'structure', 'road', 'town']));
    expect(paintMap(winter!).width).toBe(32.5 * 24);
  });

  it('style: draws a map in a style of its own', async () => {
    const { scene } = await import('../examples/style.ts');
    expect(paintMap(scene).width).toBe(16.5 * 24);
  });

  it('random: makes a map, and one with biomes of its own', async () => {
    const { biomes, foodAt, island, map, rivers, roads, scene, towns } = await import('../examples/random.ts');
    expect(paintMap(scene).width).toBe(40.5 * 24);
    expect(towns.length).toBeGreaterThan(1);
    expect([...rivers, ...roads].flat().every(cell => cell < map.cells.length)).toBe(true);
    const used = new Set(island.cells);
    expect(biomes.filter((_, i) => !used.has(i))).toEqual([]);
    expect(new Set(island.cells.map((_, cell) => foodAt(cell)))).toEqual(new Set([0, 1, 2, 5, 3, 6]));
  });

  it('fog: hides what was not seen', async () => {
    const { lastSeen, picture, scene } = await import('../examples/fog.ts');
    expect(scene.terrain.filter(terrain => terrain === UNSEEN)).toHaveLength(13);
    expect([lastSeen(1), lastSeen(14)]).toEqual([[0, 1, 11], [0]]);
    const greenIn = (col: number) => picture.data[(Math.floor(0.6 * 24) * picture.width + Math.floor((col + 0.5) * 24)) * 4 + 1];
    expect(greenIn(1)).toBeGreaterThan(greenIn(0));
  });

  it('filters: shows the map in the evening, and goes on into the night', async () => {
    const { clock, land, over } = await import('../examples/filters.ts');
    expect([over.width, over.height]).toEqual([land.width, land.height]);
    const strengthOf = () => shownOn(over).data[3];
    const evening = daylight(17.05)!.opacity * 255;
    await vi.waitFor(() => expect(strengthOf()).toBeGreaterThan(evening), PATIENCE);
    clearInterval(clock);
  });

  it('hdr: offers the lights on a screen with HDR alone, over the filters', async () => {
    const hdrScreen = Object.assign(new EventTarget(), { matches: true });
    vi.spyOn(window, 'matchMedia').mockReturnValue(hdrScreen as unknown as MediaQueryList);
    const { box, glow, light, option } = await import('../examples/hdr.ts');
    const { clock, frame, over } = await import('../examples/filters.ts');
    clearInterval(clock);
    expect([...frame.children].slice(-2)).toEqual([over, glow]);
    expect([option.hidden, box.checked]).toEqual([false, true]);
    // There is no WebGPU here.
    expect(await light()).toBe(false);
    hdrScreen.matches = false;
    hdrScreen.dispatchEvent(new Event('change'));
    expect(option.hidden).toBe(true);
  });

  it('places: stands a picture on the cell of each place, inside the map', async () => {
    const { frame, map, places } = await import('../examples/places.ts');
    const [land, ...pictures] = [...frame.querySelectorAll('canvas')];
    expect([land.width, land.height]).toEqual([(map.cols + 0.5) * 24, (map.rows + 0.5) * 24]);
    expect(pictures).toHaveLength(places.length);
    for (const picture of pictures) {
      const [left, top] = [parseInt(picture.style.left), parseInt(picture.style.top)];
      expect(left).toBeGreaterThanOrEqual(0);
      expect(left + picture.width).toBeLessThanOrEqual(land.width);
      expect(top).toBeGreaterThanOrEqual(0);
      expect(top + picture.height).toBeLessThanOrEqual(land.height);
      expect(new Set(shownOn(picture).data).size).toBeGreaterThan(4);
    }
  });

  it('snapshots: shows a map from before in one go, and keeps none that a newer one ended', async () => {
    const { canvas, snapshots, show } = await import('../examples/snapshots.ts');
    const ended = { ...ISLAND, gridLines: true };
    await Promise.all([show(ended), show(VILLAGE)]);
    await show(ISLAND);
    // The picture, and as much again for its lit windows.
    expect([...snapshots.values()].map(({ pixelCount }) => pixelCount)).toEqual([VILLAGE, ISLAND].map(({ cols, rows }) => (cols + 0.5) * (rows + 0.5) * 24 * 24));
    const before = puts.length;
    await show(VILLAGE);
    const again = puts.slice(before).filter(put => put.canvas === canvas);
    expect(again).toHaveLength(1);
    expect(firstDifference(joinedPicture(canvas, again), paintMap(hexScene(VILLAGE)))).toBeNull();
  });

  it('snapshots: keeps the whole of a map that is shown again before it is painted', async () => {
    const { canvas, snapshots, show } = await import('../examples/snapshots.ts');
    const twice = { ...ISLAND, style: 'xianxia' as const };
    snapshots.clear();
    const first = show(twice);
    const second = show(twice);
    await first;
    expect(snapshots.size).toBe(0);
    await second;
    expect(snapshots.size).toBe(1);
    expect(firstDifference(shownOn(canvas), paintMap(hexScene(twice)))).toBeNull();
  });

  it('moving water: paints the frames over the map, and paints anew what a click changes', async () => {
    const { canvas, cells, frame, painter, waves } = await import('../examples/moving-water.ts');
    expect([...frame.children]).toEqual([canvas, ...waves]);
    const arePainted = (from = 0) => expect(waves.filter(wave => wave.width > 0 && puts.slice(from).some(put => put.canvas === wave))).toHaveLength(WATER_CANVASES);
    await vi.waitFor(() => arePainted(), PATIENCE);
    expect(firstDifference(shownOn(canvas), paintMap(hexScene(ISLAND)))).toBeNull();

    const cell = 2 * ISLAND.cols + 3;
    const { x, y } = centerOf(ISLAND, cell);
    vi.spyOn(canvas, 'clientWidth', 'get').mockReturnValue(canvas.width / 2);
    vi.spyOn(canvas, 'clientHeight', 'get').mockReturnValue(canvas.height / 2);
    const click = new MouseEvent('click');
    Object.assign(click, { offsetX: x * 12, offsetY: y * 12 });
    canvas.dispatchEvent(click);
    const changed = { ...ISLAND, cells: ISLAND.cells.map((look, i) => (i === cell ? ISLAND.looks.indexOf('forest') : look)) };
    const expected = paintMap(hexScene(changed));
    expect(cells).toEqual(changed.cells);
    await vi.waitFor(() => expect(firstDifference(shownOn(canvas), expected)).toBeNull(), PATIENCE);
    await vi.waitFor(() => arePainted(puts.map(put => put.canvas).lastIndexOf(canvas)), PATIENCE);
    painter.dispose();
  });
});
