# pixel-hexmap

English | [繁體中文](README.zh-TW.md)

<img src="docs/hero.gif" width="876" alt="An island with mountains, a river with a stone bridge, a lake with a ferry, four cities, one of them walled, and a town by the sea, cut into four slices: oasis, xianxia, medieval and cyberpunk. It goes from dawn through day and dusk to night, when the windows light up, and its water moves.">

**An LLM-first pixel art hex map generator for games, tabletop RPGs and worldbuilding.** Maps, tiles and whole styles are plain data with settings in words, so a language model can write them, a local one too, and so can you.

Give it a hexagon map, one kind of terrain for each cell, and it draws the map as pixel art: borders that blend, mountains that grow into ranges, roads, rivers and walls that run on from cell to cell, houses, moving water, day and night, fog. There are no image files and no dependencies, and it works in the browser and in Node.

**[Try it in the browser](https://hsinyu-chen.github.io/pixel-hexmap/)**: paint a map, change its style, make tiles of your own.

- 31 kinds of terrain in 14 styles, each with up to ten settings, for maps of a region and maps of a village.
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

The package is ESM with types, for any current browser and Node 24 or later.

| Import | What is in it |
|---|---|
| `pixel-hexmap` | The names of everything, the reading and checking of looks, where the hexagons are. Small: use it where maps are only read or written. |
| `pixel-hexmap/draw` | What draws, with the built-in looks and the pictures of places. |
| `pixel-hexmap/prompt` | What to ask a language model for a look, a whole map or the rooms of a house with, and the reading of its answer; what each kind of place is, in a few words. |
| `pixel-hexmap/gestures` | Tells of [dragging and zooming](docs/en/on-a-page.md#dragging-and-zooming) with the wheel, a mouse, a pen and fingers. Tiny, and draws nothing. |
| `pixel-hexmap/worker` | What a worker of [`HexView`](docs/en/on-a-page.md#large-maps) runs. Most bundlers find it by themselves. |
| `pixel-hexmap/random` | Makes [random maps](docs/en/random-maps.md) from a seed, and the map of [a world that is known already](docs/en/random-maps.md#a-world-that-is-known-already). Small as well. |
| `pixel-hexmap/rooms` | Lays out, furnishes and draws [the rooms inside houses](docs/en/rooms.md). |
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

`paintMap` gives the pixels as RGBA, for any library that writes images; here [pngjs](https://www.npmjs.com/package/pngjs). For a small picture of one place, `paintMap(scene, [], { left, top, right, bottom })` paints that part alone, in less time: a box of whole pixels inside the picture, or it throws. The second argument is for [filters](docs/en/light-and-water.md#day-night-and-fog).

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

## Guides

All else is in the [guides](docs/en/README.md), one topic a page, with the [limits](docs/en/README.md#limits) to know.

| Guide | What is in it |
|---|---|
| [Terrain, styles and settings](docs/en/terrain.md) | All kinds of terrain, villas, bridges, ferries, the styles, maps of a village, and the settings of a look |
| [Looks and styles of your own](docs/en/own-looks.md) | Terrain, bridges, ferries and whole styles that you write yourself |
| [Let a model write looks and maps](docs/en/models.md) | How a language model writes a look, a map, the world of a setting, or the rooms of a house |
| [Random maps](docs/en/random-maps.md) | Maps from a seed, the map of a world that is written down, and maps that grow |
| [The land from close up](docs/en/closer.md) | Streets, quarters and buildings of the towns of a map, at 150 metres a cell |
| [Cities](docs/en/cities.md) | What a city is like where: rich or poor, lively or quiet, and what its quarters are for |
| [Rooms inside houses](docs/en/rooms.md) | The floors of an inn, a home or a ship, laid out and furnished, that can grow |
| [Day, night, fog and water](docs/en/light-and-water.md) | Filters for the time of day and for fog, lights, HDR, and water that moves |
| [Places](docs/en/places.md) | Small pictures of towns, lighthouses, ruins and other places |
| [Maps on a page](docs/en/on-a-page.md) | Clicks, changes, dragging and zooming, and maps of any size |
| [In another engine](docs/en/engines.md) | PixiJS, Phaser and others, and characters behind trees and houses |
| [Work on it](docs/en/work-on-it.md) | The tests, the scripts and the demo page |

## Licence

[MIT](LICENSE). The map of Taiwan on the demo page, `demo/src/maps/taiwan.json`, is made from public data with licences of its own, which `demo/src/app/ready-maps.ts` names.
