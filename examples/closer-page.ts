import { worldMap } from 'pixel-hexmap/random';

const { map, places } = worldMap({ cellSize: 5, seed: 1, world: { sea: ['west'], width: 80, height: 60, places: [{ name: 'Harrowgate', at: { x: 0, y: 0 }, kind: 'city' }] } });
const settings = { map, cellSize: 5, towns: places.map(cell => ({ cell })) };

// #region page
import { centerOf } from 'pixel-hexmap';
import { closerBend, type CloserWorld } from 'pixel-hexmap/random';

const worker = new Worker(new URL('./closer-worker.ts', import.meta.url), { type: 'module' });
worker.postMessage({ settings });
const near = await new Promise<Pick<CloserWorld, 'cols' | 'rows' | 'by' | 'looks' | 'towns' | 'bend'>>(resolve => {
  worker.addEventListener('message', ({ data }) => resolve(data), { once: true });
});

const { closer, farther } = closerBend(near.bend);   // at once, on the page
const traveller = closer(centerOf(map, places[0]));
// #endregion

export { farther, map, near, places, traveller };
