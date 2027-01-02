# 隨機地圖

[English](../en/random-maps.md) | 繁體中文 | [所有文件](README.md)

`randomMap` 用一個種子做出一張地圖,給每次都要新世界的遊戲用:陸地與海、山、氣候、河、城鎮,還有城鎮之間的路。套件版本相同時,同樣的設定每次、在每種瀏覽器都得到同一張。存檔要能撐過套件更新的話,就把地圖與各個位置一起存下來,不要只存設定。

<!-- examples/random.ts#map -->
```ts
import { hexScene } from 'pixel-hexmap/draw';
import { CLIMATES, randomMap } from 'pixel-hexmap/random';

const { map, towns, rivers, roads } = randomMap({ ...CLIMATES.tropical, land: 'archipelago', seed: 'treasure' });
const scene = hexScene({ ...map, style: 'medieval' });
```

<img src="../climates.png" width="864" alt="同一座島在六種氣候下的樣子,附名稱。">

每項設定都可以不寫。

| 設定 | 值 | |
|---|---|---|
| `cols`、`rows` | 1 以上 | 不寫是 40 × 25 |
| `seed` | 文字或數字 | 每個種子是不同的一張 |
| `land` | `island` `archipelago` `continent` `inland` | 陸地佔一半、約三分之一、大部分、全部;這些名稱在 `LANDS`。大約 40 格以上的群島至少有兩座島 |
| `temperature`、`moisture`、`mountains` | 0–1 | 陸地多熱、多濕、多高:有一半的陸地低於這個數字。`CLIMATES` 有幾組配好的,用名稱選:`temperate` `arctic` `desert` `tropical` `swampy` `alpine` |
| `towns`、`rivers` | 0 以上 | 最多幾個;不寫就看地圖大小 |
| `biomes` | 一張表 | 陸地由什麼組成,見下面 |

`towns` 是格子的編號,第一個是最好的位置,適合當起點。`rivers` 的每一條是從源頭到河口的一串格子,`roads` 的每一條從一座城鎮到另一座。路會跨過河,那一格兩邊都有。隔著海的城鎮之間沒有路。

