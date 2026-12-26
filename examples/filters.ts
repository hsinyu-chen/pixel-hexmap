import { VILLAGE as map } from './maps.ts';
// #region filters
import { daylight } from 'pixel-hexmap';
import { HexCanvas, hexScene } from 'pixel-hexmap/draw';

const frame = document.createElement('div');
frame.style.cssText = 'position: relative; image-rendering: pixelated';
const [land, over] = [document.createElement('canvas'), document.createElement('canvas')];
over.style.cssText = 'position: absolute; left: 0; top: 0; pointer-events: none';
frame.append(land, over);
document.body.append(frame);

let hour = 17;
const painter = new HexCanvas(land);
void painter.setFilters(over, [daylight(hour)]);   // comes with the map
await painter.show(hexScene(map));

const clock = setInterval(() => {
  hour += 0.05;
  void painter.setFilters(over, [daylight(hour)]);
}, 100);
// #endregion

export { clock, frame, hour, land, over, painter };
