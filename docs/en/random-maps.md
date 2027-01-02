# Random maps

English | [繁體中文](../zh-TW/random-maps.md) | [All guides](README.md)

`randomMap` makes a map from a seed, for a game that needs a new world each time: land and sea, mountains, climates, rivers, towns and the roads between them. The same settings give the same map every time, in every browser, as long as the version of the package is the same. A saved game that is to outlive an update keeps the map and its places, not only the settings.

<!-- examples/random.ts#map -->
```ts
import { hexScene } from 'pixel-hexmap/draw';
import { CLIMATES, randomMap } from 'pixel-hexmap/random';

const { map, towns, rivers, roads } = randomMap({ ...CLIMATES.tropical, land: 'archipelago', seed: 'treasure' });
const scene = hexScene({ ...map, style: 'medieval' });
```

<img src="../climates.png" width="864" alt="The same island in each of the six climates, with their names.">

Every setting can be left out.

| Setting | Values | |
|---|---|---|
| `cols`, `rows` | from 1 | 40 × 25 without them |
| `seed` | text or a number | each has a map of its own |
| `land` | `island` `archipelago` `continent` `inland` | half of the map is land, about a third, most, or all; these names are in `LANDS`. An archipelago has two islands or more from about 40 cells on |
| `temperature`, `moisture`, `mountains` | 0–1 | how warm, wet and high the land is: half of it lies below the number. `CLIMATES` has sets of the three by name: `temperate` `arctic` `desert` `tropical` `swampy` `alpine` |
| `towns`, `rivers` | from 0 | how many there are at most; without them it goes by the size of the map |
| `biomes` | a table | what the land is made of, see below |

`towns` are the numbers of cells, the best place first, a good one to start from. Each of the `rivers` is a list of cells from the spring to the mouth, each of the `roads` one from town to town. Where a road crosses a river it goes over it, and the cell is in both. Towns with the sea between them have no road.

