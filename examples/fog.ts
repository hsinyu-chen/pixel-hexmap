import { lettered } from './maps.ts';

const map = lettered(['..ff.', '.fT..', '.^^=.', '^^.=.']);
const daysSince = new Map([[0, 40], [1, 3], [2, 0], [6, 0], [7, 0], [8, 0], [11, 2]]);

// #region fog
import { FILTERS, UNSEEN, daylight } from 'pixel-hexmap';
import { hexScene, paintMap } from 'pixel-hexmap/draw';

const scene = hexScene({ ...map, cells: map.cells.map((look, cell) => (daysSince.has(cell) ? look : UNSEEN)) });
const lastSeen = (days: number) => [...daysSince.keys()].filter(cell => daysSince.get(cell)! >= days);

const picture = paintMap(scene, [
  daylight(21),
  { ...FILTERS.remembered, cells: lastSeen(1) },
  { ...FILTERS.remembered, cells: lastSeen(14) },   // once more, and so darker
]);
// #endregion

export { lastSeen, picture, scene };
