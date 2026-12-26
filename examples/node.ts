// #region map
import { writeFileSync } from 'node:fs';
import { hexScene, paintMap } from 'pixel-hexmap/draw';
import { PNG } from 'pngjs';

const rows = [
  '0000000000',
  '0001221000',
  '0012332100',
  '0122332210',
  '0012442100',
  '0001221000',
  '0000000000',
];

const { width, height, data } = paintMap(hexScene({
  cols: rows[0].length,
  rows: rows.length,
  cells: [...rows.join('')].map(Number),
  looks: ['sea', 'beach', 'grass', 'forest', 'town'],
  style: 'eastern',
}));

const png = new PNG({ width, height });
png.data.set(data);
writeFileSync('map.png', PNG.sync.write(png));
// #endregion
