import { VILLAGE } from '../maps.ts';

const map: HexMap = { ...VILLAGE, scale: 'village' };

// #region map
import type { HexMap } from 'pixel-hexmap';
import { Application, Container, Sprite, Texture } from 'pixi.js';
import { HexCanvas, WATER_CANVASES, hexScene } from 'pixel-hexmap/draw';

const app = new Application();
await app.init({ width: 1200, height: 700 });
document.body.append(app.canvas);
const ground = new Container({ scale: 2 });
app.stage.addChild(ground);

function sharp(canvas: HTMLCanvasElement): Texture {
  const texture = Texture.from(canvas);
  texture.source.scaleMode = 'nearest';
  // Without it a sprite keeps the size the canvas has now.
  texture.dynamic = true;
  return texture;
}

const canvas = document.createElement('canvas');
const land = ground.addChild(new Sprite(sharp(canvas)));
const waves = Array.from({ length: WATER_CANVASES }, () => document.createElement('canvas'));
let water: Sprite[] = [];

const painter = new HexCanvas(canvas, {
  async onWater(box) {
    // The water of the map before stays until that of this one is painted.
    if (box && !await painter.paintWater(waves)) return;
    for (const wave of water) wave.destroy({ texture: true, textureSource: true });
    water = box ? waves.map(wave => ground.addChild(new Sprite({ texture: sharp(wave), x: box.left, y: box.top, zIndex: 1 }))) : [];
    // At once: before a wave is shown for the first time its canvas can be empty again.
    for (const { texture } of water) app.renderer.texture.initSource(texture.source);
  },
});
app.ticker.add(() => {
  const frame = Math.floor(performance.now() / 450) % (WATER_CANVASES + 1);
  water.forEach((wave, i) => { wave.visible = i + 1 === frame; });
});

async function show(map: HexMap) {
  await painter.show(hexScene(map));
  land.texture.source.update();
}
await show(map);
// #endregion

// #region filters
import { daylight } from 'pixel-hexmap';

const over = document.createElement('canvas');
const layer = ground.addChild(new Sprite(sharp(over)));
layer.zIndex = 3;   // the water has 1, what walks on the map 2

async function setHour(hour: number) {
  await painter.setFilters(over, [daylight(hour)]);
  // The map as well: some seas have another colour at night.
  for (const { texture } of [land, layer]) texture.source.update();
}
await setHour(20);
// #endregion

// #region front
/** Puts somebody who looks like `body` on the map; returns what moves their feet to a pixel of it. */
function walker(body: HTMLCanvasElement): (x: number, y: number) => void {
  const front = document.createElement('canvas');
  [front.width, front.height] = [body.width, body.height];
  const cover = new Sprite(sharp(front));
  const walker = ground.addChild(new Container());
  walker.addChild(new Sprite(sharp(body)), cover);
  return (x, y) => {
    const left = Math.round(x) - (body.width >> 1);
    const top = Math.round(y) - body.height;
    cover.visible = painter.paintInFront(front, { left, top, right: left + body.width, bottom: top + body.height }, y);
    if (cover.visible) cover.texture.source.update();
    walker.position.set(left, top);
    walker.zIndex = 2 + y / (canvas.height + 1);   // from 2 to 3: whoever is further south is in front
  };
}
// #endregion

// #region kept
import { Cache } from 'pixi.js';
import { pictureKey } from 'pixel-hexmap/draw';

/** The picture of a map that stays as it is, painted only the first time. */
async function textureOf(map: HexMap): Promise<Texture> {
  const scene = hexScene(map);
  const key = pictureKey(scene);
  if (!Cache.has(key)) {
    const canvas = document.createElement('canvas');
    await new HexCanvas(canvas).show(scene);
    // Another call for the same map can have been faster.
    if (!Cache.has(key)) Cache.set(key, sharp(canvas));
  }
  return Cache.get(key);
}
// #endregion

export { app, ground, map, setHour, show, textureOf, walker };
