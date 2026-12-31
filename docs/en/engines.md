# In another engine

English | [繁體中文](../zh-TW/engines.md) | [All guides](README.md)

`HexCanvas` also paints on a canvas that is not on the page, and an engine takes that canvas as a texture. With PixiJS 8, `map` being one of yours:

<!-- examples/engines/pixi.ts#map -->
```ts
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
```

[`examples/engines/phaser.ts`](../../examples/engines/phaser.ts) does the same with Phaser 3 and 4. In every engine:

- Tell the engine after each `show` that what is on the canvas has changed.
- The engine has a copy of the water, which it can go on showing while the map changes. Change it when `onWater` is told the next time: after `paintWater` for a box, at once for null, which is the only time to take it away.
- Scale so that a pixel of the picture is a whole number of pixels of the screen, those of the device, and turn smoothing off, or the pixels blur.
- A texture has a largest size, `gl.getParameter(gl.MAX_TEXTURE_SIZE)` a side; `pictureSize(scene)` says how large the picture gets.

| Engine | A canvas as a texture | After `show` | Sharp | Let go |
|---|---|---|---|---|
| PixiJS 8 | `Texture.from(canvas)`, with `dynamic = true` for sprites to follow its size | `texture.source.update()` | `texture.source.scaleMode = 'nearest'` | `texture.destroy(true)` |
| Phaser 3 and 4 | `textures.addCanvas(key, canvas)` | `textures.remove(key)`, then add it again; `textures.get(key).refresh()` will do while the size stays | `pixelArt: true` for the game | `textures.remove(key)` |
| three.js | `new CanvasTexture(canvas)`, with `colorSpace = SRGBColorSpace` | `needsUpdate = true`, after `dispose()` when the size is another | `magFilter` and `minFilter` `NearestFilter`, `generateMipmaps = false` | `dispose()` |
| Konva | `new Konva.Image({ image: canvas })` | `layer.batchDraw()` | `imageSmoothingEnabled: false` for the layer | `image.destroy()` |
| Excalibur | `ImageSource.fromHtmlCanvasElement(canvas, { filtering: ImageFiltering.Pixel })`, a copy that is there once `ready` resolves | make a new one | `filtering`, as before | `unload()` |

The examples were run with PixiJS 8.24 and Phaser 3.90 and 4.3, with filters and what is in front of a character. The rows of three.js 0.188, Konva 10.14 and Excalibur 1.0 come from reading their code; they were not run.

[Filters](light-and-water.md#day-night-and-fog) are one more texture. From the bottom up the order is:

1. the map,
2. its water,
3. your characters and what stands in front of them, sorted by where their feet are,
4. the filters,
5. your markers.

What is under the filters gets dark with the map, and the light of a window falls on somebody who stands in front of it; what is above them stays bright. This goes on from the example above, and that for Phaser has the same:

<!-- examples/engines/pixi.ts#filters -->
```ts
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
```

Tell the engine that both changed each time `setFilters` resolves, and after each `show` as well: the filters change with the map, and where a pattern has [another colour at night](light-and-water.md#what-shines-at-night) the map does with the filters.

The first night over a map that is there already waits until its lights are painted. To have them painted with every map, lay a filter that hides nothing, `{ color: '#000000', opacity: 0 }`, before the first `show` and keep it in the list by day. It costs the memory of a few more canvases as large as the map, all the time.

## Behind trees and houses

`paintInFront` gives what of the map stands in front of a character: the trees, mountains, houses, walls and gates with their foot further south than the feet of the character, and clouds. It puts that on a small canvas, which you show in the same place right above the character. With PixiJS 8:

<!-- examples/engines/pixi.ts#front -->
```ts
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
```

With Phaser 3 and 4:

<!-- examples/engines/phaser.ts#front -->
```ts
/** Puts somebody who looks like `body` on the map; returns what moves their feet to a pixel of it. */
function walker(name: string, body: HTMLCanvasElement): (x: number, y: number) => void {
  const front = document.createElement('canvas');
  [front.width, front.height] = [body.width, body.height];
  scene.textures.addCanvas(name, body);
  const texture = scene.textures.addCanvas(`in front of ${name}`, front)!;
  const cover = scene.add.image(0, 0, texture).setOrigin(0);
  const walker = scene.add.container(0, 0, [scene.add.image(0, 0, name).setOrigin(0), cover]);
  ground.add(walker);
  return (x, y) => {
    const left = Math.round(x) - (body.width >> 1);
    const top = Math.round(y) - body.height;
    cover.setVisible(painter.paintInFront(front, { left, top, right: left + body.width, bottom: top + body.height }, y));
    if (cover.visible) texture.refresh();
    walker.setPosition(left, top).setDepth(2 + y / (canvas.height + 1));   // from 2 to 3: whoever is further south is in front
    ground.sort('depth');
  };
}
```

- Call it each time the character moves, and for all of them once `show` or `restore` resolves. While `show` still paints, what it gives is wrong where the new map is not there yet.
- It takes some tenths of a millisecond. Only the first call in a part of a map that was just shown or restored can take some tens of them, and for many characters at once these add up.
- With more than one character the order is: the one furthest north, what is in front of them, the next one, what is in front of that one, and so on. The examples do so.
- It says whether there is anything in front at all, not whether the character is hidden.
- Among mountains, high houses and castles nobody may be left to see. Draw an outline of the character above the filters then, or a marker.
- Somebody on [a road up a mountain](terrain.md#roads-and-rivers-between-mountains) is not hidden by the mountain that carries it, only by those in front. Which road that is goes by the point at `feet` in the middle of `box`, so have the feet of the character there.
- Some clouds lie behind the trees and mountains of the map, and those lie behind every character too.
- At night the light of a window also falls on a character in front of it, because the filters lie over both.
- Right in front of a slanted wall, up to 3 pixels from it, a character can count as behind it.
- A bridge hides whoever is north of it, and its railings and towers whoever is on it. Its deck is drawn higher than the water it goes over: draw a character on it higher too, but give the `feet` they would have without the bridge.

## Textures kept for later

An engine has a table of textures of its own, and `pictureKey` gives the keys for it:

<!-- examples/engines/pixi.ts#kept -->
```ts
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
```

It is the picture by day. Where a pattern has another colour at night, one for the night comes from a `HexCanvas` that `setFilters` was called on first, and wants a key of its own.

To let go of one, `Cache.remove(key)` and then `texture.destroy(true)`; in Phaser, `textures.remove(key)`.
