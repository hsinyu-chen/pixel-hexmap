# 城市

[English](../en/cities.md) | 繁體中文 | [所有文件](README.md)

[從近處看的地圖](closer.md)上,一座城的哪裡有什麼:有錢人的街和窮人的街、市集、工坊、學校。這些城市自己都會有。你知道的部分寫在 `closerWorld` 的 `towns`,知道多少寫多少。

## 一層疊一層

下面的蓋過上面的。除了第一層,都是寫了才有。

| | 說的是什麼 | 寫在哪裡 |
|---|---|---|
| 自己長出來的 | 各種小區 | 不用寫 |
| [生活](#生活) | 有多富裕、擁擠、熱鬧、混亂、髒污,整座城或一個圓圈 | `life` |
| [城區](#城區) | 一塊地方是做什麼用的,或是哪一類 | `quarters` 的 `zone` 或 `kind` |
| 場地與建築 | 一個地點上有什麼 | `grounds`、`buildings` |
| [手繪](#手繪) | 一格一格是什麼 | `painting` |

位置和大小的單位跟 `towns` 的其他設定一樣:1 是城中心到最外圈房子的距離,`x` 往東、`y` 往南。

## 自己長出來的

`city` 分成一公里左右的小區,每一塊是[城區類型](#城區的類型)裡的一種。什麼都沒寫時看離中心多遠:商店、廣場和有錢人多半在中間,碼頭和工坊靠水,窮人區、農家和園林多半在外圍。

寫了 `life` 的城(空的列表也算),或有城區寫了 `zone` 或 `size` 的城,改看每一塊小區的生活是什麼樣子。這時相鄰的小區會比較像,大路邊熱鬧、港邊髒,17 種類型都會自己出現(有幾種很少見),正中央有一處官署;有城區已經寫成官署的,中央就不會再有。

## 生活

五個值說明一個地方的生活是什麼樣子,那裡蓋什麼就看這五個值。每個值有一根拉桿,從 -1 到 1:0 是不動,1 大約是全部範圍的一半。

<!-- examples/random.ts#life -->
```ts
const lived = closerWorld({
  map: realm.map,
  cellSize: 5,
  towns: [{
    cell: harrowgate,
    across: 10,
    life: [
      { wealth: 0.3 },
      { at: { x: 0.5, y: -0.1 }, size: 0.6, wealth: -1, disorder: 1 },
    ],
    quarters: [
      { at: { x: -0.5, y: -0.4 }, size: 0.3, zone: 'campus' },
      { at: { x: 0, y: 0.5 }, size: 0.25, kind: 'harbour', by: 'river' },
    ],
  }],
});
```

<img src="../life.png" width="1434" alt="同一座城六次:原樣、更富裕、更混亂、更熱鬧、更髒,以及只有東邊又窮又亂。">

| 拉桿 | 沒寫時 | 往上 | 往下 |
|---|---|---|---|
| `wealth` 富裕 | 中間高,髒的地方低 | 大宅、池塘、商店 | 窮人區、農地 |
| `crowding` 擁擠 | 中間高,外圍和有錢人住的地方低 | 窄巷,房子擠在一起 | 園林、農地、寬敞的宅院 |
| `bustle` 熱鬧 | 中間、大路邊、港邊高 | 商店、市集,住家之間也有店 | 安靜的住家和農地 |
| `disorder` 混亂 | 窮、擠、髒的地方高,中間低 | 窮人區和廢墟 | 神殿、兵營、大宅 |
| `grime` 髒污 | 港邊高 | 工坊 | 園林、大宅 |

- **管到哪裡**:沒寫 `at` 和 `size` 的是整座城。兩個都寫就是一個圓圈,內側一半是全部的力道,越靠外越淡。
- **不只一根**:同一個地方的拉桿會相加,最多到 1、最少到 -1。所以你自己的數值,例如一個地方的治安,可以換算成好幾根拉桿各動一點。
- **小區是整塊一起變的**,看它的中心在哪裡。所以改變可能超出圓圈外大約一公里,不到一公里的圓圈也可能什麼都沒變。中心在圓圈外的小區種類不變,只有隔壁變了的小區,廣場或草地可能伸進來。
- **只有 `city` 有小區。** 在 `town` 裡,拉桿只影響寫了 `zone` 或 `kind` 的城區。

## 城區

城區說明一塊地方是什麼,三種寫法選一種:`look` 只指定[房子的樣子](closer.md),`kind` 指定那裡的一切,`zone` 指定它是做什麼用的。

| `zone` | 裡面有哪幾類 |
|---|---|
| `homes` 住宅 | `fine`、`ordinary`、`old`、`poor` |
| `mixed` 住商 | `ordinary`、`old`、`shops`,住家之間夾著店 |
| `trade` 商業 | `shops`,偶爾有 `market` 和 `pleasure` |
| `industry` 工業 | `works`,偶爾有 `station` |
| `port` 港埠 | `harbour` |
| `campus` 文教 | `learning`、`temples` |
| `civic` 行政 | `government` |
| `green` 綠地 | `gardens` |
| `guard` 軍事 | `military` |
| `farms` 農業 | `farms` |

- **裡面是哪一類**看那裡的生活:住宅在富裕的地方是 `fine`,在窮的地方是 `poor`。`ruined` 不屬於任何一種 `zone`。
- **範圍多大**:寫了 `kind` 或 `zone` 的城區可以寫 `size`,是從中心往外多遠。超出的地方跟沒寫一樣。兩個範圍重疊時,一格屬於比較近的那一區。
- **沒寫 `size`** 的城區,離它最近的地方全都是它的,一直到城邊,落在有 `size` 的城區裡的除外。
- **不屬於任何一區**:每一區都寫了 `size` 時,城裡有些地方不在任何一區。`closerCells` 的 `quarters` 在那裡是 -1,`closerTown` 的 `insideByQuarter` 沒有那些格子。
- **周圍也受影響**:寫了 `kind` 或 `zone` 的城區,會讓周圍 2.4 公里內的生活變得跟它比較像。工坊旁邊的住家比別處髒,也比較窮。
- `isQuarterZone` 判斷一個字是不是 `QUARTER_ZONES` 裡的用途。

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

## 手繪

有些地方一定要是你要的樣子,例如一座神殿廣場,或整座首都,就一格一格自己畫。`painting` 蓋過那座城的其他一切:畫了的格子照你畫的,其他格子跟沒畫時一樣。每一種城鎮都可以有,單獨一座的城堡也可以。

<!-- examples/random.ts#painting -->
```ts
const painted = closerWorld({
  map: realm.map,
  cellSize: 5,
  towns: [{
    cell: harrowgate,
    across: 6,
    spots: [{ at: { x: 0, y: 0 } }],
    painting: {
      west: -4,
      north: -2,
      looks: { g: 'grass', f: 'forest', w: 'lake', r: 'road', t: { kind: 'structure', building: 'temple' } },
      rows: [
        '.rrrrrr.',
        'rfggggfr',
        'rgwwtggr',
        'rfggggfr',
        '.rrrrrr.',
      ],
      places: { spots: [[0, 0]] },   // the temple
    },
  }],
});
```

- **`rows`** 是一格一個字母,`looks` 寫每個字母是什麼地形,[自己做的地形](own-looks.md)也可以。點(`.`)表示那一格不動。
- **畫在哪裡**:`west` 和 `north` 是第一個字母的欄和列,從細圖的第 `Math.round(middle.x)` 欄、第 `2 * Math.round(middle.y / 2)` 列算起,`middle` 用 `closerWorld` 的 `towns` 給那座城鎮的。`north` 要是偶數,上下兩列錯開的方向才會跟你畫的一樣。
- **`places`** 寫城裡的東西在畫上的哪裡,寫成 `[欄, 列]`,從同一格算起:`quarters`、`grounds`、`buildings`、`spots`、`crossings` 各一個列表,順序跟城鎮的設定一樣。`closerTown` 給的就是這個位置,寫 null 的給 null。列表比設定短時,後面沒寫到的,還有整個列表都沒寫的,位置跟沒畫時一樣。
- **其他東西不會配合它**:街道、橋和建築不會讓開,也不會接上去,所以邊緣要自己接好。`closerCells` 的 `within` 和 `quarters` 跟沒畫時一樣,`closerTown` 看的也是沒畫時的土地:一樣東西的 `on`、`houses`、`water` 說的是那個位置原本是什麼、離原本的房子和水多遠;你畫的水和房子,`walk` 會當作不存在,直接走過去。`places` 把東西放到離城很遠的地方時,這三個值可能是 null。
- **兩張畫重疊時**,看到的是在 `towns` 裡排後面的那一張。
- **保存格子**:一塊的 job 只帶畫在那一塊上的部分,沒有畫到的塊,job 跟以前一樣。畫了地圖和城鎮都沒有的地形的塊,只要 `towns` 裡任何一座城(排在後面的也算)多了一種地形,或地圖的 `looks` 多了一種,就要重算。
- **底下的土地變了**:地圖、種子或城鎮的設定改了,畫還是原來的樣子,所以邊緣要再看一次。
