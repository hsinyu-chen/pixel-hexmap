# Rooms inside houses

English | [繁體中文](../zh-TW/rooms.md) | [All guides](README.md)

`pixel-hexmap/rooms` draws what is inside a house, seen from above, floor by floor: an inn, a home, a school, a ship. You tell which rooms there are. Where they lie, their doors, windows and things are made up, and stay as they are when more rooms come.

<img src="../rooms.png" width="846" alt="The same inn in each of the 14 styles: a hall with tables, a bar, a kitchen and a storeroom, with their doors, windows and furniture.">

## A house

Each room has an `id`, which is your own name for it, and a `kind`. `floor` is 0 on the ground, 1 above that and -1 under it.

<!-- examples/rooms.ts#house -->
```ts
import { drawFloor, housePlan, type HouseRoom } from 'pixel-hexmap/rooms';

const rooms: readonly HouseRoom[] = [
  { id: 'Taproom', kind: 'hall' },
  { id: 'Counter', kind: 'bar' },
  { id: 'Kitchen', kind: 'kitchen' },
  { id: 'Blue room', kind: 'bedroom', floor: 1 },
  { id: 'Red room', kind: 'bedroom', floor: 1 },
  { id: 'Cellar', kind: 'storage', floor: -1 },
];
const inn = housePlan({ rooms, style: 'medieval', seed: 5 });
const { pixels } = drawFloor(inn, 0);
```

`housePlan` lays out the rooms, and `drawFloor` draws one floor. A picture has 16 pixels to a metre: enlarge it by a whole number, 2 or 3, without smoothing.

