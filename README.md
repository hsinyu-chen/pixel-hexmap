# pixel-hexmap

English | [繁體中文](README.zh-TW.md)

<img src="docs/hero.gif" width="876" alt="An island with mountains, a river, four cities, one of them walled, and a town by the sea, cut into four slices: oasis, xianxia, medieval and cyberpunk. It goes from dawn through day and dusk to night, when the windows light up, and its water moves.">

**An LLM-first pixel art hex map generator for games, tabletop RPGs and worldbuilding.** Maps, tiles and whole styles are plain data with settings in words, so a language model can write them, a local one too, and so can you.

Give it a hexagon map, one kind of terrain for each cell, and it draws the map as pixel art: borders that blend, mountains that grow into ranges, roads, rivers and walls that run on from cell to cell, houses, moving water, day and night, fog. There are no image files and no dependencies, and it works in the browser and in Node.

**[Try it in the browser](https://hsinyu-chen.github.io/pixel-hexmap/)**: paint a map, change its style, make tiles of your own.

- 30 kinds of terrain in 14 styles, each with up to ten settings, for maps of a region and maps of a village.
- Small pictures for 42 kinds of place, from a lighthouse to a spaceport; a town, an inn or ruins look like the buildings of the map's style.
- Looks and whole styles of your own are plain data, with 47 ready-made small pictures to build them from.
- Random maps from a seed, with climates and biomes of your own.
- A language model, a local one too, can write a look or lay out a whole map from a sentence.
- Large maps that scroll and zoom without a gap: 300 × 300 cells and more, drawn another way from far away.
- The same map gives the same picture, every time.

## Install

```sh
npm install pixel-hexmap
```

What is on GitHub and not released yet installs with `npm install github:hsinyu-chen/pixel-hexmap`, which builds it on the way. npm 12 installs from git only when told to: add `--allow-git=root`. pnpm asks you to allow the build, and says how.

The package is ESM with types, for any current browser and Node 22 or later.

| Import | What is in it |
|---|---|
| `pixel-hexmap` | The names of everything, the reading and checking of looks, where the hexagons are. Small: use it where maps are only read or written. |
| `pixel-hexmap/draw` | What draws, with the built-in looks and the pictures of places. |
| `pixel-hexmap/prompt` | What to ask a language model for a look or a whole map with, and the reading of its answer; what each kind of place is, in a few words. |
| `pixel-hexmap/gestures` | Tells of [dragging and zooming](#dragging-and-zooming) with the wheel, a mouse, a pen and fingers. Tiny, and draws nothing. |
| `pixel-hexmap/worker` | What a worker of [`HexView`](#large-maps) runs. Most bundlers find it by themselves. |
| `pixel-hexmap/random` | Makes [random maps](#random-maps) from a seed, and the map of [a world that is known already](#a-world-that-is-known-already). Small as well. |
| `pixel-hexmap/testing` | Helps to test a page that draws maps. Needs `vitest`. |

## A map in the browser

`cells` has a number for each cell, row by row from the top left: which of the `looks` it has. In rows 1, 3, 5 and so on, counted from 0, the hexagons stand half a cell further right. `gridLines: true` shows the outlines of the cells.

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

## A map in Node

`paintMap` gives the pixels as RGBA, for any library that writes images; here [pngjs](https://www.npmjs.com/package/pngjs). For a small picture of one place, `paintMap(scene, [], { left, top, right, bottom })` paints that part alone, in less time: a box of whole pixels inside the picture, or it throws. The second argument is for [filters](#day-night-and-fog).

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

## Kinds of terrain

<img src="docs/looks.png" width="876" alt="A sample of each of the 30 kinds of terrain, with its name.">

`road`, `track`, `river`, `wall` and `fence` run from cell to cell and join where they touch; a road goes over water just above it, and a track one cell wide goes over it on planks. A [`bridge`](#bridges) carries a road over water in one of three sizes, and at a [`ferry`](#ferries) a boat waits at the shore. A `gate` goes between two cells of a wall. A `town`, a `structure` and a `manor` (the house of a rich household) stand on the land around them; `land: 'own'` puts a manor in a garden of its own. A `city` fills all of its cells with houses and the lanes between them, and leaves room for what stands in it, for a road, a wall and a fence; a map of a village draws a `town` for it. `garden`, `square`, `fence` and `graveyard` are for [maps of a village](#maps-of-a-village), as here; other maps draw `farmland`, `town`, `wall` and `ruins` for them. `plain`, or `null`, is a single colour, one of twelve by its place in `looks`.

<img src="docs/cities.png" width="948" alt="A walled city with its gate, a road and a large building, in each of the 14 styles, with their names.">

A `city`, a `wall` with its `gate`, a `road` and a `structure`, in every style. The houses of a city of your own go by its [`buildings`](#a-look-of-your-own).

### Bridges

<img src="docs/bridges.png" width="948" alt="A road over a river on a bridge: a small, a normal and a large one, large ones in six more styles, and a long one over a strait that turns twice.">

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
- `randomMap`, `worldMap` and the maps of a model have a `road` over their rivers, not this. To have it there, change the look of these cells. [`closerWorld`](#the-land-from-close-up) has bridges where the roads of such a map go over its rivers. Of a map with a built-in `bridge`, over a river, the sea or a lake, it has the same one there. Where one kind of water is on a map in two looks, a bridge beside several waters can have another of them under it than in the picture.

### Ferries

<img src="docs/ferries.png" width="1116" alt="A road that comes to a river on both sides, with a jetty on each shore and a boat, in each of the 14 styles, with their names, and over a wide river and by the sea.">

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
- One in `keepClear` has no boat, so that a marker can stand there. From the farthest away of the views of a [large map](#large-maps) no boat is drawn, as it would hide the river.
- `randomMap`, `worldMap` and the maps of a model have none. Of a map with a built-in `ferry`, [`closerWorld`](#the-land-from-close-up) has the water there alone, and [`fartherSource`](#large-maps) has a ferry in each cell that one is in. [One of your own](#a-ferry-of-your-own) is land to both, as every recipe is.

## Styles

<img src="docs/styles.png" width="948" alt="The same coast in each of the 14 styles, with their names.">

`style` picks the style of the map: `hexScene({ …, style: 'gothic' })`.

## Maps of a village

With `scale: 'village'` a cell holds one house instead of a part of a town. Every style has houses, gardens, squares, fences, graveyards and trees of its own for this; what looks the same from nearer, such as water, stays as it is on any map.

<img src="docs/villages.png" width="948" alt="The middle of a village with houses, gardens, a square, a field and a fenced graveyard, in each of the 14 styles, with their names.">

<img src="docs/village.png" width="588" alt="A village by the sea: houses with gardens around a square with a keep, fields, tracks and a fenced graveyard.">

## Settings

A look can be a name, a name with settings, or a recipe of your own.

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

<img src="docs/settings.png" width="876" alt="Every value of every setting, each on a small map.">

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

## A look of your own

A look is a recipe: a ground with patterns, and up to three things that stand on it. A thing is one of the ready-made pictures, in any colour, or drawn from shapes or pixels.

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

<img src="docs/own-look.png" width="696" alt="Rows of purple bushes with three windmills between them, beside a forest and a town.">

`readTileRecipe` takes anything, a file that somebody else wrote included. It leaves out what it cannot read and moves numbers into their range, and says so in `problems`; what is missing takes its usual value. The recipe is `null` only when there is no ground to draw.

| Field | |
|---|---|
| `ground.base` | the colour of the ground, `#rrggbb` |
| `ground.layers` | up to 6 patterns over it: `pattern` (`grains` `blotches` `waves` `cracks` `bricks` `plates` `stripes` `dots`), `color`, `lit`, [its colour at night](#what-shines-at-night), `size` 1–16, `amount` 1–9 |
| `shines` | in `ground`, in a shape and in `buildings`: [what is lit at night](#what-shines-at-night) |
| `height` | 0–9; where two terrains meet, the higher one lies over the lower one, but one that spills lies over all that do not |
| `liquid` | a bank and foam where land meets it; its `waves` move |
| `props` | up to 3 things: `part` with a `color`, or `width`, `height` and `shapes`; `amount` 1–9; with `grows` those with `shapes` stand taller further inside, as mountains do, but not with `pixels`; of the shapes a `peak` rises into mountains, with a `top` of another colour if you like, and a `mound` into round, low hills that stay on their own land |
| `strip` | it runs through its cells as a road does: `width` in tenths of a cell, from 2 to 9, or from 1 for a wall, `line`, the colour of its `markings` or of the line along the front of a wall, `planks`, the colour of those it goes over water on, and `wall` to stand up as one: how high it `rises`, 3–12, the colours of its `face` and its `edge`, `teeth` along the top, a `tower`, or a `fence` of `posts` every 2–9 pixels with 0–4 `rails`, which is one line on the ground |
| `gate` | what stands in the middle of a gate: a picture `across`, and for other directions `down` and `slanted`; the way through shows under one narrower than 24 pixels |
| `bridge` | it is a bridge, with the `ground` as its deck: [how it is built](#a-bridge-of-your-own) as `small`, `normal` and `large` |
| `ferry` | it is a ferry, in the water beside it: [its boat and its jetties](#a-ferry-of-your-own) |
| `buildings` | they cover all of it but the lanes, as in a city: `form` (`gabled` `curved` `flat` `tower` `spire`), up to 12 colours each for the `walls`, the `roofs`, lit `windows`, `signs` and the lit signs of `shops`, which some buildings with flat roofs have on the ground floor, one for the `beams` and one for the solar `panels` on flat roofs, `storeys` 1–12, and `width` in pixels, 4–16; a prop takes the place of a house now and then |
| `above` | what floats over it: one of the words above, or `kind` (`ribbons` `puffs` `streaks` `rain` `snow` `smoke` `birds` `drones` `lights`), `amount` 1–9 and 1 to 4 `colors` |

The settings above go into a recipe as well. [`recipe.schema.json`](recipe.schema.json) has every field and its range as a JSON Schema, for an editor. A language model gets [a simpler one](#let-a-model-write-one).

<img src="docs/pieces.png" width="940" alt="The 47 ready-made pictures, with their names.">

### A bridge of your own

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

`bridge` says how each `size` is built. One of them is enough: a size that is left out is built as the nearest one there is. `bridge: { form, color }` without a size is a normal one.

| Field | |
|---|---|
| `form` | `planks` on posts, planks on `rope` or on `boats`, `arches` of stone, `beams` on piers, a `truss`, or a deck that hangs on curved `cables` or on straight `stays` |
| `color` | what it is built of |
| `trim` | its rails, ropes, trusses or cables, or its boats |
| `planks` | planks to go over on, in place of the `ground`; those of `planks`, `rope` and `boats` have the `color` |

Only `large` has these too:

| Field | |
|---|---|
| `roof` | the colour of its roofs and banners |
| `lamp` | the colour of its lamps, which are lit at night; none without it. With `arches`, a `truss`, `cables` or `stays` they stand along the way |
| `inlay` | with `arches`, a `truss`, `cables` or `stays`: the colour of a strip along the middle of the way. The boards of `clocks` at its ends have it too, whatever the `form` |
| `shines` | with `cables` or `stays`: the colour that its edges and cables have, and are lit in at night |
| `ends` | what stands at its ends, but not with `cables` or `stays`: `turrets` `spires` `domes` `horns` `gates` `clocks` `posts` `beacons` `scrap` |
| `middle` | what stands in its middle: a `pavilion` or a `kiosk` with `arches`, `signs` with `cables` or `stays` |
| `piers` | what stands on its piers, with `arches` or a `truss`: `turrets` `statues` `flags` |

A liquid, a strip, a gate and a city cannot be a bridge, and no `props` stand on one. Where the `form` has no place for `inlay`, `shines`, `ends`, `middle` or `piers`, `problems` says so.

### A ferry of your own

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

`ferry` is for a `liquid`, whose `ground` shows only where no water is beside it; nothing of `props` stands in it.

| Field | |
|---|---|
| `form` | its boat: with a square `sail` or a slanted one, `lateen`, under a round `canopy` or the roof of a `pavilion`, a `steam` boat with paddle wheels, a `raft` with a hut, a `motor` boat, a `gondola` with a high bow, or a round `pod` under a dome |
| `color` | its hull |
| `trim` | the band along the hull |
| `roof` | its roof, canopy or dome, and the stripes on a square sail; as `trim` without it |
| `sail` | its sail |
| `lamp` | its lamps, which are lit at night, and its windows with them; none are without it |
| `glass` | its windows by day; as `lamp` without it |
| `jetty` | the planks of its jetties; as `color` without it |

## Let a model write one

`pixel-hexmap/prompt` has what it takes to have a language model write a look, or lay out a whole map: the system message and the JSON Schema of the answer, and the reading of what comes back. It sends nothing itself. Here the model runs on your own machine behind an OpenAI-compatible server, llama.cpp for one; other services want a key as well. Keep a key of yours out of a page that others open: anybody who does can read it, so let a server of yours send the request.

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

### A look

The user message is made from a name and a description.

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

There are two ways. With `parts` the model picks from the ready-made pictures and colours them, which small models can do too. With `shapes` it draws the things itself, which takes a larger one; the list of its shapes has no limit in the schema, so give the request a `max_tokens`. To have a look of parts done anew, give `lookQuestion` the parts it has as `partsNow`, and the model is told to take others.

`lookFromAnswer` takes the parsed answer, whatever is in it; text that is no JSON is for you to catch. `recipe` is the look, and `description` says in the words of the model what one sees there. It leaves out what it cannot read, and of what the model drew itself what could not be made out on its ground, so the `props` of the recipe may come back empty. It is `null` only without a colour for the ground that can be read.

### A map

The user message is what the map is to show, in anybody's words and in any language the model knows.

<!-- examples/model.ts#map -->
```ts
import { mapFromAnswer, mapPrompt } from 'pixel-hexmap/prompt';

const size = { cols: 32, rows: 20 };
const words = 'A snowy plain with a lone castle in the north-east corner. A road runs from the castle to a small town in the south-west.';
const planned = mapFromAnswer(await answerOf(mapPrompt(size), words), size);

if (planned) console.log(planned.plan);
const winter = planned && hexScene(planned.map);
```

The model writes what lies where, and `mapFromAnswer` draws it: land with uneven borders, roads and rivers that go on to what they lead to, a gap in the wall where the river goes through it. `map` has a `style` of the model's choice, `plan` says in its words what lies where, and `things` has each thing it put there with its name and the cells it shows on, the one in its middle first: to put a label on it, or a place of your game. The same answer gives the same map every time, in every browser. Give both functions the same size, and the request a `max_tokens`: the points of a thing have no limit in the schema. An answer that is cut off there is not JSON, and `JSON.parse` throws: catch it and ask again, or allow more.

What cannot be read is left out here too, and it is `null` only when nothing is left to put on the map, or without a terrain to put it on.

This was measured on maps of 32 × 20 and 36 × 22 cells, with models from 26B up; smaller ones leave out some of what was asked for. The names of the kinds and the styles in the prompt are those of the package, but for `snow`, which is `tundra` there: a map has no looks of its own.

### A world

A setting that is written down already, on one page or on many, can become a map of the towns, lands, rivers and lakes that it tells of. It takes two questions. The first is what the map is of, and what it shows then; the second, where each of these things is. The user message is the setting both times, as it is. With a long setting, put it first and the `system` text after it in the same message: some models think before they answer only then. The map comes out better from the parts that tell where places are and how far apart than from the whole of a long setting, so give only these, word for word, where you can pick them out.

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

No cell is written by the model: it says how far and which way one thing is from another, as the setting does, and [`worldMap`](#a-world-that-is-known-already) makes the land of that. So the map can have any size, and the answer does not get longer with it. What the map is of the model picks from the two `SCALES`: the `world` that the story goes through, or the one `town` that it stays in. `scope.across` is how far across such a map goes at first, 800 km or 5000 metres, and `scope.unit` is `km` or `m`. A world with things farther off gets a larger map, so give `worldMap` the same `cellSize` for any world: with 5 km a village has a cell of its own beside the town, however large the world is. A map has at most a million cells: `frameFor(world, cellSize)` tells its `frame` before it is made. Give `scopePrompt` the name of a place, `scopePrompt('the old school')`, for a map of that alone, or the scale, `scopePrompt(undefined, 'world')`, to leave it no choice. A town, a school or a space station has [no wilderness between its places](#a-world-that-is-known-already).

A model does not always pick the right scale, so there are two checks, which take no model:

- `isTownOfMore(scope)` is true where the first answer is of one town though the setting names something outside of it. Ask once more then, with `scopePrompt(undefined, 'world')`, unless you had asked for that town. Take the second answer where it has another place than the town and what is in it, or two or more lands that are not all in the town, and the first one otherwise.
- `fittedScope(answer, scope)` takes the answer to the second question and gives the `scope` to read it with. For a town whose places are as near to each other as rooms, as in a school or a station, `across` is 1000 metres. Give what it returns to `worldFromAnswer` or `toldFromAnswer` in place of `scope`.

`scopeFromAnswer` gives null only for an answer without a place on the map, and a map that the model gave no name has that of its first place. What `scope` has can be changed before the second question, by your game or by the player: other names, a wider map with more `across`, no sea with `sea: []`. `scope.places` has with each place the names of what is `inside` it, which is what a map of that place would show, and `scope.outside` has what is not on this map. Where the setting does not say which side the sea is on, `sea` is `null`, and it goes where the places by the sea are. `scope.style` is the style that the buildings of that world look most like, for the `style` of the map, or `null` where the setting does not tell; `STYLE_SUBJECTS` says in a few words what each style is. `scope.contradictions` has what the setting says in two ways, and `told.problems` has what cannot be placed as it was written: `sentenceOf` makes of each a sentence that can go to the player or back to the model. The names in `told.problems`, which are its `name`, `from`, `other` and `stop`, are always names of `scope`, and all else in it is numbers and fixed words; those in `duchy.problems` are names of `told.world`, where a model can have added a place, a lake or a river of its own. What concerns a thing that `scope` does not have is not in `told.problems`. `scope.contradictions` has whole sentences with words of the setting in them, so keep those out of a log where the setting is private. `told.places` has a line about each place, in the order of `duchy.places`, and `told.lands` and `told.lakes` have the names of the lands and the lakes, the lands in the order of `duchy.grounds`: the cells to put labels on. Each of all three has a `guess`, true where the setting does not say which way the thing is from what it is placed by, so that it could as well be on another side of that, also where the model wrote a direction, and in `guesses` whether the `direction` or the `distance` is made up. `words` has what the setting says of the two, copied by the model: it is as private as the setting. `told.outside` has in which direction one leaves the map for what is not on it. That is also so for a place, a land or a lake that would be more than one and a half times as far from the first place as the map goes across, which has there also the point `at` that it would have, and which `told.problems` have as `too-far` with its `distance` and `direction`; a river goes over the edge towards it. Where such a place has a point in the third argument of `worldFromTold`, which is told of below, it is on the map all the same.

To let the player correct what the model read, take `worldFromAnswer` in its two steps. `const table = toldFromAnswer(answer, scope)` is a table without any points: what the setting says of each thing, from which other it is, which way and how far. A `distance` from a lake, or of a lake from something else, is to its shore, and one from any other land to the middle of that. Where a lake and a town are both placed by the same mountains, and nothing says how they lie to each other, the point of the town can be in the lake: `worldMap` has it on the nearest dry cell. `worldFromTold(table, scope)` places what is in it, as often as you like and without a model. `HEIGHTS` and `COVERS` have what there is to choose from for the `height` and the `cover` of a land, `SIZES` for its `radius`, `SITES` and `WATERS` for the `kind` of a place and what it is `by`, and `BETWEEN` for what `scope` has `between` the places. `coversOf(scope.between)` leaves out the `cover` that is not for such a map: a land can be `built` over only where people made all of the land, and is `grass` elsewhere, which is told in the `problems` of `worldFromTold`. The `radius` of a land is a number or one of these sizes, which goes along where the player changes `scope.across`: `landRadius(land.radius, scope.across)` is the number for it. Any other word is taken for `medium`, and told in the `problems` of `worldFromTold`. Leave out the `words` of what the player changed or added, as they are those of the setting. An empty one, `words.direction` or `words.distance`, tells that the value beside it is made up, by the model or here: leave that in where the player changed only the other. Add the name of something new to `scope` as well, and take out that of what is gone: the problems are told of the names there. `table.problems` has only what was misread in the answer; what cannot be placed is in the `problems` of `worldFromTold`.

After a change, only what belongs to it is to move. The third argument has the points that are settled, by name and as in `world`: `worldFromTold(table, scope, new Map([['Saltmouth', { x: -90, y: 40 }]]))`. All else is placed by what is said of it from there, so a village "10 km north of it" goes along.

- Give the old points of all that is to stay too, as they are and not rounded, or it may come to lie elsewhere.
- All is counted from the first place, or from what that is placed by in the end, such as a land in the middle. To move it alone, give the points of all the others.
- Where `scope.sea` is `null` and the `sea` of the first world has sides, set it to these, or the sea may change sides. Leave it `null` where that is empty: `[]` is for no sea at all, and no islands.
- Give `worldMap` the [`frame`](#a-world-that-is-known-already) of the first map, or all that it had once it grew.
- Where a place, a land and a lake have the same name, the point is that of the first of these. Give things names of their own to hold each.

`guess` still tells of the setting alone, and a point that does not fit what that says is told as `not-as-said`. After a change that can be an island or a harbour on it too, as they were brought together when they were placed.

The more places there are, the longer the second answer: give the request a `max_tokens` with room for it.

What is inside of a town is a question of its own, one for each. `townPrompt('Harrowgate')` asks for its quarters, its buildings and spots, the land right around it and its bridges, with the same setting as the user message, and `townFromAnswer(answer, 'Harrowgate')` reads the answer. `townPrompt` takes the names in the `inside` of the place as a second argument. Everything has the `side` of the town that it is on and how far `out`, null where the setting does not say, the water it is `by`, or `none`, and `near`: the ways to it from other things, each with its `direction` and its `metres`, and `minutes` where the setting has it so. A building or a spot has the quarter it is `in` too. `words` has the words of the setting that the model copied for it, none where it made the value up, and is as private as the setting. `townFromAnswer` gives null where the answer cannot be read, and what the model can choose from is in `QUARTER_LOOKS`, `OUTS`, `TOWN_COVERS` and `GROUND_SIZES`. No point is in it: work out the `at` of each for the `towns` of [`closerWorld`](#the-land-from-close-up).

## A style of your own

A style is a recipe for each kind of terrain. A kind you leave out is drawn as in `medieval`.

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

<img src="docs/own-style.png" width="792" alt="An island drawn as an old map on parchment, in browns with red roofs.">

## Random maps

`randomMap` makes a map from a seed, for a game that needs a new world each time: land and sea, mountains, climates, rivers, towns and the roads between them. The same settings give the same map every time, in every browser, as long as the version of the package is the same. A saved game that is to outlive an update keeps the map and its places, not only the settings.

<!-- examples/random.ts#map -->
```ts
import { hexScene } from 'pixel-hexmap/draw';
import { CLIMATES, randomMap } from 'pixel-hexmap/random';

const { map, towns, rivers, roads } = randomMap({ ...CLIMATES.tropical, land: 'archipelago', seed: 'treasure' });
const scene = hexScene({ ...map, style: 'medieval' });
```

<img src="docs/climates.png" width="864" alt="The same island in each of the six climates, with their names.">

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

A biome is a look and where it lies: from which `temperature`, `moisture` and `height` to which, all from 0 to 1, and with `coast: true` only by the sea. Each cell of land is the first in the table that suits it (in the `desert`, `tropical` and `swampy` climates all land has the temperature 1); the last one takes what is left and has only a look. The looks are any that a map can have, a recipe of your own included. `DEFAULT_BIOMES` is the usual table, to start one of your own from.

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

### A world that is known already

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

<img src="docs/world.png" width="798" alt="The map of this world: Harrowgate behind its walls on a river, Saltmouth by the sea in the west, High Pass in the mountains in the east, fields in the south.">

Points and lengths are in any one unit, kilometres here, with `x` eastward and `y` southward from wherever suits. `cellSize` is how far it is across a cell, and the map is as large as the world needs: with half of that it has four times the cells, and all that is named stays where it is.

| In a world | |
|---|---|
| `places` | Each with a `name`, where it is and its `kind`: `city`, `town`, `village`, `castle`, `pass` for a way through mountains, or `spot`, where nothing is built. `walled` puts a wall around a city, with a gate wherever a road goes through it, `bySea` brings the sea up to it. |
| `grounds` | Parts of the land with a nature of their own, each as far as its `radius` goes: `height`, `moisture`, `temperature` and how much of it is `fields`, all from 0 to 1. They fade into what is around them. One that is an `island` has the sea around it, on whatever side that is. |
| `rivers`, `lakes` | A river rises near the first of its points, on the side away from where it goes on to, and goes by the others, `into` the `sea`, over the `edge` of the map, or without it into what is nearest. |
| `sea` | The sides the sea is on. Land goes out to each place, ground and lake that the sea would cut off, but for what is on an `island` or right beside one. |
| `ways` | What joins the places, but not across the sea or a lake: `tracks`, `paved_near_cities`, `paved` or `none`. |
| `between` | What lies between the places: `farmland`, also without it, with villages that the world does not name, or `wilderness`, where nobody lives. For a map of a town or of less there are `streets` of houses, `yards` with gardens, and `halls` with corridors and a void around them: there no wood, hill or water is made up. |
| `climate` | What the land is like where no ground says so, one of `CLIMATES` for example. |
| `width`, `height` | How far the map goes at least; as far as what is in the world without them. |

What comes back is a map and where things are on it: `places` has the cell of each place and `grounds` the dry cell nearest to the middle of each ground, in their order, `rivers` those of the world first. `problems` has what is not as the world has it, such as a town that had to move out of a lake: `code` says what, `of` and `name` which thing of the world. They are data for your game, which `sentenceOf` puts into English, while a problem of `readTileRecipe` is a `path` into the recipe and a finished `message`. `seed`, `biomes` and the order of the `looks` are as for a random map, with `track`, `city`, `wall` and `gate` among the looks besides, and with `streets`, `yards` or `halls` also `grass`, `void`, `square` and `garden`.

- Land goes out to a place in the sea; one in a lake or a river goes to the nearest dry cell, and `moved` tells of more than three cells.
- `bySea` brings the sea to within a few cells of a town, not to its houses, and `not-by-sea` tells where it could not.
- With `streets`, `yards` or `halls` a ground with nothing but a `height` is built over like all around it, up to about 0.7, where hills begin. Give `worldMap` the `scale` that you draw the map in, `worldMap({ world, cellSize: 10, scale: 'village' })`: there `streets` are blocks of single houses, and yards and halls have a floor of `square`; without it `streets` are parts of a city, and the floor is `road`. No wall goes around a `walled` place in them.
- A `pass` stays where it is said to be and gets mountains around it, but not with those three. Nothing tells whether a road goes over it, or whether there are other mountains there.

When something in the world changes, a town that the player moves for example, give the `frame` of the first map again, `worldMap({ world, cellSize, frame: realm.frame })`: the land, the woods and the hills away from the change stay as they were for the most part. The first sea or island of a world changes more, about a fifth of what is far from it. Without it a town at the edge that moves makes another map of all. It takes the same `cellSize` and `seed` too. What lies outside of a given frame is told as `off-map`, but for `grounds`, which have no names; [a map can grow](#a-map-that-grows) to have it too. `frame` also has where a cell is in the world: `x` is `frame.left + centerOf(map, cell).x * cellSize`, and `y` is `frame.top + centerOf(map, cell).y * cellSize`.

### A map that grows

To add something past the edge, a town in the north for example, let `frameFor` tell the frame that has it too, and give `worldMap` all the frames that the map had, the first one first. The coasts, woods, rivers and roads that were there stay in their cells.

<!-- examples/random.ts#grow -->
```ts
import { frameFor } from 'pixel-hexmap/random';

const wider: World = { ...world, places: [...world.places, { name: 'Northgate', at: { x: 20, y: -160 }, kind: 'town' }] };
const frames = [realm.frame, frameFor(wider, 5, realm.frame)];
const grown = worldMap({ world: wider, cellSize: 5, frame: frames });
frames[1] = grown.frame;   // the list to keep with the map
```

The next time `frameFor(next, 5, grown.frame)` goes at the end of that list. `frameFor` gives back the same frame where nothing is missing, and it need not be added again. Give the list to [`closerWorld`](#the-land-from-close-up) too, as its `frame`: nothing tells when it is forgotten, and once the map has grown to the west or the north about a quarter of the land from close up is another.

- On maps like the one above 1 or 2 in 100 of the old cells change on average, most of them for a road to a new place, or a river that goes another way to a new point. A new island or strait changes more, about 8 in 100.
- It takes the same `cellSize` and `seed`. With another `cellSize` the map is another, and the list begins anew with its `frame`.
- `villages` and `streams` are still the most on all of the map. Without them there are more as it grows.
- The side that the sea is on goes by the first frame: land goes out to a town added in the sea there, and one added past the edge of the old map there can have only a little land around it. One `bySea` on a side without a sea makes more than half of the map another.
- To the west or the north a single tree, a house or the edge of a coast can be drawn another way, though each cell has what it had. To the east and the south the picture stays.
- From close up a river that goes on past the old edge can be wider or narrower on some stretches, as it goes by the length of all of it.
- Each frame in the list takes about as long as a map of its size, so leave out one that added nothing.

### The land from close up

On the map of a country a town is a few cells large, and each of those is some kilometres. `closerWorld` is all of such a map as somebody sees it who is there, with cells of 150 metres: the same coasts, rivers and roads, and the towns in their real size, with streets, walls, gates and bridges. That is thousands of cells on a side, so it is made part by part, each when you ask for it.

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

<img src="docs/closer.png" width="798" alt="Harrowgate from close up: a walled city with two rivers through it, the poorer houses in the east, a graveyard outside of the walls, fields, woods and a mountain around it.">

`map` is any map that is not one of a village: one of `worldMap` or `randomMap`, one that a model wrote or one that somebody painted. `cellSize` is how many kilometres a cell of it is across, from 0.6. The same `seed` makes the same land, and a part has the same cells whatever is asked for beside it, so what is to be kept is the first map, the seed, what `towns` says and, for [a map that grew](#a-map-that-grows), the list of its frames. The closer map has `cols` × `rows` cells, `by` of them to one of the first map; points and cells on it are those of any map, for `cellAt` and `centerOf`. All of its parts have the same `looks`.

- **Parts**: `job(part)` collects all that a part depends on, some kilobytes of plain data, and `closerCells(job)` makes the cells from that alone. So it can run in a worker, which needs no more than the job, and a hash of the job as JSON is the key to keep the cells under: when the map or a town changes, only the parts have another one that the change reaches, but all of them where it grew to the west or the north. Only where a town gets a look that none before it in `towns` has, or the map a further one, the towns after it that have looks of their own are made anew too. So add new towns at the end. 256 × 256 cells take a third of a second.
- **Where things are**: `closer(point)` tells where a point of the first map is on this one, for somebody on a journey, and `farther(point)` the other way, for a click. The first map has its towns larger than they are, and `straight(point)` is the other way as if it had them in their real size. So it tells what a click in or around a town is in `towns`: `(straight(point).x - straight(middle).x) * by / size` is the `x` of its `at`, with the `middle` and the `size` that the world has of that town, and `y` is the same. With the cells come `within`, the cell of the first map that each is in, and `quarters`, the quarter of a town, by its place in the `quarters` of the job, -1 for none.
- **What a town has where** is in `towns`, each place by how far it is from `cell`: 1 is as far as the outermost houses are from the middle of the town, with `x` eastward and `y` southward. `quarters` are its parts: each house is of the nearest one, and there are houses around the middle of each that is at most 1.3 from that of the town, with a street to the others; `grounds` are what is outside, as far as their `size`; `buildings` are large ones, a `structure` unless they have a `look`. `spots` are what only has a name: they leave the map as it is, and a cell without a settlement can have them too, in kilometres. A castle that stands alone has no houses, and so no quarters.
- **What the houses are like** where nothing says so: close together in the middle of a town and farther apart toward its edge. A `city` has wards of about a kilometre: old ones in the middle, workshops by the water, grand houses among trees, and at the edge the poor, single houses and some fields. A quarter without a `look` has the same, for what a setting leaves open. In one whose `look` is a `city` or a `town` without a `density` some houses stand closer than others, and any other `look` is that of all of its houses.
- **Nothing stands where it cannot**: a quarter, a building or a spot that would be in water is on the nearest land instead, and buildings and spots in a town, up to 1.3 from its middle, are beside houses. With `by: 'sea'`, `'lake'` or `'river'` a quarter, a building or a spot is at the shore, as near to `at` as there is one. Something in a town goes to a shore that is up to 1.5 from its middle: without one it is where it would be without `by`, and its `water` in `closerTown` tells how far that is from such a water, or is null where there is none in sight. Quarters at one shore keep apart as long as there is room. A building or a spot in a town goes along with the quarter that it was to be the nearest to when that is in the town too and goes to a shore, unless it has a `by` of its own that is there, and is beside houses there as anywhere in the town. No two spots of a town are in one cell.
- **Towns by the water**: one with the sea or a lake at most three cells away on the first map, or a river beside it, reaches the shore, near the mouth of the river if it has both. It is moved there with the land around it, which `closer` and `farther` go by; `straight` has it at the shore. One that a river goes through stays where it is, and one that has no room to move because of another.
- **Bridges**: a river through a town has up to three for each two banks with houses, and streets to them. `crossings` are the ones that something is known of, each with where it is and a `look`, which is a `bridge` of any `size` and `style`: it goes over the river where that is the nearest and there is room, by a road that does so within some 600 metres already, by one farther away where a new one would have to be long or right at a wall, or as a new one with a street to it. One in the town is up to 1.5 from its middle, and one outside up to some 2.4 kilometres from its `at`; without a river there it is only a spot. `bridges` says how many others there are, as far as there is room; with 0 the roads of the map end at the river too. Without it the number goes by the length of the river in the town, and the `crossings` there count. `bridgeSize` is the size of the others but those that are a `bridge` on `map`; without it each goes by its road. Only a `city` goes on across a river: a `town` on both sides is two towns. In a town and outside, a road goes over a river on a [`bridge`](#bridges) in the style of the road or of its town, a `small` one between two ends of a `track`. Where it goes along the river for some cells, only cuts a corner of it, or has a fork in it, it is a `road` in the water: such a one is among `bridges` too.
- **A town by itself**: `closerTown(townJob(place))`, for one of the `towns` by its place among them, has the points of its `middle` and `gates`, the cells that it takes up as rows of `[row, west, east]` in `inside`, with its streets, its walls and all between them, fields and water too; where the walls are open for a river or the shore it ends in a short line there. Fields inside the walls can be left out where they are farther from the houses than a cell of the first map is wide, or at the edge of the map. `insideByQuarter` has the same cells as `[row, west, east, quarter]`, `quarter` being the place in its `quarters` of the one that the cell belongs to: the nearest, where water counts 12 times as far, also under a bridge, and a wall 6 times, so that the far bank of a river is mostly in another one. It is empty for a town without quarters. It also has all of its `quarters`, `grounds`, `spots`, `buildings` and `crossings`, null for what is off the map or has no room: `at` is where it is, `on` the place in `looks` of what it stands on, and `moved`, `houses` and `water` are how many metres it is from where it was to be, from the nearest house and from the nearest water, for one with a `by` the nearest of that kind; that of a crossing is 0 where it goes over a river. A model that places things can be told by these what to place anew. `at(point)` is what a place there is written as in `towns`. `walk(from, to)` is the way on foot, through walls by the gates and over water by the bridges.

The world of a whole country and the first job of a town take some tenths of a second, so both are better made in a worker. `closer`, `farther` and `straight` a page needs at once: `closerBend` makes the same three from the world's `bend`, a few kilobytes of plain data, in next to no time.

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

Give it the whole map even where a player has seen only some of it, and lay the fog over the cells whose `within` is not known yet: a wall of which only some was there would go another way each time that more of it is seen.

## Day, night and fog

A filter is a colour laid over a map: `opacity` says how much it hides, from 0 to 1. Without `cells` it lies over the whole map, with them over those cells alone, and fades out into the ones beside them. In a list the first is at the bottom.

<img src="docs/filters.png" width="1548" alt="A walled city at dawn, noon, dusk and night, when its windows are lit, then in fog by day and by night, with a red region around it, and at night in the infernal style, where the windows burn.">

- **The time of day**: `daylight(hour)` gives the filter for an hour, from 0 to 24 and over again; null by day, which every list of filters passes over. It changes smoothly over dawn and dusk.
- **Fog of war**: a cell with `UNSEEN` in place of its look is dark, and the picture gives nothing away of it, whatever filters lie over the map. `FILTERS.remembered` is for cells that were seen but are not in sight; laid over the same cells twice it is darker.
- **A region**: a country, the reach of a spell, where somebody can go: any colour over its cells.

`paintMap` takes the filters after the scene. Here `map` is a map of your own, whose `cells` are an ordinary array, and `daysSince` says of each cell that was seen how long ago that is.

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

<img src="docs/fog.png" width="876" alt="A part of the island in fog: bright near where somebody stands, darker where they were before.">

On a page `setFilters` of `HexCanvas` lays them on a second canvas over that of the map. The hour can change ten times a second; of the map nothing is painted anew but a pattern that has [another colour at night](#what-shines-at-night):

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

- The filters stay for every map you `show` after that, and a cell just seen is never there without them. An empty list takes them away.
- Without filters nothing is painted or kept for them. Called before `show`, as here, the first ones come with the map. Over a map that is there already they lie once what shines on it is painted, piece by piece, which takes about as long as the map did. Every later change of a filter over the whole map is there at once.
- While the list is empty, by day for example, new maps are painted as if there were no filters, and the next filters wait only for the part that changed.
- A filter over some cells is painted once and kept for as long as you pass the same `cells` array; make a new array to change it. Until a new one is painted the one before stays in its place.
- Lights clear away all that comes before them in the list: put fog and regions after the night, as above.
- The canvas for [HDR lights](#lights-brighter-than-white) goes over that of the filters.
- The canvases of [moving water](#moving-water) go between the two, so that the water lies under the filters.
- `setFilters` resolves to true once all of them lie there, and to false when other filters or `dispose` came first, or when there is no map yet.

`keepClear` keeps the middle of cells free, for a marker of your own that stays where it is, such as the name of a place. Draw a marker that moves on top of the picture instead, or the houses step aside wherever it goes. From far away it also takes the small picture away that [`HexView`](#large-maps) has over a town there.

### What shines at night

A filter with `lights`, from 0 to 1, lets what shines on the map show through: the night has 1, dusk about half. Around a light the filter gives way, and the walls and the ground nearby have their own colours again. The windows of cities, their signs, lava and fireflies shine from the start. In a recipe `shines` says what does; by day it changes nothing.

| Field | |
|---|---|
| `shines` of `pixels` | a colour for each of the characters that are lit, such as those of windows: `{ g: '#ffc96b' }` |
| `shines` of another shape | its colour at night; a `peak` and a `mound` do not shine |
| `lamp` and `shines` of a `large` `bridge` | the colours of [its lamps, and of its edges and cables](#a-bridge-of-your-own) |
| `lamp` of a `ferry` | the colour of [its lamps and its windows](#a-ferry-of-your-own) |
| `ground.shines` | `true` for a ground that shines in its own colours, as lava does |
| `buildings.shines` | the colours of the lit windows of a city, up to 12; those of `windows` without it |
| `lit` of one of `ground.layers` | the colour the pattern has instead of its `color` once `lights` are at half or more, as the neon on the waves of `cyberpunk`; it does not shine, and the night lies over it |

`filterSprite` puts filters over a single picture, such as one of [a place](#places): draw it, filter it, then give it its edge with `outlined`, which stays bright. The glow makes the picture larger, and its `rim` with it.

### Lights brighter than white

On a screen with HDR turned on, `setHdrLights` of `HexCanvas` makes lit windows, neon and lava brighter than the white of the page. It takes one more canvas, right above that of the filters. This goes on from the example with the clock:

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

**It is for OLED screens.** The picture is many small bright points on a dark map, the hardest there is for a screen with a backlight:

| Screen | |
|---|---|
| OLED, QD-OLED | best: each pixel shines by itself |
| Mini LED | good, with many zones |
| LCD with few zones or none, many a QLED too, which is an LCD | lights get a halo, or all of the dark turns grey |

A page can only ask whether HDR is on, not which kind of screen it is. So give people a way to turn it off, and say what for, as above.

- It takes Chrome or Edge from 131 on, with WebGPU, and was measured in Chrome alone. In a browser that has no such canvas, and on a screen without HDR, `setHdrLights` resolves to false, its canvas stays empty and the map has the lights it has without.
- `brightness` is how many times as much light a lamp gives, 3 without it. The screen cuts off what is too bright for it.
- The lights go with every map and every filter, and with the screen when that changes. By day nothing is kept for them. What draws them is loaded the first time they are called for on an HDR screen.
- The canvas must be new: one that gave a 2D context cannot be used. It does nothing for clicks, so give it `pointer-events: none`.
- `paintMap`, `filterSprite` and a picture that is saved have no HDR. Neither has the WebGL canvas of a [game engine](#in-another-engine): lay the canvas of the lights over that of the engine on the page, and move and scale it with the camera.
- The light is added to the page by colours stronger than their alpha. Chrome does add them, but the specification leaves open what a browser does there, so a later one could show the lights otherwise.

### From 0.4

`shades` and `SHADES` are gone. Cells that were `faded` get `FILTERS.remembered` once, those that were `old` twice, as `lastSeen` does above. Water now moves in every cell that was seen. Many names are others now; the [changelog](CHANGELOG.md) has each of them beside the one it had.

## Places

`drawPlace` gives a small picture for a place on the map: a lighthouse, a mine, a bridge. There are 42 kinds, in `PLACE_KINDS`, and `isPlaceKind` says whether a word is one of them.

<img src="docs/places.png" width="936" alt="A picture of each of the 42 kinds of place, with its name, a town in each of the other styles, and a lighthouse in ruins, as a dark shape and with a white edge.">

A town, a village, a house, an inn, a shop, a factory, a tower and ruins look like the buildings of the style, as do a castle, a palace, a temple and a mine where the style has them; every other kind has one picture for all styles, which `ironfaith` draws in its own colours or replaces. For a style of your own, pick the built-in one that comes closest.

A picture is at most 32 pixels wide and 36 high, where a cell is 24. It is not a part of the map: lay it over that yourself. It stands on the lower edge of its canvas, which has `rim` more pixels on every side, for its shadow. `ruinOf` leaves it broken and scorched, `silhouetteOf` is for a place somebody only heard of; both take any picture, one from `drawSprite` too.

`outlined` makes a picture stand out from the land: it lays a ring of pixels in each colour you give around it, and `rim` grows by as many. A gap inside the picture that the edge would mostly fill, as between the struts of a tower, stays open. `ringsAround` gives the pixels of such rings, for an edge you paint yourself. They count from the top left of the picture, so they can be negative or past its size: on a canvas with room for the rings on every side, add the number of rings to both. How many rings you ask for decides which gaps stay open, so for an edge that moves, ask once for the most rings and take from those.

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

`PLACE_SUBJECTS` in `pixel-hexmap/prompt` says of each kind what it is, for a language model that is to pick one.

## Moving water

Once a map is painted to its end, `HexCanvas` tells `onWater` which part of the picture has water that can move, null for none. `paintWater` then paints the later frames, each on a canvas of its own, and a few lines of CSS show them in turn. When the map changes, `HexCanvas` empties these canvases itself and tells `onWater` again at the end, so they can stay on the page.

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

If you show the picture at another size than its own, set the place and size of the waves in percent of it. `clearWater` empties the waves when the water is to stand still.

## Clicks and changes

`cellAt` says which cell a point is in, and `centerOf` where the middle of a cell is, both in cells. After a change call `show` again with a new scene: it finds what differs and paints only that, piece by piece, so that the page stays responsive. A newer `show` ends the one before. This goes on from the example above.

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

`dispose()` ends all painting and gives back the memory of what `HexCanvas` keeps beside the picture. Call it when you are done with the map, before the canvas leaves the page for one. The map and its filters stay as they are on their canvases, and to paint on them again takes a new `HexCanvas`.

## Dragging and zooming

`MapGestures` listens to an element and tells how far the map was dragged, how much larger it is to be and about which point, and where a stroke went, each at most once a frame, and what is left at once when it ends. It moves nothing itself: how to scroll, which sizes there are and what a click does is up to you. Here `box` is an element that scrolls, with the `canvas` of a map in it, and `plant` turns the cells at some points of the window into forest.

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

- The wheel, two fingers on a touchpad and two on a screen zoom. A drag starts past 5 pixels, on a button on the map too, and then nothing is clicked. A finger let go of in motion lets the map glide on, unless the system asks for less motion. A sideways wheel and the scroll bars stay with the browser.
- `press` says what the left button, a pen and one finger do from the next press on: `'drag'`, as it is without a word, or `'stroke'`. While they make strokes, the middle and the right button drag. The points of a fast stroke can be more than a cell apart; go along the line between them.
- `onStrokeEnd` tells whether a stroke counts: one that turned out to be the beginning of a pinch does not.
- Without `touchScrolls` one finger does what the left button does. With it one finger and a pen scroll as the browser does and a tap is a click, and a pinch has to begin with both fingers: once the browser scrolls, it keeps them.
- Return false from `onDrag` when the map is at its edge. A glide then ends at once, and the next tap is a click; while the map glides, a tap only stops it.
- `stop()` ends what is going on, a glide too, for example before you go to another place on the map. `dispose()` takes the gestures off the element.
- It sets the `touch-action` of the element. `user-select: none` for names on the map, and `draggable="false"` for pictures and links, are up to you: the browser would select or drag those instead.

[`examples/gestures-camera.ts`](examples/gestures-camera.ts) does the same with a camera of its own, buttons on the map and strokes that can be switched on, and a function for a small map that leaves the fingers to the page around it.

## Pictures kept for later

A map somebody comes back to need not be painted again. `pictureKey` gives a text for a scene: the same text means the same picture, moving water included, and any change that shows gives another. `snapshot` copies the map that is on the canvas (null while not all of it is painted), and where filters were laid its lights and its dark for them, and `restore` puts it back at once and goes on from there: the next `show` paints only what differs, the water moves as after `show`, and the filters lie over it. It leaves the snapshot as it is, and resolves as `show` does, once the filters over some of the cells are painted too, and the lights where the snapshot has none. Here `canvas` is one of the page.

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

How many you keep, and when you let go of one, is up to you: `pixelCount` says how many pixels one holds, each of 4 bytes: as many as the picture has, and up to four times that where filters were laid. Call `dispose` on one you are done with, or Safari holds on to its memory. A key is good for one version of the package only.

## In another engine

`HexCanvas` also paints on a canvas that is not on the page, and an engine takes that canvas as a texture. With PixiJS 8, `map` being one of yours:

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

[`examples/engines/phaser.ts`](examples/engines/phaser.ts) does the same with Phaser 3 and 4. In every engine:

- Tell the engine after each `show` that what is on the canvas has changed.
- The engine has a copy of the water, which it can go on showing while the map changes. Change it when `onWater` is told the next time: after `paintWater` for a box, at once for null, which is the only time to take it away.
- Scale so that a pixel of the picture is a whole number of pixels of the screen, those of the device, and turn smoothing off, or the pixels blur.
- A texture has a largest size, `gl.getParameter(gl.MAX_TEXTURE_SIZE)` a side; `pictureSize(scene)` says how large the picture gets.

| Engine | A canvas as a texture | After `show` | Sharp | Let go |
|---|---|---|---|---|
| PixiJS 8 | `Texture.from(canvas)`, with `dynamic = true` for sprites to follow its size | `texture.source.update()` | `texture.source.scaleMode = 'nearest'` | `texture.destroy(true)` |
| Phaser 3 and 4 | `textures.addCanvas(key, canvas)` | `textures.remove(key)`, then add it again; `textures.get(key).refresh()` will do while the size stays | `pixelArt: true` for the game | `textures.remove(key)` |
| three.js | `new CanvasTexture(canvas)`, with `colorSpace = SRGBColorSpace` | `needsUpdate = true`, after `dispose()` when the size is another | `magFilter` and `minFilter` `NearestFilter`, `generateMipmaps = false` | `dispose()` |
| Konva | `new Konva.Image({ image: canvas })` | `layer.batchDraw()` | `imageSmoothingEnabled: false` for the layer | `image.destroy()` |
| Excalibur | `ImageSource.fromHtmlCanvasElement(canvas, { filtering: ImageFiltering.Pixel })`, a copy that is there once `ready` resolves | make a new one | `filtering`, as before | `unload()` |

The examples were run with PixiJS 8.24 and Phaser 3.90 and 4.3, with filters and what is in front of a character. The rows of three.js 0.188, Konva 10.14 and Excalibur 1.0 come from reading their code; they were not run.

[Filters](#day-night-and-fog) are one more texture. From the bottom up the order is:

1. the map,
2. its water,
3. your characters and what stands in front of them, sorted by where their feet are,
4. the filters,
5. your markers.

What is under the filters gets dark with the map, and the light of a window falls on somebody who stands in front of it; what is above them stays bright. This goes on from the example above, and that for Phaser has the same:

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

Tell the engine that both changed each time `setFilters` resolves, and after each `show` as well: the filters change with the map, and where a pattern has [another colour at night](#what-shines-at-night) the map does with the filters.

The first night over a map that is there already waits until its lights are painted. To have them painted with every map, lay a filter that hides nothing, `{ color: '#000000', opacity: 0 }`, before the first `show` and keep it in the list by day. It costs the memory of a few more canvases as large as the map, all the time.

### Behind trees and houses

`paintInFront` gives what of the map stands in front of a character: the trees, mountains, houses, walls and gates with their foot further south than the feet of the character, and clouds. It puts that on a small canvas, which you show in the same place right above the character. With PixiJS 8:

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

With Phaser 3 and 4:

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

- Call it each time the character moves, and for all of them once `show` or `restore` resolves. While `show` still paints, what it gives is wrong where the new map is not there yet.
- It takes some tenths of a millisecond. Only the first call in a part of a map that was just shown or restored can take some tens of them, and for many characters at once these add up.
- With more than one character the order is: the one furthest north, what is in front of them, the next one, what is in front of that one, and so on. The examples do so.
- It says whether there is anything in front at all, not whether the character is hidden.
- Among mountains, high houses and castles nobody may be left to see. Draw an outline of the character above the filters then, or a marker.
- Somebody on [a road up a mountain](#roads-and-rivers-between-mountains) is not hidden by the mountain that carries it, only by those in front. Which road that is goes by the point at `feet` in the middle of `box`, so have the feet of the character there.
- Some clouds lie behind the trees and mountains of the map, and those lie behind every character too.
- At night the light of a window also falls on a character in front of it, because the filters lie over both.
- Right in front of a slanted wall, up to 3 pixels from it, a character can count as behind it.
- A bridge hides whoever is north of it, and its railings and towers whoever is on it. Its deck is drawn higher than the water it goes over: draw a character on it higher too, but give the `feet` they would have without the bridge.

### Textures kept for later

An engine has a table of textures of its own, and `pictureKey` gives the keys for it:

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

It is the picture by day. Where a pattern has another colour at night, one for the night comes from a `HexCanvas` that `setFilters` was called on first, and wants a key of its own.

To let go of one, `Cache.remove(key)` and then `texture.destroy(true)`; in Phaser, `textures.remove(key)`.

## Large maps

`HexView` shows a map of any size in an element as large as the map is to look, in whatever scrolls on the page. It paints only what is in sight and some of what is around it, in workers, and ahead of where somebody scrolls to. To zoom, give the element another size; [`MapGestures`](#dragging-and-zooming) tells when. Here `map` has 300 × 300 cells:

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

- From far away a map is drawn another way, at 24, 12, 6, 4 and 2 pixels a cell: trees, houses and mountains are fewer and larger, rivers, roads and walls wider. From 6 on each town and city of a map of a region has a small picture over it, but for a city that is seen by itself, for looks of your own and where it would cover a cell in `keepClear`. Nothing changes its place.
- `show` takes the map itself, not a scene, and paints only what differs from the one before. It resolves to true once all in sight is there.
- `setFilters` and `setHdrLights` do what those of `HexCanvas` do, and need no canvas for it. Nor does the water, which `moveWater` sets going from 12 pixels a cell on.
- A map that opens has a rough picture first, in which each cell is a piece of land of its look alone, without borders, lights and the pictures over towns. Over it comes the map as it is, piece by piece from the middle on, which on a phone can take tens of seconds. The same picture lies wherever somebody scrolls before that is painted, under the same filters. `show(map, { onFirst: () => … })` calls once something shows, and `onRough` once something shows everywhere in sight: the moment to take away a sign that the map is loading. It resolves once all in sight is there as it is.
- `cellAt` and `centerOf` tell where a cell is in the element, as shares of what `mapSpan` gives. What you put into the element lies over the map.
- `new HexView(sheet, { onWork: work => … })` tells what the view is at each time that becomes another, for a sign on the page: `'painting'` while some of what is in sight is not there as it is, `'zooming'` while what shows is still a picture from another distance that was whole (for a map of `levels` for a second at most, then `'painting'`), and `null` once all is there or no more of it comes. It is `null` for a map out of sight, and `'painting'` for a moment with every map that is shown, so let the sign come a little later.
- `new HexView(sheet, { workers, mostPixels })`: 3 workers without a word, and 16 million pixels that are kept of what was painted, at 4 bytes each. Fewer take less memory, and more is painted again when somebody comes back. Each worker takes memory of its own, so ask for fewer on a phone: in Chrome the whole page crashes when one has too little. All views on the page share their workers, those with a `createWorker` of their own where that is the same function. When nothing was to be painted for five seconds, all but one of the workers go.
- A map can have a million cells: a worker makes ready only the land around what it paints. In Chrome the page with a map of 1000 × 1000 took at most about 800 MB with 3 workers, and about 900 MB with a filter over all of it.
- Vite 8 and webpack find the worker by themselves. The development server of Vite 7 does with `optimizeDeps: { exclude: ['pixel-hexmap'] }` in its configuration. Angular does not for a package: import `pixel-hexmap/worker` in a worker file of your own, and give `createWorker: () => new Worker(new URL('./map.worker', import.meta.url), { type: 'module' })`. Where no worker starts, the page paints by itself, a little at a time.
- `dispose()` takes the map off the page, and stops the workers with the last view that uses them.

What `HexCanvas` and `paintMap` draw is one picture. In it a cell is 24 pixels wide. On a map too large for that it gets smaller, down to 2 pixels, so that a picture has at most 4 million pixels and no side over 16,384, which every browser can draw; `pixelsPerCell` says how many a cell has. Below 24 the water stands still. From about a million cells, or 8,000 along one side, even 2 pixels are more than these limits.

### Maps made a part at a time

A map of thousands of cells on a side is not made whole to be looked at. A `CellSource` is one that gives its cells a part at a time: `cols`, `rows` and `looks` as a `HexMap` has them, and `cellsIn(part)`, the cells of a rectangle of it by `row * cols + col` from its own corner, at once or later. They can be made when they are asked for, as here, or come from a worker, a database or a server.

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

`fartherSource(source, by)` is the same land from farther away, with `by` × `by` cells in one, an odd number: as pictures of all of a country need it, and again a `CellSource`, so that the next one is best made from it, not from the closest cells.

- A cell has the terrain that most of it has, each number in `looks` counted by itself. `closerWorld` has the same land under several numbers, such as a forest of the `map` it was given and a small one in a meadow, so a few cells show a land that there is less of than of another. Rivers, roads, bridges, walls and gates are there wherever they go through, as whole as they were and one cell wide, or more where they were wider than `by`, and a ferry wherever there is one. In front is the gate, then the ferry, houses, the road and the bridge, the river and the wall.
- Houses show where they are a third of a cell, and in a cell that has more of them than any beside it, so that a village can still be found. Of several side by side it may be only the largest, and a small walled town can be no more than its gate from very far away.
- It is unseen where more than half of it is. So make it from all cells, and lay the fog over it after that.
- A part is the same whichever others are asked for. It asks the source for parts of 256 × 256 cells, counted from the corner of the map, four at once at most each time, and keeps none of them, so memory is no matter however large the map is. What takes long to make you keep yourself, as `keeping` does, which never drops anything.
- `partsUnder(part)` are the parts that one is made from. With a key for each of those, such as the job of `closerWorld`, a key for it is made of all of them, `by` and the part itself, as many parts can be made from the same ones: when a town changes, the parts above it have another key, and all others are still good. Keys that are to last, in a database, are better a hash of these long texts, and need `looks` in them too, as what kind each look is decides what shows.

### Very large maps

`HexView` also shows a map that nobody has whole. In place of a `HexMap` it takes `levels`, the same land in cells of several sizes, each a [`CellSource`](#maps-made-a-part-at-a-time): from close up to the farthest, a cell of each 3, 5, 7 or so on cells of the one before across. It asks for the cells of what is in sight as they are needed, and keeps those used last. `box` and `sheet` are as [above](#large-maps), and the element is as large as the first of the `levels`:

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

- From close up it goes through the pictures of the first source, 24 to 2 pixels a cell, and then through those of the others. Until a part is there the next source shows in its place, less sharp, so make sure that the farther ones answer soon. After a second another level shows with what it has. `show(map, { onRough: () => … })` calls once something shows everywhere in sight, however rough. Its `onFirst`, which any map has, comes with the first piece.
- What takes long to make belongs in [a worker](#the-land-from-close-up), and is best kept in a database under a key, as `keeping` keeps it in memory: each source is asked for parts of 256 × 256 cells counted from the corner, four at once at most, and for one again that was not in sight for long.
- `renew(part)` tells that a part of the first source is another now. Its cells are asked for again, and those of the farther sources that go by them. What is there stays until something else is painted, and only what differs is painted anew. Call it as often as you like, also when a rough answer has become a better one.
- Where a source fails, or gives something that is no part of the map, what is farther away stays in sight and the rest goes on. `show` rejects with the first error, and the part is asked for again when it comes into sight anew or is renewed.
- A filter over some cells is a `PartFilter` here: its `cells` is a function that gives a 1 or a 0 for each cell of a part of one of the `levels`, at once or later. It is asked once for each part, and again when that is renewed or was not in sight for long. Make a new function to change it: the filter before stays wherever the new one has no answer yet. Land that comes or changes and the filters over it wait for each other for up to a second, so that nothing shows which a filter hides; where that takes longer or fails the land is shown with the filter before, or without any; `show` rejects for that too. One with a list of `cells` is left out over `levels`, and a `PartFilter` over a `HexMap`.
- Towns have no small pictures over them, and there is no `keepClear` and no `gridLines`. `towns` of `closerWorld` tells where each is, so that you can put marks of your own there, as above, and hide them from close up.

## Limits

- Pass recipes and names from elsewhere through `readTileRecipe` or `readLook` first. `hexScene` throws for a map that does not hold together, but does not check recipes.
- A recipe is made ready once. To change one of your own, make a new object of it.
- `paintWater` takes exactly `WATER_CANVASES` canvases.
- `closerTown` can take over 20 seconds and up to a gigabyte for a large town in the corner of a map with very large cells, of 24 kilometres for example.
- What `hexScene` returns is only for the other functions; its fields may change.
- The format and the functions change only with a new major version. How something is drawn can change with a minor one; the [changelog](CHANGELOG.md) says so.

## Work on it

```sh
npm install
npm test
npm run lint
npm run pictures
npm run schema
```

The demo page is in [`demo/`](demo), an Angular project of its own that compiles the sources of the package. A project that does so too with a TypeScript before 6 needs `@webgpu/types` among its `types`; who uses the package from npm does not. `npm run build` there makes static files in `demo/dist/demo/browser`, which work under any path. What it asks language models with is [a library](https://github.com/hsinyu-chen/hcs-llm-monorepo) in a git submodule; the package itself does not need it.

```sh
git submodule update --init
cd demo
npm install
npm start
```

`npm run pictures` draws the pictures of this page anew, `npm run schema` writes `recipe.schema.json` from the types and the fields in `src/tile-recipe.ts`. The code on this page is taken from [`examples/`](examples), which the tests run; `npm run try-install` checks the types of those for other engines against these engines. The scripts need Node 22.18 or later.

## Licence

[MIT](LICENSE). The map of Taiwan on the demo page, `demo/src/maps/taiwan.json`, is made from public data with licences of its own, which `demo/src/app/ready-maps.ts` names.
