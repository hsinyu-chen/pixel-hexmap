// A map under a camera of its own, as in a game: places to press on it, a mode for painting, and a small one beside a text.
import { CELL_SIDE, cellAt, centerOf, mapSpan, type HexMap } from 'pixel-hexmap';
import { HexCanvas, hexScene } from 'pixel-hexmap/draw';
import { MapGestures, type MapGesturesOptions, type ScreenPoint } from 'pixel-hexmap/gestures';
import { ISLAND } from './maps.ts';

const MOST_ZOOM = 6;
/** The town with a button on it. */
const HOME = ISLAND.cells.indexOf(ISLAND.looks.indexOf('town'));

const view = document.createElement('div');
view.style.cssText = 'position: relative; width: 480px; height: 320px; overflow: hidden; user-select: none';
const world = document.createElement('div');
world.style.cssText = 'position: absolute; transform-origin: 0 0; image-rendering: pixelated';
const canvas = document.createElement('canvas');
const home = document.createElement('button');
home.textContent = 'Home';
const { x: homeX, y: homeY } = centerOf(ISLAND, HOME);
home.style.cssText = `position: absolute; left: ${homeX * CELL_SIDE}px; top: ${homeY * CELL_SIDE}px`;
world.append(canvas, home);
view.append(world);
document.body.append(view);

let map: HexMap = ISLAND;
const painter = new HexCanvas(canvas);
await painter.show(hexScene(map));

/** `x` and `y` are where the corner of the view is on the map, in its pixels. */
let camera = { x: 0, y: 0, zoom: 2 };

/** Moves the camera as far as the edges of the map allow; whether it moved. */
function moveTo(x: number, y: number, zoom = camera.zoom): boolean {
  const { width, height } = mapSpan(map);
  const inside = (at: number, map: number, view: number) => Math.max(0, Math.min(at, map * CELL_SIDE - view / zoom));
  const before = camera;
  camera = { x: inside(x, width, view.clientWidth), y: inside(y, height, view.clientHeight), zoom };
  world.style.transform = `scale(${zoom}) translate(${-camera.x}px, ${-camera.y}px)`;
  return camera.x !== before.x || camera.y !== before.y;
}

/** The pixel of the map at `at` of the window. */
function pixelAt(at: ScreenPoint): ScreenPoint {
  const { left, top } = view.getBoundingClientRect();
  return { x: camera.x + (at.x - left) / camera.zoom, y: camera.y + (at.y - top) / camera.zoom };
}

/** Shows the map at another size, with its pixel `held` at `at` of the window. */
function zoomTo(zoom: number, held: ScreenPoint, at: ScreenPoint): void {
  const next = Math.max(1, Math.min(zoom, MOST_ZOOM));
  const { left, top } = view.getBoundingClientRect();
  moveTo(held.x - (at.x - left) / next, held.y - (at.y - top) / next, next);
}

let pinch: { readonly held: ScreenPoint; readonly zoom: number } | null = null;
/** The map as it was before the stroke going on. */
let before: HexMap | null = null;

const options: MapGesturesOptions = {
  onDrag: ({ x, y }) => moveTo(camera.x - x / camera.zoom, camera.y - y / camera.zoom),
  onZoom: (steps, at) => zoomTo(Math.round(camera.zoom) + steps, pixelAt(at), at),
  onPinch(times, from, to) {
    pinch ??= { held: pixelAt(from), zoom: camera.zoom };
    zoomTo(pinch.zoom * times, pinch.held, to);
  },
  // The pixels of the map are all of one size again.
  onPinchEnd(at) {
    if (pinch) zoomTo(Math.round(camera.zoom), pinch.held, at);
    pinch = null;
  },
  onStroke(points) {
    before ??= map;
    const cells = Array.from(map.cells);
    for (const { x, y } of points.map(pixelAt)) {
      const cell = cellAt(map, { x: x / CELL_SIDE, y: y / CELL_SIDE });
      if (cell !== null) cells[cell] = map.looks.indexOf('road');
    }
    show({ ...map, cells });
  },
  onStrokeEnd(kept) {
    if (!kept && before) show(before);
    before = null;
  },
};

function show(next: HexMap): void {
  map = next;
  void painter.show(hexScene(map));
}

const gestures = new MapGestures(view, options);

function setPainting(isPainting: boolean): void {
  gestures.press = isPainting ? 'stroke' : 'drag';
}

/** Goes there at once, also while the map glides on. */
function showHome(): void {
  gestures.stop();
  moveTo(homeX * CELL_SIDE - view.clientWidth / camera.zoom / 2, homeY * CELL_SIDE - view.clientHeight / camera.zoom / 2);
}

/** Gestures on a map in the middle of a text, which a finger on it scrolls: none of its presses gets to them. */
function gesturesBesideText(element: HTMLElement): MapGestures {
  element.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch') event.stopImmediatePropagation();
  });
  const gestures = new MapGestures(element, options);
  element.style.touchAction = 'auto';
  return gestures;
}

const cameraNow = () => camera;
const mapNow = () => map;

export { canvas, cameraNow, gestures, gesturesBesideText, home, mapNow, setPainting, showHome, view };
