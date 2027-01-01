# Terrain, styles and settings

English | [繁體中文](../zh-TW/terrain.md) | [All guides](README.md)

## Kinds of terrain

<img src="../looks.png" width="876" alt="A sample of each of the 31 kinds of terrain, with its name.">

`road`, `track`, `river`, `wall` and `fence` run from cell to cell and join where they touch; a road goes over water just above it, and a track one cell wide goes over it on planks. A [`bridge`](#bridges) carries a road over water in one of three sizes, and at a [`ferry`](#ferries) a boat waits at the shore. A `gate` goes between two cells of a wall. A `town`, a `structure` and a `manor` (the house of a rich household) stand on the land around them; `land: 'own'` puts a manor in a garden of its own. A `city` fills all of its cells with houses and the lanes between them, and leaves room for what stands in it, for a road, a wall and a fence; a map of a village draws a `town` for it. [`villas`](#villas) are the homes of the rich, each with a garden around it. `garden`, `square`, `fence` and `graveyard` are for [maps of a village](#maps-of-a-village), as here; other maps draw `farmland`, `town`, `wall` and `ruins` for them. `plain`, or `null`, is a single colour, one of twelve by its place in `looks`.

<img src="../cities.png" width="948" alt="A walled city with its gate, a road and a large building, in each of the 14 styles, with their names.">

A `city`, a `wall` with its `gate`, a `road` and a `structure`, in every style. The houses of a city of your own go by its [`buildings`](own-looks.md#a-look-of-your-own).

### Villas

<img src="../villas.png" width="984" alt="Rows of large houses in gardens of their own on both sides of a road, in each of the 14 styles, with their names.">

`villas` is a quarter with few houses and much room: each home has a plot of its own within a wall, a hedge or a fence, with a yard before the house and one behind, and the plots lie in rows along lanes. What is in the yards goes by the style: a driveway and a pool today, kitchen beds and fruit trees among knights, courts with a garden in the middle in the east.

- A plot is as large as a cell and is drawn whole or not at all. Where there is no room for one, beside a road, a river or other land, the gardens go on with their trees.
- A piece of land too small for the rows has one plot all the same, unless that would lie in water or on a road.
- The houses of a `city` beside them step aside, and plots do so for a cell in `keepClear`.
- On a map of a village that is about one home to a cell.
- `density` is how many of the plots are built on, `size` how large they are, trees and all. `land: 'around'` puts them on the land around them, without a garden between them. `layout` makes no difference: they are always in rows.
- `randomMap`, `worldMap` and the maps of a model have none. [`closerWorld`](closer.md) takes those on the map for a part of a town, as large as one of so many cells, and has them in [cities that go by life](cities.md#homes) where people are rich and have room; [`fartherSource`](on-a-page.md#large-maps) counts them with the houses.

### Large buildings

A `structure` is the large building of its style. With `building` it is another one: `{ kind: 'structure', building: 'guild' }`. `isBuildingKind` says whether a word is one of `BUILDING_KINDS`. Each looks as it does in the style: a `station` is a posting house among knights and a railway station today.

<img src="../buildings.png" width="1164" alt="A sample of each of the 30 large buildings, with its name.">

Every other setting goes with it, `size` too: `large` is one and a half times as large as the picture was drawn. A building is up to a third wider and half as high again as its cell, so leave the cell behind it to something low.

### Bridges

<img src="../bridges.png" width="948" alt="A road over a river on a bridge: a small, a normal and a large one, large ones in six more styles, and a long one over a strait that turns twice.">

`bridge` goes in the cells of the water, from one shore to the other. Roads and tracks beside its ends run on over it.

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
| `small` | narrower than a road: planks on posts, on ropes or on a row of boats, as the style has it |
| `normal`, as without a `size` | as wide as a road, with rails: arches of stone, or a level deck on piers |
| `large` | about twice as wide, with a raised deck and with towers, gates or cables, and lamps that are lit at night but for `wasteland` |

- What goes on under it is not written anywhere: it is the water beside its cells, or the land where there is none. At the shore, the end of a bridge has what more of is beside it, water or land, and water where there is as much of both.
- It finds its way by itself: to a road; where there is none, or only one around a sharp bend, to the shore. It can turn, and it can end in the water.
- One of 13 cells or more is built as several stretches, each with towers or piers of its own. That takes no setting.
- The deck is higher than the land, by up to 15 pixels in the middle of a large one, where a cell is 24 wide. Draw what goes over it higher by as much as looks right.
- `randomMap`, `worldMap` and the maps of a model have a `road` over their rivers, not this, but for the places of a world that are a `bridge`. To have it there, change the look of these cells. [`closerWorld`](closer.md) has bridges where the roads of such a map go over its rivers. Of a map with a built-in `bridge`, over a river, the sea or a lake, it has the same one there. Where one kind of water is on a map in two looks, a bridge beside several waters can have another of them under it than in the picture.

### Ferries

<img src="../ferries.png" width="1116" alt="A road that comes to a river on both sides, with a jetty on each shore and a boat, in each of the 14 styles, with their names, and over a wide river and by the sea.">

`ferry` goes in a cell of the water beside the shore, where people cross without a bridge. It has a jetty at the shore and a boat in the style of the map, which lies beside it. In a river one cell wide a single cell has both shores; over wider water, put one on each side.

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

- Its water is not written anywhere: it is what more of is beside the cell, and a river goes on through it. On dry land it is a pond of its own.
- A jetty stands where a road or a track comes to the shore; without one, in the middle of the shore. A cell far from land has the boat alone.
- Two ferries beside each other are two, each with its own shore and its own boat.
- One in `keepClear` has no boat, so that a marker can stand there. From the farthest away of the views of a [large map](on-a-page.md#large-maps) no boat is drawn, as it would hide the river.
- `randomMap`, `worldMap` and the maps of a model have none. [`closerWorld`](closer.md) has one where a town has it among its `crossings`, and some in [cities that go by life](cities.md#ferries); of a built-in `ferry` on the map itself it has the water there alone, and [`fartherSource`](on-a-page.md#large-maps) has a ferry in each cell that one is in. One that is `size: 'small'` counts as a jetty in a harbour, and is left out there. [One of your own](own-looks.md#a-ferry-of-your-own) is land to both, as every recipe is.

## Styles

<img src="../styles.png" width="948" alt="The same coast in each of the 14 styles, with their names.">

`style` picks the style of the map: `hexScene({ …, style: 'gothic' })`.

## Maps of a village

With `scale: 'village'` a cell holds one house instead of a part of a town. Every style has houses, gardens, squares, fences, graveyards and trees of its own for this; what looks the same from nearer, such as water, stays as it is on any map.

<img src="../villages.png" width="948" alt="The middle of a village with houses, gardens, a square, a field and a fenced graveyard, in each of the 14 styles, with their names.">

<img src="../village.png" width="588" alt="A village by the sea: houses with gardens around a square with a keep, fields, tracks and a fenced graveyard.">

## Settings

A look can be a name, a name with settings, or a recipe of your own; `vineyard` is [the one of such a look](own-looks.md#a-look-of-your-own).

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

<img src="../settings.png" width="876" alt="Every value of every setting, each on a small map.">

| Setting | Values | What it changes |
|---|---|---|
| `density` | `sparse` `normal` `dense` | how many things stand there; in a city, how narrow the lanes are |
| `size` | `small` `normal` `large` | how large they are; of a bridge, which of [the three](#bridges) it is |
| `layout` | `scattered` `rows` `each` | whether they are strewn about, in rows, or one to a cell; in a city, whether lanes wind between the houses or streets run straight |
| `land` | `around` `own` | whether they stand on the land around them or on ground of their own |
| `tone` | `normal` `dark` `pale` `warm` `cold` | all of the colours |
| `edge` | `normal` `straight` | whether the border wanders or runs straight |
| `width` | `narrow` `normal` `wide` `highway` | how wide a road or a track is |
| `material` | `normal` `wood` `hedge` `iron` `wire` | what a wall is made of, or the gate in one: as the style builds it, a wooden fence, a hedge, iron railings or barbed wire. The land goes on under a fence, railings and wire. A wall and its gate are set each on its own, and walls of two materials do not join |
| `markings` | `none` `drawn` | whether the lines along a road show; if you leave it out they do where its edges are straight |
| `climb` | `natural` `level` | how a road, a track or a river runs between mountains: [along them](#roads-and-rivers-between-mountains), as it does if you leave it out, or flat as anywhere else |
| `spill` | `none` `slight` `wide` `far` | how far it spills over the land beside it: along a straight border it covers about a sixth, three tenths or two fifths of each cell there |
| `splash` | `none` `some` `much` | how much of what it spills breaks off, so that it covers less |
| `fringe` | `natural` `round` `angular` | whether the edge of what it spills is as it comes, or made of round pieces or of angular ones |
| `above` | `none` `clouds` `rain` `snow` `smoke` `birds` `lights` | what floats over it, drawn as the style has it |

A `highway` with straight edges has four lanes. Not every setting makes a difference to every look: a cobbled road has no lines to draw, for one; `usefulParams(recipeOf('town'))` lists those that do.

What a look spills lies over whatever land is there, also over a forest or a mountain, but never over water or a wall, and it leaves the middle of each cell alone, so that a village shut in by snow is still there. It drifts over the edges of a road, and the middle of the road stays clear. Of two looks that both spill the higher one lies over the other. Snow, beaches, deserts, barren land and swamps spill from the start, in every style; `spill: 'none'` gives them the plain border the others have. Water, roads, bridges, walls, gates, looks with straight edges and those that stand on the land around them do not spill.

What floats over a look goes a little past it, over whatever is beside it, and stays clear of the cells in `keepClear`. A few looks have something from the start, such as the mountains of xianxia with their clouds; `above: 'none'` takes it away.

Looks whose ground is the same are one piece of land where they touch, without a border between them: a sparse forest goes on into a dense one, and mountains of two looks rise as one range. Two cities are one only where their houses are the same too.

### Roads and rivers between mountains

Between mountains a road and a track run halfway up, cut into the rock, and a river runs down between the slopes. Peaks in front hide a little of them here and there. You write them as anywhere else: a cell of `road` among cells of `mountain` is a mountain road.

- A cell is drawn so where two or more of the cells beside it are mountains, and these are more than half of the land there; roads, and rivers that are not `level`, do not count. One cell of the same road or river between two such ones is drawn so too, with fewer mountains beside it. A cell stays flat where no road and no river beside it is drawn so, for a river no other river. So do a road where it goes through a wall or over a lake, a river wider than a cell, and a river beside a [`bridge`](#bridges).
- Hills change nothing, however large, nor does a `mountain` that is rocks without a peak, as that of `western` is, and that of `medieval` on a map of a village.
- With fewer than 12 pixels a cell all of them are flat.
- `climb: 'level'` keeps one flat: the road goes straight over the mountains, and the river is drawn as a lake is, and counts as land beside a road as one does. A map can have both; where one of them crosses the other, the bridge and the river on both sides of it are flat.
- Seas, lakes and liquids of your own lie flat, also the `river` of a style of your own; `climb: 'natural'` in the look or the recipe has them run as a river does.
- Where fog lifts and only more mountains come into sight, a road or a river that goes along them goes on to, and a flat one can begin to. Other land beside it can make it flat again.
