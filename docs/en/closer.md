# The land from close up

English | [繁體中文](../zh-TW/closer.md) | [All guides](README.md)

On the map of a country a town is a few cells large, and each of those is some kilometres. `closerWorld` is all of such a map as somebody sees it who is there, with cells of 150 metres: the same coasts, rivers and roads, and the towns in their real size, with streets, walls, gates and bridges. That is thousands of cells on a side, so it is made part by part, each when you ask for it. Here `realm` is [the world around Harrowgate](random-maps.md#a-world-that-is-known-already).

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

<img src="../closer.png" width="798" alt="Harrowgate from close up: a walled city with two rivers through it, the poorer houses in the east, a graveyard outside of the walls, fields, woods and a mountain around it.">

`map` is any map that is not one of a village: one of `worldMap` or `randomMap`, one that a model wrote or one that somebody painted. `cellSize` is how many kilometres a cell of it is across, from 0.6. The same `seed` makes the same land, and a part has the same cells whatever is asked for beside it, so what is to be kept is the first map, the seed, what `towns` says and, for [a map that grew](random-maps.md#a-map-that-grows), the list of its frames. The closer map has `cols` × `rows` cells, `by` of them to one of the first map; points and cells on it are those of any map, for `cellAt` and `centerOf`. All of its parts have the same `looks`.

- **Parts**: `job(part)` collects all that a part depends on, some kilobytes of plain data, and `closerCells(job)` makes the cells from that alone. So it can run in a worker, which needs no more than the job, and a hash of the job as JSON is the key to keep the cells under: when the map or a town changes, only the parts have another one that the change reaches, but all of them where it grew to the west or the north. Only where a town gets a look that none before it in `towns` has, or the map a further one, the towns after it that have looks of their own are made anew too. So add new towns at the end. 256 × 256 cells take a third of a second.
- **Where things are**: `closer(point)` tells where a point of the first map is on this one, for somebody on a journey, and `farther(point)` the other way, for a click. The first map has its towns larger than they are, and `straight(point)` is the other way as if it had them in their real size. So it tells what a click in or around a town is in `towns`: `(straight(point).x - straight(middle).x) * by / size` is the `x` of its `at`, with the `middle` and the `size` that the world has of that town, and `y` is the same. With the cells come `within`, the cell of the first map that each is in, and `quarters`, the quarter of a town, by its place in the `quarters` of the job, -1 for none.
- **What a town has where** is in `towns`, each place by how far it is from `cell`: 1 is as far as the outermost houses are from the middle of the town, with `x` eastward and `y` southward. `quarters` are its parts, each with [the `kind`](#kinds-of-quarters) that it is, or with a `look` for its houses: each house is of the nearest one, and there are houses around the middle of each that is at most 1.3 from that of the town, with a street to the others; `grounds` are what is outside, as far as their `size`; `buildings` are large ones, a `structure` unless they have a `look`. `spots` are what only has a name: they leave the map as it is, and a cell without a settlement can have them too, in kilometres. A castle that stands alone has no houses, and so no quarters.
- **How large a town is**: `across`, in kilometres from its outermost houses on one side to those on the other. Without it that is about one for each cell of the first map that its houses take up there. It is never more than all of those, so a town that is to be large from close up needs as many cells on `map`.
- **What the houses are like** where nothing says so: close together in the middle of a town and farther apart toward its edge. A `city` has wards of about a kilometre, each of one of [the kinds that a quarter can be](#kinds-of-quarters): shops, squares and the rich more in the middle, harbours and workshops by the water, the poor, farms and gardens more at the edge. A quarter with neither a `kind` nor a `look` has the same, for what a setting leaves open. In one whose `look` is a `city` or a `town` without a `density` some houses stand closer than others, and any other `look` is that of all of its houses.
- **Nothing stands where it cannot**: a quarter, a building or a spot that would be in water is on the nearest land instead, and buildings and spots in a town, up to 1.3 from its middle, are beside houses. With `by: 'sea'`, `'lake'` or `'river'` a quarter, a building or a spot is at the shore, as near to `at` as there is one. Something in a town goes to a shore that is up to 1.5 from its middle: without one it is where it would be without `by`, and its `water` in `closerTown` tells how far that is from such a water, or is null where there is none in sight. Quarters at one shore keep apart as long as there is room. A building or a spot in a town goes along with the quarter that it was to be the nearest to when that is in the town too and goes to a shore, unless it has a `by` of its own that is there, and is beside houses there as anywhere in the town. No two spots of a town are in one cell.
- **Towns by the water**: one with the sea or a lake at most three cells away on the first map, or a river beside it, reaches the shore, near the mouth of the river if it has both. It is moved there with the land around it, which `closer` and `farther` go by; `straight` has it at the shore. One that a river goes through stays where it is, and one that has no room to move because of another.
- **Bridges**: a river through a town has up to three for each two banks with houses, and streets to them. `crossings` are the ones that something is known of, each with where it is and a `look`: a [ferry](terrain.md#ferries), or a `bridge` of any `size` and `style`. A bridge goes over the river where that is the nearest and there is room, by a road that does so within some 600 metres already, by one farther away where a new one would have to be long or right at a wall, or as a new one with a street to it. One in the town is up to 1.5 from its middle, and one outside up to some 2.4 kilometres from its `at`; without a river there it is only a spot. `bridges` says how many others there are, as far as there is room; with 0 the roads of the map end at the river too. Without it the number goes by the length of the river in the town, and the `crossings` there count. `bridgeSize` is the size of the others but those that are a `bridge` on `map`; without it each goes by its road. Only a `city` goes on across a river: a `town` on both sides is two towns. In a town and outside, a road goes over a river on a [`bridge`](terrain.md#bridges) in the style of the road or of its town, a `small` one between two ends of a `track`. Where it goes along the river for some cells, only cuts a corner of it, or has a fork in it, it is a `road` in the water: such a one is among `bridges` too.
- **Ferries**: one among the `crossings` of a town has the `look` of a `ferry`, of any `style`. It lands in the nearest water beside dry land, be that a river, a lake or the sea, or in the one that its `by` says if there is some near it, away from bridges, and rather where a road of the map would go over the river but for `bridges`. A river wider than a cell has a jetty on the far bank too, and each jetty has a street to it. How far from its `at` it can be is as for a bridge, and without water there it is only a spot. Nobody walks over it: `walk` goes to it from the bank that it was put at. The `bridges` do not count it.
- **A town by itself**: `closerTown(townJob(place))`, for one of the `towns` by its place among them, has the points of its `middle` and `gates`, the cells that it takes up as rows of `[row, west, east]` in `inside`, with its streets, its walls and all between them, fields and water too; where the walls are open for a river or the shore it ends in a short line there. Fields inside the walls can be left out where they are farther from the houses than a cell of the first map is wide, or at the edge of the map. `insideByQuarter` has the same cells as `[row, west, east, quarter]`, `quarter` being the place in its `quarters` of the one that the cell belongs to: the nearest, where water counts 12 times as far, also under a bridge, and a wall 6 times, so that the far bank of a river is mostly in another one. It is empty for a town without quarters. It also has all of its `quarters`, `grounds`, `spots`, `buildings` and `crossings`, null for what is off the map or has no room: `at` is where it is, `on` the place in `looks` of what it stands on, and `moved`, `houses` and `water` are how many metres it is from where it was to be, from the nearest house and from the nearest water, for one with a `by` the nearest of that kind; that of a crossing is 0 for a bridge that goes over a river and for a ferry that is in any water. A model that places things can be told by these what to place anew. `at(point)` is what a place there is written as in `towns`. `walk(from, to)` is the way on foot, through walls by the gates and over water by the bridges.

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

On the page, where `settings` are those of `closerWorld`, and `map` and `places` what `worldMap` gave:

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

## Kinds of quarters

A quarter with a `kind` has the houses, the squares, the green and the large buildings that such a one has, in whatever style the town is. Nothing else has to be said of it.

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

<img src="../quarters.png" width="1560" alt="A piece of a city of each of the 17 kinds of quarters, with its name.">

| `kind` | What is there |
|---|---|
| `fine` | large houses with room around them, trees and ponds |
| `ordinary` | houses of all sorts, neither rich nor poor, with a small square here and there |
| `poor` | small houses crowded together |
| `old` | narrow lanes with towers here and there |
| `shops` | grand houses with shops among them, the head offices of merchants at their squares |
| `market` | stalls on squares and between the houses |
| `pleasure` | many inns, an arena, garden houses |
| `works` | yards, sheds and factories |
| `harbour` | a quay along the water with jetties and boats, storehouses |
| `station` | where travellers and goods set out: a posting house or a railway station at a wide square, stables, inns and stores |
| `government` | a palace and a town hall at wide squares |
| `temples` | temples and cathedrals on lawns |
| `learning` | schools and libraries among trees |
| `military` | houses in rows, barracks and a keep at their drill grounds |
| `gardens` | lawns, woods, ponds and garden houses |
| `farms` | fields with single houses, a mill |
| `ruined` | ruins that trees grow in, and a few huts |

- **Two quarters mix** where they meet: the border goes in and out, and some of each is on the other side. `quarters` of `closerCells` has for each cell the one that it looks like.
- **The first large building** of a kind stands in the middle of the quarter, and a large quarter has more of them. None is in the way of a street, of the water or of something in `towns` that has a look, none stands beside one of the `buildings`, and one of the `spots` that would be on it goes beside it.
- `isQuarterKind` says whether a word is one of `QUARTER_KINDS`.
