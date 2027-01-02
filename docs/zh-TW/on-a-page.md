# 放在網頁上

[English](../en/on-a-page.md) | 繁體中文 | [所有文件](README.md)

## 點選與修改

`cellAt` 告訴你一個點在哪一格,`centerOf` 告訴你一格的中心在哪裡,單位都是格。改了地圖之後,用新的場景再呼叫一次 `show`:它會找出不同的地方,只重畫那裡,而且分段畫,頁面不會卡住。新的 `show` 會停下前一次。這段接在[會動的水的例子](light-and-water.md#會動的水)後面。

<!-- examples/moving-water.ts#click -->
```ts
import { cellAt, mapSpan } from 'pixel-hexmap';

const cells = [...map.cells];
canvas.addEventListener('click', ({ offsetX, offsetY }) => {
  const { width, height } = mapSpan(map);
  const cell = cellAt(map, { x: offsetX / canvas.clientWidth * width, y: offsetY / canvas.clientHeight * height });
  if (cell === null) return;
  cells[cell] = map.looks.indexOf('forest');
  void painter.show(hexScene({ ...map, cells }));
});
```

`dispose()` 停下所有的繪圖,並放掉 `HexCanvas` 在圖以外佔的記憶體。用完地圖時呼叫,例如 canvas 要從頁面拿掉之前。地圖與濾鏡的 canvas 維持原樣;之後要再畫,就建一個新的 `HexCanvas`。

## 拖曳與縮放

`MapGestures` 接在一個元素上,告訴你地圖被拖了多少、要放大幾倍(以哪一點為中心)、筆畫經過哪裡,每個畫面更新最多各說一次,結束時剩下的會立刻補上。它自己不移動任何東西:怎麼捲、有哪幾種大小、點了算什麼,由你決定。這裡的 `box` 是會捲動的元素,裡面是地圖的 `canvas`;`plant` 把視窗上幾個點所在的格子變成森林。

<!-- examples/gestures.ts#gestures -->
```ts
import { MapGestures, type ScreenPoint } from 'pixel-hexmap/gestures';

const ZOOMS = [0.5, 1, 2, 3, 4];
let zoom = 1;
/** What a pinch has hold of, and the zoom it began at. */
let pinch: { readonly spot: ScreenPoint; readonly zoom: number } | null = null;

/** What of the map is at `at` of the window, as shares of its width and height. */
function spotAt(at: ScreenPoint): ScreenPoint {
  const { left, top, width, height } = canvas.getBoundingClientRect();
  return { x: (at.x - left) / width, y: (at.y - top) / height };
}

/** Shows the map at another size, with `spot` of it at `at` of the window. */
function zoomTo(next: number, spot: ScreenPoint, at: ScreenPoint): void {
  zoom = Math.min(Math.max(next, ZOOMS[0]), ZOOMS[ZOOMS.length - 1]);
  canvas.style.width = `${canvas.width * zoom}px`;
  const { left, top, width, height } = canvas.getBoundingClientRect();
  box.scrollBy(left + spot.x * width - at.x, top + spot.y * height - at.y);
}

const gestures = new MapGestures(box, {
  touchScrolls: true,   // one finger scrolls the box, and a tap comes as a click
  onDrag: ({ x, y }) => box.scrollBy(-x, -y),
  onZoom(steps, at) {
    const next = ZOOMS.indexOf(zoom) + steps;
    zoomTo(ZOOMS[Math.min(Math.max(next, 0), ZOOMS.length - 1)], spotAt(at), at);
  },
  onPinch(times, from, to) {
    pinch ??= { spot: spotAt(from), zoom };
    zoomTo(pinch.zoom * times, pinch.spot, to);
  },
  onPinchEnd(at) {
    const nearest = ZOOMS.reduce((best, one) => (Math.abs(one - zoom) < Math.abs(best - zoom) ? one : best));
    if (pinch) zoomTo(nearest, pinch.spot, at);
    pinch = null;
  },
  onStroke: plant,
});
gestures.press = 'stroke';   // the left button plants trees, and the right one drags
canvas.addEventListener('click', ({ clientX: x, clientY: y }) => plant([{ x, y }]));
```

- 滾輪、觸控板上的兩指、螢幕上的兩指都是縮放。移動超過 5 像素才算拖曳,從地圖上的按鈕開始拖也可以,拖完那一下不算點。手指在移動中放開,地圖會繼續滑一段,除非系統要求減少動態。橫向滾輪與捲軸留給瀏覽器。
- `press` 決定左鍵、觸控筆與單指從下一次按下起做什麼:`'drag'` 是拖曳,沒改就是這個;`'stroke'` 是畫。改成畫的時候,中鍵與右鍵照樣可以拖。畫得快時,兩點之間可能超過一格,要沿著中間的線補上。
- `onStrokeEnd` 告訴你這一筆算不算數:後來變成雙指縮放的就不算。
- 不寫 `touchScrolls` 時,單指做的事和左鍵一樣。寫了的話,單指與觸控筆照瀏覽器原本的方式捲動,點一下就是點選;雙指縮放要兩指一起開始:瀏覽器一開始捲動,手指就歸它了。
- 地圖已經到邊時,`onDrag` 要回傳 false,滑行才會立刻停,下一次點才算點;還在滑的時候,點一下只會讓它停住。
- `stop()` 結束正在做的事,滑行也是,例如要跳到地圖的別處之前。`dispose()` 把手勢從元素上拆掉。
- 它會設定元素的 `touch-action`。地圖上的名字要加 `user-select: none`,圖片與連結要加 `draggable="false"`,不然瀏覽器會去選取或拖走它們;這些由你設定。

[`examples/gestures-camera.ts`](../../examples/gestures-camera.ts) 用自己的鏡頭做同樣的事,地圖上有按鈕,可以切換成畫,還有一個函式,讓小地圖把手指留給周圍的頁面。

## 留著畫過的圖

之後還會再看的地圖,不必重畫一次。`pictureKey` 給一個場景一串文字:文字相同,圖就相同,會動的水也是;只要看得出不同,文字就不同。`snapshot` 把 canvas 上的地圖複製一份(還沒全部畫好時是 null),蓋過濾鏡的話,濾鏡要用的燈光與黑暗也一起留;`restore` 把它一次放回去,再從那裡接著做:下一次 `show` 只畫不同的地方,水和 `show` 之後一樣會動,濾鏡也蓋在上面。那一份不會被改到。它的結果和 `show` 一樣,只蓋某些格子的濾鏡,以及那一份裡沒有的燈光,都畫好了才算完成。這裡的 `canvas` 是頁面上的一張。

<!-- examples/snapshots.ts#snapshots -->
```ts
import type { HexMap } from 'pixel-hexmap';
import { HexCanvas, hexScene, pictureKey, type MapSnapshot } from 'pixel-hexmap/draw';

const snapshots = new Map<string, MapSnapshot>();
const painter = new HexCanvas(canvas);

async function show(map: HexMap): Promise<void> {
  const scene = hexScene(map);
  const key = pictureKey(scene);
  const snapshot = snapshots.get(key);
  if (snapshot) await painter.restore(scene, snapshot);
  // Only a part of it is painted when a newer map comes.
  else if (await painter.show(scene)) {
    const made = painter.snapshot();
    if (made) snapshots.set(key, made);
  }
}
```

要留幾張、什麼時候丟掉,由你決定:`pixelCount` 是一份佔多少像素,每個 4 位元組:和圖本身一樣多,蓋過濾鏡的最多四倍。不要的那份呼叫 `dispose`,不然 Safari 不會放掉它的記憶體。這串文字只在套件的同一個版本裡有效。

## 大地圖

`HexView` 可以顯示任何大小的地圖:給它一個和地圖一樣大的元素,放在網頁上會捲動的地方。它只畫看得到的部分和周圍一些,在 Worker 裡畫,並且先畫好要捲過去的那一邊。要縮放,就改元素的大小;什麼時候該縮放,由 [`MapGestures`](#拖曳與縮放)告訴你。這裡的 `map` 有 300 × 300 格:

<!-- examples/large-map.ts#view -->
```ts
import { daylight, mapSpan } from 'pixel-hexmap';
import { HexView } from 'pixel-hexmap/draw';

const [box, sheet] = [document.createElement('div'), document.createElement('div')];
box.style.cssText = 'width: 60rem; height: 40rem; overflow: auto';
box.append(sheet);   // as large as the map: the box scrolls over it
document.body.append(box);

/** Shows the map with cells `side` pixels wide. */
function zoomTo(side: number): void {
  const { width, height } = mapSpan(map);
  sheet.style.width = `${width * side}px`;
  sheet.style.height = `${height * side}px`;
}

zoomTo(24);
const view = new HexView(sheet);
view.setFilters([daylight(21)]);
view.moveWater(true);
await view.show(map);
```

- 拉遠之後換一種畫法,有一格 24、12、6、4、2 像素五級:樹、房子和山變少、變大,河、路和城牆變寬。從 6 像素起,地區地圖上的每座城鎮與城市上面多一張小圖;看得出街區的大城、你自己寫的圖樣,還有會蓋到 `keepClear` 格子的,都不放。每樣東西的位置都不變。
- `show` 收的是地圖本身,不是 scene,而且只畫和上一張不同的地方。看得到的部分都畫好時,結果是 true。
- `setFilters` 和 `setHdrLights` 的作用和 `HexCanvas` 的一樣,但不用給 canvas。水也不用,`moveWater` 讓它在一格 12 像素以上時流動。
- 剛打開的地圖先鋪一張粗略的底圖:每一格只畫它自己那種地形,沒有邊界、燈光和城鎮上的小圖。真正的圖從中間開始,畫好一塊就蓋上去一塊;在手機上,全部畫完可能要好幾十秒。捲到還沒畫好的地方時,先看到的也是這張底圖,蓋著同樣的濾鏡。`show(map, { onFirst: () => … })` 在畫面上開始有東西時呼叫一次,`onRough` 則在看得到的地方都有東西時呼叫,這時就可以拿掉「載入中」。看得到的地方全部畫好後,`show` 才 resolve。
- 一格在元素裡的位置用 `cellAt` 和 `centerOf` 算,換算成 `mapSpan` 的比例。你放進這個元素的東西會疊在地圖上面。
- `new HexView(sheet, { onWork: work => … })` 在它正在做的事改變時通知,可以拿來在頁面上放提示:`'painting'` 是看得到的地方還沒畫好,`'zooming'` 是畫面上還是另一種遠近、當時已經畫好的圖(用 `levels` 的地圖最多一秒,之後算 `'painting'`),`null` 是都畫好了,或不會再有了。地圖不在畫面上時是 `null`;每換一張地圖都會有一下子是 `'painting'`,所以提示晚一點再出現比較好。
- `new HexView(sheet, { workers, mostPixels })`:不寫的話用 3 個 Worker,畫好的部分最多留 1,600 萬像素,每個 4 位元組。留少一點比較省記憶體,但捲回來時要重畫的比較多。每個 Worker 都要佔自己的記憶體,所以手機上要開少一點:在 Chrome 裡,只要有一個記憶體不夠,整個網頁就會當掉。網頁上所有的 `HexView` 共用 Worker;自己傳 `createWorker` 的,傳同一個函式才會共用。五秒沒有東西要畫,就只留一個 Worker。
- 地圖可以大到一百萬格:Worker 只準備它要畫的那一塊和周圍的地。在 Chrome 裡,1000 × 1000 格的地圖用 3 個 Worker,網頁最多大約用 800 MB;再蓋上一個遮住整張地圖的濾鏡,大約 900 MB。
- Vite 8 和 webpack 會自己找到 Worker 的程式。Vite 7 的開發伺服器要在設定裡加上 `optimizeDeps: { exclude: ['pixel-hexmap'] }`。Angular 不會處理套件裡的 Worker:在你自己的 worker 檔裡 import `pixel-hexmap/worker`,再傳入 `createWorker: () => new Worker(new URL('./map.worker', import.meta.url), { type: 'module' })`。Worker 開不起來時,由網頁自己一點一點畫。
- `dispose()` 會把地圖從網頁上拿掉。最後一個用到 Worker 的 `HexView` 拿掉時,Worker 也會停。

`HexCanvas` 和 `paintMap` 畫的是一整張圖,一格寬 24 像素。地圖太大時格子會縮小,最小 2 像素,讓一張圖不超過 400 萬像素、單邊不超過 16,384 像素,這是各家瀏覽器都畫得出來的大小;`pixelsPerCell` 會告訴你一格是幾像素。小於 24 時水不會動。大約從一百萬格、或單邊八千格起,就算每格 2 像素也會超過上限。

### 一塊一塊做的地圖

一邊幾千格的地圖,不會為了看而整張做出來。`CellSource` 是一次給一塊的地圖:`cols`、`rows`、`looks` 和 `HexMap` 一樣,`cellsIn(part)` 給出其中一個長方形的格子,從那一塊自己的左上角算 `row * cols + col`,可以馬上給,也可以晚點給。格子可以像這裡要了才算,也可以來自 worker、資料庫或伺服器。這段接在[從近處看](closer.md)的第一個範例後面。

<!-- examples/random.ts#farther -->
```ts
import { fartherSource, type CellSource, type MapPart } from 'pixel-hexmap';

const source: CellSource = { cols: near.cols, rows: near.rows, looks: near.looks, cellsIn: asked => closerCells(near.job(asked)).cells };

/** `of`, with each part kept under a key that is another one when the cells are. */
function keeping(of: CellSource, keyOf: (asked: MapPart) => string): CellSource {
  const kept = new Map<string, Promise<ArrayLike<number>>>();
  const cellsIn = (asked: MapPart) => {
    const key = keyOf(asked);
    const known = kept.get(key);
    if (known) return known;
    const cells = Promise.resolve(of.cellsIn(asked));
    kept.set(key, cells);
    cells.catch(() => kept.delete(key));
    return cells;
  };
  return { ...of, cellsIn };
}

const keyNear = (asked: MapPart) => JSON.stringify(near.job(asked));
const five = fartherSource(keeping(source, keyNear), 5);   // 5 × 5 cells in each
const keyFive = (asked: MapPart) => JSON.stringify([5, asked, five.partsUnder(asked).map(keyNear)]);
const fifteen = fartherSource(keeping(five, keyFive), 3);   // 15 × 15 of the closest ones

// Harrowgate with the land around it.
const around = { west: Math.round(x / 5) - 20, north: 2 * Math.round(y / 10) - 16, cols: 40, rows: 32 };
const farOff: HexMap = { cols: 40, rows: 32, cells: await five.cellsIn(around), looks: five.looks };
```

`fartherSource(source, by)` 是同一片土地從更遠的地方看,一格是原本的 `by` × `by` 格,`by` 是奇數。畫整個國家時用它。它也是一個 `CellSource`,所以更遠的一層從它做,不必從最近的格子做。

- 一格取裡面最多的那種地形,`looks` 裡每個號碼分開數。`closerWorld` 的同一種地會有好幾個號碼,例如交給它的 `map` 上的森林,和草地裡長出來的小樹林,所以有少數幾格顯示的不是真正最多的那種。河、路、橋、牆、城門只要經過就算,原本相連的還是相連,一格寬;原本比 `by` 還寬的,會不只一格;有渡口的格子就是渡口。`small` 的牆、門、土路和渡口不算,那是[建築群](cities.md#建築群)的圍牆、[住宅](cities.md#住宅)之間的小路和港口裡的棧橋。誰蓋住誰的順序是城門、渡口、房子、路和橋、河、牆。
- 房子佔一格的三分之一以上時會顯示,比相鄰每一格的房子都多時也會,所以小村子還是找得到。好幾座緊鄰時可能只剩最大的那座;有城牆的小鎮從很遠的地方看,可能只剩城門。
- 一格裡沒看過的超過一半,就是沒看過。所以先用全部的格子縮,再蓋上迷霧。
- 一塊的格子不會因為旁邊要了哪些塊而不同。它向來源要的是從地圖左上角算起、256 × 256 格的塊,每次要的時候同時最多四塊,用完不留,所以地圖多大都不佔記憶體。算起來久的,像 `keeping` 那樣自己留著;它不會丟掉任何東西。
- `partsUnder(part)` 是這一塊由下面哪些塊做成。下面每一塊都有鍵時(例如 `closerWorld` 的 job),把它們、`by` 和這一塊本身合起來,就是這一塊的鍵(同一組下面的塊可以做出很多不同的塊):一座城鎮改了,只有蓋到它的塊換鍵,其他的都還能用。要長期存在資料庫裡的鍵,用這段長文字的雜湊比較好,而且要把 `looks` 也算進去,因為每個圖樣是哪一種地形,會決定顯示什麼。

### 很大的地圖

沒有人手上有整張的地圖,`HexView` 也能顯示。不給它 `HexMap`,改給 `levels`:同一片土地的幾種大小的格子,每一種都是一個 [`CellSource`](#一塊一塊做的地圖),從最近的排到最遠的,後一種的一格是前一種的 3、5、7 這樣的奇數格寬。它要用到時才要看得到的格子,並留著最近用過的。`box` 和 `sheet` 和[上面](#大地圖)的一樣,`settings` 是 [`closerWorld`](closer.md) 的設定,`map` 是裡面的那張地圖,元素的大小照 `levels` 的第一個:

<!-- examples/very-large-map.ts#view -->
```ts
import { FILTERS, fartherSource, mapSpan, type CellSource, type PartFilter } from 'pixel-hexmap';
import { HexView } from 'pixel-hexmap/draw';
import { closerCells, closerWorld } from 'pixel-hexmap/random';

const near = closerWorld(settings);
const source: CellSource = { cols: near.cols, rows: near.rows, looks: near.looks, cellsIn: part => closerCells(near.job(part)).cells };
const five = fartherSource(source, 5);
const levels = [source, five, fartherSource(five, 3)];   // from close up to the farthest

const { width, height } = mapSpan(source);
/** Shows the map with the closest cells `side` pixels wide, or a part of a pixel. */
function zoomTo(side: number): void {
  sheet.style.width = `${width * side}px`;
  sheet.style.height = `${height * side}px`;
}

/** Darker where it is more than 6 km from the middle of the first town. */
const [{ middle }] = near.towns;
const away: PartFilter = {
  ...FILTERS.remembered,
  cells: ({ west, north, cols, rows }, level) => Uint8Array.from({ length: cols * rows }, (_, i) => {
    const by = [1, 5, 15][level];
    const [x, y] = [(west + i % cols + 0.5) * by, (north + Math.floor(i / cols) + 0.5) * by];
    return (x - middle.x) ** 2 + (y - middle.y) ** 2 > 40 ** 2 ? 1 : 0;
  }),
};

// A mark of your own on each town.
for (const town of near.towns) {
  const mark = document.createElement('div');
  mark.style.cssText = `position: absolute; left: ${town.middle.x / width * 100}%; top: ${town.middle.y / height * 100}%`;
  mark.textContent = 'Harrowgate';
  sheet.append(mark);
}

zoomTo(2);
const view = new HexView(sheet);
view.setFilters([away]);
await view.show({ levels, style: map.style, scale: map.scale });

// Once something was built there:
view.renew({ west: Math.round(middle.x), north: Math.round(middle.y), cols: 1, rows: 1 });
```

- 從近處開始用第一個來源的圖,一格 24 到 2 像素,再遠就輪到後面的來源。一塊還沒到時,先顯示下一個來源的樣子,比較模糊,所以遠的來源要能很快回答。換到另一級超過一秒還沒到齊,就先顯示已經有的。`show(map, { onRough: () => … })` 會在看得到的地方都有東西時呼叫一次,哪怕還很粗略。`onFirst` 在第一塊出現時呼叫,任何地圖都能用。
- 做起來久的,放在 [worker](closer.md) 裡做,而且最好存進資料庫,用鍵去找,就像 `keeping` 留在記憶體裡那樣:每個來源被要的是從左上角算起、256 × 256 格的塊,同時最多四塊;很久沒看到的塊,之後會再要一次。
- `renew(part)` 是說第一個來源的這一塊變了。它的格子會重新要,更遠的來源裡用到它的也會。原本的圖會留到新的畫好,而且只重畫不同的地方。要呼叫幾次都可以,先給粗略的答案、之後再換成比較好的也行。
- 來源失敗、或給的不是地圖的一塊時,那裡留著更遠的樣子,其他的照常。`show` 會以第一個錯誤 reject;那一塊再次被看到、或 `renew` 時會再要一次。`show` 結束之後,每次 `show`、每次換蓋住某些格子的濾鏡後,第一個錯誤由 `reportError` 說;`AbortError` 表示是你自己取消的,不會說。
- 只蓋住某些格子的濾鏡,在這裡是 `PartFilter`:它的 `cells` 是一個函式,對某一層 `levels` 的一塊,每格給 1 或 0,可以馬上給,也可以晚點給。每一塊只問一次,`renew` 過或很久沒看到的才會再問。要改就換一個新的函式,新的還沒回答的地方會留著舊的濾鏡。新來的地或變了的地跟蓋在上面的濾鏡最多互等一秒,這樣濾鏡遮住的東西不會先露出來;更慢或失敗時,地先套舊的濾鏡,沒有舊的就不套;失敗也會讓 `show` reject。`cells` 是清單的濾鏡在 `levels` 上會略過,`PartFilter` 在 `HexMap` 上也是。
- 城鎮上面沒有小圖,也沒有 `keepClear` 和 `gridLines`。`closerWorld` 的 `towns` 會告訴你每座城鎮在哪裡,可以像上面那樣放自己的標記,在近處再把它藏起來。