生態系是一個圖樣加上它在哪裡:`temperature`、`moisture`、`height` 各從多少到多少,都是 0 到 1;寫 `coast: true` 就只在海邊。每格陸地用表裡第一個符合的(`desert`、`tropical`、`swampy` 這三種氣候的陸地溫度全是 1);最後一列收下剩的,只能有圖樣。圖樣可以是地圖能用的任何一種,包括自己的配方:`vineyard` 是[自己的圖樣那裡的配方](own-looks.md#自己的圖樣)。`DEFAULT_BIOMES` 是預設的那張表,可以從它改起。

<!-- examples/random.ts#biomes -->
```ts
import type { Biome } from 'pixel-hexmap/random';

const biomes: readonly Biome[] = [
  { look: 'mountain', height: [0.85, 1] },
  { look: 'beach', coast: true },
  { look: { kind: 'forest', density: 'dense' }, moisture: [0.6, 1] },
  { look: vineyard, temperature: [0.5, 1], height: [0, 0.7] },
  { look: 'grass' },
];
const foodOfBiome = [0, 1, 2, 5, 3];

const island = randomMap({ cols: 30, rows: 18, seed: 7, biomes }).map;
const foodAt = (cell: number) => {
  const look = island.cells[cell];
  if (look < biomes.length) return foodOfBiome[look];
  return island.looks[look] === 'farmland' ? 6 : 0;   // none on water, on roads and in towns
};
```

地圖的 `looks` 依表的順序先放生態系:格子的數字小於 `biomes.length` 時就是第幾個生態系,拿它也能查你遊戲裡的資料。後面依序是 `sea`、`lake`、`river`、`road`、`town`、`structure`、`farmland`。`towns` 指的那一格是 `structure`,城鎮的房子與田在它周圍。

## 已經有設定的世界

故事已經寫了有哪些城鎮、中間隔著什麼的時候,`worldMap` 把它們放在該在的地方,其他的自己補:海岸線、丘陵與樹林、小河、村莊,還有路怎麼走。

<!-- examples/random.ts#world -->
```ts
import { sentenceOf, worldMap, type World } from 'pixel-hexmap/random';

const world: World = {
  sea: ['west'],
  ways: 'paved_near_cities',
  places: [
    { name: 'Harrowgate', at: { x: 0, y: 0 }, kind: 'city', walled: true },
    { name: 'Saltmouth', at: { x: -110, y: 20 }, kind: 'town', bySea: true },
    { name: 'High Pass', at: { x: 90, y: -20 }, kind: 'pass' },
  ],
  grounds: [
    { at: { x: 0, y: 70 }, radius: 50, height: 0.3, fields: 0.9 },
    { at: { x: 100, y: -20 }, radius: 40, height: 0.95 },
  ],
  rivers: [{ name: 'The Harrow', through: [{ x: 100, y: -20 }, { x: 0, y: 0 }], into: 'sea' }],
};
const realm = worldMap({ world, cellSize: 5 });
for (const problem of realm.problems) console.warn(sentenceOf(problem));
```

<img src="../world.png" width="798" alt="這個世界的地圖:河邊有城牆的 Harrowgate、西邊靠海的 Saltmouth、東邊山裡的 High Pass,南邊是田。">

位置與長度用同一種單位就好,這裡是公里;`x` 往東、`y` 往南,從哪裡算起都可以。`cellSize` 是一格有多寬,地圖的大小跟著世界走:縮成一半時格子變成四倍,有名字的東西都留在原地。

| 世界裡的 | |
|---|---|
| `places` | 每個地點的 `name`、位置與 `kind`:`city`、`town`、`village`、`castle`、`manor`(單獨一座宅邸)、`pass`(穿過山的路)、`bridge`(河上的橋,可以用 `size` 說多大)、`spot`(沒有建築的地方)。`walled` 讓城市圍上城牆,有路穿過的地方開城門;`bySea` 讓海靠到它旁邊,`byLake` 讓湖靠到它旁邊;`afloat` 是像船一樣停在水上的地點。 |
| `grounds` | 有自己樣子的一塊地,範圍到 `radius` 為止:`height`、`moisture`、`temperature`,以及有多少是田(`fields`),都是 0 到 1。邊緣會漸漸變成周圍的樣子。設了 `cover`(`{ radius, past }`),它的樣子就改成蓋到那個 `radius` 為止,`past` 的每個點周圍留一小塊不蓋(正好在它中間的點不算),兩塊碰在一起時各分一半;它自己的 `radius` 則只表示不管海在哪,這個範圍一定是陸地。設了 `island` 就是一座島,不論海在哪一邊,四周都是海。 |
| `rivers`、`lakes` | 河從第一個點附近、背向去路的那一側發源,依序經過其他的點;`into` 寫 `sea` 流進海,寫 `edge` 流出地圖,不寫就流到最近的水或地圖邊緣。 |
| `sea` | 哪幾邊是海。會被海隔開的地點、`grounds` 和湖,都有陸地伸過去連著;在 `island` 上或緊鄰島的例外。 |
| `ways` | 地點之間的路(不會越過海或湖):`tracks`、`paved_near_cities`、`paved` 或 `none`。 |
| `between` | 地點之間有什麼。`farmland` 會自動補上沒有名字的村莊,不寫也一樣;`wilderness` 沒有人住。範圍是一座城或更小時,可以用 `streets`(街道和房子)、`yards`(院子和庭園)、`halls`(廳室和走道,外面是虛空),這三種不會自己長出樹林、山和水。 |
| `climate` | 沒有特別寫的陸地是什麼樣子,例如 `CLIMATES` 裡的一組。 |
| `width`、`height` | 地圖至少要多寬、多高;不寫就剛好放得下世界裡的東西。 |

回來的是地圖,以及東西在哪一格:`places` 依原本的順序列出每個地點的格子,`grounds` 是離每塊土地中間最近的陸地格子,`rivers` 先列世界裡寫的那幾條。`problems` 列出哪裡跟寫的不一樣,例如有座城鎮得從湖裡移開:`code` 說是什麼事,`of` 和 `name` 說是世界裡的哪個東西。這是給遊戲用的資料,`sentenceOf` 會把它寫成英文句子;`readTileRecipe` 的 `problems` 則不同,是指向配方某處的 `path` 加上寫好的 `message`。`seed`、`biomes` 和 `looks` 的順序跟隨機地圖一樣,圖樣另外多了 `track`、`city`、`wall`、`gate`;用 `streets`、`yards`、`halls` 時還有 `grass`、`void`、`square`、`garden`;世界裡有 `manor` 時它接在後面;有橋的話,每一種大小的 `bridge` 排在最後。

- 落在海裡的地點,陸地會伸過去;落在湖或河裡的,移到最近的乾地,超過三格才會列出 `moved`。
- `bySea` 會把海帶到地點旁邊的那一格;做不到時列出 `not-by-sea`。`byLake` 對最近的湖做一樣的事,附近沒有湖時會多出一個小湖。
- `afloat` 的地點加上 `bySea` 就在海上。地圖哪一邊都沒有海時,海會從最近的邊緣進來到它那裡,再通到 `bySea` 的地點。加上 `byLake` 是在湖上;兩個都沒有時,停在十格以內的河或湖上。附近沒有水就留在陸地上。
- 用 `streets`、`yards`、`halls` 時,只寫了 `height` 的土地會跟周圍一樣蓋滿,高到 0.7 左右才會變成丘陵。`worldMap` 要給畫圖時用的 `scale`,例如 `worldMap({ world, cellSize: 10, scale: 'village' })`:這時 `streets` 是一棟棟房子組成的街廓,院子和廳室的地面是 `square`;不給的話,`streets` 是整片城市,地面是 `road`。`walled` 的地點在這三種裡沒有城牆。
- `bridge` 架在最近的、兩岸都是乾地的河上,一條路從這一岸通到那一岸,再接上兩邊其他的路;`ways` 是 `none` 或附近沒有路時就不接。它在 `places` 裡的格子是河的那一格。它離說的位置最遠是地圖短邊的八分之一,至少三格;附近沒有這樣的河就當成 `spot`,`problems` 裡有 `no-river`。路在別處過河的地方還是 `road` 或 `track`。
- `pass` 留在原本說的位置,周圍補上山(上面那三種除外)。有沒有路經過、附近有沒有別的山,都不會說。

世界有變動時,例如玩家移動了一座城鎮,把第一張地圖的 `frame` 給回來,`worldMap({ world, cellSize, frame: realm.frame })`:離變動處遠的土地、樹林和丘陵大多維持原樣;世界第一次有海或島時變得多一些,遠處約有五分之一不同。不給的話,邊緣的城鎮一動,整張圖都會換掉。`cellSize` 和 `seed` 也要和第一張相同。落在 `frame` 外面的東西會列出 `off-map`,只有 `grounds` 沒有名字,不會列;要把它們放進來,可以[把地圖變大](#把地圖變大)。`frame` 也能把格子換回世界的座標:`x` 是 `frame.left + centerOf(map, cell).x * cellSize`,`y` 是 `frame.top + centerOf(map, cell).y * cellSize`。

## 把地圖變大

要在地圖外面加東西,例如北邊的一座城鎮,用 `frameFor` 算出連它也包進來的 `frame`,再把這張地圖有過的每個 `frame` 都給 `worldMap`,第一個放最前面。原來的海岸、樹林、河和路都留在原來的格子上。

<!-- examples/random.ts#grow -->
```ts
import { frameFor } from 'pixel-hexmap/random';

const wider: World = { ...world, places: [...world.places, { name: 'Northgate', at: { x: 20, y: -160 }, kind: 'town' }] };
const frames = [realm.frame, frameFor(wider, 5, realm.frame)];
const grown = worldMap({ world: wider, cellSize: 5, frame: frames });
frames[1] = grown.frame;   // the list to keep with the map
```

下次把 `frameFor(next, 5, grown.frame)` 加到這份列表的最後。沒有東西在外面時,`frameFor` 會傳回同一個 `frame`,不用再加一次。[`closerWorld`](closer.md) 也要給同一份列表,設定名稱是 `frame`:忘了給不會有任何訊息,但地圖往西或往北變大過的話,從近處看的土地大約有四分之一會不一樣。

- 像上面這種地圖,原來的格子平均每 100 格換掉 1 到 2 格,多半是通往新地點的路,或繞去新的點的河。新的島或海峽換得比較多,大約 100 格裡有 8 格。
- `cellSize` 和 `seed` 要相同。換了 `cellSize` 就是另一張地圖,列表從它的 `frame` 重新開始。
- `villages` 和 `streams` 仍然是整張地圖的上限;不給的話,地圖變大就會跟著變多。
- 海在哪一側是照第一個 `frame` 定的:在那一側的海裡加城鎮,陸地會伸過去;加在舊地圖邊緣以外的,周圍可能只有一小塊陸地。在沒有海的那一側加 `bySea` 的城鎮,一半以上的地圖會換掉。
- 往西或往北變大時,格子的內容不變,但單棵樹、房子和海岸的邊緣可能畫得不一樣。往東和往南則連圖都不變。
- 從近處看,接到舊邊緣外面的河,有些河段會變寬或變窄,因為河寬是照整條河的長度算的。
- 列表裡每個 `frame` 大約要花做一張同樣大的地圖的時間,沒有多出東西的就不要放進去。
