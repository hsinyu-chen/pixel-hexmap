const canvas = document.createElement('canvas');
document.body.append(canvas);

// #region kept
import type { HexMap } from 'pixel-hexmap';
import { HexCanvas, hexScene, pictureKey } from 'pixel-hexmap/draw';

const pictures = new Map<string, HTMLCanvasElement>();
const painter = new HexCanvas(canvas);
let latest = '';

async function show(map: HexMap) {
  const scene = hexScene(map);
  const key = latest = pictureKey(scene);
  const kept = pictures.get(key);
  if (kept) return painter.showKept(scene, kept);
  await painter.show(scene);
  // A newer map has ended the painting of this one.
  if (latest !== key) return;
  const picture = document.createElement('canvas');
  [picture.width, picture.height] = [canvas.width, canvas.height];
  picture.getContext('2d')?.drawImage(canvas, 0, 0);
  pictures.set(key, picture);
}
// #endregion

export { canvas, pictures, show };
