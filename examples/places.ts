// #region places
import { drawnCentre, isPlaceKind } from 'pixel-hexmap';
import { HexCanvas, drawPlace, hexScene, outlined, putPixels, rgbOf, ruinOf, silhouetteOf } from 'pixel-hexmap/draw';

const map = { cols: 6, rows: 4, cells: Array<number>(24).fill(0), looks: ['grass'], set: 'eastern' } as const;
const places = [
  { kind: 'town', col: 1, row: 1 },
  { kind: 'mill', col: 4, row: 1, burnt: true },
  { kind: 'bridge', col: 3, row: 3, onlyHeardOf: true },
];
const edge = ['#ffffff', '#1d1626'].map(rgbOf);   // from the inside out

const frame = document.createElement('div');
frame.style.cssText = 'position: relative; image-rendering: pixelated';
const land = document.createElement('canvas');
frame.append(land);
document.body.append(frame);
await new HexCanvas(land).show(hexScene(map));

for (const { kind, col, row, burnt, onlyHeardOf } of places) {
  if (!isPlaceKind(kind)) continue;
  const whole = drawPlace(kind, map.set);
  const { pixels, rim } = outlined(onlyHeardOf ? silhouetteOf(whole) : burnt ? ruinOf(whole) : whole, ...edge);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [pixels.width, pixels.height];
  putPixels(canvas, pixels, 0, 0);
  const { x, y } = drawnCentre(col, row);   // in cells, of 24 pixels each
  canvas.style.cssText = `position: absolute; left: ${Math.round(x * 24 - pixels.width / 2)}px; top: ${Math.round((y + 0.4) * 24) - pixels.height + rim}px`;
  frame.append(canvas);
}
// #endregion

export { frame, map, places };
