# Places

English | [繁體中文](../zh-TW/places.md) | [All guides](README.md)

`drawPlace` gives a small picture for a place on the map: a lighthouse, a mine, a bridge. There are 42 kinds, in `PLACE_KINDS`, and `isPlaceKind` says whether a word is one of them.

<img src="../places.png" width="936" alt="A picture of each of the 42 kinds of place, with its name, a town in each of the other styles, and a lighthouse in ruins, as a dark shape and with a white edge.">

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
