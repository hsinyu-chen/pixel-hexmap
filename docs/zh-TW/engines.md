# 放進別的引擎

[English](../en/engines.md) | 繁體中文 | [所有文件](README.md)

canvas 不在頁面上,`HexCanvas` 也能畫,引擎再把那張 canvas 當成貼圖。用 PixiJS 8 是這樣,`map` 是你自己的地圖:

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

[`examples/engines/phaser.ts`](../../examples/engines/phaser.ts) 用 Phaser 3 和 4 做同一件事。不管哪個引擎:

- 每次 `show` 之後,要告訴引擎 canvas 已經變了。
- 引擎手上的水是一份副本,地圖改變時可以繼續顯示。等下一次 `onWater` 通知再換:給了範圍,就等 `paintWater` 畫好再換上;給 null 才是拿掉的時候。
- 放大的倍數要讓圖上的一個像素剛好是螢幕上整數個像素(指裝置的像素),並關掉平滑,不然像素會糊掉。
- 貼圖的邊長有上限,`gl.getParameter(gl.MAX_TEXTURE_SIZE)` 會告訴你;圖有多大,`pictureSize(scene)` 會告訴你。

| 引擎 | 把 canvas 當貼圖 | `show` 之後 | 保持清晰 | 放掉 |
|---|---|---|---|---|
| PixiJS 8 | `Texture.from(canvas)`,並設 `dynamic = true`,精靈才會跟著它的大小 | `texture.source.update()` | `texture.source.scaleMode = 'nearest'` | `texture.destroy(true)` |
| Phaser 3 和 4 | `textures.addCanvas(key, canvas)` | 先 `textures.remove(key)` 再加一次;大小沒變時用 `textures.get(key).refresh()` 就好 | 遊戲設定 `pixelArt: true` | `textures.remove(key)` |
| three.js | `new CanvasTexture(canvas)`,並設 `colorSpace = SRGBColorSpace` | `needsUpdate = true`,大小變了要先 `dispose()` | `magFilter` 和 `minFilter` 設成 `NearestFilter`,`generateMipmaps = false` | `dispose()` |
| Konva | `new Konva.Image({ image: canvas })` | `layer.batchDraw()` | 圖層設定 `imageSmoothingEnabled: false` | `image.destroy()` |
| Excalibur | `ImageSource.fromHtmlCanvasElement(canvas, { filtering: ImageFiltering.Pixel })`,是一份副本,等 `ready` 完成才能用 | 做一個新的 | 同左邊的 `filtering` | `unload()` |

範例用 PixiJS 8.24、Phaser 3.90 和 4.3 實際跑過,濾鏡和下面的遮擋也是。three.js 0.188、Konva 10.14 和 Excalibur 1.0 這三列是讀它們的程式碼寫的,沒有跑過。

[濾鏡](light-and-water.md#日夜與迷霧)是另一張貼圖。由下往上的順序是:

1. 地圖
2. 地圖的水
3. 角色,以及站在角色前面的東西,照腳的位置排
4. 濾鏡
5. 標記

在濾鏡底下的會跟著地圖一起變暗,站在亮著的窗前時光也會照到身上;在濾鏡上面的維持明亮。這段接在上面的例子後面,Phaser 的範例裡也有:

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

每次 `setFilters` 完成、每次 `show` 之後,都要告訴引擎這兩張貼圖變了:濾鏡會跟著地圖改變,有[夜裡換顏色](light-and-water.md#夜裡發亮的東西)的花紋時,地圖也會跟著濾鏡改變。

地圖已經在畫面上時,第一次天黑要先等燈光畫好。想讓燈光每次都跟著地圖一起畫,就在第一次 `show` 之前先蓋一個什麼都不遮的濾鏡 `{ color: '#000000', opacity: 0 }`,白天也留在清單裡。代價是一直多佔幾張和地圖一樣大的 canvas 的記憶體。

## 被樹和房子擋住

`paintInFront` 給你地圖上擋在角色前面的東西:腳比角色的腳更南邊的樹、山、房子、城牆與城門,還有雲。它畫在一張小 canvas 上,放在角色正上方、同一個位置就好。PixiJS 8:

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

Phaser 3 與 4:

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

- 角色每次移動後呼叫一次;`show` 或 `restore` 完成後,每個角色都要再呼叫一次。`show` 還在畫的時候,新地圖還沒畫到的地方,結果會不對。
- 一次約零點幾毫秒。只有地圖剛畫好或剛放回來時,在一個地方的第一次呼叫可能要幾十毫秒;很多角色一起第一次呼叫,時間會加起來。
- 角色不只一個時,順序是:最北邊的角色、擋在他前面的東西、下一個角色、擋在那個角色前面的東西,依此類推。範例就是這樣排的。
- 它回傳的是前面有沒有東西,不是角色有沒有被擋住。
- 在山裡、高樓或城堡後面,角色可能整個看不見。這時可以在濾鏡上面畫角色的輪廓,或放一個標記。
- 站在[山路](terrain.md#山裡的路和河)上的角色,不會被托著那條路的山擋住,只會被前面的山擋住。站在哪條路上,看的是 `box` 左右正中間、高度為 `feet` 的那一點,所以角色的腳要在那裡。
- 有些雲在地圖上就畫在樹和山的後面,這些雲也在所有角色後面。
- 夜裡,窗戶的光也會照在站在窗前的角色身上,因為濾鏡蓋在兩者上面。
- 站在斜的城牆正前方 3 像素以內,角色可能被當成在牆後面。
- 橋會擋住在它北邊的角色;角色站在橋上時,只有欄杆和塔會擋住。橋面畫得比底下的水面高,所以橋上的角色也要畫高一點,但 `feet` 給沒有橋時腳的位置。

## 留著貼圖

引擎有自己的貼圖表,`pictureKey` 正好當它的鍵:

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

這是白天的圖。有夜裡換顏色的花紋時,夜晚的那張要先對 `HexCanvas` 呼叫 `setFilters` 再畫,並用另一個鍵。

要放掉一張時,先 `Cache.remove(key)` 再 `texture.destroy(true)`;在 Phaser 是 `textures.remove(key)`。
