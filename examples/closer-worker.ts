// #region worker
import { closerCells, closerWorld, type CloserWorld } from 'pixel-hexmap/random';

let world: CloserWorld;
addEventListener('message', ({ data: { settings, part } }) => {
  if (settings) {
    world = closerWorld(settings);
    const { cols, rows, by, looks, towns, bend } = world;
    postMessage({ cols, rows, by, looks, towns, bend });
  } else {
    postMessage(closerCells(world.job(part)));
  }
});
// #endregion
