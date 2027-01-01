// @vitest-environment happy-dom
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { UNSEEN, cellAt, centerOf, daylight } from 'pixel-hexmap';
import { WATER_CANVASES, hexScene, paintMap, type Pixels } from 'pixel-hexmap/draw';
import { LOOK_PROMPTS, housePrompt, mapPrompt, scopeFromAnswer, scopePrompt, worldPrompt } from 'pixel-hexmap/prompt';
import { closerCells, closerTown, type CloserCells } from 'pixel-hexmap/random';
import { missingWays } from 'pixel-hexmap/rooms';
import { firstDifference, joinedPicture, mockCanvases, type CanvasPut } from 'pixel-hexmap/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ISLAND, VILLAGE } from '../examples/maps.ts';
import { fakeFrames, firePointer, fireWheel } from '../src/testing/fake-gestures.ts';
import { INN_ANSWER } from '../src/testing/house-answers.ts';
import { PARTS_ANSWER } from '../src/testing/look-answers.ts';
import { CASTLE_ANSWER } from '../src/testing/map-answers.ts';
import { DUCHY_ANSWER, DUCHY_SCOPE } from '../src/testing/world-answers.ts';

/** Painting the island takes a slow machine many seconds. */
const PATIENCE = { timeout: 250_000 };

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

  it('bridges: has a recipe without problems and a map with a bridge', async () => {
    const { problems, glassBridge, crossing } = await import('../examples/bridges.ts');
    expect(problems).toEqual([]);
    expect(Object.keys(glassBridge!.bridge!)).toEqual(['small', 'large']);
    expect(paintMap(crossing).width).toBe(5.5 * 24);
  });

  it('looks: has a recipe without problems and a map with it', async () => {
    const { problems, scene } = await import('../examples/looks.ts');
    expect(problems).toEqual([]);
    expect(paintMap(scene).width).toBe(3.5 * 24);
  });

  it('model: asks for a look, for a map, for a world and for a house, reads them from between other words and draws them', async () => {
    const said = (answer: object) => Response.json({ choices: [{ message: { content: `Here it is:\n\`\`\`json\n${JSON.stringify(answer)}\n\`\`\`` } }] });
    const send = vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(said(PARTS_ANSWER)).mockResolvedValueOnce(said(CASTLE_ANSWER)).mockResolvedValueOnce(said(DUCHY_SCOPE)).mockResolvedValueOnce(said(DUCHY_ANSWER)).mockResolvedValueOnce(said(INN_ANSWER));
    const log = vi.spyOn(console, 'log').mockReturnValue();
    const warn = vi.spyOn(console, 'warn').mockReturnValue();
    const { duchy, glass, lantern, planned, scene, told, winter } = await import('../examples/model.ts');
    expect(send.mock.calls.map(([url]) => url)).toEqual(Array(5).fill('http://localhost:8080/v1/chat/completions'));
    const [forLook, forMap, forScope, forWorld, forHouse] = send.mock.calls.map(([, init]) => JSON.parse(init?.body as string) as unknown);
    const asked = ({ system, schema }: { system: string; schema: object }, content: string) => ({
      max_tokens: 8192, messages: [{ content: system }, { content }], response_format: { type: 'json_schema', json_schema: { schema } },
    });
    expect(forLook).toMatchObject(asked(LOOK_PROMPTS.parts, 'Terrain: Glass desert\nSand melted into glass that glows at night.'));
    expect(glass?.recipe.props).toHaveLength(3);
    expect(glass?.description).toBe(PARTS_ANSWER.look);
    expect(paintMap(scene).width).toBe(3.5 * 24);
    expect(forMap).toMatchObject(asked(mapPrompt({ cols: 32, rows: 20 }), 'A snowy plain with a lone castle in the north-east corner. A road runs from the castle to a small town in the south-west.'));
    expect(log).toHaveBeenCalledWith(CASTLE_ANSWER.plan);
    expect(planned?.map.looks).toEqual(expect.arrayContaining(['snow', 'structure', 'road', 'town']));
    expect(paintMap(winter!).width).toBe(32.5 * 24);
    expect(forScope).toMatchObject(asked(scopePrompt(), expect.stringContaining('Harrowgate is a walled city') as unknown as string));
    expect(forWorld).toMatchObject(asked(worldPrompt(scopeFromAnswer(DUCHY_SCOPE)!), expect.stringContaining("the Kings' Wood") as unknown as string));
    expect(told?.places.map(({ name }) => name)).toEqual(DUCHY_SCOPE.places.map(({ name }) => name));
    expect(warn).not.toHaveBeenCalled();
    expect(duchy?.places.map(cell => duchy.map.looks[duchy.map.cells[cell]])).toEqual(['structure', 'town']);
    expect(forHouse).toMatchObject(asked(housePrompt('The Lantern'), expect.stringContaining('a taproom with four round tables') as unknown as string));
    expect(lantern?.floors.map(({ floor, rooms }) => [floor, rooms.filter(({ id }) => id !== null).map(({ id }) => id).sort()])).toEqual([[-1, ['cellar']], [0, ['bar', 'kitchen', 'office', 'taproom']], [1, ['guest rooms', 'guest rooms 2']]]);
    expect(missingWays(lantern!)).toEqual([]);
  });

  it('style: draws a map in a style of its own', async () => {
    const { scene } = await import('../examples/style.ts');
    expect(paintMap(scene).width).toBe(16.5 * 24);
  });

  it('large-map: paints what is in sight of a map of 300 × 300 cells', PATIENCE, async () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('There are none here.'); } });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 240, bottom: 160, width: 240, height: 160 } as DOMRect);
    // Nothing is laid out here, and what scrolls would have nothing in sight.
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(240);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(160);
    await import('../examples/large-map.ts');
    vi.unstubAllGlobals();
    const sheet = document.querySelector<HTMLElement>('body > div > div')!;
    expect(sheet.style.width).toBe(`${300.5 * 24}px`);
    expect(puts.length).toBeGreaterThan(0);
    expect(sheet.childElementCount).toBe(0);
  });

  it('very-large-map: asks for the cells in sight, and shows them under the filter', PATIENCE, async () => {
    vi.stubGlobal('Worker', class { constructor() { throw new Error('There are none here.'); } });
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ left: 0, top: 0, right: 240, bottom: 160, width: 240, height: 160 } as DOMRect);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(240);
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(160);
    const { away, levels, view } = await import('../examples/very-large-map.ts');
    vi.unstubAllGlobals();
    expect(puts.length).toBeGreaterThan(0);
    const under = await away.cells({ west: 0, north: 0, cols: levels[2].cols, rows: levels[2].rows }, 2);
    expect(new Set(Array.from(under))).toEqual(new Set([0, 1]));
    view.dispose();
    expect(document.querySelector('body > div > div')!.textContent).toBe('Harrowgate');
  });

  it('random: makes a map, and one with biomes of its own', async () => {
    const { biomes, cathedral, city, farOff, fifteen, foodAt, island, keyFive, lived, map, near, painted, part, rivers, roads, scene, towns, way } = await import('../examples/random.ts');
    expect(paintMap(scene).width).toBe(40.5 * 24);
    expect(towns.length).toBeGreaterThan(1);
    expect([...rivers, ...roads].flat().every(cell => cell < map.cells.length)).toBe(true);
    const used = new Set(island.cells);
    expect(biomes.filter((_, i) => !used.has(i))).toEqual([]);
    expect(new Set(island.cells.map((_, cell) => foodAt(cell)))).toEqual(new Set([0, 1, 2, 5, 3, 6]));
    const on = cellAt(near, cathedral!.at)!;
    expect(city.looks[city.cells[(Math.floor(on / near.cols) - part.north) * part.cols + on % near.cols - part.west]]).toEqual({ kind: 'structure', size: 'large' });
    expect(way!.meters).toBeGreaterThan(500);
    expect(way!.cells.at(-1)).toBe(on);
    expect(Array.from(farOff.cells, cell => farOff.looks[cell])).toEqual(expect.arrayContaining(['river', 'road']));
    const corner = { west: 0, north: 0, cols: 10, rows: 10 };
    expect(new Set([corner, { ...corner, west: 20 }, { ...corner, cols: 20 }].map(keyFive)).size).toBe(3);
    expect(fifteen.cols).toBe(Math.ceil(near.cols / 15));
    const { insideByQuarter, quarters } = closerTown(lived.townJob(0));
    expect(new Set(insideByQuarter.map(([, , , quarter]) => quarter))).toEqual(new Set([0, 1]));
    expect(quarters[1]!.water).toBeLessThan(1000);
    const temple = cellAt(painted, closerTown(painted.townJob(0)).spots[0]!.at)!;
    const { cells: [onTemple] } = closerCells(painted.job({ west: temple % painted.cols, north: Math.floor(temple / painted.cols), cols: 1, rows: 1 }));
    expect(painted.looks[onTemple]).toEqual({ kind: 'structure', building: 'temple' });
  });

  it('closer-worker, closer-page: has the world in a worker, and points at once on the page', async () => {
    const [toWorker, toPage] = [new EventTarget(), new EventTarget()];
    vi.stubGlobal('Worker', class {
      addEventListener = toPage.addEventListener.bind(toPage);
      postMessage = (data: unknown) => { toWorker.dispatchEvent(new MessageEvent('message', { data: structuredClone(data) })); };
    });
    vi.stubGlobal('addEventListener', toWorker.addEventListener.bind(toWorker));
    vi.stubGlobal('postMessage', (data: unknown) => { queueMicrotask(() => toPage.dispatchEvent(new MessageEvent('message', { data: structuredClone(data) }))); });
    await import('../examples/closer-worker.ts');
    const { farther, map, near, places, traveller } = await import('../examples/closer-page.ts');
    const cells = new Promise<CloserCells>(resolve => { toPage.addEventListener('message', event => resolve((event as MessageEvent<CloserCells>).data)); });
    toWorker.dispatchEvent(new MessageEvent('message', { data: { part: { west: Math.round(traveller.x), north: Math.round(traveller.y), cols: 1, rows: 1 } } }));
    expect((await cells).within[0]).toBe(places[0]);
    vi.unstubAllGlobals();
    expect(cellAt(map, farther(traveller))).toBe(places[0]);
    expect([near.by, near.cols]).toEqual([33, Math.ceil((map.cols + 0.5) * 33)]);
    expect(near.towns[0].middle.x).toBeCloseTo(traveller.x, 0);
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

  it('rooms: has a house that grows, and a room of it somewhere else', async () => {
    const { inn, larger, moved, pixels } = await import('../examples/rooms.ts');
    expect(inn.floors.map(({ floor }) => floor)).toEqual([-1, 0, 1]);
    expect(pixels.width).toBeGreaterThan(200);
    const placesOf = (plan: typeof inn) => new Map(plan.floors.flatMap(({ floor, rooms }) => rooms.map(({ id, kind, x, y }) => [id ?? `${kind} ${floor}`, `${x} ${y}`])));
    for (const [id, place] of placesOf(inn)) expect(placesOf(larger).get(id)).toBe(place);
    expect(placesOf(moved).get('Pantry')).not.toBe(placesOf(larger).get('Pantry'));
  });

  it('rooms on a page: names the rooms that show, and picks the one that is clicked', async () => {
    const { canvas, frame } = await import('../examples/rooms-page.ts');
    const names = () => [...frame.querySelectorAll('span')].map(({ textContent }) => textContent);
    expect(names().sort()).toEqual(['Counter', 'Taproom']);
    const before = shownOn(canvas);
    const [name] = frame.querySelectorAll('span');
    const click = new MouseEvent('click');
    Object.defineProperties(click, { offsetX: { value: parseFloat(name.style.left) }, offsetY: { value: parseFloat(name.style.top) - 60 } });
    canvas.dispatchEvent(click);
    expect(firstDifference(shownOn(canvas), before)).not.toBe(null);
    expect(names()).toHaveLength(2);
  });

  it('rooms with HDR: has its canvas between the picture and the names', async () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue(Object.assign(new EventTarget(), { matches: true }) as unknown as MediaQueryList);
    const { canvas, frame, glow, lights } = await import('../examples/rooms-hdr.ts');
    expect([...frame.children].slice(0, 2)).toEqual([canvas, glow]);
    expect([glow.width, glow.height]).toEqual([canvas.width, canvas.height]);
    // There is no WebGPU here.
    expect(await lights.setHdrLights(glow)).toBe(false);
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

  describe('gestures', () => {
    const view = document.defaultView!;
    const [ownFrame, ownCancel] = [view.requestAnimationFrame, view.cancelAnimationFrame];
    const mouse = { type: 'mouse' } as const;
    let frame: () => void;

    beforeEach(() => {
      frame = fakeFrames(view, () => performance.now());
      vi.spyOn(HTMLElement.prototype, 'setPointerCapture').mockReturnValue();
    });

    afterEach(() => {
      [view.requestAnimationFrame, view.cancelAnimationFrame] = [ownFrame, ownCancel];
    });

    it('scrolls and zooms a map in its box about the pointer, and plants trees on it', async () => {
      const { box, canvas, cells, gestures } = await import('../examples/gestures.ts');
      const widthOf = () => parseFloat(canvas.style.width) || canvas.width;
      vi.spyOn(canvas, 'getBoundingClientRect').mockImplementation(() => new DOMRect(-box.scrollLeft, -box.scrollTop, widthOf(), widthOf() / canvas.width * canvas.height));
      const forest = ISLAND.looks.indexOf('forest');
      const changed = () => cells.flatMap((look, cell) => (look === ISLAND.cells[cell] ? [] : [[cell, look]]));

      firePointer(canvas, 'pointerdown', { x: 200, y: 200, button: 2, buttons: 2, ...mouse });
      firePointer(canvas, 'pointermove', { x: 150, y: 180, button: -1, buttons: 2, ...mouse });
      frame();
      expect([box.scrollLeft, box.scrollTop]).toEqual([50, 20]);
      firePointer(canvas, 'pointerup', { x: 150, y: 180, button: 2, buttons: 0, ...mouse });

      fireWheel(canvas, { deltaY: -100, clientX: 100, clientY: 60 });
      frame();
      expect([widthOf() / canvas.width, box.scrollLeft, box.scrollTop]).toEqual([2, 200, 100]);

      const fingers = [{ id: 1, x: 100, y: 60 }, { id: 2, x: 200, y: 60 }];
      for (const finger of fingers) firePointer(canvas, 'pointerdown', finger);
      firePointer(canvas, 'pointermove', { id: 2, x: 240, y: 60 });
      frame();
      expect(widthOf() / canvas.width).toBeCloseTo(2.8);
      // What was between the fingers still is.
      expect((box.scrollLeft + 170) / 2.8).toBeCloseTo((200 + 150) / 2);
      for (const finger of fingers) firePointer(canvas, 'pointerup', { ...finger, buttons: 0 });
      expect(widthOf() / canvas.width).toBe(3);
      expect(changed()).toEqual([]);

      box.scrollTo(0, 0);
      const { x, y } = centerOf(ISLAND, ISLAND.cols + 3);
      const at = { x: x * 72, y: y * 72 };
      firePointer(canvas, 'pointerdown', { ...at, ...mouse });
      firePointer(canvas, 'pointermove', { ...at, x: at.x + 72, ...mouse });
      firePointer(canvas, 'pointerup', { ...at, x: at.x + 72, buttons: 0, ...mouse });
      expect(changed()).toEqual([[ISLAND.cols + 3, forest], [ISLAND.cols + 4, forest]]);
      firePointer(canvas, 'pointerdown', at);
      firePointer(canvas, 'pointerup', { ...at, buttons: 0 });
      canvas.dispatchEvent(new MouseEvent('click', { detail: 1, clientX: at.x + 144, clientY: at.y }));
      expect(changed()).toHaveLength(3);
      gestures.dispose();
    });

    it('camera: moves a map under it, takes a stroke back as two fingers pinch, and leaves the fingers beside a text to the page', async () => {
      const { cameraNow, gestures, gesturesBesideText, home, mapNow, setPainting, showHome, view: map } = await import('../examples/gestures-camera.ts');
      vi.spyOn(map, 'clientWidth', 'get').mockReturnValue(480);
      vi.spyOn(map, 'clientHeight', 'get').mockReturnValue(320);
      showHome();
      const there = cameraNow();
      const clicked = vi.fn();
      home.addEventListener('click', clicked);

      // From the button on, which is then not clicked.
      firePointer(home, 'pointerdown', { x: 200, y: 200, ...mouse });
      firePointer(home, 'pointermove', { x: 240, y: 220, ...mouse });
      firePointer(home, 'pointerup', { x: 240, y: 220, buttons: 0, ...mouse });
      home.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
      expect(cameraNow()).toEqual({ x: there.x - 20, y: there.y - 10, zoom: 2 });
      expect(clicked).not.toHaveBeenCalled();

      setPainting(true);
      const road = ISLAND.looks.indexOf('road');
      const roads = () => Array.from(mapNow().cells).filter(look => look === road).length;
      const before = roads();
      firePointer(map, 'pointerdown', { x: 100, y: 100 });
      frame();
      expect(roads()).toBe(before + 1);
      firePointer(map, 'pointerdown', { id: 2, x: 200, y: 100 });
      expect(roads()).toBe(before);
      firePointer(map, 'pointermove', { id: 2, x: 240, y: 100 });
      frame();
      expect(cameraNow().zoom).toBeCloseTo(2.8);
      firePointer(map, 'pointerup', { id: 2, x: 240, y: 100, buttons: 0 });
      expect(cameraNow().zoom).toBe(3);
      setPainting(false);
      showHome();

      const small = document.createElement('div');
      const beside = gesturesBesideText(small);
      const home3 = cameraNow();
      const dragBy = (type: 'mouse' | 'touch') => {
        firePointer(small, 'pointerdown', { x: 0, y: 0, type });
        firePointer(small, 'pointermove', { x: 30, y: 0, type });
        firePointer(small, 'pointerup', { x: 30, y: 0, buttons: 0, type });
        return cameraNow().x - home3.x;
      };
      expect([small.style.touchAction, dragBy('touch'), dragBy('mouse')]).toEqual(['auto', 0, -10]);
      beside.dispose();
      gestures.dispose();
    });
  });
});
