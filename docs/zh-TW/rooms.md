# 房子裡的房間

[English](../en/rooms.md) | 繁體中文 | [所有文件](README.md)

`pixel-hexmap/rooms` 從上往下畫出房子裡面,一層一張:旅店、住家、學校、太空船都可以。你只說有哪些房間,房間的位置、門窗和家具由它安排;之後再多說幾間,原本的都留在原位。

<img src="../rooms.png" width="846" alt="同一間旅店的 14 種風格:有桌子的大廳、吧台、廚房和儲藏室,以及門窗和家具。">

## 一棟房子

每間房有 `id`,是你自己給它的名字,還有 `kind`,是哪一種房間。`floor` 是樓層:0 是地面,1 是樓上,-1 是地下。

<!-- examples/rooms.ts#house -->
```ts
import { drawFloor, housePlan, type HouseRoom } from 'pixel-hexmap/rooms';

const rooms: readonly HouseRoom[] = [
  { id: 'Taproom', kind: 'hall' },
  { id: 'Counter', kind: 'bar' },
  { id: 'Kitchen', kind: 'kitchen' },
  { id: 'Blue room', kind: 'bedroom', floor: 1 },
  { id: 'Red room', kind: 'bedroom', floor: 1 },
  { id: 'Cellar', kind: 'storage', floor: -1 },
];
const inn = housePlan({ rooms, style: 'medieval', seed: 5 });
const { pixels } = drawFloor(inn, 0);
```

`housePlan` 安排房間,`drawFloor` 畫出其中一層。圖上 16 個像素是一公尺,請放大整數倍(2 或 3 倍),並關掉平滑。

