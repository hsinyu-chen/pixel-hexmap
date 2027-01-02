# Maps on a page

English | [繁體中文](../zh-TW/on-a-page.md) | [All guides](README.md)

## Clicks and changes

`cellAt` says which cell a point is in, and `centerOf` where the middle of a cell is, both in cells. After a change call `show` again with a new scene: it finds what differs and paints only that, piece by piece, so that the page stays responsive. A newer `show` ends the one before. This goes on from [the example with moving water](light-and-water.md#moving-water).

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

[`examples/gestures-camera.ts`](../../examples/gestures-camera.ts) does the same with a camera of its own, buttons on the map and strokes that can be switched on, and a function for a small map that leaves the fingers to the page around it.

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

A map of thousands of cells on a side is not made whole to be looked at. A `CellSource` is one that gives its cells a part at a time: `cols`, `rows` and `looks` as a `HexMap` has them, and `cellsIn(part)`, the cells of a rectangle of it by `row * cols + col` from its own corner, at once or later. They can be made when they are asked for, as here, or come from a worker, a database or a server. This goes on from the first example of [the land from close up](closer.md).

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

- A cell has the terrain that most of it has, each number in `looks` counted by itself. `closerWorld` has the same land under several numbers, such as a forest of the `map` it was given and a small one in a meadow, so a few cells show a land that there is less of than of another. Rivers, roads, bridges, walls and gates are there wherever they go through, as whole as they were and one cell wide, or more where they were wider than `by`, and a ferry wherever there is one. A `small` wall, gate, track or ferry does not count: these are the wall around a [group of buildings](cities.md#groups-of-buildings), a lane among [homes](cities.md#homes) and a jetty in a harbour. In front is the gate, then the ferry, houses, the road and the bridge, the river and the wall.
- Houses show where they are a third of a cell, and in a cell that has more of them than any beside it, so that a village can still be found. Of several side by side it may be only the largest, and a small walled town can be no more than its gate from very far away.
- It is unseen where more than half of it is. So make it from all cells, and lay the fog over it after that.
- A part is the same whichever others are asked for. It asks the source for parts of 256 × 256 cells, counted from the corner of the map, four at once at most each time, and keeps none of them, so memory is no matter however large the map is. What takes long to make you keep yourself, as `keeping` does, which never drops anything.
- `partsUnder(part)` are the parts that one is made from. With a key for each of those, such as the job of `closerWorld`, a key for it is made of all of them, `by` and the part itself, as many parts can be made from the same ones: when a town changes, the parts above it have another key, and all others are still good. Keys that are to last, in a database, are better a hash of these long texts, and need `looks` in them too, as what kind each look is decides what shows.

### Very large maps

`HexView` also shows a map that nobody has whole. In place of a `HexMap` it takes `levels`, the same land in cells of several sizes, each a [`CellSource`](#maps-made-a-part-at-a-time): from close up to the farthest, a cell of each 3, 5, 7 or so on cells of the one before across. It asks for the cells of what is in sight as they are needed, and keeps those used last. `box` and `sheet` are as [above](#large-maps), `settings` are those of [`closerWorld`](closer.md) and `map` is the map in them, and the element is as large as the first of the `levels`:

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
- What takes long to make belongs in [a worker](closer.md), and is best kept in a database under a key, as `keeping` keeps it in memory: each source is asked for parts of 256 × 256 cells counted from the corner, four at once at most, and for one again that was not in sight for long.
- `renew(part)` tells that a part of the first source is another now. Its cells are asked for again, and those of the farther sources that go by them. What is there stays until something else is painted, and only what differs is painted anew. Call it as often as you like, also when a rough answer has become a better one.
- Where a source fails, or gives something that is no part of the map, what is farther away stays in sight and the rest goes on. `show` rejects with the first error, and the part is asked for again when it comes into sight anew or is renewed. Once `show` is through, `reportError` tells the first error after each `show` and each change of the filters over some cells; an `AbortError`, which says that you called it off yourself, is not told of.
- A filter over some cells is a `PartFilter` here: its `cells` is a function that gives a 1 or a 0 for each cell of a part of one of the `levels`, at once or later. It is asked once for each part, and again when that is renewed or was not in sight for long. Make a new function to change it: the filter before stays wherever the new one has no answer yet. Land that comes or changes and the filters over it wait for each other for up to a second, so that nothing shows which a filter hides; where that takes longer or fails the land is shown with the filter before, or without any; `show` rejects for that too. One with a list of `cells` is left out over `levels`, and a `PartFilter` over a `HexMap`.
- Towns have no small pictures over them, and there is no `keepClear` and no `gridLines`. `towns` of `closerWorld` tells where each is, so that you can put marks of your own there, as above, and hide them from close up.
