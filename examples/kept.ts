const canvas = document.createElement('canvas');
document.body.append(canvas);

// #region kept
import type { HexMap } from 'pixel-hexmap';
import { HexCanvas, hexScene, pictureKey, type KeptMap } from 'pixel-hexmap/draw';

const keptMaps = new Map<string, KeptMap>();
const painter = new HexCanvas(canvas);

async function show(map: HexMap): Promise<void> {
  const scene = hexScene(map);
  const key = pictureKey(scene);
  const kept = keptMaps.get(key);
  if (kept) await painter.showKept(scene, kept);
  // Only a part of it is painted when a newer map comes.
  else if (await painter.show(scene)) keptMaps.set(key, painter.copy());
}
// #endregion

export { canvas, keptMaps, show };
