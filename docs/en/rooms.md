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

- A floor with many rooms gets a corridor. A house with several floors gets a stairwell, at the same place on each that [no stairs](#ways-between-rooms) are told to. Both are in the plan with `id: null`; tell of one yourself, and it has your `id`.
- The way in is on the ground floor: by the `entrance`, or else the hall, the living room, the shop or the bar. A house with an `airlock` has it there, and one that begins with a `courtyard` is entered through that.
- The same settings give the same plan, in every browser.
- Things differ from house to house: beds, rugs and sofas in their colours and patterns, tables in what is on them, cars in what they are. A garage has its gate where there is room for it, and what stands in it faces that.
- In every style a few jokes hang on the walls. `noJokes` [leaves them out](#on-a-page).

## The kinds of rooms

There are 32, in `ROOM_KINDS`, and `isRoomKind` says whether a word is one of them. `room` is for what is none of the others.

<img src="../room-kinds.png" width="868" alt="Each of the 32 kinds of room with its name, in styles that it is often in: halls, bedrooms, shops, a forge, a laboratory, a shrine, a cell, a courtyard and others.">

`ROOM_SUBJECTS` in `pixel-hexmap/prompt` says of each kind what it is, for a language model that is to pick one. A model can also [read all the rooms from a text](models.md#a-house).

## What stands in a room

A room has what one of its kind mostly has. Give it `things`, and it has just those, and is as large as they need.

<!-- examples/rooms.ts#things -->
```ts
import { missingIn } from 'pixel-hexmap/rooms';

const diner = housePlan({
  rooms: [
    {
      id: 'Dining room', kind: 'dining', things: [
        { what: 'table', count: 3, seats: { what: 'chair', count: 4 } },
        { what: 'table', seats: { what: 'sofa', count: 2 }, at: 'window' },
        { what: 'counter', seats: { what: 'stool', count: 3 } },
        { what: 'screen' },
        { what: 'plant', count: 2 },
      ],
    },
    { id: 'Kitchen', kind: 'kitchen' },
  ],
  style: 'modern',
});
const missing = diner.floors[0].rooms.flatMap(missingIn);   // empty: there is room for all of it
```

<img src="../told-rooms.png" width="488" alt="The dining room of the example in four styles: the same tables, sofas, counter, screen and plants, with the furniture of each style.">

| Setting | What it does | When left out |
|---|---|---|
| `what` | What it is, one of the 55 `THING_NAMES`, such as `bed`, `table`, `hearth` or `vehicle` | |
| `count` | How many of it there are | 1 |
| `seats` | What people sit on at each table, desk or counter, one of `SEAT_NAMES`, and how many | what is mostly there |
| `at` | `window` is by an outside wall, `wall` by the one in the back, `corner` and `middle` what they say. What has its back to a wall, such as a bed or a shelf, stays by the one in the back but for `middle` | where it mostly stands |

- The style decides how a thing looks: a `hearth` is a firepit in the east, and a `vehicle` is a cart, a car or a rover.
- `other` is for what has no name of its own. It is not drawn.
- A room gets up to twice as wide and as deep as others of its kind. `missingIn` says what still has no place in it: that and `other`, and seats that no table is long enough for. 200 things are the most that a room shows, a table with its seats being one.
- An empty list is an empty room. In a stairwell there is room for the stairs alone.

## How large a room is, and where

The rooms find their places by themselves. Say it where you know better:

<!-- examples/rooms.ts#places -->
```ts
const manor = housePlan({
  rooms: [
    { id: 'Hall', kind: 'hall', size: 120, side: 'front' },
    { id: 'Kitchen', kind: 'kitchen', side: 'back' },
    { id: 'Pantry', kind: 'storage', beside: 'Kitchen', side: 'right' },
    { id: 'Library', kind: 'library', side: 'left' },
    { id: 'Bedroom', kind: 'bedroom', floor: 1 },
  ],
  seed: 1,
});
const upstairs = drawFloor(manor, 1, { around: 'street' });
```

<img src="../room-places.png" width="664" alt="The manor of the example in a street: the hall is in the front, the library on the left, the kitchen at the back with the pantry to the right of it. On the floor above, the roof of the ground floor is seen around the bedroom.">

| Field | What it says |
|---|---|
| `size` | About how many square metres the room has: from the least for its kind to twice the largest on each side |
| `side` | On which side of the house it is: `front`, `back`, `left`, `right`, `middle`, or `north`, `east`, `south`, `west`. The front is in the south |
| `beside` | The `id` of a room that it is to lie next to, with a door or without. `side` is then a side of that room |

- `side` and `beside` are wishes: a room that cannot be there lies somewhere else. So are they for the `middle`, which the largest room mostly has.
- `beside` takes a room of the same floor. For one of another floor it says nothing, and neither does the `side` with it.
- What is told of [ways](#ways-between-rooms) goes before both: a room has its door or its stairs first.
- A corridor of another `size` is longer or shorter, and no broader. A stairwell has one size, and a room with stairs is large enough for these.
- `size` goes before `things`: what has no place in a small room is in what `missingIn` gives.
- They count when a room gets its place. One that has it in `before` stays as it is.

## Ways between rooms

Where you say nothing, the doors are where they have to be to get everywhere. Say what is between two rooms with `joins`, and which room one gets in from with `inside`.

<!-- examples/rooms.ts#joins -->
```ts
import { missingWays } from 'pixel-hexmap/rooms';

const lair = housePlan({
  rooms: [
    { id: 'Shop', kind: 'shop' },
    { id: 'Workshop', kind: 'workshop', joins: [{ to: 'Shop', by: 'arch' }] },
    { id: 'Office', kind: 'office', joins: [{ to: 'Shop', by: 'door' }, { to: 'Hideout', by: 'stairs' }] },
    { id: 'Bedroom', kind: 'bedroom', inside: 'Office' },
    { id: 'Hideout', kind: 'meeting', floor: -1 },
    { id: 'Strongroom', kind: 'vault', floor: -1, joins: [{ to: 'Hideout', by: 'heavy_door' }] },
  ],
  seed: 2,
});
const apart = missingWays(lair);   // empty: each pair has its way
```

<img src="../joined-rooms.png" width="568" alt="The house of the example: on the ground the workshop is open to the shop, and the bedroom has its only door to the office, where steps go down. Under it the strongroom has an iron door to the hideout, where the steps come up.">

| `by` | What there is |
|---|---|
| `door` | A door |
| `heavy_door` | One of iron, such as of a vault or a cell |
| `arch` | An opening without a door, with some wall left |
| `open` | No wall at all: two parts of one large room |
| `stairs` | Stairs, for two rooms of floors next to each other |

- Tell it in one of the two rooms; what comes first counts. Between rooms of two floors there are stairs whatever you write, and between two of the same floor `stairs` is a door.
- A room that is `inside` another has no other door, but for those that are told, and nobody comes into the house by it. It gets one more only where a room could not be reached without. A garage has its gate and an airlock its hatch all the same.
- To be `inside` a room of another floor is to have stairs to that. It bars no doors on its own floor.
- The stairs are in both rooms, at the same place of the two floors. A floor that stairs lead to needs no stairwell.
- Not all can be had: three rooms of a floor that are all joined seldom lie beside each other, and one room has walls for five or six others at most. `missingWays` says which are not there. One gets to every room all the same.
- With `before`, two rooms that are joined later get their door if they lie beside each other, and stairs if they lie over each other. Nothing is moved for that, and a new door goes beside the stairs that there are.

## Ways out of the house

What leads to another place is told with `exits`: `to` is your own id for that place, and the way is drawn in the room. The front door is none of these; the house has one by itself.

<!-- examples/rooms.ts#exits -->
```ts
import { exitAt } from 'pixel-hexmap/rooms';

const tavern = housePlan({
  rooms: [
    { id: 'Taproom', kind: 'bar' },
    { id: 'Kitchen', kind: 'kitchen', exits: [{ to: 'alley', by: 'door' }] },
    { id: 'Cellar', kind: 'storage', floor: -1, joins: [{ to: 'Kitchen', by: 'stairs' }], exits: [{ to: 'old mill', by: 'tunnel' }, { to: 'sewers', by: 'stairs' }] },
  ],
  seed: 3,
});
const found = exitAt(tavern.floors[0], { x: 70, y: 10 });   // the way out at a point: { room: 'Cellar', to: 'old mill' }, or null
```

<img src="../ways-out.png" width="702" alt="On the ground the kitchen of the tavern has a door of its own to the outside. The cellar has a dark opening in the wall in the back and a hole in the floor with a ladder. The hold of a ship has two docks with a collar around them.">

| `by` | What there is |
|---|---|
| `door` | A door in an outer wall, or a gate in the fence of a courtyard |
| `tunnel` | An opening in the wall in the back |
| `stairs` | A hole in the floor with a ladder in it |
| `dock` | An iron door in an outer wall, with what a craft is made fast to |

- A room can have several, and a room on any floor can. Each place is told once for a room.
- `exitAt` tells which way out a point of the plan is on, and of which room. It does not know what is [hidden](#on-a-page): the ways out of such a room are not drawn, so look at `room` before you follow one.
- Where there is no wall in the back, or none of it is free, a `tunnel` is a hole in the floor.
- A room with others on all sides has no outer wall for a door, and a stairwell no floor for a hole. `missingWays` has such a way out with `isExit: true`.
- They do not count as a way into the house, and a door never leads to the courtyard of the house itself.

## A house that grows

Keep the plan, as JSON for example, and give it back as `before`. Every room that is in both stays where it is, as large as it is and with its things. New ones are put around them.

<!-- examples/rooms.ts#grows -->
```ts
const larger = housePlan({ rooms: [...rooms, { id: 'Pantry', kind: 'storage' }], before: inn });
```

- A new door can take the place of something that stood there. If that was what the room is for, such as the bed of a bedroom, the room is furnished anew.
- A room with another list of `things` keeps what is still in it and gets the rest. A table with other seats stays near to where it was.
- A room that is left out of `rooms` is gone, and its place with it.
- A room with another `kind`, and all of them with another `style`, stay in place and are furnished anew. Only a room that becomes the stairwell, was it, or lies where the stairwell has to go can get another place.

`readHousePlan` reads a plan that you kept in a file or a store. It gives null where that is none, so that a broken one does not stop your page:

<!-- examples/rooms.ts#kept -->
```ts
import { readHousePlan } from 'pixel-hexmap/rooms';

const kept = JSON.stringify(larger);
const again = readHousePlan(JSON.parse(kept));   // null where it is no plan
```

## Moving a room

`moveRoom` gives the plan with a room somewhere else, for a player who drags it. `to` is where its upper left corner is to be, in the pixels of the plan.

<!-- examples/rooms.ts#moves -->
```ts
import { moveRoom } from 'pixel-hexmap/rooms';

const pantry = larger.floors.flatMap(floor => floor.rooms).find(({ id }) => id === 'Pantry')!;
const moved = moveRoom(larger, 'Pantry', { x: pantry.x + 160, y: pantry.y });
```

- It lies within two metres of `to`, against another room if one is that near, and stays there when the house grows. One that is dropped more than 20 metres from the house comes to lie that far from it.
- Rooms that it is dropped on go elsewhere, as large as they are and with their things, and those `inside` it go with it. Others stay, with a short corridor where there would be no way. Where even that is not enough, the room stays nearer to where it was: one gets to every room after each move.
- A room with [stairs](#ways-between-rooms) goes as near to `to` as it can without losing them: a part of it is always over the room that they lead to. One that is moved away from a room that it was joined to has no door to that any more, and `missingWays` says so.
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

`west` and `north` of a picture are where its upper left corner is in the plan. `roomAt` tells which room a point is in. Around an upper floor you see the roofs of those under it.

| Mark | What it shows |
|---|---|
| `here` | The room that somebody is in: it is lit, with a golden frame |
| `hidden` | Rooms of which nothing shows: they are black. Write no name on them either |
| `chosen` | The room that is picked: a white frame |
| `around` | What is around the house, one of `AROUNDS`: `grass`, `street`, `earth`, `water` or `space`. When left out it is what is usual for the style. A cellar has earth around it, but in water and in space |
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
- Where a thing stands can only be told by `at`, not to the pixel. Nor can its colour or what lies on it.
- A room that is dropped far from the others is a building of its own, with its own door. On an upper floor it has none.
- A plan holds the names, the places and the looks of things, which later versions still draw.
