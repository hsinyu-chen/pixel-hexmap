# 自己的圖樣與風格

[English](../en/own-looks.md) | 繁體中文 | [所有文件](README.md)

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

<img src="../own-look.png" width="696" alt="一排排紫色灌木,中間有三座風車,旁邊是森林與小鎮。">

`readTileRecipe` 什麼都收,包括別人寫的檔案。讀不懂的部分略過,超出範圍的數字拉回範圍內,並在 `problems` 說明;沒寫的用預設值。只有連地面都沒有時,配方才會是 `null`。

| 欄位 | |
|---|---|
| `ground.base` | 地面的顏色,`#rrggbb` |
| `ground.layers` | 疊在上面的花紋,最多 6 層:`pattern`(`grains` `blotches` `waves` `cracks` `bricks` `plates` `stripes` `dots`)、`color`、`lit`([夜裡的顏色](light-and-water.md#夜裡發亮的東西))、`size` 1–16、`amount` 1–9 |
| `shines` | 寫在 `ground`、形狀或 `buildings` 裡:[夜裡會亮的東西](light-and-water.md#夜裡發亮的東西) |
| `height` | 0–9;兩種地形相接時,高的蓋在低的上面,但會漫出的蓋在所有不會漫出的上面 |
| `liquid` | 和陸地相接處有岸與泡沫;它的 `waves` 會動 |
| `props` | 最多 3 種東西:`part` 加 `color`,或 `width`、`height` 加 `shapes`;`amount` 1–9;用 `shapes` 畫的寫了 `grows` 就像山一樣,越往裡面越高,但不能有 `pixels`;形狀裡的 `peak` 長成山,`top` 可以給山頂另一種顏色,`mound` 長成又圓又低的丘陵,只畫在自己那片地上 |
| `plots` | 最多 16 張圖,每張是一戶人家連同他們的整塊地,最寬、最高 24 像素:和 [`villas`](terrain.md#別墅區) 一樣成列排在一起,也會左右翻過來用;`amount` 1–9 是每張多常見,`props` 站在地的邊緣 |
| `strip` | 像路一樣一格一格連過去:`width` 是格寬的幾成,2–9,牆可以到 1、`line` 是標線(`markings`)的顏色,在牆上是正面那條線的顏色、`planks` 是跨過水面時所鋪板子的顏色,要立起來成為牆就寫 `wall`:`rises` 是高度 3–12、`face` 與 `edge` 是正面與頂端邊緣的顏色、`teeth` 是城垛、`tower` 是塔樓;寫 `fence` 就是籬笆,`posts` 是每隔 2–9 個像素一根柱子,`rails` 是 0–4 條橫桿,在地上只有一條線 |
| `gate` | 門中間的圖:`across`,其他方向另有 `down` 與 `slanted`;比 24 像素窄的門,底下看得到穿過去的路 |
| `bridge` | 這是一座橋,走的是 `ground` 那個地面;`small`、`normal`、`large` 各寫[怎麼蓋](#自己的橋) |
| `ferry` | 這是一個渡口,在旁邊的水裡:[船和碼頭的樣子](#自己的渡口) |
| `buildings` | 像 `city` 一樣用房屋蓋滿整片地,只留巷道:`form`(`gabled` 斜屋頂、`curved` 翹簷瓦頂、`flat` 平屋頂、`tower` 高樓、`spire` 尖塔);`walls`、`roofs`、亮燈的 `windows`、`signs`、`shops`(部分平屋頂房屋一樓商店的發光招牌)各最多 12 色,`beams` 一色,`panels` 是平屋頂上太陽能板的顏色,也是一色;`storeys` 1–12 層;`width` 是房屋寬幾個像素,4–16;`lanes` 是巷道的鋪面:和 `ground` 一樣寫 `base` 與 `layers`,`edge` 是巷道旁那一線地面的顏色;拉遠時只看得到 `base`;`props` 偶爾會取代一棟房屋 |
| `above` | 飄在上面的東西:[設定](terrain.md#設定)裡那幾個字之一,或寫 `kind`(`ribbons` `puffs` `streaks` `rain` `snow` `smoke` `birds` `drones` `lights`)、`amount` 1–9、`colors` 1–4 色 |

[設定](terrain.md#設定)裡的那幾項也可以寫進配方。[`recipe.schema.json`](../../recipe.schema.json) 用 JSON Schema 列出每個欄位與範圍,給編輯器用。給語言模型的是[另一份比較簡單的](models.md)。

<img src="../pieces.png" width="940" alt="47 個現成的小圖,附名稱。">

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

<img src="../own-style.png" width="792" alt="畫成羊皮紙舊地圖的島,褐色調,紅屋頂。">
