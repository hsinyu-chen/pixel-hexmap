import { lettered } from './maps.ts';

const map = lettered(['..ff.', '.fT..', '.^^=.', '^^.=.']);
const daysSince = new Map([[0, 40], [1, 3], [2, 0], [6, 0], [7, 0], [8, 0], [11, 2]]);
const here = 7;

// #region fog
import { SHADES, UNSEEN } from 'pixel-hexmap';
import { hexScene } from 'pixel-hexmap/draw';

const shadeOf = (days: number) => (days < 1 ? SHADES.now : days < 14 ? SHADES.faded : SHADES.old);

const scene = hexScene({
  ...map,
  cells: map.cells.map((look, cell) => (daysSince.has(cell) ? look : UNSEEN)),
  shades: map.cells.map((_, cell) => shadeOf(daysSince.get(cell) ?? 0)),
  keepClear: [here],
});
// #endregion

export { scene };
