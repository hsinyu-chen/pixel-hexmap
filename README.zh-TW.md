# pixel-hexmap

[English](README.md) | 繁體中文

<img src="docs/hero.gif" width="876" alt="一座有山有河的島,上面有四座城(其中一座圍著城牆)和一個海邊小鎮,切成四片:綠洲、仙俠、中世紀、賽博龐克。畫面從清晨、白天、黃昏到深夜輪流,入夜後窗戶亮起來,水會動。">

**以 LLM 為優先設計的像素風六角格地圖產生器(LLM-first pixel art hex map generator),適合遊戲、桌上角色扮演與世界觀設定。** 地圖、圖塊和整套風格都是一份資料,設定用單字寫,語言模型(本地的也可以)寫得出來,你也可以自己寫。

給它一張六角格地圖,每格是一種地形,它就畫成像素風的圖:相鄰的地形自然混在一起,山連成山脈,路、河、城牆一格接一格連成線,有房子、會動的水、日夜變化,還有霧。不需要圖檔,也沒有相依套件,瀏覽器和 Node 都能用。

**[在瀏覽器試玩](https://hsinyu-chen.github.io/pixel-hexmap/)**:畫地圖、換風格、做自己的圖塊。

- 30 種地形、14 種風格,每種地形最多十項設定;可以畫一個地區,也可以畫一座村子。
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

套件是附型別的 ESM,適用目前的各家瀏覽器與 Node 22 以上。

| 匯入 | 內容 |
|---|---|
| `pixel-hexmap` | 所有的名稱、圖樣的讀取與檢查、六角格的位置。很小,只讀寫地圖的地方用這個。 |
| `pixel-hexmap/draw` | 負責畫圖,包含內建圖樣與地點的小圖。 |
| `pixel-hexmap/prompt` | 請語言模型寫圖樣或排整張地圖用的提示,以及讀取它的回答;還有每種地點的一句說明。 |
| `pixel-hexmap/gestures` | 回報滾輪、滑鼠、觸控筆與手指的[拖曳與縮放](#拖曳與縮放)。非常小,不畫圖。 |
| `pixel-hexmap/worker` | [`HexView`](#大地圖) 的 Worker 執行的程式,多數打包工具會自己找到。 |
| `pixel-hexmap/random` | 用種子做出[隨機地圖](#隨機地圖),或畫出[已經有設定的世界](#已經有設定的世界)。也很小。 |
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

`paintMap` 回傳 RGBA 像素,交給任何能寫圖檔的函式庫都行;這裡用 [pngjs](https://www.npmjs.com/package/pngjs)。只要一個地點的小圖,用 `paintMap(scene, [], { left, top, right, bottom })` 只畫那一塊,比較快。框以整數像素計,超出圖就會丟錯。第二個參數是[濾鏡](#日夜與迷霧)。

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

## 地形

<img src="docs/looks.png" width="876" alt="30 種地形各一張樣本,附名稱。">

`road`、`track`、`river`、`wall`、`fence` 會一格接一格連起來;路經過水面時貼著水面過去,一格寬的土路會鋪上木板;[`bridge`](#橋) 讓路從橋上過水,有三種大小;[`ferry`](#渡口) 是渡口,岸邊有船。`gate` 放在兩格城牆之間。`town`、`structure` 與 `manor`(富貴人家的大宅)站在周圍的土地上;`land: 'own'` 會讓莊園有自己的庭園。`city` 用房屋和巷道蓋滿自己的每一格,會讓開站在裡面的東西、路、城牆和籬笆;村子的地圖上畫成 `town`。`garden`、`square`、`fence`、`graveyard` 是給[村子](#畫一座村子)用的,圖上畫的就是村子裡的樣子;在其他地圖會分別畫成 `farmland`、`town`、`wall`、`ruins`。`plain` 或 `null` 是單一顏色,依它在 `looks` 的順序從十二色裡配一色。

<img src="docs/cities.png" width="948" alt="一座有城牆、城門、道路與大型建築的城,用 14 種風格各畫一次,附名稱。">

每種風格的 `city`、`wall` 與 `gate`、`road`、`structure`。自己的城由 [`buildings`](#自己的圖樣) 決定房屋的樣子。

### 橋

<img src="docs/bridges.png" width="948" alt="一條路從橋上過河:小橋、一般的橋、大橋,另外六種風格的大橋,還有一座跨過海峽、轉了兩次彎的長橋。">

`bridge` 放在水的格子上,從這一岸排到對岸。兩端旁邊的路和土路會接上去。

<!-- examples/bridges.ts#use -->
```ts
const crossing = hexScene({
  cols: 5,
  rows: 3,
  cells: [
    0, 1, 1, 1, 0,
    2, 3, 3, 3, 2,
    0, 1, 1, 1, 0,
  ],
  looks: ['grass', 'river', 'road', { kind: 'bridge', size: 'large' }],
});
```

| `size` | |
|---|---|
| `small` | 比路窄:木樁、繩索或一排小船托著的木板橋,看風格 |
| `normal`,不寫也是 | 和路一樣寬,有欄杆:石拱橋,或橋墩上的平橋 |
| `large` | 大約兩倍寬,橋面抬高,有塔、門樓或纜索;夜裡有燈,只有 `wasteland` 沒有 |

- 橋底下是什麼不用寫:旁邊是什麼水就是什麼水,旁邊沒有水就是陸地。在岸邊的橋頭,看旁邊是水多還是陸地多,一樣多算水。
- 橋往哪邊走由它自己找:接到路;沒有路,或要急轉彎才接得到,就直接上岸。可以轉彎,也可以停在水裡。
- 13 格以上的橋會自己分成幾段,每一段有自己的塔或橋墩,不用設定。
- 橋面比陸地高,大橋中間最多高 15 像素(一格寬 24)。畫在橋上走的東西時,自己往上移一些。
- `randomMap`、`worldMap` 和模型畫的地圖,過河的地方是 `road`,不是這種橋。想要的話,把那幾格換成 `bridge`。這種地圖的路過河的地方,在 [`closerWorld`](#從近處看) 的細圖上是橋。交給它的地圖上有內建的 `bridge` 時,過河、跨海、跨湖都一樣,細圖的那裡也是同一種橋。同一種水在一張地圖上有兩種樣子時,旁邊有好幾種水的橋,底下可能是和圖上不同的另一種水。

### 渡口

<img src="docs/ferries.png" width="1116" alt="一條路從兩邊通到河邊,兩岸各有一個碼頭,旁邊有船,用 14 種風格各畫一次,附名稱;另外有寬的河與海邊。">

`ferry` 放在岸邊的一格水上,是沒有橋、要坐船過去的地方。岸邊有碼頭,旁邊停一艘船,樣子跟著地圖的風格。一格寬的河放一格就有兩岸的碼頭;更寬的水,兩邊各放一格。

<!-- examples/ferries.ts#use -->
```ts
const landing = hexScene({
  cols: 5,
  rows: 3,
  cells: [
    0, 0, 2, 0, 0,
    1, 1, 3, 1, 1,
    0, 0, 2, 0, 0,
  ],
  looks: ['grass', 'river', 'road', 'ferry'],
});
```

- 是什麼水不用寫:旁邊哪種水多就是哪種,河會從這一格流過去。放在陸地上就是一個小水塘。
- 碼頭在路或土路通到岸邊的地方;沒有路就在岸的中間。離岸很遠的只有船。
- 相鄰的兩格是兩個渡口,各有自己的岸和船。
- 寫進 `keepClear` 的那一格沒有船,可以放標記。[大地圖](#大地圖)最遠的那一層不畫船,不然會蓋掉整條河。
- `randomMap`、`worldMap` 和模型畫的地圖都沒有渡口。地圖上有內建的 `ferry` 時,[`closerWorld`](#從近處看) 的細圖上那裡只有水;[`fartherSource`](#大地圖) 縮小後,有渡口的格子仍是渡口。[自己的渡口](#自己的渡口) 和其他配方一樣,這兩個都當成陸地。

## 風格

<img src="docs/styles.png" width="948" alt="同一段海岸用 14 種風格各畫一次,附名稱。">

整張地圖的風格由 `style` 決定:`hexScene({ …, style: 'gothic' })`。

## 畫一座村子

寫 `scale: 'village'` 時,一格是一棟房子,而不是城鎮的一部分。每種風格都有專為這種比例畫的房子、庭園、廣場、籬笆、墓地與樹;水面這類走近看也一樣的,和一般地圖相同。

<img src="docs/villages.png" width="948" alt="村子的中心,有房子、庭園、廣場、田地與圍起來的墓地,用 14 種風格各畫一次,附名稱。">

<img src="docs/village.png" width="588" alt="海邊的村子:帶庭園的房子圍著廣場與城樓,有田地、小徑與圍起來的墓地。">

## 設定

圖樣可以是一個名稱、名稱加設定,或自己的一份配方。

<!-- examples/looks.ts#use -->
```ts
const scene = hexScene({
  cols: 3,
  rows: 2,
  cells: [0, 1, 1, 2, 1, 3],
  looks: [
    'forest',                                            // a name
    vineyard,                                            // a recipe
    { kind: 'town', density: 'dense', size: 'large' },   // a name with settings
    { kind: 'forest', style: 'gothic' },                 // a name in a style of its own
  ],
});
```

<img src="docs/settings.png" width="876" alt="每項設定的每個值各畫一張小地圖。">

| 設定 | 值 | 改變什麼 |
|---|---|---|
| `density` | `sparse` `normal` `dense` | 上面的東西有多少;在 `city` 是巷道有多窄 |
| `size` | `small` `normal` `large` | 東西有多大;在 `bridge` 是[三種橋](#橋)的哪一種 |
| `layout` | `scattered` `rows` `each` | 隨意散布、排成列,或一格一個;在 `city` 是巷道彎曲或街道筆直 |
| `land` | `around` `own` | 站在周圍的土地上,或自己的地面上 |
| `tone` | `normal` `dark` `pale` `warm` `cold` | 全部的顏色 |
| `edge` | `normal` `straight` | 邊界自然彎曲或筆直 |
| `width` | `narrow` `normal` `wide` `highway` | 路與小徑有多寬 |
| `material` | `normal` `wood` `hedge` `iron` `wire` | 牆或牆上的門用什麼做:照風格、木籬笆、樹籬、鐵欄杆、鐵絲網。木籬笆、鐵欄杆與鐵絲網底下看得到原本的地面。牆和門各自設定,兩種材質的牆不會接在一起 |
| `markings` | `none` `drawn` | 路上的標線畫不畫;沒寫時,邊界筆直的路才畫 |
| `climb` | `natural` `level` | 路、小徑與河在山裡怎麼走:[沿著山](#山裡的路和河),沒寫就是這樣;或和別的地方一樣是平的 |
| `spill` | `none` `slight` `wide` `far` | 漫到旁邊的土地上多遠:沿著直的邊界,旁邊的格子各被蓋掉約六分之一、三成、四成 |
| `splash` | `none` `some` `much` | 漫出去的有多少散成一塊一塊;散得越多,蓋到的越少 |
| `fringe` | `natural` `round` `angular` | 漫出去的邊是自然的,或由圓的、多邊形的小塊組成 |
| `above` | `none` `clouds` `rain` `snow` `smoke` `birds` `lights` | 飄在上面的東西,樣子跟著風格 |

邊界筆直的 `highway` 是四線道。不是每項設定對每種圖樣都有差別,例如石子路沒有標線;`usefulParams(recipeOf('town'))` 會列出有差別的。

漫出去的部分蓋在旁邊任何土地上,森林和山也是,但不蓋水和牆;每一格的中間都留著,被雪包圍的村子還看得到。路會從兩側被蓋住一些,中間留著。兩種圖樣都會漫出時,較高的那種蓋在上面。雪、沙灘、沙漠、荒地與沼澤在每種風格裡本來就會漫出;寫 `spill: 'none'` 就和其他圖樣一樣是普通的邊界。水、路、橋、牆、城門、邊界筆直的圖樣與站在周圍土地上的圖樣不會漫出。

飄在上面的東西會稍微超出那片地,蓋到旁邊的圖塊,但會讓開 `keepClear` 的格子。有幾種圖樣本來就有,例如仙俠的山有雲;寫 `above: 'none'` 就拿掉。

地面相同的圖樣相鄰時是同一片土地,中間沒有邊界:稀疏的森林直接接著茂密的,兩種設定的山會連成同一座山脈。兩片 `city` 要連房屋也相同才是同一座。

### 山裡的路和河

在山裡,路和小徑走在半山腰,是從岩壁挖出來的一條;河從兩邊的山坡之間流過。前面的山峰會擋住其中一小段。寫法和別的地方一樣:`mountain` 之間的一格 `road` 就是山路。

- 旁邊有兩格以上是山,而且山超過那裡土地的一半,這一格就會這樣畫;旁邊的路,還有不是 `level` 的河,不算進去。同一條路或河前後兩格都這樣畫時,中間那一格旁邊的山不夠,也跟著這樣畫。旁邊沒有別的路或河也這樣畫的那一格,仍然是平的,河只看旁邊的河。穿過城牆或跨過湖的那一格路、比一格寬的河、[`bridge`](#橋) 旁邊的河也是平的。
- 丘陵不算,再大也一樣;沒有山峰、只有岩石的 `mountain` 也不算:`western` 的是這樣,`medieval` 在村子地圖上的也是。
- 一格不到 12 像素時,全部是平的。
- 寫 `climb: 'level'` 就一直是平的:路直接越過山,河畫得和湖一樣,在路旁邊也和湖一樣算成土地。同一張地圖可以兩種都有;其中一種跨過另一種時,橋和橋兩邊的河是平的。
- 海、湖與自己寫的液體是平的,自己的風格裡的 `river` 也是;在圖樣或配方寫 `climb: 'natural'`,就會像河一樣走。
- 迷霧散開、只多看到山的時候,已經沿著山走的路和河不會變回平的,原本平的可能開始沿著山走;旁邊出現別的地形時,可能變回平的。

## 自己的圖樣

圖樣是一份配方:有花紋的地面,加上最多三種站在上面的東西。東西可以是現成的小圖,顏色隨你換,也可以用形狀或像素自己畫。

<!-- examples/looks.ts#recipe -->
```ts
import { readTileRecipe } from 'pixel-hexmap';

const { recipe: vineyard, problems } = readTileRecipe({
  height: 4,
  ground: {
    base: '#9a8a55',
    layers: [
      { pattern: 'stripes', color: '#7d7043', size: 5, amount: 4 },
      { pattern: 'grains', color: '#b3a46c', size: 1, amount: 2 },
    ],
  },
  layout: 'rows',
  props: [
    { part: 'bush', color: '#7a3b78', amount: 8 },
    {
      name: 'windmill',
      amount: 2,
      width: 11,
      height: 14,
      shapes: [{
        kind: 'pixels',
        rows: [
          'l.......l..',
          '.l.....l...',
          '..l.o.l....',
          '...lol.....',
          '..orlro....',
          '..olrlo....',
          '.ol...lo...',
          '.lwwwvwl...',
          'l.owwvo.l..',
          '..owwvo....',
          '.owwwvvo...',
          '.owwkvvo...',
          '.owwkvvo...',
          '.ooooooo...',
        ],
        palette: { o: '#3a2a22', r: '#b4472f', w: '#e9dcc0', v: '#c4b290', k: '#6b4426', l: '#fff6de' },
      }],
    },
  ],
});
for (const { path, message } of problems) console.warn(path.join('.'), message);
```

<img src="docs/own-look.png" width="696" alt="一排排紫色灌木,中間有三座風車,旁邊是森林與小鎮。">

`readTileRecipe` 什麼都收,包括別人寫的檔案。讀不懂的部分略過,超出範圍的數字拉回範圍內,並在 `problems` 說明;沒寫的用預設值。只有連地面都沒有時,配方才會是 `null`。

| 欄位 | |
|---|---|
| `ground.base` | 地面的顏色,`#rrggbb` |
| `ground.layers` | 疊在上面的花紋,最多 6 層:`pattern`(`grains` `blotches` `waves` `cracks` `bricks` `plates` `stripes` `dots`)、`color`、`lit`([夜裡的顏色](#夜裡發亮的東西))、`size` 1–16、`amount` 1–9 |
| `shines` | 寫在 `ground`、形狀或 `buildings` 裡:[夜裡會亮的東西](#夜裡發亮的東西) |
| `height` | 0–9;兩種地形相接時,高的蓋在低的上面,但會漫出的蓋在所有不會漫出的上面 |
| `liquid` | 和陸地相接處有岸與泡沫;它的 `waves` 會動 |
| `props` | 最多 3 種東西:`part` 加 `color`,或 `width`、`height` 加 `shapes`;`amount` 1–9;用 `shapes` 畫的寫了 `grows` 就像山一樣,越往裡面越高,但不能有 `pixels`;形狀裡的 `peak` 長成山,`top` 可以給山頂另一種顏色,`mound` 長成又圓又低的丘陵,只畫在自己那片地上 |
| `strip` | 像路一樣一格一格連過去:`width` 是格寬的幾成,2–9,牆可以到 1、`line` 是標線(`markings`)的顏色,在牆上是正面那條線的顏色、`planks` 是跨過水面時所鋪板子的顏色,要立起來成為牆就寫 `wall`:`rises` 是高度 3–12、`face` 與 `edge` 是正面與頂端邊緣的顏色、`teeth` 是城垛、`tower` 是塔樓;寫 `fence` 就是籬笆,`posts` 是每隔 2–9 個像素一根柱子,`rails` 是 0–4 條橫桿,在地上只有一條線 |
| `gate` | 門中間的圖:`across`,其他方向另有 `down` 與 `slanted`;比 24 像素窄的門,底下看得到穿過去的路 |
| `bridge` | 這是一座橋,走的是 `ground` 那個地面;`small`、`normal`、`large` 各寫[怎麼蓋](#自己的橋) |
| `ferry` | 這是一個渡口,在旁邊的水裡:[船和碼頭的樣子](#自己的渡口) |
| `buildings` | 像 `city` 一樣用房屋蓋滿整片地,只留巷道:`form`(`gabled` 斜屋頂、`curved` 翹簷瓦頂、`flat` 平屋頂、`tower` 高樓、`spire` 尖塔);`walls`、`roofs`、亮燈的 `windows`、`signs`、`shops`(部分平屋頂房屋一樓商店的發光招牌)各最多 12 色,`beams` 一色,`panels` 是平屋頂上太陽能板的顏色,也是一色;`storeys` 1–12 層;`width` 是房屋寬幾個像素,4–16;`props` 偶爾會取代一棟房屋 |
| `above` | 飄在上面的東西:上面那幾個字之一,或寫 `kind`(`ribbons` `puffs` `streaks` `rain` `snow` `smoke` `birds` `drones` `lights`)、`amount` 1–9、`colors` 1–4 色 |

上面那幾項設定也可以寫進配方。[`recipe.schema.json`](recipe.schema.json) 用 JSON Schema 列出每個欄位與範圍,給編輯器用。給語言模型的是[另一份比較簡單的](#讓模型寫一份)。

<img src="docs/pieces.png" width="940" alt="47 個現成的小圖,附名稱。">

### 自己的橋

<!-- examples/bridges.ts#recipe -->
```ts
import { readTileRecipe } from 'pixel-hexmap';

const { recipe: glassBridge, problems } = readTileRecipe({
  height: 3,
  ground: { base: '#8a8f98' },
  bridge: {
    small: { form: 'rope', color: '#a9825a' },
    large: { form: 'stays', color: '#dfe6ee', lamp: '#fff2c0', shines: '#7fd6ff' },
  },
  size: 'large',
});
```

`bridge` 寫每一種 `size` 怎麼蓋。寫一種就夠,沒寫的大小照最接近的那一種。不分大小,直接寫 `bridge: { form, color }`,就是一般的橋。

| 欄位 | |
|---|---|
| `form` | `planks` 是木樁上的木板橋、`rope` 是吊索橋、`boats` 是浮橋、`arches` 是石拱橋、`beams` 是橋墩上的平橋、`truss` 是桁架橋;`cables` 用彎的纜索吊著,`stays` 用直的 |
| `color` | 橋身的顏色 |
| `trim` | 欄杆、繩索、桁架或纜索的顏色;浮橋是小船的顏色 |
| `planks` | 橋面鋪木板,不用 `ground`;這是木板的顏色。`planks`、`rope`、`boats` 的木板用 `color` |

只有 `large` 還有這些:

| 欄位 | |
|---|---|
| `roof` | 屋頂與旗子的顏色 |
| `lamp` | 燈的顏色,夜裡會亮;不寫就沒有燈。`arches`、`truss`、`cables`、`stays` 的燈沿路站著 |
| `inlay` | 用在 `arches`、`truss`、`cables`、`stays`:橋面中間那一條的顏色。橋頭是 `clocks` 時,上面的牌子也用這個顏色,哪一種 `form` 都一樣 |
| `shines` | 用在 `cables` 與 `stays`:橋邊和纜索的顏色,夜裡會亮 |
| `ends` | 橋頭站著什麼,`cables` 與 `stays` 不能用:`turrets` `spires` `domes` `horns` `gates` `clocks` `posts` `beacons` `scrap` |
| `middle` | 橋中間有什麼:`arches` 用 `pavilion` 或 `kiosk`,`cables` 與 `stays` 用 `signs` |
| `piers` | 橋墩上站著什麼,用在 `arches` 與 `truss`:`turrets` `statues` `flags` |

液體、`strip`、`gate` 和 `buildings` 不能同時是橋,橋上也不能有 `props`。`inlay`、`shines`、`ends`、`middle`、`piers` 用在沒有作用的 `form` 上,會列在 `problems`。

### 自己的渡口

<!-- examples/ferries.ts#recipe -->
```ts
import { readTileRecipe } from 'pixel-hexmap';

const { recipe: redSteamer, problems } = readTileRecipe({
  height: 1,
  liquid: true,
  ground: { base: '#3f8fbf' },
  ferry: { form: 'steam', color: '#a8322d', trim: '#f2e6c8', lamp: '#ffd98a', jetty: '#8a6a45' },
});
```

`ferry` 只能寫在 `liquid` 裡,旁邊沒有水時才看得到自己的 `ground`;上面不能有 `props`。

| 欄位 | |
|---|---|
| `form` | 船的樣子:`sail` 是方帆、`lateen` 是斜帆、`canopy` 是圓篷、`pavilion` 是有柱子的亭船、`steam` 是有明輪的汽船、`raft` 是有小屋的木筏、`motor` 是有船艙的汽艇、`gondola` 是船頭高高翹起的細長船、`pod` 是有圓罩的圓船 |
| `color` | 船身的顏色 |
| `trim` | 船身那一圈的顏色 |
| `roof` | 屋頂、篷或圓罩的顏色,也是方帆上條紋的顏色;不寫就用 `trim` 的 |
| `sail` | 帆的顏色 |
| `lamp` | 燈的顏色,夜裡會亮,窗戶也跟著亮;不寫就都不亮 |
| `glass` | 窗戶白天的顏色;不寫就用 `lamp` 的 |
| `jetty` | 碼頭木板的顏色;不寫就用 `color` 的 |

## 讓模型寫一份

`pixel-hexmap/prompt` 讓語言模型寫出一份圖樣,或是排出整張地圖:有系統訊息、回答的 JSON Schema,以及讀取回答的函式。它自己不連線。這裡的模型跑在你自己的電腦上,由相容 OpenAI 的伺服器提供,例如 llama.cpp;其他服務還需要金鑰。別把自己的金鑰寫進給別人開的網頁,打開的人都讀得到;改由你的伺服器轉送。

<!-- examples/model.ts#ask -->
```ts
async function answerOf({ system, schema }: { system: string; schema: object }, question: string): Promise<unknown> {
  const response = await fetch('http://localhost:8080/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'your-model',
      max_tokens: 8192,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: question },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'answer', schema } },
    }),
  });
  if (!response.ok) throw new Error(`The model answered ${response.status}.`);
  const text: string = (await response.json()).choices[0].message.content;
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}
```

### 圖樣

使用者訊息由名稱與描述組成。

<!-- examples/model.ts#look -->
```ts
import { hexScene } from 'pixel-hexmap/draw';
import { LOOK_PROMPTS, lookFromAnswer, lookQuestion } from 'pixel-hexmap/prompt';

const question = lookQuestion({ name: 'Glass desert', desc: 'Sand melted into glass that glows at night.' });
const glass = lookFromAnswer(await answerOf(LOOK_PROMPTS.parts, question), 'parts');

const scene = hexScene({
  cols: 3,
  rows: 2,
  cells: [0, 1, 1, 0, 1, 0],
  looks: ['desert', glass?.recipe ?? 'barren'],
});
if (glass) console.log(glass.description);
```

做法有兩種。`parts` 是從現成的小圖裡挑、再換顏色,小模型也做得到。`shapes` 是模型自己把東西畫出來,需要大一點的模型;schema 沒有限制形狀的數量,請求要設 `max_tokens`。用 `parts` 做的圖樣想重做一份時,把它現在用的零件寫進 `lookQuestion` 的 `partsNow`,模型就會被要求換別的。

`lookFromAnswer` 收的是解析過的回答,裡面寫了什麼都可以;不是 JSON 的文字要自己接住。`recipe` 是圖樣,`description` 是模型用自己的話說明看起來如何。讀不懂的會略過,模型自己畫的東西在地面上看不清楚也會略過,所以配方的 `props` 可能是空的。只有讀不到地面顏色時才會是 `null`。

### 地圖

使用者訊息就是「這張地圖要有什麼」,怎麼說都行,模型看得懂的語言都可以。

<!-- examples/model.ts#map -->
```ts
import { mapFromAnswer, mapPrompt } from 'pixel-hexmap/prompt';

const size = { cols: 32, rows: 20 };
const words = 'A snowy plain with a lone castle in the north-east corner. A road runs from the castle to a small town in the south-west.';
const planned = mapFromAnswer(await answerOf(mapPrompt(size), words), size);

if (planned) console.log(planned.plan);
const winter = planned && hexScene(planned.map);
```

模型寫的是哪裡有什麼,`mapFromAnswer` 把它畫成格子:地形的邊界不會是直線,路與河會接到要去的地方,城牆在河穿過的地方會留缺口。`map` 的 `style` 是模型挑的風格,`plan` 是模型用自己的話說明哪裡有什麼,`things` 列出它放上去的每樣東西、名稱,以及看得到它的格子(最中間的排最前面),可以拿來標名字,或放你遊戲裡的地點。同一份回答每次、在每種瀏覽器都畫出同一張。兩個函式要給同樣的大小;schema 沒有限制每樣東西有幾個點,請求要設 `max_tokens`。回答寫到上限被截斷就不是 JSON,`JSON.parse` 會丟出錯誤,要自己接住,再問一次或把上限調高。

讀不懂的一樣會略過;沒有剩下任何東西可以放,或是讀不到整張地圖的底色地形時,才會是 `null`。

量過的是 32 × 20 與 36 × 22 格的地圖,模型從 26B 起;更小的模型會漏掉一部分要求。提示裡的地形與風格都是套件內建的名字,只有 `snow` 在那裡叫 `tundra`;地圖不會帶新的圖樣。

### 有設定的世界

已經寫好的世界設定,不管一頁還是很多頁,也能變成地圖:上面是設定提到的城鎮、土地、河與湖。要問兩次。第一次問地圖畫的是什麼、圖上有哪些東西;第二次問每樣東西在哪裡。兩次的使用者訊息都是設定的原文。設定很長時,把它放在前面、`system` 的內容接在同一則訊息的後面:有些模型要這樣才會先想再答。長設定整份給,不如只給講到地點在哪裡、相隔多遠的段落:挑得出來就只給那些原文,地圖會比較準。

<!-- examples/model.ts#world -->
```ts
import { scopeFromAnswer, scopePrompt, worldFromAnswer, worldPrompt } from 'pixel-hexmap/prompt';
import { sentenceOf, worldMap } from 'pixel-hexmap/random';

const setting = `
Harrowgate is a walled city on the Harrow, which comes from the mountains in the east and flows into the western sea.
Saltmouth, its harbour, is a day's ride down the river. Between the two there is farmland, and north of it the Kings' Wood.
`;
const scope = scopeFromAnswer(await answerOf(scopePrompt(), setting));
const told = scope && worldFromAnswer(await answerOf(worldPrompt(scope), setting), scope);

const duchy = told && worldMap({ world: told.world, cellSize: scope.across / 160 });
if (duchy) for (const problem of [...told.problems, ...duchy.problems]) console.warn(sentenceOf(problem));
```

模型不寫任何一格:它照設定的說法,寫一樣東西離另一樣多遠、在哪個方向,再由 [`worldMap`](#已經有設定的世界) 造出土地。所以地圖多大都可以,回答也不會因此變長。畫的是什麼,模型從 `SCALES` 的兩種裡挑:故事會走遍的世界(`world`),或故事都待在裡面的一座城鎮(`town`)。`scope.across` 是那種地圖一開始橫跨多遠,800 公里或 5000 公尺,`scope.unit` 就是 `km` 或 `m`。世界裡有更遠的東西,地圖會跟著變大,所以不管哪個世界,`worldMap` 的 `cellSize` 都給一樣的就好:用 5 公里,世界再大,城鎮旁邊的村子也有自己的一格。一張地圖最多一百萬格,`frameFor(world, cellSize)` 會在造出來之前先算好它的 `frame`。只想畫其中一個地方,就把名字給 `scopePrompt`,例如 `scopePrompt('the old school')`;不想讓它挑,就把比例給它,例如 `scopePrompt(undefined, 'world')`。城鎮、學校、太空站的地圖,[地點之間不會是荒野](#已經有設定的世界)。

模型不一定每次都挑對,所以另外有兩道檢查,都不必問模型:

- `isTownOfMore(scope)`:第一次的回答只有一座城鎮,設定裡卻還提到外面的東西,就是 `true`。這時用 `scopePrompt(undefined, 'world')` 再問一次;本來就指定要畫那座城鎮的話不用。第二次的回答有這座城鎮和它裡面以外的地方,或有兩塊以上的地、不全在這座城鎮裡,才用它,不然用第一次的。
- `fittedScope(answer, scope)`:把第二次的回答交給它,它回傳讀這份回答要用的 `scope`。城鎮裡的地點像房間一樣靠得很近時(例如學校、太空站),它的 `across` 會變成 1000 公尺。之後的 `worldFromAnswer` 或 `toldFromAnswer` 都用它回傳的,不用原本的 `scope`。

回答裡一個地點都沒有時,`scopeFromAnswer` 才會是 `null`;模型沒給地圖名字的話,就用第一個地點的名字。`scope` 的內容在問第二次之前都可以改,由你的遊戲改或讓玩家改:換掉名字、把 `across` 加大讓範圍變廣、把 `sea` 設成 `[]` 就不要海。`scope.places` 的每個地點都附上裡面有哪些地方的名字(`inside`),也就是單獨畫那個地點時會出現的東西;`scope.outside` 是不在這張圖上的地方。設定沒說海在哪一邊時,`sea` 是 `null`,海會放在靠海的地點那一側。`scope.style` 是那個世界的房子最像哪一種風格,可以當地圖的 `style`;設定看不出來時是 `null`。每種風格是什麼樣子,`STYLE_SUBJECTS` 各有一句。`scope.contradictions` 是設定裡自相矛盾的地方,`told.problems` 是沒辦法照原文放上去的東西,用 `sentenceOf` 把每一條變成一句英文,可以給玩家看,也可以交回給模型。`told.problems` 裡只有 `name`、`from`、`other`、`stop` 是名字,而且一定是 `scope` 裡有的,其餘是數字和固定的字;`duchy.problems` 的名字則來自 `told.world`,模型可能在那裡自己多加了地點、湖或河。和 `scope` 以外的東西有關的問題,不會列在 `told.problems` 裡。`scope.contradictions` 是整句話,帶有設定的原文,設定不能外流時別寫進紀錄檔。`told.places` 是每個地點的一句說明,順序和 `duchy.places` 相同;`told.lands` 和 `told.lakes` 是各塊土地(領地、樹林、山脈)和各座湖的名字,土地的順序和 `duchy.grounds` 相同,也就是可以標名字的那幾格。這三份清單的每一項都有 `guess`:設定沒說它在參照物的哪個方向、換一邊放也說得通時是 `true`,模型自己寫了方向也一樣;`guesses` 列出補出來的是方向(`direction`)還是距離(`distance`)。`words` 是模型抄下來的設定原文,設定不能外流時,這一欄也不能。`told.outside` 是要去圖外的那些地方,該從哪個方向離開。地點、土地或湖離第一個地點超過地圖寬度的一倍半時,也不在圖上,同樣列在這裡,並用 `at` 附上它本來會在的座標;`told.problems` 會用 `too-far` 記下它的 `distance` 和 `direction`,流向那裡的河會流出地圖。這樣的地點如果在 `worldFromTold` 的第三個參數裡有座標(下面會說),就還是會在圖上。

想讓玩家修正模型讀到的內容,就把 `worldFromAnswer` 拆成兩步。`const table = toldFromAnswer(answer, scope)` 是一張沒有座標的表:設定說每樣東西離哪一個多遠、在哪個方向。兩者之一是湖時,`distance` 算到岸邊;其他土地都算到中心。湖和城鎮都只以同一座山定位、又沒說兩者的關係時,城鎮的點可能落在湖裡,`worldMap` 會把它移到最近的乾地。`worldFromTold(table, scope)` 照表放好,要重放幾次都可以,不用再問模型。可以選的值也都有匯出:土地的 `height`、`cover` 看 `HEIGHTS` 和 `COVERS`,`radius` 看 `SIZES`,地點的 `kind`、`by` 看 `SITES` 和 `WATERS`;`scope.between` 看 `BETWEEN`,是地點之間有什麼。`coversOf(scope.between)` 會去掉不適合這種地圖的 `cover`:整片土地都是人造的,才能選 `built`(蓋滿);其他地圖會當成 `grass`,並列在 `worldFromTold` 的 `problems` 裡。土地的 `radius` 可以是數字,也可以是 `SIZES` 裡的一種大小;用大小的話,玩家改了 `scope.across` 它會跟著變。`landRadius(land.radius, scope.across)` 會換算成數字。認不得的字當成 `medium`,並列在 `worldFromTold` 的 `problems` 裡。玩家改過或加上的項目不要帶 `words`,那一欄是設定的原文。`words.direction` 或 `words.distance` 是空字串時,旁邊的值是模型或套件補的;玩家只改了另一個,就把這個空字串留著。新增的東西也要把名字加進 `scope`,刪掉的就一併拿掉,因為問題是照那裡的名字列的。`table.problems` 只列讀回答時誤讀的地方,放不好的東西在 `worldFromTold` 的 `problems` 裡。

改動之後,只有相關的東西該動。第三個參數是已經定下來的點,用名字對應,座標照 `world`:`worldFromTold(table, scope, new Map([['Saltmouth', { x: -90, y: 40 }]]))`。其他東西照原文的說法從那裡重新排,所以「在它北邊十公里」的村子會跟著走。

- 不該動的東西,也把舊的點一起給,照原值不要四捨五入;不給就可能換位置。
- 所有東西都從第一個地點量起;它本身照別的東西來放時(例如中間的一塊地),就從那個東西量起。只想移動它,就把其他東西的點全部給進來。
- `scope.sea` 是 `null`、第一次的 `world.sea` 又有方向時,把那些方向填進去,不然海可能換邊。第一次是空的就維持 `null`:`[]` 是完全沒有海,也沒有島。
- `worldMap` 要給第一張地圖的 [`frame`](#已經有設定的世界);地圖變大過就給它有過的每一個。
- 地點、土地和湖同名時,給的點依這個順序只算第一個的。要各自固定,就取不同的名字。

`guess` 仍然只看設定;定下來的點和設定的說法不合時,會列出 `not-as-said`。改動之後,島和島上的港口也可能列出來,因為放的時候就把它們移到一起了。

地點越多,第二次的回答越長,`max_tokens` 要留夠。

城鎮裡面有什麼要另外問,一座問一次。`townPrompt('Harrowgate')` 問它的城區、建築和有名字的地方、緊鄰的土地,還有幾座橋,使用者訊息一樣是整份設定;`townFromAnswer(answer, 'Harrowgate')` 讀回答。`townPrompt` 的第二個參數可以給這個地點的 `inside`,也就是已經知道裡面有的名字。每樣東西都有在城的哪一邊(`side`)和多外面(`out`),設定沒寫是 null;靠哪種水(`by`),沒有是 `none`;從別的東西怎麼過來(`near`),有方位(`direction`)和幾公尺(`metres`),設定寫幾分鐘的另外有 `minutes`。建築和有名字的地方還有在哪一區(`in`)。`words` 是模型抄下來的設定原文,值是模型自己補的就沒有,設定不能外流時這一欄也不能。回答讀不懂時 `townFromAnswer` 給 null;模型能選的值列在 `QUARTER_LOOKS`、`OUTS`、`TOWN_COVERS`、`GROUND_SIZES`。這裡面沒有座標:[`closerWorld`](#從近處看) 的 `towns` 要的 `at` 由你自己算。

## 自己的風格

一套風格就是每種地形各一份配方。沒寫到的地形照 `medieval` 畫。

<!-- examples/style.ts#style -->
```ts
import { readTileRecipe, type OwnStyle, type WrittenRecipe } from 'pixel-hexmap';
import { hexScene } from 'pixel-hexmap/draw';

function recipe(written: object): WrittenRecipe {
  const { recipe, problems } = readTileRecipe(written);
  if (!recipe || problems.length > 0) throw new Error(JSON.stringify(problems));
  return recipe;
}

const [paper, ink, faded, red] = ['#e6d3a8', '#5b4028', '#c9ae7c', '#a8432e'];
const grain = { pattern: 'grains', color: '#dbc594', size: 1, amount: 3 };

const parchment: OwnStyle = {
  sea: recipe({ height: 0, liquid: true, ground: { base: '#c3b489', layers: [{ pattern: 'waves', color: '#8f7d55', size: 9, amount: 4 }] } }),
  grass: recipe({ height: 3, ground: { base: paper, layers: [grain] }, props: [{ part: 'tuft', color: faded, amount: 2 }] }),
  beach: recipe({ height: 2, ground: { base: '#efe0ba', layers: [grain] } }),
  forest: recipe({ height: 4, ground: { base: '#dcc695', layers: [grain] }, props: [{ part: 'tree', color: '#8a7546', amount: 8 }] }),
  hills: recipe({ height: 5, ground: { base: '#dfca9b', layers: [{ pattern: 'waves', color: faded, size: 12, amount: 4 }] } }),
  mountain: recipe({
    height: 8,
    ground: { base: '#cfb888', layers: [grain] },
    props: [{ name: 'peak', amount: 6, width: 24, height: 20, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: 24, h: 20, color: '#a98d5f', top: '#f5e9cb' }] }],
  }),
  road: recipe({ height: 3, ground: { base: '#b08d58' }, strip: { width: 3, line: ink }, markings: 'drawn' }),
  town: recipe({ height: 3, land: 'around', ground: { base: paper }, props: [{ part: 'house', color: red, amount: 7 }] }),
};

const drawnOnPaper = (map: Parameters<typeof hexScene>[0]) => hexScene({ ...map, style: parchment });
```

<img src="docs/own-style.png" width="792" alt="畫成羊皮紙舊地圖的島,褐色調,紅屋頂。">

## 隨機地圖

`randomMap` 用一個種子做出一張地圖,給每次都要新世界的遊戲用:陸地與海、山、氣候、河、城鎮,還有城鎮之間的路。套件版本相同時,同樣的設定每次、在每種瀏覽器都得到同一張。存檔要能撐過套件更新的話,就把地圖與各個位置一起存下來,不要只存設定。

<!-- examples/random.ts#map -->
```ts
import { hexScene } from 'pixel-hexmap/draw';
import { CLIMATES, randomMap } from 'pixel-hexmap/random';

const { map, towns, rivers, roads } = randomMap({ ...CLIMATES.tropical, land: 'archipelago', seed: 'treasure' });
const scene = hexScene({ ...map, style: 'medieval' });
```

<img src="docs/climates.png" width="864" alt="同一座島在六種氣候下的樣子,附名稱。">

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

生態系是一個圖樣加上它在哪裡:`temperature`、`moisture`、`height` 各從多少到多少,都是 0 到 1;寫 `coast: true` 就只在海邊。每格陸地用表裡第一個符合的(`desert`、`tropical`、`swampy` 這三種氣候的陸地溫度全是 1);最後一列收下剩的,只能有圖樣。圖樣可以是地圖能用的任何一種,包括自己的配方。`DEFAULT_BIOMES` 是預設的那張表,可以從它改起。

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

### 已經有設定的世界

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

<img src="docs/world.png" width="798" alt="這個世界的地圖:河邊有城牆的 Harrowgate、西邊靠海的 Saltmouth、東邊山裡的 High Pass,南邊是田。">

位置與長度用同一種單位就好,這裡是公里;`x` 往東、`y` 往南,從哪裡算起都可以。`cellSize` 是一格有多寬,地圖的大小跟著世界走:縮成一半時格子變成四倍,有名字的東西都留在原地。

| 世界裡的 | |
|---|---|
| `places` | 每個地點的 `name`、位置與 `kind`:`city`、`town`、`village`、`castle`、`pass`(穿過山的路)、`spot`(沒有建築的地方)。`walled` 讓城市圍上城牆,有路穿過的地方開城門;`bySea` 讓海靠到它旁邊。 |
| `grounds` | 有自己樣子的一塊地,範圍到 `radius` 為止:`height`、`moisture`、`temperature`,以及有多少是田(`fields`),都是 0 到 1。邊緣會漸漸變成周圍的樣子。設了 `island` 就是一座島,不論海在哪一邊,四周都是海。 |
| `rivers`、`lakes` | 河從第一個點附近、背向去路的那一側發源,依序經過其他的點;`into` 寫 `sea` 流進海,寫 `edge` 流出地圖,不寫就流到最近的水或地圖邊緣。 |
| `sea` | 哪幾邊是海。會被海隔開的地點、`grounds` 和湖,都有陸地伸過去連著;在 `island` 上或緊鄰島的例外。 |
| `ways` | 地點之間的路(不會越過海或湖):`tracks`、`paved_near_cities`、`paved` 或 `none`。 |
| `between` | 地點之間有什麼。`farmland` 會自動補上沒有名字的村莊,不寫也一樣;`wilderness` 沒有人住。範圍是一座城或更小時,可以用 `streets`(街道和房子)、`yards`(院子和庭園)、`halls`(廳室和走道,外面是虛空),這三種不會自己長出樹林、山和水。 |
| `climate` | 沒有特別寫的陸地是什麼樣子,例如 `CLIMATES` 裡的一組。 |
| `width`、`height` | 地圖至少要多寬、多高;不寫就剛好放得下世界裡的東西。 |

回來的是地圖,以及東西在哪一格:`places` 依原本的順序列出每個地點的格子,`grounds` 是離每塊土地中間最近的陸地格子,`rivers` 先列世界裡寫的那幾條。`problems` 列出哪裡跟寫的不一樣,例如有座城鎮得從湖裡移開:`code` 說是什麼事,`of` 和 `name` 說是世界裡的哪個東西。這是給遊戲用的資料,`sentenceOf` 會把它寫成英文句子;`readTileRecipe` 的 `problems` 則不同,是指向配方某處的 `path` 加上寫好的 `message`。`seed`、`biomes` 和 `looks` 的順序跟隨機地圖一樣,圖樣另外多了 `track`、`city`、`wall`、`gate`;用 `streets`、`yards`、`halls` 時還有 `grass`、`void`、`square`、`garden`。

- 落在海裡的地點,陸地會伸過去;落在湖或河裡的,移到最近的乾地,超過三格才會列出 `moved`。
- `bySea` 會把海帶到離城鎮幾格的地方,不會貼著房子;做不到時列出 `not-by-sea`。
- 用 `streets`、`yards`、`halls` 時,只寫了 `height` 的土地會跟周圍一樣蓋滿,高到 0.7 左右才會變成丘陵。`worldMap` 要給畫圖時用的 `scale`,例如 `worldMap({ world, cellSize: 10, scale: 'village' })`:這時 `streets` 是一棟棟房子組成的街廓,院子和廳室的地面是 `square`;不給的話,`streets` 是整片城市,地面是 `road`。`walled` 的地點在這三種裡沒有城牆。
- `pass` 留在原本說的位置,周圍補上山(上面那三種除外)。有沒有路經過、附近有沒有別的山,都不會說。

世界有變動時,例如玩家移動了一座城鎮,把第一張地圖的 `frame` 給回來,`worldMap({ world, cellSize, frame: realm.frame })`:離變動處遠的土地、樹林和丘陵大多維持原樣;世界第一次有海或島時變得多一些,遠處約有五分之一不同。不給的話,邊緣的城鎮一動,整張圖都會換掉。`cellSize` 和 `seed` 也要和第一張相同。落在 `frame` 外面的東西會列出 `off-map`,只有 `grounds` 沒有名字,不會列;要把它們放進來,可以[把地圖變大](#把地圖變大)。`frame` 也能把格子換回世界的座標:`x` 是 `frame.left + centerOf(map, cell).x * cellSize`,`y` 是 `frame.top + centerOf(map, cell).y * cellSize`。

### 把地圖變大

要在地圖外面加東西,例如北邊的一座城鎮,用 `frameFor` 算出連它也包進來的 `frame`,再把這張地圖有過的每個 `frame` 都給 `worldMap`,第一個放最前面。原來的海岸、樹林、河和路都留在原來的格子上。

<!-- examples/random.ts#grow -->
```ts
import { frameFor } from 'pixel-hexmap/random';

const wider: World = { ...world, places: [...world.places, { name: 'Northgate', at: { x: 20, y: -160 }, kind: 'town' }] };
const frames = [realm.frame, frameFor(wider, 5, realm.frame)];
const grown = worldMap({ world: wider, cellSize: 5, frame: frames });
frames[1] = grown.frame;   // the list to keep with the map
```

下次把 `frameFor(next, 5, grown.frame)` 加到這份列表的最後。沒有東西在外面時,`frameFor` 會傳回同一個 `frame`,不用再加一次。[`closerWorld`](#從近處看) 也要給同一份列表,設定名稱是 `frame`:忘了給不會有任何訊息,但地圖往西或往北變大過的話,從近處看的土地大約有四分之一會不一樣。

- 像上面這種地圖,原來的格子平均每 100 格換掉 1 到 2 格,多半是通往新地點的路,或繞去新的點的河。新的島或海峽換得比較多,大約 100 格裡有 8 格。
- `cellSize` 和 `seed` 要相同。換了 `cellSize` 就是另一張地圖,列表從它的 `frame` 重新開始。
- `villages` 和 `streams` 仍然是整張地圖的上限;不給的話,地圖變大就會跟著變多。
- 海在哪一側是照第一個 `frame` 定的:在那一側的海裡加城鎮,陸地會伸過去;加在舊地圖邊緣以外的,周圍可能只有一小塊陸地。在沒有海的那一側加 `bySea` 的城鎮,一半以上的地圖會換掉。
- 往西或往北變大時,格子的內容不變,但單棵樹、房子和海岸的邊緣可能畫得不一樣。往東和往南則連圖都不變。
- 從近處看,接到舊邊緣外面的河,有些河段會變寬或變窄,因為河寬是照整條河的長度算的。
- 列表裡每個 `frame` 大約要花做一張同樣大的地圖的時間,沒有多出東西的就不要放進去。

### 從近處看

一個國家的地圖上,城鎮只有幾格大,每格是好幾公里。`closerWorld` 是整張這種地圖身在其中的樣子,一格 150 公尺:海岸、河、路都是同樣那幾條,城鎮是真實的大小,有街道、城牆、城門和橋。整張一邊就有幾千格,所以分塊產生,要哪一塊才做哪一塊。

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

<img src="docs/closer.png" width="798" alt="從近處看 Harrowgate:有城牆的城,兩條河從中間穿過,東邊是比較窮的房子,城牆外有墓園,周圍是田、樹林和一座山。">

`map` 可以是村莊尺度以外的任何地圖:`worldMap`、`randomMap` 產生的,模型寫的,或有人畫的。`cellSize` 是它的一格有幾公里,最小 0.6。同一個 `seed` 畫出來的是同一片土地,一塊的格子也不會因為旁邊要了哪些塊而不同,所以要保存的是原本那張地圖、種子和 `towns` 寫的內容;[變大過的地圖](#把地圖變大)還要保存 `frame` 的列表。細圖有 `cols` × `rows` 格,原本的一格是細圖的 `by` 格;細圖上的點和格子跟任何地圖一樣,可以用 `cellAt`、`centerOf`。每一塊的地形都查同一份 `looks`。

- **分塊**:`job(part)` 收集這一塊用到的所有東西,是幾 KB 的純資料,`closerCells(job)` 只從它算出格子。所以可以放在 worker 裡算,worker 只需要這份資料;把它的 JSON 雜湊起來,就是保存這一塊用的鍵:地圖或城鎮改了,只有真的受影響的塊會換鍵;往西或往北變大時,每一塊都會換。例外是某座城多了一種排在它前面的城都沒有的地形,或原本地圖的 `looks` 多了一種:排在後面、自己寫了地形的城也會換鍵。所以新的城加在 `towns` 最後面。256 × 256 格大約要三分之一秒。
- **位置換算**:`closer(point)` 是原本地圖上的一點在細圖的哪裡,標旅途中的人用;`farther(point)` 是反方向,點了細圖要換回去用。原本的地圖把城鎮畫得比實際大;`straight(point)` 也是反方向,但當作城鎮在那張圖上就是實際大小。要知道在城裡或城外點的一點,在 `towns` 裡該怎麼寫,就用它:`at` 的 `x` 是 `(straight(point).x - straight(middle).x) * by / size`,`middle` 和 `size` 用 `closerWorld` 給那座城鎮的;`y` 也一樣算。跟格子一起拿到的 `within` 是每一格在原本地圖的哪一格,`quarters` 是在城鎮的哪一區,號碼查 job 的 `quarters`,不屬於任何一區是 -1。
- **城鎮裡哪裡有什麼**寫在 `towns`,位置是離 `cell` 多遠:1 是城鎮中心到最外圈房子的距離,`x` 往東、`y` 往南。`quarters` 是城區,每棟房子屬於最近的那一區,離城中心 1.3 以內的每一區,中心周圍都有房子,也有街接到其他區;`grounds` 是城外的地,範圍到 `size` 為止;`buildings` 是大建築,沒寫 `look` 就是 `structure`。`spots` 是只要標名字的地方,地圖不會因為它改變;沒有城鎮的格子也可以寫 `spots`,那時以公里為單位。單獨一座的城堡沒有房子,也就沒有城區。
- **沒有寫房子長什麼樣**的地方,城鎮中間密、越往外越疏。`city` 還會分成一公里左右的小區:中間是老街,靠水有作坊,往外有夾著樹的大宅,最外圈是窮人區、單棟房子和一些田。城區不寫 `look` 也是這樣,適合設定裡沒提到的部分。`look` 是 `city` 或 `town` 但沒寫 `density` 的城區,房子有疏有密;寫了別的 `look`,整區的房子都照它畫。
- **東西站得住腳**:城區、建築、`spots` 會落在水裡的,移到最近的陸地;城裡(離中心 1.3 以內)的建築和 `spots` 都在房子旁邊。城區、建築、`spots` 可以寫 `by: 'sea'`、`'lake'` 或 `'river'`,就放到離 `at` 最近的岸邊。城裡的東西只會移到離城中心 1.5 以內的岸邊;沒有這樣的岸,就放在沒寫 `by` 時的位置,`closerTown` 的 `water` 會寫離那種水有多遠,附近看不到那種水就是 null。同一段岸邊的城區彼此隔開,放不下時會靠得更近,甚至落在同一處。城裡的城區移到岸邊時,城裡原本離它最近的建築和 `spots` 跟著移,自己的 `by` 找得到岸的除外;移過去之後一樣在房子旁邊。同一座城鎮的兩個 `spots` 不會在同一格。
- **靠水的城鎮**:原本的地圖上離海或湖三格以內,或緊鄰河的城鎮,在細圖上會到岸邊;同時靠河和靠海的,往河口靠。它連同周圍的土地一起移過去,`closer` 和 `farther` 都照移過的位置換算;`straight` 給的則是移過之後的位置。河從中間穿過的城鎮不動,被旁邊的城鎮擋住、沒有空間移的也不動。
- **橋**:河穿過城鎮時,每兩塊有房子的岸之間最多三座橋,兩頭有街接過去。知道在哪裡的橋寫在 `crossings`,每一座寫位置和 `look`(`bridge`,`size` 和 `style` 都可以選):架在離那裡最近、放得下的河上,600 公尺左右以內本來就有路過河的,就是那一座;沒有就新蓋一座並接上街,新橋會很長或緊貼城牆時,改用再遠一點的那座。城裡的在離城中心 1.5 以內找,城外的在離 `at` 大約 2.4 公里以內找;那裡沒有河的,只剩一個標名字的點。`bridges` 指定其他的橋有幾座,放不下就少幾座;寫 0 的話,原本地圖上的路也停在河邊。不寫就看城裡的河有多長,城裡的 `crossings` 也算在內。`bridgeSize` 是其他的橋多大,`map` 上本來就是 `bridge` 的不受影響;不寫就跟著路。只有 `city` 會跨過河:兩岸都是 `town` 的,算兩座城鎮。城裡城外都一樣,路過河的地方是一座 [`bridge`](#橋),風格跟著那條路或那座城;兩頭都是 `track` 的是 `small`。路沿著河走了幾格、只擦過河彎,或在河上分岔的,那裡是水裡的 `road`,這種也算在 `bridges` 裡。
- **單獨一座城鎮**:`closerTown(townJob(place))`,`place` 是它在 `towns` 裡的第幾個,從 0 算起。它給 `middle`、`gates` 在細圖上的點,`inside` 是它佔的格子,連街道、城牆和牆裡的一切,田地和水也算,寫成一列列 `[row, west, east]`;牆在河邊或岸邊有缺口時,到缺口上一條短線為止。牆裡的田離房子超過第一張圖的一格,或在地圖邊緣時,可能不算在內。`insideByQuarter` 是同樣的格子,寫成 `[row, west, east, quarter]`,`quarter` 是那一格所屬的城區在 `quarters` 裡的第幾個:取最近的,水面算 12 倍遠,有橋也一樣,城牆算 6 倍,所以河對岸多半屬於別的城區;沒有城區的城鎮是空的。另外還有每一個 `quarters`、`grounds`、`spots`、`buildings`、`crossings`,不在圖上或放不下的是 null:`at` 是實際的位置,`on` 是它站在哪種地形上(查 `looks`),`moved`、`houses`、`water` 是離原本說的位置、最近的房子、最近的水各幾公尺,有寫 `by` 的只算那一種水;`crossings` 的 `water` 是 0 就是架在河上。讓模型排位置時,可以用這些告訴它哪裡要重排。`at(point)` 是那個位置在 `towns` 裡該怎麼寫。`walk(from, to)` 是走路的路線,過牆走城門,過水走橋。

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

## 日夜與迷霧

濾鏡是蓋在地圖上的一層顏色,`opacity` 是遮住多少,0 到 1。不寫 `cells` 就蓋住整張地圖;寫了就只蓋那些格子,並往旁邊的格子淡出。一串濾鏡裡,第一個在最下面。

<img src="docs/filters.png" width="1548" alt="一座有城牆的城市:清晨、中午、黃昏,和窗戶亮起來的夜晚;接著是白天與夜裡的迷霧、周圍標成紅色的區域,最後是 infernal 風格的夜晚,窗戶像在燃燒。">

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

<img src="docs/fog.png" width="876" alt="島的一部分在霧裡:有人站著的附近是亮的,走過的地方比較暗。">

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

`keepClear` 讓格子的中間空著,留給你自己畫、不會移動的標記,例如地點的名字;會走動的標記直接畫在上面,不然走到哪裡,哪裡的房子就會讓開。拉遠時,[`HexView`](#大地圖) 放在城鎮上的小圖也會讓給它。

### 夜裡發亮的東西

濾鏡寫了 `lights`(0 到 1),地圖上會發亮的東西就會透出來:夜晚是 1,黃昏大約一半。燈光周圍的濾鏡也會變淡,旁邊的牆和地面露出原本的顏色。城市的窗戶與招牌、岩漿、螢火蟲一開始就會亮。配方裡用 `shines` 寫哪些東西會亮,白天的樣子不變。

| 欄位 | |
|---|---|
| `pixels` 的 `shines` | 會亮的字元各給一個顏色,例如窗戶:`{ g: '#ffc96b' }` |
| 其他形狀的 `shines` | 夜裡的顏色;`peak` 與 `mound` 不會亮 |
| `large` 的 `bridge` 的 `lamp`、`shines` | [燈的顏色,以及橋邊和纜索的顏色](#自己的橋) |
| `ferry` 的 `lamp` | [燈和窗戶的顏色](#自己的渡口) |
| `ground.shines` | 寫 `true`,地面就用自己的顏色發亮,像岩漿 |
| `buildings.shines` | 城市亮著的窗戶的顏色,最多 12 色;沒寫就用 `windows` 的 |
| `ground.layers` 裡的 `lit` | `lights` 到一半以上時,這層花紋改用的顏色,例如 `cyberpunk` 海浪上的霓虹;它本身不發亮,夜色照樣蓋在上面 |

`filterSprite` 把濾鏡用在單獨一張圖上,例如[地點](#地點)的圖:先畫圖,再套濾鏡,最後用 `outlined` 加邊,邊就會是亮的。光暈會讓圖變大,`rim` 也跟著變大。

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
- `paintMap`、`filterSprite` 和存下來的圖沒有 HDR。[遊戲引擎](#放進別的引擎)的 WebGL 畫面也沒有:在頁面上把燈光的 canvas 疊在引擎的 canvas 上,跟著鏡頭一起移動與縮放。
- 光是靠「顏色大於 alpha」加到畫面上的。Chrome 會照加,但規格沒有定義這種顏色該怎麼顯示,以後的瀏覽器有可能顯示得不一樣。

### 從 0.4 升級

`shades` 和 `SHADES` 拿掉了。原本是 `faded` 的格子蓋一次 `FILTERS.remembered`,`old` 的蓋兩次,上面的 `lastSeen` 就是這樣做。現在只要看過的格子,水都會動。很多名稱也換了,[更新紀錄](CHANGELOG.md)有新舊對照。

## 地點

`drawPlace` 給地圖上的一個地點一張小圖:燈塔、礦場、橋……共 42 種,名稱在 `PLACE_KINDS`,`isPlaceKind` 判斷一個字是不是其中之一。

<img src="docs/places.png" width="936" alt="42 種地點各一張小圖和名稱,其他風格的城鎮各一張,還有毀壞的、只有深色輪廓的和加了白邊的燈塔各一座。">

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

## 點選與修改

`cellAt` 告訴你一個點在哪一格,`centerOf` 告訴你一格的中心在哪裡,單位都是格。改了地圖之後,用新的場景再呼叫一次 `show`:它會找出不同的地方,只重畫那裡,而且分段畫,頁面不會卡住。新的 `show` 會停下前一次。這段接在上面的例子後面。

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

[`examples/gestures-camera.ts`](examples/gestures-camera.ts) 用自己的鏡頭做同樣的事,地圖上有按鈕,可以切換成畫,還有一個函式,讓小地圖把手指留給周圍的頁面。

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

## 放進別的引擎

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

[`examples/engines/phaser.ts`](examples/engines/phaser.ts) 用 Phaser 3 和 4 做同一件事。不管哪個引擎:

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

[濾鏡](#日夜與迷霧)是另一張貼圖。由下往上的順序是:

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

每次 `setFilters` 完成、每次 `show` 之後,都要告訴引擎這兩張貼圖變了:濾鏡會跟著地圖改變,有[夜裡換顏色](#夜裡發亮的東西)的花紋時,地圖也會跟著濾鏡改變。

地圖已經在畫面上時,第一次天黑要先等燈光畫好。想讓燈光每次都跟著地圖一起畫,就在第一次 `show` 之前先蓋一個什麼都不遮的濾鏡 `{ color: '#000000', opacity: 0 }`,白天也留在清單裡。代價是一直多佔幾張和地圖一樣大的 canvas 的記憶體。

### 被樹和房子擋住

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
- 站在[山路](#山裡的路和河)上的角色,不會被托著那條路的山擋住,只會被前面的山擋住。站在哪條路上,看的是 `box` 左右正中間、高度為 `feet` 的那一點,所以角色的腳要在那裡。
- 有些雲在地圖上就畫在樹和山的後面,這些雲也在所有角色後面。
- 夜裡,窗戶的光也會照在站在窗前的角色身上,因為濾鏡蓋在兩者上面。
- 站在斜的城牆正前方 3 像素以內,角色可能被當成在牆後面。
- 橋會擋住在它北邊的角色;角色站在橋上時,只有欄杆和塔會擋住。橋面畫得比底下的水面高,所以橋上的角色也要畫高一點,但 `feet` 給沒有橋時腳的位置。

### 留著貼圖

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

一邊幾千格的地圖,不會為了看而整張做出來。`CellSource` 是一次給一塊的地圖:`cols`、`rows`、`looks` 和 `HexMap` 一樣,`cellsIn(part)` 給出其中一個長方形的格子,從那一塊自己的左上角算 `row * cols + col`,可以馬上給,也可以晚點給。格子可以像這裡要了才算,也可以來自 worker、資料庫或伺服器。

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

- 一格取裡面最多的那種地形,`looks` 裡每個號碼分開數。`closerWorld` 的同一種地會有好幾個號碼,例如交給它的 `map` 上的森林,和草地裡長出來的小樹林,所以有少數幾格顯示的不是真正最多的那種。河、路、橋、牆、城門只要經過就算,原本相連的還是相連,一格寬;原本比 `by` 還寬的,會不只一格;有渡口的格子就是渡口。誰蓋住誰的順序是城門、渡口、房子、路和橋、河、牆。
- 房子佔一格的三分之一以上時會顯示,比相鄰每一格的房子都多時也會,所以小村子還是找得到。好幾座緊鄰時可能只剩最大的那座;有城牆的小鎮從很遠的地方看,可能只剩城門。
- 一格裡沒看過的超過一半,就是沒看過。所以先用全部的格子縮,再蓋上迷霧。
- 一塊的格子不會因為旁邊要了哪些塊而不同。它向來源要的是從地圖左上角算起、256 × 256 格的塊,每次要的時候同時最多四塊,用完不留,所以地圖多大都不佔記憶體。算起來久的,像 `keeping` 那樣自己留著;它不會丟掉任何東西。
- `partsUnder(part)` 是這一塊由下面哪些塊做成。下面每一塊都有鍵時(例如 `closerWorld` 的 job),把它們、`by` 和這一塊本身合起來,就是這一塊的鍵(同一組下面的塊可以做出很多不同的塊):一座城鎮改了,只有蓋到它的塊換鍵,其他的都還能用。要長期存在資料庫裡的鍵,用這段長文字的雜湊比較好,而且要把 `looks` 也算進去,因為每個圖樣是哪一種地形,會決定顯示什麼。

### 很大的地圖

沒有人手上有整張的地圖,`HexView` 也能顯示。不給它 `HexMap`,改給 `levels`:同一片土地的幾種大小的格子,每一種都是一個 [`CellSource`](#一塊一塊做的地圖),從最近的排到最遠的,後一種的一格是前一種的 3、5、7 這樣的奇數格寬。它要用到時才要看得到的格子,並留著最近用過的。`box` 和 `sheet` 和[上面](#大地圖)的一樣,元素的大小照 `levels` 的第一個:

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
- 做起來久的,放在 [worker](#從近處看) 裡做,而且最好存進資料庫,用鍵去找,就像 `keeping` 留在記憶體裡那樣:每個來源被要的是從左上角算起、256 × 256 格的塊,同時最多四塊;很久沒看到的塊,之後會再要一次。
- `renew(part)` 是說第一個來源的這一塊變了。它的格子會重新要,更遠的來源裡用到它的也會。原本的圖會留到新的畫好,而且只重畫不同的地方。要呼叫幾次都可以,先給粗略的答案、之後再換成比較好的也行。
- 來源失敗、或給的不是地圖的一塊時,那裡留著更遠的樣子,其他的照常。`show` 會以第一個錯誤 reject;那一塊再次被看到、或 `renew` 時會再要一次。
- 只蓋住某些格子的濾鏡,在這裡是 `PartFilter`:它的 `cells` 是一個函式,對某一層 `levels` 的一塊,每格給 1 或 0,可以馬上給,也可以晚點給。每一塊只問一次,`renew` 過或很久沒看到的才會再問。要改就換一個新的函式,新的還沒回答的地方會留著舊的濾鏡。新來的地或變了的地跟蓋在上面的濾鏡最多互等一秒,這樣濾鏡遮住的東西不會先露出來;更慢或失敗時,地先套舊的濾鏡,沒有舊的就不套;失敗也會讓 `show` reject。`cells` 是清單的濾鏡在 `levels` 上會略過,`PartFilter` 在 `HexMap` 上也是。
- 城鎮上面沒有小圖,也沒有 `keepClear` 和 `gridLines`。`closerWorld` 的 `towns` 會告訴你每座城鎮在哪裡,可以像上面那樣放自己的標記,在近處再把它藏起來。

## 限制

- 外面來的配方與名稱先用 `readTileRecipe` 或 `readLook` 讀過。地圖本身有問題時 `hexScene` 會丟出錯誤,但它不檢查配方。
- 一份配方只準備一次。要改自己的配方,就做一個新的物件。
- `paintWater` 要剛好 `WATER_CANVASES` 張 canvas。
- 地圖一格很大(例如 24 公里)、角落又有一座大城時,那座城的 `closerTown` 可能要 20 多秒,記憶體用到將近 1 GB。
- `hexScene` 回傳的東西只給其他函式用,裡面的欄位可能會變。
- 格式和函式只在主版本更新時改變。次版本更新可能會改變畫出來的樣子,[更新紀錄](CHANGELOG.md)會寫明。

## 開發

```sh
npm install
npm test
npm run lint
npm run pictures
npm run schema
```

範例網頁在 [`demo/`](demo),是獨立的 Angular 專案,直接編譯套件的原始碼。用 TypeScript 6 以前的版本這樣編的專案,還要在 `types` 加上 `@webgpu/types`;用 npm 套件的不必。在那裡執行 `npm run build` 會在 `demo/dist/demo/browser` 產生靜態檔案,放在任何路徑下都能用。它用來問語言模型的是[另一個函式庫](https://github.com/hsinyu-chen/hcs-llm-monorepo),放在 git submodule;套件本身用不到。

```sh
git submodule update --init
cd demo
npm install
npm start
```

`npm run pictures` 重畫這一頁的圖,`npm run schema` 從 `src/tile-recipe.ts` 的型別與欄位寫出 `recipe.schema.json`。這一頁的程式碼取自 [`examples/`](examples),測試會執行它們;其他引擎的範例由 `npm run try-install` 對著那些引擎檢查型別。這些指令稿需要 Node 22.18 以上。

## 授權

[MIT](LICENSE)。示範頁的台灣地圖 `demo/src/maps/taiwan.json` 由公開圖資轉成，圖資各有授權，列在 `demo/src/app/ready-maps.ts`。
