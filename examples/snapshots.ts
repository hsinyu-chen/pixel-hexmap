const canvas = document.createElement('canvas');
document.body.append(canvas);

// #region snapshots
import type { HexMap } from 'pixel-hexmap';
import { HexCanvas, hexScene, pictureKey, type MapSnapshot } from 'pixel-hexmap/draw';

const snapshots = new Map<string, MapSnapshot>();
const painter = new HexCanvas(canvas);

async function show(map: HexMap): Promise<void> {
  const scene = hexScene(map);
  const key = pictureKey(scene);
  const snapshot = snapshots.get(key);
  if (snapshot) await painter.restore(scene, snapshot);
  // Only a part of it is painted when a newer map comes.
  else if (await painter.show(scene)) {
    const made = painter.snapshot();
    if (made) snapshots.set(key, made);
  }
}
// #endregion

export { canvas, snapshots, show };
