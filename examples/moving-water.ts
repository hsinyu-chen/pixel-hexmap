import { ISLAND as map } from './maps.ts';
// #region water
import { HexCanvas, WATER_CANVASES, hexScene } from 'pixel-hexmap/draw';

const frame = document.createElement('div');
frame.className = 'hexmap';
const canvas = document.createElement('canvas');
frame.append(canvas);
document.body.append(frame);

const waves = Array.from({ length: WATER_CANVASES }, (_, i) => {
  const wave = document.createElement('canvas');
  wave.className = `wave wave-${i + 1}`;
  return wave;
});

const painter = new HexCanvas(canvas, async box => {
  for (const wave of waves) wave.remove();
  if (!box) return;
  for (const { style } of waves) [style.left, style.top] = [`${box.left}px`, `${box.top}px`];
  if (await painter.moveWater(waves)) frame.append(...waves);
});
await painter.show(hexScene(map));
// #endregion

// #region click
import { drawnCellAt, sheetSpan } from 'pixel-hexmap';

const cells = [...map.cells];
canvas.addEventListener('click', ({ offsetX, offsetY }) => {
  const { width, height } = sheetSpan(map);
  const cell = drawnCellAt(map, { x: offsetX / canvas.clientWidth * width, y: offsetY / canvas.clientHeight * height });
  if (cell === null) return;
  cells[cell] = map.looks.indexOf('forest');
  void painter.show(hexScene({ ...map, cells }));
});
// #endregion

export { canvas, cells, frame, painter, waves };
