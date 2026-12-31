# 日夜、迷霧與水

[English](../en/light-and-water.md) | 繁體中文 | [所有文件](README.md)

## 日夜與迷霧

濾鏡是蓋在地圖上的一層顏色,`opacity` 是遮住多少,0 到 1。不寫 `cells` 就蓋住整張地圖;寫了就只蓋那些格子,並往旁邊的格子淡出。一串濾鏡裡,第一個在最下面。

<img src="../filters.png" width="1548" alt="一座有城牆的城市:清晨、中午、黃昏,和窗戶亮起來的夜晚;接著是白天與夜裡的迷霧、周圍標成紅色的區域,最後是 infernal 風格的夜晚,窗戶像在燃燒。">

- **一天的時間**:`daylight(hour)` 給出某個時刻的濾鏡,0 到 24,超過就重新算起;白天是 null,放進濾鏡的清單會直接略過。清晨與黃昏是慢慢變的。
- **戰爭迷霧**:格子不寫圖樣而寫 `UNSEEN` 就是一片黑,不管蓋什麼濾鏡,圖上都看不出那裡有什麼。`FILTERS.remembered` 給看過、但現在不在視線內的格子;同一批格子蓋兩次會更暗。
- **一塊區域**:一個國家、法術的範圍、走得到的地方,都是在那些格子上蓋一個顏色。

`paintMap` 在場景後面接濾鏡。這裡的 `map` 是你自己的地圖,`cells` 要是一般的陣列;`daysSince` 記著每個看過的格子是幾天前看的。

<!-- examples/fog.ts#fog -->
```ts
import { FILTERS, UNSEEN, daylight } from 'pixel-hexmap';
import { hexScene, paintMap } from 'pixel-hexmap/draw';

const scene = hexScene({ ...map, cells: map.cells.map((look, cell) => (daysSince.has(cell) ? look : UNSEEN)) });
const lastSeen = (days: number) => [...daysSince.keys()].filter(cell => daysSince.get(cell)! >= days);

const picture = paintMap(scene, [
  daylight(21),
  { ...FILTERS.remembered, cells: lastSeen(1) },
  { ...FILTERS.remembered, cells: lastSeen(14) },   // once more, and so darker
]);
```

<img src="../fog.png" width="876" alt="島的一部分在霧裡:有人站著的附近是亮的,走過的地方比較暗。">

