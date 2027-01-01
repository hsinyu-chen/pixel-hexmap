# Guides

English | [繁體中文](../zh-TW/README.md) | [Introduction](../../README.md)

The [introduction](../../README.md) has how to install the package and a first map. All else is here, one topic a page.

| Guide | What is in it |
|---|---|
| [Terrain, styles and settings](terrain.md) | All kinds of terrain, villas, bridges, ferries, the styles, maps of a village, and the settings of a look |
| [Looks and styles of your own](own-looks.md) | Terrain, bridges, ferries and whole styles that you write yourself |
| [Let a model write looks and maps](models.md) | How a language model writes a look, a map, the world of a setting, or the rooms of a house |
| [Random maps](random-maps.md) | Maps from a seed, the map of a world that is written down, and maps that grow |
| [The land from close up](closer.md) | Streets, quarters and buildings of the towns of a map, at 150 metres a cell |
| [Cities](cities.md) | What a city is like where: rich or poor, lively or quiet, and what its quarters are for |
| [Rooms inside houses](rooms.md) | The floors of an inn, a home or a ship, laid out and furnished, that can grow |
| [Day, night, fog and water](light-and-water.md) | Filters for the time of day and for fog, lights, HDR, and water that moves |
| [Places](places.md) | Small pictures of towns, lighthouses, ruins and other places |
| [Maps on a page](on-a-page.md) | Clicks, changes, dragging and zooming, and maps of any size |
| [In another engine](engines.md) | PixiJS, Phaser and others, and characters behind trees and houses |
| [Work on it](work-on-it.md) | The tests, the scripts and the demo page |

## Limits

- Pass recipes and names from elsewhere through `readTileRecipe` or `readLook` first. `hexScene` throws for a map that does not hold together, but does not check recipes.
- A recipe is made ready once. To change one of your own, make a new object of it.
- `paintWater` takes exactly `WATER_CANVASES` canvases.
- `closerTown` can take over 20 seconds and up to a gigabyte for a large town in the corner of a map with very large cells, of 24 kilometres for example.
- What `hexScene` returns is only for the other functions; its fields may change.
- The format and the functions change only with a new major version. How something is drawn can change with a minor one; the [changelog](../../CHANGELOG.md) says so.
