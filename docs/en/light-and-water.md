# Day, night, fog and water

English | [繁體中文](../zh-TW/light-and-water.md) | [All guides](README.md)

## Day, night and fog

A filter is a colour laid over a map: `opacity` says how much it hides, from 0 to 1. Without `cells` it lies over the whole map, with them over those cells alone, and fades out into the ones beside them. In a list the first is at the bottom.

<img src="../filters.png" width="1548" alt="A walled city at dawn, noon, dusk and night, when its windows are lit, then in fog by day and by night, with a red region around it, and at night in the infernal style, where the windows burn.">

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

<img src="../fog.png" width="876" alt="A part of the island in fog: bright near where somebody stands, darker where they were before.">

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

`keepClear` keeps the middle of cells free, for a marker of your own that stays where it is, such as the name of a place. Draw a marker that moves on top of the picture instead, or the houses step aside wherever it goes. From far away it also takes the small picture away that [`HexView`](on-a-page.md#large-maps) has over a town there.

### What shines at night

A filter with `lights`, from 0 to 1, lets what shines on the map show through: the night has 1, dusk about half. Around a light the filter gives way, and the walls and the ground nearby have their own colours again. The windows of cities, their signs, lava and fireflies shine from the start. In a recipe `shines` says what does; by day it changes nothing.

| Field | |
|---|---|
| `shines` of `pixels` | a colour for each of the characters that are lit, such as those of windows: `{ g: '#ffc96b' }` |
| `shines` of another shape | its colour at night; a `peak` and a `mound` do not shine |
| `lamp` and `shines` of a `large` `bridge` | the colours of [its lamps, and of its edges and cables](own-looks.md#a-bridge-of-your-own) |
| `lamp` of a `ferry` | the colour of [its lamps and its windows](own-looks.md#a-ferry-of-your-own) |
| `ground.shines` | `true` for a ground that shines in its own colours, as lava does |
| `buildings.shines` | the colours of the lit windows of a city, up to 12; those of `windows` without it |
| `lit` of one of `ground.layers` | the colour the pattern has instead of its `color` once `lights` are at half or more, as the neon on the waves of `cyberpunk`; it does not shine, and the night lies over it |

`filterSprite` puts filters over a single picture, such as one of [a place](places.md): draw it, filter it, then give it its edge with `outlined`, which stays bright. The glow makes the picture larger, and its `rim` with it.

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
- `paintMap`, `filterSprite` and a picture that is saved have no HDR. Neither has the WebGL canvas of a [game engine](engines.md): lay the canvas of the lights over that of the engine on the page, and move and scale it with the camera.
- The light is added to the page by colours stronger than their alpha. Chrome does add them, but the specification leaves open what a browser does there, so a later one could show the lights otherwise.

### From 0.4

`shades` and `SHADES` are gone. Cells that were `faded` get `FILTERS.remembered` once, those that were `old` twice, as `lastSeen` does above. Water now moves in every cell that was seen. Many names are others now; the [changelog](../../CHANGELOG.md) has each of them beside the one it had.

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