A biome is a look and where it lies: from which `temperature`, `moisture` and `height` to which, all from 0 to 1, and with `coast: true` only by the sea. Each cell of land is the first in the table that suits it (in the `desert`, `tropical` and `swampy` climates all land has the temperature 1); the last one takes what is left and has only a look. The looks are any that a map can have, a recipe of your own included: `vineyard` is [the one of such a look](own-looks.md#a-look-of-your-own). `DEFAULT_BIOMES` is the usual table, to start one of your own from.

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

In the `looks` of the map the biomes come first, in their order: a cell with a number below `biomes.length` is that biome, which finds it in the tables of your game as well. After them come `sea`, `lake`, `river`, `road`, `town`, `structure` and `farmland`, in this order. The cell that `towns` names is the `structure`; the houses and fields of the town lie around it.

## A world that is known already

Where a story says which towns there are and what lies between them, `worldMap` puts those where they belong and makes up the rest: the line of the coast, hills and woods, small rivers, villages and the course of the roads.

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

<img src="../world.png" width="798" alt="The map of this world: Harrowgate behind its walls on a river, Saltmouth by the sea in the west, High Pass in the mountains in the east, fields in the south.">

Points and lengths are in any one unit, kilometres here, with `x` eastward and `y` southward from wherever suits. `cellSize` is how far it is across a cell, and the map is as large as the world needs: with half of that it has four times the cells, and all that is named stays where it is.

| In a world | |
|---|---|
| `places` | Each with a `name`, where it is and its `kind`: `city`, `town`, `village`, `castle`, `manor` for one large house to live in, `pass` for a way through mountains, `bridge` for one over a river, whose `size` can be told, or `spot`, where nothing is built. `walled` puts a wall around a city, with a gate wherever a road goes through it, `bySea` brings the sea up to it, `byLake` a lake, and one that is `afloat`, as a ship is, is on the water. |
| `grounds` | Parts of the land with a nature of their own, each as far as its `radius` goes: `height`, `moisture`, `temperature` and how much of it is `fields`, all from 0 to 1. They fade into what is around them. With `cover`, `{ radius, past }`, one is what it is as far as that `radius` instead, but for a patch around each point of `past` that is not right at its middle, and two that meet divide what is between them; its own `radius` then says how far it is land whatever the sea does. One that is an `island` has the sea around it, on whatever side that is. |
| `rivers`, `lakes` | A river rises near the first of its points, on the side away from where it goes on to, and goes by the others, `into` the `sea`, over the `edge` of the map, or without it into what is nearest. |
| `sea` | The sides the sea is on. Land goes out to each place, ground and lake that the sea would cut off, but for what is on an `island` or right beside one. |
| `ways` | What joins the places, but not across the sea or a lake: `tracks`, `paved_near_cities`, `paved` or `none`. |
| `between` | What lies between the places: `farmland`, also without it, with villages that the world does not name, or `wilderness`, where nobody lives. For a map of a town or of less there are `streets` of houses, `yards` with gardens, and `halls` with corridors and a void around them: there no wood, hill or water is made up. |
| `climate` | What the land is like where no ground says so, one of `CLIMATES` for example. |
| `width`, `height` | How far the map goes at least; as far as what is in the world without them. |

What comes back is a map and where things are on it: `places` has the cell of each place and `grounds` the dry cell nearest to the middle of each ground, in their order, `rivers` those of the world first. `problems` has what is not as the world has it, such as a town that had to move out of a lake: `code` says what, `of` and `name` which thing of the world. They are data for your game, which `sentenceOf` puts into English, while a problem of `readTileRecipe` is a `path` into the recipe and a finished `message`. `seed`, `biomes` and the order of the `looks` are as for a random map, with `track`, `city`, `wall` and `gate` among the looks besides, and with `streets`, `yards` or `halls` also `grass`, `void`, `square` and `garden`; a `manor` where the world has one and then a `bridge` of each size that there is come last.

- Land goes out to a place in the sea; one in a lake or a river goes to the nearest dry cell, and `moved` tells of more than three cells.
- `bySea` brings the sea up to a place, into the cell right beside it, and `not-by-sea` tells where it could not. `byLake` does the same with the nearest of `lakes`, and makes a small one where none is near.
- A place that is `afloat` is on the sea with `bySea`. Where no side of the map has one, it comes in to it over the nearest edge, and goes on to the places that are `bySea`. With `byLake` it is on a lake, and with neither on a river or a lake that is within ten cells. Where there is no water it stays on land.
- With `streets`, `yards` or `halls` a ground with nothing but a `height` is built over like all around it, up to about 0.7, where hills begin. Give `worldMap` the `scale` that you draw the map in, `worldMap({ world, cellSize: 10, scale: 'village' })`: there `streets` are blocks of single houses, and yards and halls have a floor of `square`; without it `streets` are parts of a city, and the floor is `road`. No wall goes around a `walled` place in them.
- A `bridge` stands in the nearest river where that has dry land on both sides, with a road from bank to bank that goes on to the other roads on each side, unless `ways` is `none` or there is no road near. Its cell in `places` is one of the river. It can be up to an eighth of the shorter side of the map from its point, and at least three cells; without such a river it is a `spot`, and `no-river` tells of it. A road that crosses a river elsewhere is a `road` or a `track` there.
- A `pass` stays where it is said to be and gets mountains around it, but not with those three. Nothing tells whether a road goes over it, or whether there are other mountains there.

When something in the world changes, a town that the player moves for example, give the `frame` of the first map again, `worldMap({ world, cellSize, frame: realm.frame })`: the land, the woods and the hills away from the change stay as they were for the most part. The first sea or island of a world changes more, about a fifth of what is far from it. Without it a town at the edge that moves makes another map of all. It takes the same `cellSize` and `seed` too. What lies outside of a given frame is told as `off-map`, but for `grounds`, which have no names; [a map can grow](#a-map-that-grows) to have it too. `frame` also has where a cell is in the world: `x` is `frame.left + centerOf(map, cell).x * cellSize`, and `y` is `frame.top + centerOf(map, cell).y * cellSize`.

## A map that grows

To add something past the edge, a town in the north for example, let `frameFor` tell the frame that has it too, and give `worldMap` all the frames that the map had, the first one first. The coasts, woods, rivers and roads that were there stay in their cells.

<!-- examples/random.ts#grow -->
```ts
import { frameFor } from 'pixel-hexmap/random';

const wider: World = { ...world, places: [...world.places, { name: 'Northgate', at: { x: 20, y: -160 }, kind: 'town' }] };
const frames = [realm.frame, frameFor(wider, 5, realm.frame)];
const grown = worldMap({ world: wider, cellSize: 5, frame: frames });
frames[1] = grown.frame;   // the list to keep with the map
```

The next time `frameFor(next, 5, grown.frame)` goes at the end of that list. `frameFor` gives back the same frame where nothing is missing, and it need not be added again. Give the list to [`closerWorld`](closer.md) too, as its `frame`: nothing tells when it is forgotten, and once the map has grown to the west or the north about a quarter of the land from close up is another.

- On maps like the one above 1 or 2 in 100 of the old cells change on average, most of them for a road to a new place, or a river that goes another way to a new point. A new island or strait changes more, about 8 in 100.
- It takes the same `cellSize` and `seed`. With another `cellSize` the map is another, and the list begins anew with its `frame`.
- `villages` and `streams` are still the most on all of the map. Without them there are more as it grows.
- The side that the sea is on goes by the first frame: land goes out to a town added in the sea there, and one added past the edge of the old map there can have only a little land around it. One `bySea` on a side without a sea makes more than half of the map another.
- To the west or the north a single tree, a house or the edge of a coast can be drawn another way, though each cell has what it had. To the east and the south the picture stays.
- From close up a river that goes on past the old edge can be wider or narrower on some stretches, as it goes by the length of all of it.
- Each frame in the list takes about as long as a map of its size, so leave out one that added nothing.
