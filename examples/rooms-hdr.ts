import { canvas, frame } from './rooms-page.ts';
import { inn as plan } from './rooms.ts';
// #region hdr
import { FloorLights, drawFloor } from 'pixel-hexmap/rooms';

const glow = document.createElement('canvas');
glow.style.cssText = 'position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; pointer-events: none';
canvas.after(glow);   // over the picture, under the names

const lights = new FloorLights();
lights.show(drawFloor(plan, 0, { here: 'Taproom', hidden: ['Kitchen'] }));   // again with each picture that you show
await lights.setHdrLights(glow);
// #endregion

export { canvas, frame, glow, lights };
