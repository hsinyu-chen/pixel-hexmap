import { cellAt, mapSpan } from 'pixel-hexmap';
import { HexCanvas, hexScene } from 'pixel-hexmap/draw';
import { ISLAND as map } from './maps.ts';

const box = document.createElement('div');
box.style.cssText = 'width: 30rem; height: 20rem; overflow: auto; overscroll-behavior: contain';
const canvas = document.createElement('canvas');
canvas.style.cssText = 'display: block; image-rendering: pixelated';
box.append(canvas);
document.body.append(box);

const cells = [...map.cells];
const painter = new HexCanvas(canvas);
await painter.show(hexScene(map));

function plant(points: readonly ScreenPoint[]): void {
  const { width, height } = mapSpan(map);
  for (const { x, y } of points.map(spotAt)) {
    const cell = cellAt(map, { x: x * width, y: y * height });
    if (cell !== null) cells[cell] = map.looks.indexOf('forest');
  }
  void painter.show(hexScene({ ...map, cells }));
}

// #region gestures
import { MapGestures, type ScreenPoint } from 'pixel-hexmap/gestures';

const ZOOMS = [0.5, 1, 2, 3, 4];
let zoom = 1;
/** What a pinch has hold of, and the zoom it began at. */
let pinch: { readonly spot: ScreenPoint; readonly zoom: number } | null = null;

/** What of the map is at `at` of the window, as shares of its width and height. */
function spotAt(at: ScreenPoint): ScreenPoint {
  const { left, top, width, height } = canvas.getBoundingClientRect();
  return { x: (at.x - left) / width, y: (at.y - top) / height };
}

/** Shows the map at another size, with `spot` of it at `at` of the window. */
function zoomTo(next: number, spot: ScreenPoint, at: ScreenPoint): void {
  zoom = Math.min(Math.max(next, ZOOMS[0]), ZOOMS[ZOOMS.length - 1]);
  canvas.style.width = `${canvas.width * zoom}px`;
  const { left, top, width, height } = canvas.getBoundingClientRect();
  box.scrollBy(left + spot.x * width - at.x, top + spot.y * height - at.y);
}

const gestures = new MapGestures(box, {
  touchScrolls: true,   // one finger scrolls the box, and a tap comes as a click
  onDrag: ({ x, y }) => box.scrollBy(-x, -y),
  onZoom(steps, at) {
    const next = ZOOMS.indexOf(zoom) + steps;
    zoomTo(ZOOMS[Math.min(Math.max(next, 0), ZOOMS.length - 1)], spotAt(at), at);
  },
  onPinch(times, from, to) {
    pinch ??= { spot: spotAt(from), zoom };
    zoomTo(pinch.zoom * times, pinch.spot, to);
  },
  onPinchEnd(at) {
    const nearest = ZOOMS.reduce((best, one) => (Math.abs(one - zoom) < Math.abs(best - zoom) ? one : best));
    if (pinch) zoomTo(nearest, pinch.spot, at);
    pinch = null;
  },
  onStroke: plant,
});
gestures.press = 'stroke';   // the left button plants trees, and the right one drags
canvas.addEventListener('click', ({ clientX: x, clientY: y }) => plant([{ x, y }]));
// #endregion

export { box, canvas, cells, gestures };
