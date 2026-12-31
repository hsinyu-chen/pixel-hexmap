# 地點

[English](../en/places.md) | 繁體中文 | [所有文件](README.md)

`drawPlace` 給地圖上的一個地點一張小圖:燈塔、礦場、橋……共 42 種,名稱在 `PLACE_KINDS`,`isPlaceKind` 判斷一個字是不是其中之一。

<img src="../places.png" width="936" alt="42 種地點各一張小圖和名稱,其他風格的城鎮各一張,還有毀壞的、只有深色輪廓的和加了白邊的燈塔各一座。">

城鎮、村莊、房子、客棧、商店、工廠、塔和遺跡長得像那種風格的建築;城堡、宮殿、神殿和礦場在風格有自己的建築時也是。其他種類各有一張,所有風格共用,只有 `ironfaith` 換成自己的顏色或自己的圖。用自己的風格時,挑一個最接近的內建風格。

一張小圖最寬 32、最高 36 個像素(一格是 24)。它不是地圖的一部分,要自己疊上去。圖站在畫布的下緣,畫布每一邊另外多 `rim` 個像素,留給影子。`ruinOf` 把圖變成燒過的廢墟,`silhouetteOf` 給只聽說過的地方用;兩個都能用在任何一張圖上,`drawSprite` 畫出來的也可以。

`outlined` 讓圖從地形上跳出來:給幾個顏色,就沿著外形由內到外描幾圈,一圈一個像素,`rim` 也跟著加幾個像素。圖中間的洞如果描了會大半填滿,例如鐵塔的支架之間,就留著不描。`ringsAround` 給出這幾圈是哪些像素,可以自己畫邊。座標從圖本身的左上角算起,所以可能是負數,也可能超出圖的大小;畫布每一邊為這幾圈留了空間時,x 和 y 都要加上圈數。要幾圈會影響哪些洞留著不描,所以會動的邊要一次取最多的圈數,再從裡面挑。

<!-- examples/places.ts#places -->
```ts
import { centerOf, isPlaceKind } from 'pixel-hexmap';
import { HexCanvas, drawPlace, hexScene, outlined, putPixels, rgbOf, ruinOf, silhouetteOf } from 'pixel-hexmap/draw';

const map = { cols: 6, rows: 4, cells: Array<number>(24).fill(0), looks: ['grass'], style: 'eastern' } as const;
const places = [
  { kind: 'town', cell: 7 },
  { kind: 'mill', cell: 10, burnt: true },
  { kind: 'bridge', cell: 21, onlyHeardOf: true },
];
const edge = ['#ffffff', '#1d1626'].map(rgbOf);   // from the inside out

const frame = document.createElement('div');
frame.style.cssText = 'position: relative; image-rendering: pixelated';
const land = document.createElement('canvas');
frame.append(land);
document.body.append(frame);
await new HexCanvas(land).show(hexScene(map));

for (const { kind, cell, burnt, onlyHeardOf } of places) {
  if (!isPlaceKind(kind)) continue;
  const whole = drawPlace(kind, map.style);
  const { pixels, rim } = outlined(onlyHeardOf ? silhouetteOf(whole) : burnt ? ruinOf(whole) : whole, ...edge);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [pixels.width, pixels.height];
  putPixels(canvas, pixels, 0, 0);
  const { x, y } = centerOf(map, cell);   // in cells, of 24 pixels each
  canvas.style.cssText = `position: absolute; left: ${Math.round(x * 24 - pixels.width / 2)}px; top: ${Math.round((y + 0.4) * 24) - pixels.height + rim}px`;
  frame.append(canvas);
}
```

`pixel-hexmap/prompt` 的 `PLACE_SUBJECTS` 用一句話說明每種地點是什麼,讓語言模型從中挑選。
