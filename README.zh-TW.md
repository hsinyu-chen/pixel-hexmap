# pixel-hexmap

[English](README.md) | 繁體中文

<img src="docs/hero.gif" width="876" alt="一座有山有河的島,河上有石橋,湖上有渡口,還有四座城(其中一座圍著城牆)和一個海邊小鎮,切成四片:綠洲、仙俠、中世紀、賽博龐克。畫面從清晨、白天、黃昏到深夜輪流,入夜後窗戶亮起來,水會動。">

**以 LLM 為優先設計的像素風六角格地圖產生器(LLM-first pixel art hex map generator),適合遊戲、桌上角色扮演與世界觀設定。** 地圖、圖塊和整套風格都是一份資料,設定用單字寫,語言模型(本地的也可以)寫得出來,你也可以自己寫。

給它一張六角格地圖,每格是一種地形,它就畫成像素風的圖:相鄰的地形自然混在一起,山連成山脈,路、河、城牆一格接一格連成線,有房子、會動的水、日夜變化,還有霧。不需要圖檔,也沒有相依套件,瀏覽器和 Node 都能用。

**[在瀏覽器試玩](https://hsinyu-chen.github.io/pixel-hexmap/)**:畫地圖、換風格、做自己的圖塊。

- 31 種地形、14 種風格,每種地形最多十項設定;可以畫一個地區,也可以畫一座村子。
- 42 種地點的小圖,從燈塔到太空港都有;城鎮、客棧、遺跡這類建築的長相跟著地圖的風格。
- 自己的圖樣和整套風格都是一份資料,有 47 個現成的小圖可以拿來組。
- 用種子做出隨機地圖,氣候與生態系可以自己訂。
- 語言模型(本地的也可以)能照一句話寫出圖樣,或排出整張地圖。
- 大地圖可以無接縫地捲動和縮放,300 × 300 格以上也行,拉遠之後換一種畫法。
- 同一張地圖每次畫出來都一樣。

## 安裝

```sh
npm install pixel-hexmap
```

已經在 GitHub 上、還沒發佈的版本用 `npm install github:hsinyu-chen/pixel-hexmap` 安裝,安裝時會自動編譯。npm 12 預設不從 git 安裝,要加上 `--allow-git=root`。pnpm 會要你允許它編譯,並告訴你怎麼做。

套件是附型別的 ESM,適用目前的各家瀏覽器與 Node 24 以上。

| 匯入 | 內容 |
|---|---|
| `pixel-hexmap` | 所有的名稱、圖樣的讀取與檢查、六角格的位置。很小,只讀寫地圖的地方用這個。 |
| `pixel-hexmap/draw` | 負責畫圖,包含內建圖樣與地點的小圖。 |
| `pixel-hexmap/prompt` | 請語言模型寫圖樣、排整張地圖或讀出房子房間用的提示,以及讀取它的回答;還有每種地點的一句說明。 |
| `pixel-hexmap/gestures` | 回報滾輪、滑鼠、觸控筆與手指的[拖曳與縮放](docs/zh-TW/on-a-page.md#拖曳與縮放)。非常小,不畫圖。 |
| `pixel-hexmap/worker` | [`HexView`](docs/zh-TW/on-a-page.md#大地圖) 的 Worker 執行的程式,多數打包工具會自己找到。 |
| `pixel-hexmap/random` | 用種子做出[隨機地圖](docs/zh-TW/random-maps.md),或畫出[已經有設定的世界](docs/zh-TW/random-maps.md#已經有設定的世界)。也很小。 |
| `pixel-hexmap/rooms` | 安排、布置並畫出[房子裡的房間](docs/zh-TW/rooms.md)。 |
| `pixel-hexmap/testing` | 幫忙測試會畫地圖的頁面,需要 `vitest`。 |

## 在瀏覽器畫一張地圖

`cells` 從左上角起一列一列往下,每格一個數字:它用 `looks` 裡的第幾個圖樣。列從 0 算起,第 1、3、5…列的六角格往右半格。`gridLines: true` 會畫出格子的框線。

<!-- examples/browser.ts#map -->
```ts
import { HexCanvas, hexScene } from 'pixel-hexmap/draw';

const rows = [
  '000000000000',
  '000112211100',
  '001223344210',
  '012234444210',
  '012552772210',
  '001256666210',
  '000122221100',
  '000000000000',
];

const canvas = document.createElement('canvas');
canvas.style.imageRendering = 'pixelated';
document.body.append(canvas);

await new HexCanvas(canvas).show(hexScene({
  cols: rows[0].length,
  rows: rows.length,
  cells: [...rows.join('')].map(Number),
  looks: ['sea', 'beach', 'grass', 'forest', 'mountain', 'town', 'road', 'hills'],
}));
```

## 在 Node 畫一張地圖

`paintMap` 回傳 RGBA 像素,交給任何能寫圖檔的函式庫都行;這裡用 [pngjs](https://www.npmjs.com/package/pngjs)。只要一個地點的小圖,用 `paintMap(scene, [], { left, top, right, bottom })` 只畫那一塊,比較快。框以整數像素計,超出圖就會丟錯。第二個參數是[濾鏡](docs/zh-TW/light-and-water.md#日夜與迷霧)。

<!-- examples/node.ts#map -->
```ts
import { writeFileSync } from 'node:fs';
import { hexScene, paintMap } from 'pixel-hexmap/draw';
import { PNG } from 'pngjs';

const rows = [
  '0000000000',
  '0001221000',
  '0012332100',
  '0122332210',
  '0012442100',
  '0001221000',
  '0000000000',
];

const { width, height, data } = paintMap(hexScene({
  cols: rows[0].length,
  rows: rows.length,
  cells: [...rows.join('')].map(Number),
  looks: ['sea', 'beach', 'grass', 'forest', 'town'],
  style: 'eastern',
}));

const png = new PNG({ width, height });
png.data.set(data);
writeFileSync('map.png', PNG.sync.write(png));
```

## 文件

其他的都在[文件](docs/zh-TW/README.md)裡,一頁一個主題,使用前要知道的[限制](docs/zh-TW/README.md#限制)也在那裡。

| 文件 | 內容 |
|---|---|
| [地形、風格與設定](docs/zh-TW/terrain.md) | 所有的地形、別墅區、橋、渡口、風格、村子的地圖,以及圖樣的設定 |
| [自己的圖樣與風格](docs/zh-TW/own-looks.md) | 自己寫地形、橋、渡口和整套風格 |
| [讓模型寫圖樣與地圖](docs/zh-TW/models.md) | 讓語言模型寫圖樣、地圖,照設定寫出世界,或讀出房子的房間 |
| [隨機地圖](docs/zh-TW/random-maps.md) | 用種子做地圖、畫出已經有設定的世界、把地圖變大 |
| [從近處看](docs/zh-TW/closer.md) | 地圖上的城從近處看:街道、城區和建築,一格 150 公尺 |
| [城市](docs/zh-TW/cities.md) | 城裡哪裡是什麼樣子:富裕或貧窮、熱鬧或安靜,以及城區的用途與類型 |
| [房子裡的房間](docs/zh-TW/rooms.md) | 旅店、住家、太空船的每一層,房間和家具自動安排,之後還能加房間 |
| [日夜、迷霧與水](docs/zh-TW/light-and-water.md) | 時刻與迷霧的濾鏡、燈光、HDR,還有會動的水 |
| [地點](docs/zh-TW/places.md) | 城鎮、燈塔、遺跡等地點的小圖 |
| [放在網頁上](docs/zh-TW/on-a-page.md) | 點選、修改、拖曳與縮放,以及任何大小的地圖 |
| [放進別的引擎](docs/zh-TW/engines.md) | PixiJS、Phaser 等引擎,以及被樹和房子擋住的角色 |
| [開發](docs/zh-TW/work-on-it.md) | 測試、指令稿與示範頁 |

## 授權

[MIT](LICENSE)。示範頁的台灣地圖 `demo/src/maps/taiwan.json` 由公開圖資轉成，圖資各有授權，列在 `demo/src/app/ready-maps.ts`。
