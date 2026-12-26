import { ISLAND as map } from './maps.ts';
// #region water
import { HexCanvas, WATER_CANVASES, hexScene } from 'pixel-hexmap/draw';

const frame = document.createElement('div');
frame.className = 'hexmap';
const canvas = document.createElement('canvas');

const waves = Array.from({ length: WATER_CANVASES }, (_, i) => {
  const wave = document.createElement('canvas');
  wave.className = `wave wave-${i + 1}`;
  return wave;
});
frame.append(canvas, ...waves);
document.body.append(frame);

const painter = new HexCanvas(canvas, {
  onWater(box) {
    if (!box) return;   // none of the water can move, and the waves are empty
    for (const { style } of waves) [style.left, style.top] = [`${box.left}px`, `${box.top}px`];
    void painter.paintWater(waves);
  },
});
await painter.show(hexScene(map));
// #endregion

// #region click
import { cellAt, mapSpan } from 'pixel-hexmap';

const cells = [...map.cells];
canvas.addEventListener('click', ({ offsetX, offsetY }) => {
  const { width, height } = mapSpan(map);
  const cell = cellAt(map, { x: offsetX / canvas.clientWidth * width, y: offsetY / canvas.clientHeight * height });
  if (cell === null) return;
  cells[cell] = map.looks.indexOf('forest');
  void painter.show(hexScene({ ...map, cells }));
});
// #endregion

export { canvas, cells, frame, painter, waves };
