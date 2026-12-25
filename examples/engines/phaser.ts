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

function imageOf(key: string, canvas: HTMLCanvasElement, x = 0, y = 0) {
  // A texture keeps the size it began with.
  if (scene.textures.exists(key)) scene.textures.remove(key);
  scene.textures.addCanvas(key, canvas);
  const image = scene.add.image(x, y, key).setOrigin(0);
  ground.add(image);
  return image;
}

const canvas = document.createElement('canvas');
const waves = Array.from({ length: WATER_CANVASES }, () => document.createElement('canvas'));
let land: Phaser.GameObjects.Image | undefined;
let water: Phaser.GameObjects.Image[] = [];

const painter = new HexCanvas(canvas, async box => {
  for (const wave of water) wave.destroy();
  water = [];
  if (box && await painter.moveWater(waves)) water = waves.map((wave, i) => imageOf(`wave ${i}`, wave, box.left, box.top));
});
scene.events.on('update', () => {
  const frame = Math.floor(performance.now() / 450) % (WATER_CANVASES + 1);
  water.forEach((wave, i) => wave.setVisible(i + 1 === frame));
});

async function show(map: HexMap) {
  await painter.show(hexScene(map));
  land?.destroy();
  land = imageOf('land', canvas);
  ground.sendToBack(land);
}
await show(map);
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

export { ground, map, scene, show, textureOf };
