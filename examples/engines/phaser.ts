import { VILLAGE } from '../maps.ts';

const map: HexMap = { ...VILLAGE, scale: 'village' };

// #region map
import type { HexMap } from 'pixel-hexmap';
import * as Phaser from 'phaser';
import { HexCanvas, WATER_CANVASES, hexScene } from 'pixel-hexmap/draw';

const scene = await new Promise<Phaser.Scene>(resolve => {
  new Phaser.Game({ width: 1200, height: 700, pixelArt: true, scene: { create(this: Phaser.Scene) { resolve(this); } } });
});
const ground = scene.add.container().setScale(2);

function imageOf(key: string, canvas: HTMLCanvasElement, depth: number, x = 0, y = 0) {
  // A texture keeps the size it began with.
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, canvas);
  const image = scene.add.image(x, y, key).setOrigin(0).setDepth(depth);
  ground.add(image);
  ground.sort('depth');
  return image;
}

const canvas = document.createElement('canvas');
const waves = Array.from({ length: WATER_CANVASES }, () => document.createElement('canvas'));
let land: Phaser.GameObjects.Image | undefined;
let water: Phaser.GameObjects.Image[] = [];

const painter = new HexCanvas(canvas, {
  async onWater(box) {
    // The water of the map before stays until that of this one is painted.
    if (box && !await painter.paintWater(waves)) return;
    for (const wave of water) wave.destroy();
    water = box ? waves.map((wave, i) => imageOf(`wave ${i}`, wave, 1, box.left, box.top)) : [];
  },
});
scene.events.on('update', () => {
  const frame = Math.floor(performance.now() / 450) % (WATER_CANVASES + 1);
  water.forEach((wave, i) => wave.setVisible(i + 1 === frame));
});

function showLand() {
  land?.destroy();
  land = imageOf('land', canvas, 0);
}

async function show(map: HexMap) {
  await painter.show(hexScene(map));
  showLand();
}
await show(map);
// #endregion

// #region filters
import { daylight } from 'pixel-hexmap';

const over = document.createElement('canvas');
let layer: Phaser.GameObjects.Image | undefined;

async function setHour(hour: number) {
  await painter.setFilters(over, [daylight(hour)]);
  showLand();   // some seas have another colour at night
  layer?.destroy();
  layer = imageOf('filters', over, 3);   // the water has 1, what walks on the map 2
}
await setHour(20);
// #endregion

// #region kept
import { pictureKey } from 'pixel-hexmap/draw';

/** The key of the texture with the picture of a map that stays as it is, painted only the first time. */
async function textureOf(map: HexMap): Promise<string> {
  const drawn = hexScene(map);
  const key = pictureKey(drawn);
  if (!scene.textures.exists(key)) {
    const canvas = document.createElement('canvas');
    await new HexCanvas(canvas).show(drawn);
    // Another call for the same map can have been faster.
    if (!scene.textures.exists(key)) scene.textures.addCanvas(key, canvas);
  }
  return key;
}
// #endregion

export { ground, map, scene, setHour, show, textureOf };