在頁面上,`HexCanvas` 的 `setFilters` 把濾鏡畫在另一張 canvas,疊在地圖上面。時刻一秒換十次也可以;地圖不用重畫,只有[夜裡換顏色](#夜裡發亮的東西)的花紋例外:

<!-- examples/filters.ts#filters -->
```ts
import { daylight } from 'pixel-hexmap';
import { HexCanvas, hexScene } from 'pixel-hexmap/draw';

const frame = document.createElement('div');
frame.style.cssText = 'position: relative; image-rendering: pixelated';
const [land, over] = [document.createElement('canvas'), document.createElement('canvas')];
over.style.cssText = 'position: absolute; left: 0; top: 0; pointer-events: none';
frame.append(land, over);
document.body.append(frame);

let hour = 17;
const painter = new HexCanvas(land);
void painter.setFilters(over, [daylight(hour)]);   // comes with the map
await painter.show(hexScene(map));

const clock = setInterval(() => {
  hour += 0.05;
  void painter.setFilters(over, [daylight(hour)]);
}, 100);
```

- 之後每次 `show` 的地圖都會有這些濾鏡,剛看到的格子也不會先亮一下。給空的清單就全部拿掉。
- 沒有濾鏡時,不會為濾鏡多畫或多留任何東西。像這裡在 `show` 之前先呼叫,第一批濾鏡會跟著地圖一起出現;地圖已經在畫面上的話,要先一塊一塊畫好會發亮的東西才會蓋上,大約和畫那張地圖一樣久。之後蓋住整張地圖的濾鏡怎麼換都是當下就好。
- 清單是空的時候(例如白天),新的地圖和沒有濾鏡時一樣畫;下一批濾鏡只需要等這段時間變過的部分。
- 只蓋某些格子的濾鏡畫一次就留著,只要你傳的是同一個 `cells` 陣列;要改就給新的陣列。新的畫好之前,原來那個會留在原位。
- 燈光會把清單裡排在它前面的濾鏡一起照開,所以迷霧和區域要放在夜晚後面,像上面那樣。
- [HDR 燈光](#比白色更亮的燈光)的 canvas 疊在濾鏡上面。
- [會動的水](#會動的水)那幾張 canvas 要放在兩者之間,水才會在濾鏡底下。
- 濾鏡全部蓋好時,`setFilters` 的結果是 true;先來了別的濾鏡或 `dispose`,或是還沒有地圖,就是 false。

`keepClear` 讓格子的中間空著,留給你自己畫、不會移動的標記,例如地點的名字;會走動的標記直接畫在上面,不然走到哪裡,哪裡的房子就會讓開。拉遠時,[`HexView`](on-a-page.md#大地圖) 放在城鎮上的小圖也會讓給它。

### 夜裡發亮的東西

濾鏡寫了 `lights`(0 到 1),地圖上會發亮的東西就會透出來:夜晚是 1,黃昏大約一半。燈光周圍的濾鏡也會變淡,旁邊的牆和地面露出原本的顏色。城市的窗戶與招牌、岩漿、螢火蟲一開始就會亮。配方裡用 `shines` 寫哪些東西會亮,白天的樣子不變。

| 欄位 | |
|---|---|
| `pixels` 的 `shines` | 會亮的字元各給一個顏色,例如窗戶:`{ g: '#ffc96b' }` |
| 其他形狀的 `shines` | 夜裡的顏色;`peak` 與 `mound` 不會亮 |
| `large` 的 `bridge` 的 `lamp`、`shines` | [燈的顏色,以及橋邊和纜索的顏色](own-looks.md#自己的橋) |
| `ferry` 的 `lamp` | [燈和窗戶的顏色](own-looks.md#自己的渡口) |
| `ground.shines` | 寫 `true`,地面就用自己的顏色發亮,像岩漿 |
| `buildings.shines` | 城市亮著的窗戶的顏色,最多 12 色;沒寫就用 `windows` 的 |
| `ground.layers` 裡的 `lit` | `lights` 到一半以上時,這層花紋改用的顏色,例如 `cyberpunk` 海浪上的霓虹;它本身不發亮,夜色照樣蓋在上面 |

`filterSprite` 把濾鏡用在單獨一張圖上,例如[地點](places.md)的圖:先畫圖,再套濾鏡,最後用 `outlined` 加邊,邊就會是亮的。光暈會讓圖變大,`rim` 也跟著變大。

### 比白色更亮的燈光

螢幕開著 HDR 時,`HexCanvas` 的 `setHdrLights` 讓亮著的窗戶、霓虹與岩漿比網頁的白色更亮。它要多一張 canvas,疊在濾鏡那張的正上方。這段接在上面有時鐘的例子後面:

<!-- examples/hdr.ts#hdr -->
```ts
const glow = document.createElement('canvas');
glow.style.cssText = 'position: absolute; left: 0; top: 0; pointer-events: none';
frame.append(glow);   // over the filters, under your markers

const option = document.createElement('label');
const box = Object.assign(document.createElement('input'), { type: 'checkbox', checked: true });
option.append(box, ' HDR lights, best on an OLED screen. Turn them off if the dark turns grey or lights have a halo.');
document.body.append(option);

const hdrScreen = matchMedia('(dynamic-range: high)');
const offer = () => { option.hidden = !hdrScreen.matches; };
hdrScreen.addEventListener('change', offer);   // the window went to another screen, or HDR was turned on or off
offer();

const light = () => painter.setHdrLights(box.checked ? glow : null);   // { brightness: 5 } for five times as bright, not three
box.addEventListener('change', () => void light());
await light();
```

**這是給 OLED 螢幕用的。** 畫面是很暗的地圖上有很多很小的亮點,對靠背光的螢幕是最難的情況:

| 螢幕 | |
|---|---|
| OLED、QD-OLED | 最適合:每個像素自己發光 |
| Mini LED | 分區夠多就可以 |
| 分區少或沒有分區的 LCD;QLED 也是 LCD,不少屬於這一類 | 燈的旁邊有一圈光暈,或整片暗處變灰 |

網頁只問得到 HDR 有沒有開,問不到是哪一種螢幕。所以要像上面那樣給使用的人一個開關,並說明什麼時候該關。

- 需要 Chrome 或 Edge 131 以上,並且有 WebGPU;只在 Chrome 上量過。瀏覽器做不到,或螢幕沒開 HDR 時,`setHdrLights` 的結果是 false,那張 canvas 是空的,地圖就是一般的燈光。
- `brightness` 是燈光變成幾倍亮,不寫是 3。超過螢幕能力的部分由螢幕截掉。
- 之後每次換地圖、換濾鏡都會跟著變;螢幕的 HDR 開關或視窗換了螢幕也會。白天不會為它多留東西。畫它的程式在 HDR 螢幕上第一次用到時才載入。
- canvas 要是新的,拿過 2D 的不能用。它不處理點選,所以要設 `pointer-events: none`。
- `paintMap`、`filterSprite` 和存下來的圖沒有 HDR。[遊戲引擎](engines.md)的 WebGL 畫面也沒有:在頁面上把燈光的 canvas 疊在引擎的 canvas 上,跟著鏡頭一起移動與縮放。
- 光是靠「顏色大於 alpha」加到畫面上的。Chrome 會照加,但規格沒有定義這種顏色該怎麼顯示,以後的瀏覽器有可能顯示得不一樣。

### 從 0.4 升級

`shades` 和 `SHADES` 拿掉了。原本是 `faded` 的格子蓋一次 `FILTERS.remembered`,`old` 的蓋兩次,上面的 `lastSeen` 就是這樣做。現在只要看過的格子,水都會動。很多名稱也換了,[更新紀錄](../../CHANGELOG.md)有新舊對照。

## 會動的水

地圖整張畫好時,`HexCanvas` 會告訴 `onWater` 圖上哪個範圍有會動的水,沒有就是 null。`paintWater` 接著畫出後面幾個影格,一張 canvas 一個,再用幾行 CSS 輪流顯示。地圖改變時,`HexCanvas` 會自己清空這幾張 canvas,畫好後再通知一次 `onWater`,所以它們可以一直留在頁面上。

<!-- examples/moving-water.ts#water -->
```ts
import { HexCanvas, WATER_CANVASES, hexScene } from 'pixel-hexmap/draw';

const frame = document.createElement('div');
frame.className = 'hexmap';
const canvas = document.createElement('canvas');

const waves = Array.from({ length: WATER_CANVASES }, (_, i) => {
  const wave = document.createElement('canvas');
  wave.className = `wave wave-${i + 1}`;
  return wave;
});
frame.append(canvas, ...waves);
document.body.append(frame);

const painter = new HexCanvas(canvas, {
  onWater(box) {
    if (!box) return;   // none of the water can move, and the waves are empty
    for (const { style } of waves) [style.left, style.top] = [`${box.left}px`, `${box.top}px`];
    void painter.paintWater(waves);
  },
});
await painter.show(hexScene(map));
```

<!-- examples/moving-water.css -->
```css
.hexmap {
  position: relative;
  width: max-content;
}

.hexmap canvas {
  display: block;
  image-rendering: pixelated;
}

.hexmap .wave {
  position: absolute;
  opacity: 0;
  pointer-events: none;
  animation: 1.8s steps(1) infinite;
}

.hexmap .wave-1 { animation-name: wave-1; }
.hexmap .wave-2 { animation-name: wave-2; }
.hexmap .wave-3 { animation-name: wave-3; }

@keyframes wave-1 { 25% { opacity: 1; } 50% { opacity: 0; } }
@keyframes wave-2 { 50% { opacity: 1; } 75% { opacity: 0; } }
@keyframes wave-3 { 75% { opacity: 1; } }

@media (prefers-reduced-motion: reduce) {
  .hexmap .wave { display: none; }
}
```

圖不照原尺寸顯示時,水的位置與大小改用圖的百分比。不想讓水動時,`clearWater` 會清空這幾張 canvas。
