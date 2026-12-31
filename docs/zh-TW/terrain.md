# 地形、風格與設定

[English](../en/terrain.md) | 繁體中文 | [所有文件](README.md)

## 地形

<img src="../looks.png" width="876" alt="30 種地形各一張樣本,附名稱。">

`road`、`track`、`river`、`wall`、`fence` 會一格接一格連起來;路經過水面時貼著水面過去,一格寬的土路會鋪上木板;[`bridge`](#橋) 讓路從橋上過水,有三種大小;[`ferry`](#渡口) 是渡口,岸邊有船。`gate` 放在兩格城牆之間。`town`、`structure` 與 `manor`(富貴人家的大宅)站在周圍的土地上;`land: 'own'` 會讓莊園有自己的庭園。`city` 用房屋和巷道蓋滿自己的每一格,會讓開站在裡面的東西、路、城牆和籬笆;村子的地圖上畫成 `town`。`garden`、`square`、`fence`、`graveyard` 是給[村子](#畫一座村子)用的,圖上畫的就是村子裡的樣子;在其他地圖會分別畫成 `farmland`、`town`、`wall`、`ruins`。`plain` 或 `null` 是單一顏色,依它在 `looks` 的順序從十二色裡配一色。

<img src="../cities.png" width="948" alt="一座有城牆、城門、道路與大型建築的城,用 14 種風格各畫一次,附名稱。">

每種風格的 `city`、`wall` 與 `gate`、`road`、`structure`。自己的城由 [`buildings`](own-looks.md#自己的圖樣) 決定房屋的樣子。

### 大建築

`structure` 是每種風格的大建築。加上 `building` 就換成別種:`{ kind: 'structure', building: 'guild' }`。`isBuildingKind` 判斷一個字是不是 `BUILDING_KINDS` 裡的建築。每種建築都照風格畫:同樣是 `station`,在騎士的時代是驛站,在現代是火車站。

<img src="../buildings.png" width="1164" alt="30 種大建築各一個,附名稱。">

其他設定都可以一起用,`size` 也是:`large` 是原圖的一倍半。建築最多比一格寬三分之一、高一半,所以它後面那格最好放矮的東西。

### 橋

<img src="../bridges.png" width="948" alt="一條路從橋上過河:小橋、一般的橋、大橋,另外六種風格的大橋,還有一座跨過海峽、轉了兩次彎的長橋。">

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
- `randomMap`、`worldMap` 和模型畫的地圖,過河的地方是 `road`,不是這種橋,只有世界裡種類是 `bridge` 的地方例外。想要的話,把那幾格換成 `bridge`。這種地圖的路過河的地方,在 [`closerWorld`](closer.md) 的細圖上是橋。交給它的地圖上有內建的 `bridge` 時,過河、跨海、跨湖都一樣,細圖的那裡也是同一種橋。同一種水在一張地圖上有兩種樣子時,旁邊有好幾種水的橋,底下可能是和圖上不同的另一種水。

### 渡口

<img src="../ferries.png" width="1116" alt="一條路從兩邊通到河邊,兩岸各有一個碼頭,旁邊有船,用 14 種風格各畫一次,附名稱;另外有寬的河與海邊。">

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
- 寫進 `keepClear` 的那一格沒有船,可以放標記。[大地圖](on-a-page.md#大地圖)最遠的那一層不畫船,不然會蓋掉整條河。
- `randomMap`、`worldMap` 和模型畫的地圖都沒有渡口。[`closerWorld`](closer.md) 的細圖上,城鎮的 `crossings` 寫了渡口的地方才有;地圖上本來就有的內建 `ferry`,細圖上那裡只有水;[`fartherSource`](on-a-page.md#大地圖) 縮小後,有渡口的格子仍是渡口;`size: 'small'` 的當成港口裡的棧橋,縮小後就不畫。[自己的渡口](own-looks.md#自己的渡口) 和其他配方一樣,這兩個都當成陸地。

## 風格

<img src="../styles.png" width="948" alt="同一段海岸用 14 種風格各畫一次,附名稱。">

整張地圖的風格由 `style` 決定:`hexScene({ …, style: 'gothic' })`。

## 畫一座村子

寫 `scale: 'village'` 時,一格是一棟房子,而不是城鎮的一部分。每種風格都有專為這種比例畫的房子、庭園、廣場、籬笆、墓地與樹;水面這類走近看也一樣的,和一般地圖相同。

<img src="../villages.png" width="948" alt="村子的中心,有房子、庭園、廣場、田地與圍起來的墓地,用 14 種風格各畫一次,附名稱。">

<img src="../village.png" width="588" alt="海邊的村子:帶庭園的房子圍著廣場與城樓,有田地、小徑與圍起來的墓地。">

## 設定

圖樣可以是一個名稱、名稱加設定,或自己的一份配方;`vineyard` 是[自己的圖樣那裡的配方](own-looks.md#自己的圖樣)。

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

<img src="../settings.png" width="876" alt="每項設定的每個值各畫一張小地圖。">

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
