# 從近處看

[English](../en/closer.md) | 繁體中文 | [所有文件](README.md)

一個國家的地圖上,城鎮只有幾格大,每格是好幾公里。`closerWorld` 是整張這種地圖身在其中的樣子,一格 150 公尺:海岸、河、路都是同樣那幾條,城鎮是真實的大小,有街道、城牆、城門和橋。整張一邊就有幾千格,所以分塊產生,要哪一塊才做哪一塊。這裡的 `realm` 是 [Harrowgate 周圍的世界](random-maps.md#已經有設定的世界)。

<!-- examples/random.ts#closer -->
```ts
import { centerOf, type HexMap } from 'pixel-hexmap';
import { closerCells, closerTown, closerWorld } from 'pixel-hexmap/random';

const [harrowgate] = realm.places;
const near = closerWorld({
  map: realm.map,
  cellSize: 5,
  towns: [{
    cell: harrowgate,
    quarters: [
      { at: { x: 0, y: 0 }, look: 'city' },
      { at: { x: 0.7, y: 0.3 }, look: { kind: 'town', density: 'dense' } },
    ],
    grounds: [{ at: { x: -1.2, y: -0.9 }, size: 0.4, look: 'graveyard' }],
    buildings: [{ at: { x: 0.2, y: -0.4 } }],
  }],
});

// 66 × 54 cells around it, from an even row on: its rows stand as they do on the whole.
const { x, y } = near.closer(centerOf(realm.map, harrowgate));
const part = { west: Math.round(x) - 33, north: 2 * Math.round((y - 27) / 2), cols: 66, rows: 54 };
const { cells } = closerCells(near.job(part));
const city: HexMap = { cols: part.cols, rows: part.rows, cells, looks: near.looks };

const { buildings: [cathedral], gates, walk } = closerTown(near.townJob(0));
const way = walk(gates[0], cathedral!.at);   // { meters, cells }, or null where there is none
```

<img src="../closer.png" width="798" alt="從近處看 Harrowgate:有城牆的城,兩條河從中間穿過,東邊是比較窮的房子,城牆外有墓園,周圍是田、樹林和一座山。">

`map` 可以是村莊尺度以外的任何地圖:`worldMap`、`randomMap` 產生的,模型寫的,或有人畫的。`cellSize` 是它的一格有幾公里,最小 0.6。同一個 `seed` 畫出來的是同一片土地,一塊的格子也不會因為旁邊要了哪些塊而不同,所以要保存的是原本那張地圖、種子和 `towns` 寫的內容;[變大過的地圖](random-maps.md#把地圖變大)還要保存 `frame` 的列表。細圖有 `cols` × `rows` 格,原本的一格是細圖的 `by` 格;細圖上的點和格子跟任何地圖一樣,可以用 `cellAt`、`centerOf`。每一塊的地形都查同一份 `looks`。

- **分塊**:`job(part)` 收集這一塊用到的所有東西,是幾 KB 的純資料,`closerCells(job)` 只從它算出格子。所以可以放在 worker 裡算,worker 只需要這份資料;把它的 JSON 雜湊起來,就是保存這一塊用的鍵:地圖或城鎮改了,只有真的受影響的塊會換鍵;往西或往北變大時,每一塊都會換。例外是某座城多了一種排在它前面的城都沒有的地形,或原本地圖的 `looks` 多了一種:排在後面、自己寫了地形的城也會換鍵。所以新的城加在 `towns` 最後面。256 × 256 格大約要三分之一秒。
- **位置換算**:`closer(point)` 是原本地圖上的一點在細圖的哪裡,標旅途中的人用;`farther(point)` 是反方向,點了細圖要換回去用。原本的地圖把城鎮畫得比實際大;`straight(point)` 也是反方向,但當作城鎮在那張圖上就是實際大小。要知道在城裡或城外點的一點,在 `towns` 裡該怎麼寫,就用它:`at` 的 `x` 是 `(straight(point).x - straight(middle).x) * by / size`,`middle` 和 `size` 用 `closerWorld` 給那座城鎮的;`y` 也一樣算。跟格子一起拿到的 `within` 是每一格在原本地圖的哪一格,`quarters` 是在城鎮的哪一區,號碼查 job 的 `quarters`,不屬於任何一區是 -1。
- **城鎮裡哪裡有什麼**寫在 `towns`,位置是離 `cell` 多遠:1 是城鎮中心到最外圈房子的距離,`x` 往東、`y` 往南。`quarters` 是城區,可以寫 [`kind`](#城區的類型) 說它是哪一類,或寫 `look` 指定房子的樣子;每棟房子屬於最近的那一區,離城中心 1.3 以內的每一區,中心周圍都有房子,也有街接到其他區;`grounds` 是城外的地,範圍到 `size` 為止;`buildings` 是大建築,沒寫 `look` 就是 `structure`。`spots` 是只要標名字的地方,地圖不會因為它改變;沒有城鎮的格子也可以寫 `spots`,那時以公里為單位。單獨一座的城堡沒有房子,也就沒有城區。
- **城鎮多大**寫在 `across`,是從一邊最外圈的房子到另一邊有幾公里。不寫的話,原本地圖上房子佔幾格,大約就是幾公里。最大到原本地圖上那些格子的實際範圍為止,所以要在近處看起來很大的城,在 `map` 上也要佔夠多格。
- **沒有寫房子長什麼樣**的地方,城鎮中間密、越往外越疏。`city` 還會分成一公里左右的小區,每一塊是[城區類型](#城區的類型)裡的一種:商店、廣場和有錢人多半在中間,碼頭和工坊靠水,窮人區、農家和園林多半在外圍。城區不寫 `kind` 也不寫 `look` 也是這樣,適合設定裡沒提到的部分。`look` 是 `city` 或 `town` 但沒寫 `density` 的城區,房子有疏有密;寫了別的 `look`,整區的房子都照它畫。
- **東西站得住腳**:城區、建築、`spots` 會落在水裡的,移到最近的陸地;城裡(離中心 1.3 以內)的建築和 `spots` 都在房子旁邊。城區、建築、`spots` 可以寫 `by: 'sea'`、`'lake'` 或 `'river'`,就放到離 `at` 最近的岸邊。城裡的東西只會移到離城中心 1.5 以內的岸邊;沒有這樣的岸,就放在沒寫 `by` 時的位置,`closerTown` 的 `water` 會寫離那種水有多遠,附近看不到那種水就是 null。同一段岸邊的城區彼此隔開,放不下時會靠得更近,甚至落在同一處。城裡的城區移到岸邊時,城裡原本離它最近的建築和 `spots` 跟著移,自己的 `by` 找得到岸的除外;移過去之後一樣在房子旁邊。同一座城鎮的兩個 `spots` 不會在同一格。
- **靠水的城鎮**:原本的地圖上離海或湖三格以內,或緊鄰河的城鎮,在細圖上會到岸邊;同時靠河和靠海的,往河口靠。它連同周圍的土地一起移過去,`closer` 和 `farther` 都照移過的位置換算;`straight` 給的則是移過之後的位置。河從中間穿過的城鎮不動,被旁邊的城鎮擋住、沒有空間移的也不動。
- **橋**:河穿過城鎮時,每兩塊有房子的岸之間最多三座橋,兩頭有街接過去。知道在哪裡的橋寫在 `crossings`,每一座寫位置和 `look`:`bridge`(`size` 和 `style` 都可以選),或是[渡口](terrain.md#渡口)。橋架在離那裡最近、放得下的河上,600 公尺左右以內本來就有路過河的,就是那一座;沒有就新蓋一座並接上街,新橋會很長或緊貼城牆時,改用再遠一點的那座。城裡的在離城中心 1.5 以內找,城外的在離 `at` 大約 2.4 公里以內找;那裡沒有河的,只剩一個標名字的點。`bridges` 指定其他的橋有幾座,放不下就少幾座;寫 0 的話,原本地圖上的路也停在河邊。不寫就看城裡的河有多長,城裡的 `crossings` 也算在內。`bridgeSize` 是其他的橋多大,`map` 上本來就是 `bridge` 的不受影響;不寫就跟著路。只有 `city` 會跨過河:兩岸都是 `town` 的,算兩座城鎮。城裡城外都一樣,路過河的地方是一座 [`bridge`](terrain.md#橋),風格跟著那條路或那座城;兩頭都是 `track` 的是 `small`。路沿著河走了幾格、只擦過河彎,或在河上分岔的,那裡是水裡的 `road`,這種也算在 `bridges` 裡。
- **渡口**:`crossings` 裡 `look` 是 `ferry` 的,`style` 可以選。它落在離那裡最近、靠著乾地的水上,河、湖、海都可以,寫了 `by` 就只找那一種(附近沒有才用別的),會避開橋;原本地圖上的路因為 `bridges` 過不了河時,優先放在那裡。河寬超過一格時對岸也有碼頭,每個碼頭都有街接過去。離 `at` 多遠以內找,和橋一樣;那裡沒有水的,只剩一個標名字的點。人走不過渡口:`walk` 只能從它靠的那一岸走到。它不算在 `bridges` 裡。
- **單獨一座城鎮**:`closerTown(townJob(place))`,`place` 是它在 `towns` 裡的第幾個,從 0 算起。它給 `middle`、`gates` 在細圖上的點,`inside` 是它佔的格子,連街道、城牆和牆裡的一切,田地和水也算,寫成一列列 `[row, west, east]`;牆在河邊或岸邊有缺口時,到缺口上一條短線為止。牆裡的田離房子超過第一張圖的一格,或在地圖邊緣時,可能不算在內。`insideByQuarter` 是同樣的格子,寫成 `[row, west, east, quarter]`,`quarter` 是那一格所屬的城區在 `quarters` 裡的第幾個:取最近的,水面算 12 倍遠,有橋也一樣,城牆算 6 倍,所以河對岸多半屬於別的城區;沒有城區的城鎮是空的。另外還有每一個 `quarters`、`grounds`、`spots`、`buildings`、`crossings`,不在圖上或放不下的是 null:`at` 是實際的位置,`on` 是它站在哪種地形上(查 `looks`),`moved`、`houses`、`water` 是離原本說的位置、最近的房子、最近的水各幾公尺,有寫 `by` 的只算那一種水;`crossings` 的 `water` 是 0,就是橋架在河上、渡口在水上。讓模型排位置時,可以用這些告訴它哪裡要重排。`at(point)` 是那個位置在 `towns` 裡該怎麼寫。`walk(from, to)` 是走路的路線,過牆走城門,過水走橋。

整個國家的 `closerWorld` 和一座城鎮的第一個 job 都要零點幾秒,放在 worker 裡做比較好。畫面要馬上用的 `closer`、`farther`、`straight`,由 `closerBend` 從 `bend` 做出同樣的三個;`bend` 是幾 KB 的純資料,做起來幾乎不花時間。

<!-- examples/closer-worker.ts#worker -->
```ts
import { closerCells, closerWorld, type CloserWorld } from 'pixel-hexmap/random';

let world: CloserWorld;
addEventListener('message', ({ data: { settings, part } }) => {
  if (settings) {
    world = closerWorld(settings);
    const { cols, rows, by, looks, towns, bend } = world;
    postMessage({ cols, rows, by, looks, towns, bend });
  } else {
    postMessage(closerCells(world.job(part)));
  }
});
```

頁面這一邊;`settings` 是 `closerWorld` 的設定,`map` 和 `places` 是 `worldMap` 給的:

<!-- examples/closer-page.ts#page -->
```ts
import { centerOf } from 'pixel-hexmap';
import { closerBend, type CloserWorld } from 'pixel-hexmap/random';

const worker = new Worker(new URL('./closer-worker.ts', import.meta.url), { type: 'module' });
worker.postMessage({ settings });
const near = await new Promise<Pick<CloserWorld, 'cols' | 'rows' | 'by' | 'looks' | 'towns' | 'bend'>>(resolve => {
  worker.addEventListener('message', ({ data }) => resolve(data), { once: true });
});

const { closer, farther } = closerBend(near.bend);   // at once, on the page
const traveller = closer(centerOf(map, places[0]));
```

玩家只看過一部分時,也給它完整的地圖,再用迷霧蓋住 `within` 還沒看過的格子:城牆如果只給一部分,每多看到一點就會換一種走法。

## 城區的類型

城區寫了 `kind`,房子、廣場、綠地和大建築就照那一類長出來,用的是那座城的風格,其他都不用寫。

<!-- examples/random.ts#quarters -->
```ts
const quartered = closerWorld({
  map: realm.map,
  cellSize: 5,
  towns: [{
    cell: harrowgate,
    across: 6,
    quarters: [
      { at: { x: 0, y: 0 }, kind: 'market' },
      { at: { x: -0.6, y: 0.2 }, kind: 'learning' },
      { at: { x: 0.6, y: 0.3 }, kind: 'harbour', by: 'river' },
    ],
  }],
});
```

<img src="../quarters.png" width="1560" alt="17 種城區各一小塊,附名稱。">

| `kind` | 有什麼 |
|---|---|
| `fine` | 寬敞的大宅,周圍有樹和池塘 |
| `ordinary` | 各種普通房子,偶爾有個小廣場 |
| `poor` | 擠在一起的小房子 |
| `old` | 窄巷,間或有座塔 |
| `shops` | 氣派的房子,夾著店面,商會大樓面對廣場 |
| `market` | 廣場上和房子之間都有攤位 |
| `pleasure` | 很多旅店,還有競技場和涼亭 |
| `works` | 工場、棚子和好幾座工廠 |
| `harbour` | 沿著水邊的碼頭,有棧橋和船,還有倉庫 |
| `station` | 旅客和貨物出發的地方:大廣場上的驛站或火車站,旁邊有馬廄、旅店和倉庫 |
| `government` | 宮殿和市政廳,前面是大廣場 |
| `temples` | 草地上的神殿和大教堂 |
| `learning` | 樹林間的學校和圖書館 |
| `military` | 一排排的營舍,操練場邊有兵營和主堡 |
| `gardens` | 草地、樹林、池塘和涼亭 |
| `farms` | 田地和零星的房子,一座磨坊 |
| `ruined` | 長出樹來的廢墟,和幾間小屋 |

- **兩區交界會混在一起**:邊界彎彎曲曲,兩邊都有一些對方的房子。`closerCells` 的 `quarters` 寫的是每一格看起來屬於的那一區。
- **每一類的第一棟大建築**在城區中央,城區大就會有更多棟。它們不會擋到街道、水和 `towns` 裡有畫出來的東西,也不會緊鄰 `buildings` 裡的建築;`spots` 如果剛好落在這種建築上,會移到旁邊。
- `isQuarterKind` 判斷一個字是不是 `QUARTER_KINDS` 裡的類型。
