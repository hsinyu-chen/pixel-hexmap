const canvas = document.createElement('canvas');
document.body.append(canvas);

// #region kept
import type { HexMap } from 'pixel-hexmap';
import { HexCanvas, hexScene, pictureKey } from 'pixel-hexmap/draw';

const pictures = new Map<string, HTMLCanvasElement>();
const painter = new HexCanvas(canvas);

async function show(map: HexMap) {
  const scene = hexScene(map);
  const key = pictureKey(scene);
  const kept = pictures.get(key);
  if (kept) return painter.showKept(scene, kept);
  // Only a part of it is painted when a newer map comes.
  if (!await painter.show(scene)) return;
  const picture = document.createElement('canvas');
  [picture.width, picture.height] = [canvas.width, canvas.height];
  picture.getContext('2d')?.drawImage(canvas, 0, 0);
  pictures.set(key, picture);
}
// #endregion

export { canvas, pictures, show };