| Setting | What it does | When left out |
|---|---|---|
| `rooms` | The rooms of the house | |
| `style` | One of the [styles](terrain.md#styles) of maps: it changes walls, floors and things | that of `before`, or `medieval` |
| `seed` | Houses with the same rooms differ by it | that of `before`, or 0 |
| `before` | The plan that there was, for [a house that grows](#a-house-that-grows) | |

- A floor with many rooms gets a corridor. A house with several floors gets a stairwell, at the same place on each. Both are in the plan with `id: null`; tell of one yourself, and it has your `id`.
- The way in is on the ground floor: by the `entrance`, or else the hall, the living room, the shop or the bar. A house with an `airlock` has it there, and one that begins with a `courtyard` is entered through that.
- The same settings give the same plan, in every browser.
- Things differ from house to house: beds, rugs and sofas in their colours and patterns, tables in what is on them, cars in what they are. A garage has its gate where there is room for it, and what stands in it faces that.
- In every style a few jokes hang on the walls. `noJokes` [leaves them out](#on-a-page).

## The kinds of rooms

There are 32, in `ROOM_KINDS`, and `isRoomKind` says whether a word is one of them. `room` is for what is none of the others.

<img src="../room-kinds.png" width="868" alt="Each of the 32 kinds of room with its name, in styles that it is often in: halls, bedrooms, shops, a forge, a laboratory, a shrine, a cell, a courtyard and others.">

`ROOM_SUBJECTS` in `pixel-hexmap/prompt` says of each kind what it is, for a language model that is to pick one.

## A house that grows

Keep the plan, as JSON for example, and give it back as `before`. Every room that is in both stays where it is, as large as it is and with its things. New ones are put around them.

<!-- examples/rooms.ts#grows -->
```ts
const larger = housePlan({ rooms: [...rooms, { id: 'Pantry', kind: 'storage' }], before: inn });
```

- A new door can take the place of something that stood there. If that was what the room is for, such as the bed of a bedroom, the room is furnished anew.
- A room that is left out of `rooms` is gone, and its place with it.
- A room with another `kind`, and all of them with another `style`, stay in place and are furnished anew. Only a room that becomes the stairwell, was it, or lies where the stairwell has to go can get another place.

## Moving a room

`moveRoom` gives the plan with a room somewhere else, for a player who drags it. `to` is where its upper left corner is to be, in the pixels of the plan.

<!-- examples/rooms.ts#moves -->
```ts
import { moveRoom } from 'pixel-hexmap/rooms';

const pantry = larger.floors.flatMap(floor => floor.rooms).find(({ id }) => id === 'Pantry')!;
const moved = moveRoom(larger, 'Pantry', { x: pantry.x + 160, y: pantry.y });
```

- It lies within two metres of `to`, against another room if one is that near, and stays there when the house grows. One that is dropped more than 20 metres from the house comes to lie that far from it.
- Rooms that it is dropped on go elsewhere. Others stay, with a short corridor where there would be no way.
- The stairwell stays where it is when a room is dropped on it. It can be moved as well, which moves it on every floor.

## On a page

The picture has no names in it: write them over it yourself. The middle of the foot of each room is kept free for that, as far as its furniture allows, 44 pixels wide and 14 high before you enlarge it.

<!-- examples/rooms-page.ts#page -->
```ts
import { putPixels } from 'pixel-hexmap/draw';
import { drawFloor, roomAt } from 'pixel-hexmap/rooms';

const SCALE = 3;
const hidden = ['Kitchen'];   // say, since nobody has been there yet
const ground = plan.floors.find(({ floor }) => floor === 0)!;
const frame = document.createElement('div');
frame.style.cssText = 'position: relative; width: max-content';
const canvas = document.createElement('canvas');
canvas.style.cssText = 'display: block; image-rendering: pixelated';
frame.append(canvas);
document.body.append(frame);

function show(chosen?: string): void {
  const { pixels, west, north } = drawFloor(plan, 0, { here: 'Taproom', hidden, chosen });
  [canvas.width, canvas.height] = [pixels.width, pixels.height];
  canvas.style.width = `${pixels.width * SCALE}px`;
  putPixels(canvas, pixels, 0, 0);
  canvas.onclick = ({ offsetX, offsetY }) => show(roomAt(ground, { x: west + offsetX / SCALE, y: north + offsetY / SCALE })?.id ?? undefined);

  for (const name of frame.querySelectorAll('span')) name.remove();
  for (const { id, x, y, width, height } of ground.rooms) {
    if (id === null || hidden.includes(id)) continue;   // null is a corridor or a stairwell that you did not name
    const name = document.createElement('span');
    name.textContent = id;
    name.style.cssText = `position: absolute; left: ${(x - west + width / 2) * SCALE}px; top: ${(y - north + height - 2) * SCALE}px;
      transform: translate(-50%, -100%); padding: 0 6px; background: #1a1410d9; color: #fff; font-size: 14px; white-space: nowrap; pointer-events: none`;
    frame.append(name);
  }
}
show();
```

`west` and `north` of a picture are where its upper left corner is in the plan. `roomAt` tells which room a point is in.

| Mark | What it shows |
|---|---|
| `here` | The room that somebody is in: it is lit, with a golden frame |
| `hidden` | Rooms of which nothing shows: they are black. Write no name on them either |
| `chosen` | The room that is picked: a white frame |
| `noJokes` | Rooms without jokes on their walls, or `true` for all: for a room where nothing is to smile about |

## Lights brighter than white

On a screen with HDR turned on, lamps, fires, screens, neon and lava shine brighter than the white of the page. `FloorLights` draws them on one more canvas, right above the picture and as large:

<!-- examples/rooms-hdr.ts#hdr -->
```ts
import { FloorLights, drawFloor } from 'pixel-hexmap/rooms';

const glow = document.createElement('canvas');
glow.style.cssText = 'position: absolute; inset: 0; width: 100%; height: 100%; image-rendering: pixelated; pointer-events: none';
canvas.after(glow);   // over the picture, under the names

const lights = new FloorLights();
lights.show(drawFloor(plan, 0, { here: 'Taproom', hidden: ['Kitchen'] }));   // again with each picture that you show
await lights.setHdrLights(glow);
```

- `setHdrLights` is the same as that of maps: the [guide to light](light-and-water.md#lights-brighter-than-white) says which screens and browsers show it, and why to let people turn it off.
- `lights` of a picture has what shines of it, in its own colours, for a page that does something else with them.

## Limits

- Rooms are rectangles. There are no round towers, caves or hulls of ships.
- Things cannot be told one by one: the kind of a room and the style decide.
- A room that is dropped far from the others is a building of its own, with its own door. On an upper floor it has none.
- A plan holds the names, the places and the looks of things, which later versions still draw.
