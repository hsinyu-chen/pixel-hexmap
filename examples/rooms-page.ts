import { inn as plan } from './rooms.ts';
// #region page
import { putPixels } from 'pixel-hexmap/draw';
import { drawFloor, roomAt } from 'pixel-hexmap/rooms';

const SCALE = 3;
const hidden = ['Kitchen'];   // say, since nobody has been there yet
const ground = plan.floors.find(({ floor }) => floor === 0)!;
const frame = document.createElement('div');
frame.style.cssText = 'position: relative; width: max-content';
const canvas = document.createElement('canvas');
canvas.style.cssText = 'display: block; image-rendering: pixelated';
frame.append(canvas);
document.body.append(frame);

function show(chosen?: string): void {
  const { pixels, west, north } = drawFloor(plan, 0, { here: 'Taproom', hidden, chosen });
  [canvas.width, canvas.height] = [pixels.width, pixels.height];
  canvas.style.width = `${pixels.width * SCALE}px`;
  putPixels(canvas, pixels, 0, 0);
  canvas.onclick = ({ offsetX, offsetY }) => show(roomAt(ground, { x: west + offsetX / SCALE, y: north + offsetY / SCALE })?.id ?? undefined);

  for (const name of frame.querySelectorAll('span')) name.remove();
  for (const { id, x, y, width, height } of ground.rooms) {
    if (id === null || hidden.includes(id)) continue;   // null is a corridor or a stairwell that you did not name
    const name = document.createElement('span');
    name.textContent = id;
    name.style.cssText = `position: absolute; left: ${(x - west + width / 2) * SCALE}px; top: ${(y - north + height - 2) * SCALE}px;
      transform: translate(-50%, -100%); padding: 0 6px; background: #1a1410d9; color: #fff; font-size: 14px; white-space: nowrap; pointer-events: none`;
    frame.append(name);
  }
}
show();
// #endregion

export { canvas, frame };