| 設定 | 作用 | 沒寫的時候 |
|---|---|---|
| `rooms` | 房子裡的房間 | |
| `style` | 地圖的[風格](terrain.md#風格)之一,牆、地板和家具會跟著換 | 跟 `before` 一樣,或 `medieval` |
| `seed` | 房間相同的兩棟房子,靠它長得不同 | 跟 `before` 一樣,或 0 |
| `before` | 先前的平面圖,用在[會長大的房子](#會長大的房子) | |

- 房間多的樓層會有走廊。有好幾層的房子會有樓梯間,每一層都在同一個位置;[指定了樓梯](#房間怎麼相連)的樓層不需要。兩者在平面圖裡都是 `id: null`;你自己說有一條,它就用你給的 `id`。
- 大門在地面那一層:開在 `entrance`,沒有的話開在大廳、客廳、店面或吧台。有 `airlock` 的房子從那裡進出;以 `courtyard` 為主的房子從中庭進出,不另開大門。
- 設定相同,平面圖就相同,每一種瀏覽器都是。
- 每棟房子的東西都不太一樣:床、地毯和沙發有不同的顏色和花樣,桌上擺的東西不同,車子也有好幾種。車庫的大門開在有空地的那一面,裡面的車對著它。
- 每種風格的牆上都藏了幾個梗,用 `noJokes` [可以拿掉](#放在網頁上)。

## 房間的種類

共 32 種,名稱在 `ROOM_KINDS`,`isRoomKind` 判斷一個字是不是其中之一。都不是的時候用 `room`。

<img src="../room-kinds.png" width="868" alt="32 種房間各一張和名稱,用它常見的風格畫:大廳、臥室、店面、鍛造間、實驗室、神龕、牢房、中庭等。">

`pixel-hexmap/prompt` 的 `ROOM_SUBJECTS` 說明每一種是什麼,給要挑種類的語言模型看。模型也可以[從一段文字讀出所有房間](models.md#房子)。

## 房間裡有什麼

房間裡的東西由種類決定。寫了 `things` 就只放你寫的那些,房間也照它們需要的大小來做。

<!-- examples/rooms.ts#things -->
```ts
import { missingIn } from 'pixel-hexmap/rooms';

const diner = housePlan({
  rooms: [
    {
      id: 'Dining room', kind: 'dining', things: [
        { what: 'table', count: 3, seats: { what: 'chair', count: 4 } },
        { what: 'table', seats: { what: 'sofa', count: 2 }, at: 'window' },
        { what: 'counter', seats: { what: 'stool', count: 3 } },
        { what: 'screen' },
        { what: 'plant', count: 2 },
      ],
    },
    { id: 'Kitchen', kind: 'kitchen' },
  ],
  style: 'modern',
});
const missing = diner.floors[0].rooms.flatMap(missingIn);   // empty: there is room for all of it
```

<img src="../told-rooms.png" width="488" alt="範例裡的餐廳,四種風格:桌子、沙發、櫃台、屏風和盆栽都一樣,家具換成各風格的樣子。">

| 設定 | 作用 | 沒寫的時候 |
|---|---|---|
| `what` | 是什麼,`THING_NAMES` 的 55 種之一,例如 `bed`、`table`、`hearth`、`vehicle` | |
| `count` | 有幾個 | 1 |
| `seats` | 每張桌子、書桌或櫃台旁坐的是什麼(`SEAT_NAMES` 之一),以及幾個 | 通常有的那些 |
| `at` | `window` 靠外牆,`wall` 靠後面的牆,`corner` 在角落,`middle` 在中間。床、櫃子這類要靠牆的,除了 `middle` 都留在後面的牆邊 | 它通常在的地方 |

- 樣子由風格決定:`hearth` 在東方是火塘,`vehicle` 會是馬車、汽車或探測車。
- `other` 給沒有名稱可用的東西,不會畫出來。
- 房間最多放大到同種房間的兩倍寬、兩倍深。還是放不下的由 `missingIn` 告訴你,`other` 和桌邊坐不下的位子也算在內。一間最多畫 200 件,一張桌子連同座位算一件。
- 清單是空的,房間就是空的。樓梯間只放得下樓梯。

## 房間的大小和位置

房間會自己找位置。你知道該在哪裡的時候,寫出來:

<!-- examples/rooms.ts#places -->
```ts
const manor = housePlan({
  rooms: [
    { id: 'Hall', kind: 'hall', size: 120, side: 'front' },
    { id: 'Kitchen', kind: 'kitchen', side: 'back' },
    { id: 'Pantry', kind: 'storage', beside: 'Kitchen', side: 'right' },
    { id: 'Library', kind: 'library', side: 'left' },
    { id: 'Bedroom', kind: 'bedroom', floor: 1 },
  ],
  seed: 1,
});
const upstairs = drawFloor(manor, 1, { around: 'street' });
```

<img src="../room-places.png" width="664" alt="範例裡的莊園在街上:大廳在前面,圖書室在左邊,廚房在後面,儲藏室在廚房右邊。樓上那一層,臥室四周看得到一樓的屋頂。">

| 欄位 | 說的是 |
|---|---|
| `size` | 大約幾平方公尺:最小是同種房間最小的尺寸,最大到每邊兩倍 |
| `side` | 在房子的哪一側:`front` 前、`back` 後、`left` 左、`right` 右、`middle` 中間,或 `north`、`east`、`south`、`west`。前面是南邊 |
| `beside` | 要緊鄰哪一間,填它的 `id`,有沒有門都可以。這時 `side` 是指在那一間的哪一側 |

- `side` 和 `beside` 是希望:放不進去的時候,房間會在別的地方。中間大多是最大的那間,寫 `middle` 不一定如願。
- `beside` 只能是同一層的房間。寫了別層的,連同那個 `side` 都不會有作用。
- 指定的[相連](#房間怎麼相連)比這兩個優先:先有門或樓梯,再看位置。
- 走廊的 `size` 只改長度,不會變寬。樓梯間只有一種大小;有樓梯的房間至少放得下樓梯。
- `size` 比 `things` 優先:小房間裡擺不下的東西,由 `missingIn` 告訴你。
- 房間第一次找位置的時候才算數。`before` 裡已經有的房間維持原樣。

## 房間怎麼相連

沒寫的時候,門開在該開的地方,每間都走得到。兩間之間是什麼用 `joins` 寫,從哪一間進去用 `inside` 寫。

<!-- examples/rooms.ts#joins -->
```ts
import { missingWays } from 'pixel-hexmap/rooms';

const lair = housePlan({
  rooms: [
    { id: 'Shop', kind: 'shop' },
    { id: 'Workshop', kind: 'workshop', joins: [{ to: 'Shop', by: 'arch' }] },
    { id: 'Office', kind: 'office', joins: [{ to: 'Shop', by: 'door' }, { to: 'Hideout', by: 'stairs' }] },
    { id: 'Bedroom', kind: 'bedroom', inside: 'Office' },
    { id: 'Hideout', kind: 'meeting', floor: -1 },
    { id: 'Strongroom', kind: 'vault', floor: -1, joins: [{ to: 'Hideout', by: 'heavy_door' }] },
  ],
  seed: 2,
});
const apart = missingWays(lair);   // empty: each pair has its way
```

<img src="../joined-rooms.png" width="568" alt="範例裡的房子:地面層的工坊和店面相通,臥室只有一扇門通辦公室,辦公室裡有往下的樓梯。地下的保險庫用鐵門和密室相連,樓梯從密室上來。">

| `by` | 是什麼 |
|---|---|
| `door` | 一扇門 |
| `heavy_door` | 鐵門,例如保險庫或牢房的門 |
| `arch` | 沒有門的開口,旁邊還留著一段牆 |
| `open` | 整面牆都沒有,兩間其實是一大間的兩部分 |
| `stairs` | 樓梯,連接上下相鄰的兩層 |

- 寫在其中一間就好;兩邊寫得不一樣時,先寫的算。不同樓層的兩間不管寫什麼都是樓梯,同一層寫 `stairs` 就是一扇門。
- 寫了 `inside` 的房間只有那一扇門,除非另外指定;大門也不會開在它那裡。只有少了門就有房間走不到時,才會多開一扇。車庫和氣閘照樣有自己對外的門。
- `inside` 寫的是別層的房間時,意思是有樓梯通到那裡,同一層的門不受影響。
- 樓梯在兩間房裡,上下兩層的同一個位置。有樓梯通到的樓層不需要樓梯間。
- 不是每一種都排得出來:同一層的三間很少能兩兩相鄰,一間旁邊最多接得下五六間。沒排成的由 `missingWays` 告訴你,每間房還是都走得到。
- 有 `before` 的時候,後來才說要相連的兩間,相鄰就開門,上下重疊就有樓梯,不會為此搬動任何東西;新的門會避開原有的樓梯。

## 通往別處的出口

通往房子以外的路用 `exits` 寫:`to` 是那個地方在你那邊的 id,圖上會畫在房間裡。大門不算,房子自己會有。

<!-- examples/rooms.ts#exits -->
```ts
import { exitAt } from 'pixel-hexmap/rooms';

const tavern = housePlan({
  rooms: [
    { id: 'Taproom', kind: 'bar' },
    { id: 'Kitchen', kind: 'kitchen', exits: [{ to: 'alley', by: 'door' }] },
    { id: 'Cellar', kind: 'storage', floor: -1, joins: [{ to: 'Kitchen', by: 'stairs' }], exits: [{ to: 'old mill', by: 'tunnel' }, { to: 'sewers', by: 'stairs' }] },
  ],
  seed: 3,
});
const found = exitAt(tavern.floors[0], { x: 70, y: 10 });   // the way out at a point: { room: 'Cellar', to: 'old mill' }, or null
```

<img src="../ways-out.png" width="702" alt="地面層的廚房有自己對外的門。地窖後面的牆上有一個黑色的洞口,地上有一個放著梯子的洞。太空船的貨艙有兩個帶接環的對接口。">

| `by` | 是什麼 |
|---|---|
| `door` | 外牆上的門;在中庭是圍欄上的門 |
| `tunnel` | 後面牆上的洞口 |
| `stairs` | 地上的洞,裡面有梯子 |
| `dock` | 外牆上的鐵門,外面有接住船艦的接環 |

- 一間可以有好幾個,哪一層都可以。同一間裡,每個地方寫一次就好。
- `exitAt` 告訴你一個點在哪一間的哪個出口上。它不知道哪些房間是[黑掉的](#放在網頁上):那些房間的出口不會畫出來,要走之前先看 `room` 是哪一間。
- 後面沒有牆,或牆上沒有空位的時候,`tunnel` 會是地上的洞。
- 四面都是別的房間時,沒有外牆可以開門;樓梯間的地上也放不下洞口。這種出口會在 `missingWays` 裡,帶著 `isExit: true`。
- 出口不算進房子的路,門也不會開向房子自己的中庭。

## 會長大的房子

把平面圖留著,例如存成 JSON,下次當作 `before` 交回來。兩邊都有的房間,位置、大小和家具都不變,新的房間繞著它們放。

<!-- examples/rooms.ts#grows -->
```ts
const larger = housePlan({ rooms: [...rooms, { id: 'Pantry', kind: 'storage' }], before: inn });
```

- 新開的門可能會佔掉原本擺著東西的地方。如果佔掉的是那間房最主要的東西,例如臥室的床,那間就重新布置。
- 換了 `things` 的房間,清單上還有的東西留在原位,只補上缺的。換了座位的桌子會留在原本的位置附近。
- `rooms` 裡沒寫到的房間就沒有了,位置也不保留。
- 換了 `kind` 的房間,或換了 `style` 的整棟房子,位置不變,家具重新布置。只有變成樓梯間、原本是樓梯間,或剛好在樓梯間要放的位置的房間,可能會換位置。

存在檔案或資料庫裡的平面圖,用 `readHousePlan` 讀回來。內容壞掉的會得到 null,網頁不會因此停住:

<!-- examples/rooms.ts#kept -->
```ts
import { readHousePlan } from 'pixel-hexmap/rooms';

const kept = JSON.stringify(larger);
const again = readHousePlan(JSON.parse(kept));   // null where it is no plan
```

## 搬動房間

`moveRoom` 給出某間房換了位置的平面圖,用在玩家拖曳房間的時候。`to` 是它的左上角要到哪裡,單位是平面圖的像素。

<!-- examples/rooms.ts#moves -->
```ts
import { moveRoom } from 'pixel-hexmap/rooms';

const pantry = larger.floors.flatMap(floor => floor.rooms).find(({ id }) => id === 'Pantry')!;
const moved = moveRoom(larger, 'Pantry', { x: pantry.x + 160, y: pantry.y });
```

- 它會落在離 `to` 兩公尺以內的地方,附近有別的房間就靠上去;之後房子長大,它也留在那裡。放到離房子 20 公尺以外的,就停在 20 公尺的地方。
- 被它壓到的房間會移到別處,大小不變,家具也跟著走;`inside` 它的房間跟著它走。其他的不動,走不通的地方會補一小段走廊。這樣還不夠的時候,它會停在離原處近一點的地方:每次搬完,每間房都走得到。
- 有[樓梯](#房間怎麼相連)的房間盡量靠近 `to`,但一定有一部分還在樓梯通到的那間的上方或下方。從相連的房間旁邊搬走以後,那扇門就沒有了,`missingWays` 會列出來。
- 把房間放到樓梯間上面,樓梯間不動。樓梯間自己也可以搬,每一層會一起搬。

## 放在網頁上

圖裡沒有名字,要自己寫上去。每間房底部的中間會盡量留空給名字,放大前是寬 44、高 14 個像素。

<!-- examples/rooms-page.ts#page -->
```ts
import { putPixels } from 'pixel-hexmap/draw';
import { drawFloor, roomAt } from 'pixel-hexmap/rooms';

const SCALE = 3;
const hidden = ['Kitchen'];   // say, since nobody has been there yet
const ground = plan.floors.find(({ floor }) => floor === 0)!;
const frame = document.createElement('div');
frame.style.cssText = 'position: relative; width: max-content';
const canvas = document.createElement('canvas');
canvas.style.cssText = 'display: block; image-rendering: pixelated';
frame.append(canvas);
document.body.append(frame);

function show(chosen?: string): void {
  const { pixels, west, north } = drawFloor(plan, 0, { here: 'Taproom', hidden, chosen });
  [canvas.width, canvas.height] = [pixels.width, pixels.height];
  canvas.style.width = `${pixels.width * SCALE}px`;
  putPixels(canvas, pixels, 0, 0);
  canvas.onclick = ({ offsetX, offsetY }) => show(roomAt(ground, { x: west + offsetX / SCALE, y: north + offsetY / SCALE })?.id ?? undefined);

  for (const name of frame.querySelectorAll('span')) name.remove();
  for (const { id, x, y, width, height } of ground.rooms) {
    if (id === null || hidden.includes(id)) continue;   // null is a corridor or a stairwell that you did not name
    const name = document.createElement('span');
    name.textContent = id;
    name.style.cssText = `position: absolute; left: ${(x - west + width / 2) * SCALE}px; top: ${(y - north + height - 2) * SCALE}px;
      transform: translate(-50%, -100%); padding: 0 6px; background: #1a1410d9; color: #fff; font-size: 14px; white-space: nowrap; pointer-events: none`;
    frame.append(name);
  }
}
show();
```

圖的 `west` 和 `north` 是它的左上角在平面圖的哪裡。`roomAt` 告訴你一個點在哪一間房。樓上那幾層的四周,看得到下面樓層的屋頂。

| 標示 | 看起來 |
|---|---|
| `here` | 有人在的那一間:整間亮起來,加金色的框 |
| `hidden` | 不顯示的房間:整間全黑。名字也不要寫上去 |
| `chosen` | 選中的那一間:加白色的框 |
| `around` | 房子四周是什麼,`AROUNDS` 之一:`grass` 草地、`street` 街道、`earth` 土、`water` 水、`space` 太空。沒寫就是那種風格平常的樣子。地下室四周是土,房子在水裡或太空裡時除外 |
| `noJokes` | 牆上不掛梗的房間,`true` 是全部:給不適合開玩笑的房間用 |

## 比白色更亮的燈光

在開了 HDR 的螢幕上,燈、火、螢幕、霓虹和岩漿會比網頁的白色更亮。`FloorLights` 把它們畫在多出來的一張畫布上,就疊在圖的正上方,一樣大:

<!-- examples/rooms-hdr.ts#hdr -->
```ts
import { FloorLights, drawFloor } from 'pixel-hexmap/rooms';

const glow = document.createElement('canvas');
glow.style.cssText = 'position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; pointer-events: none';
canvas.after(glow);   // over the picture, under the names

const lights = new FloorLights();
lights.show(drawFloor(plan, 0, { here: 'Taproom', hidden: ['Kitchen'] }));   // again with each picture that you show
await lights.setHdrLights(glow);
```

- `setHdrLights` 和地圖的那一個相同。哪些螢幕和瀏覽器看得到、為什麼要讓人關得掉,寫在[光線的說明](light-and-water.md#比白色更亮的燈光)。
- 圖的 `lights` 是其中發光的部分,用它本來的顏色,網頁想拿來做別的事也可以。

## 限制

- 房間都是長方形,沒有圓塔、洞穴和船身的形狀。
- 東西的位置只能用 `at` 大致指定,不能指定到像素;顏色和桌上擺什麼也不能指定。
- 放得離其他房間很遠的那一間,就是單獨的一棟,有自己的門;在樓上的話沒有門。
- 平面圖裡有家具的名稱、位置和花色,以後的版本也會照樣畫出來。
