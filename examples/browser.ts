// #region map
import { HexCanvas, hexScene } from 'pixel-hexmap/draw';

const rows = [
  '000000000000',
  '000112211100',
  '001223344210',
  '012234444210',
  '012552772210',
  '001256666210',
  '000122221100',
  '000000000000',
];

const canvas = document.createElement('canvas');
canvas.style.imageRendering = 'pixelated';
document.body.append(canvas);

await new HexCanvas(canvas).show(hexScene({
  cols: rows[0].length,
  rows: rows.length,
  cells: [...rows.join('')].map(Number),
  looks: ['sea', 'beach', 'grass', 'forest', 'mountain', 'town', 'road', 'hills'],
}));
// #endregion
