# Changelog

From 1.0 on the format of maps and looks and the functions change only with a new major version. How something is drawn can change with a minor one, which is written here.

## 1.24.2

- What is higher than the wall of a `hidden` room, such as the mirror over a sink, is not seen behind it any more.

## 1.24.1

- Three hours by carriage in a setting, which models write as 0.125 of a day, a whole one with the night, are 15 km and no longer 5: a day on foot, by carriage or on horseback has 8 hours on the road.
- A ship that the setting has on a lake, and says no more of, is out in the middle of that, or half way there where another is in the middle. It was at the shore, as a village there is.

## 1.24.0

- `worldMap` has the sea right beside each place that is `bySea`, in the next cell, and no longer a few cells away from most of them; where a map has such places, its coast is another than before. A map without them is the same. `not-by-sea` tells of one that the sea is not right beside, and no longer only of one more than five cells off.
- A place of a world can be `byLake`: the nearest lake comes up to it, or a small one of its own where none is near. It can also be `afloat`, as a ship is, and is then on the water. The sea for one that is `bySea` comes in over the nearest edge where no side of the map has it. [More](docs/en/random-maps.md#a-world-that-is-known-already).
- `worldPrompt` has `ship` among the kinds of places, for one that is out on the water, which becomes a `spot` that is `afloat`; `toldFromAnswer` has one that the answer puts at no water, such as a ship among the stars, as a `landmark`. A place that the setting has `by` a `lake` is `byLake`.
- `pixel-hexmap/prompt` exports `USUAL_OFF`: how far one place is from another where nobody says it, by how far it is across the map.
- A `HexView` no longer reports an `AbortError` as an error that nobody caught: a source or a filter that is called off while the map is there says with it that something else is on its way.

## 1.23.0

- `scopePrompt` has every town and village of a map with towns on it as a place, never as a land, and whatever one finds in a town `inside` of its town: also where the setting does not say of which, for which there is the new `guessed` of `PlannedScope`, the names of those that the model put where they most likely are. An object of the type `PlannedScope` that you make yourself in TypeScript needs one. [More](docs/en/models.md#a-world).
- The answer to it has up to 30 names `inside` a place, which were 12.

## 1.22.0

- `worldPrompt` asks of each place which of the lands it is in, or `none`, and `toldFromAnswer` has it as the new `in` of a place: the name of a land, null for none of them, and left out where the answer does not say. `worldFromTold` puts a place with an `in` into that land as far as its `where` lets it: what that has words for stands, up to two radii from the middle of the land, and a place that nobody says more of is in the land and no longer just anywhere. So the capital of a country is in that country. An island goes out to the places that are in it where the next one leaves it the room. A table without an `in` gives the same world as before. [More](docs/en/models.md#a-world).

## 1.21.0

- `manor`, a new kind of place in a `World`: one large house to live in, which looks like the `manor` of the style. [More](docs/en/random-maps.md).
- `worldPrompt` lets a model say that a place is a `manor` or a `large_building`, such as a monastery or a school on its own. A `castle` is now told as a castle, a fort or another stronghold, where it stood for any large building before. Both other kinds are drawn without a change to a map that you keep.
- In TypeScript a `Record` or a `switch` that has to have every `WorldPlaceKind`, or every key of `SITES`, needs these.

## 1.20.1

- A quarter whose middle lies outside of the houses no longer stops the whole city. In one that goes by `life` that was an error since 1.17.0, for a market, a harbour and all other kinds with groups of buildings. Such a quarter has its group at the houses beside it, where there are any.

## 1.20.0

- A room of `housePlan` can be told what stands in it: `things`, such as four tables with four chairs each, a hearth and a counter. It has just those, in the look of its style, and is as large as they need. `missingIn` says what has no place. With `before`, a changed list moves nothing that is still in it. [More](docs/en/rooms.md#what-stands-in-a-room).
- Rooms can be told how they are joined: `joins` puts a door, one of iron, an arch, no wall at all or stairs between two of them, and `inside` is the one room that one gets into another from. Stairs stand in the two rooms that they lead to, and a floor that has them needs no stairwell. `missingWays` says what could not be had. [More](docs/en/rooms.md#ways-between-rooms).
- `size`, `side` and `beside` say how large a room is and where: 120 square metres, in the front, to the right of the kitchen. [More](docs/en/rooms.md#how-large-a-room-is-and-where).
- Around an upper floor the roofs of those under it are seen, where it was the ground before. `around` of `drawFloor` is for a house that is in a street, in water, among the stars, on grass or in the earth, whatever its style is.
- `exits` of a room lead to other places: a door, an opening in the wall, a hole in the floor with a ladder, or a dock. `exitAt` tells which one is at a point of the plan. [More](docs/en/rooms.md#ways-out-of-the-house).
- `housePrompt`, `houseFromAnswer` and `roomsFromTold` of `pixel-hexmap/prompt` have a language model read the rooms of a house from a text that tells of it, with what the text says of their furniture, size, place, joins and ways out. [More](docs/en/models.md#a-house).
- `moveRoom` leaves no room without a way to it, which could happen on the floors above and with one that was dropped far from the house: that stays nearer now. Those `inside` a room go along with it, and a room that has to go out of the way stays as large as it is and has its things.
- There are 13 pieces more, such as a corner sofa, a long table for many and stairs. In TypeScript a `Record` or a `switch` over `PieceName` that has to have every one needs these.
- `readHousePlan` reads a plan that was kept, and gives null for what is none. [More](docs/en/rooms.md#a-house-that-grows).

## 1.19.0

- The levers in the `life` of a city change the houses in a quarter with a `kind` as well, which hardly changed before: more `disorder` brings shacks and ruins to a market or a harbour, and more `wealth` better homes. It stays of its kind, with its squares and its large buildings. [More](docs/en/cities.md#life). A city without levers has the same cells as before. All that [`closerCells`](docs/en/closer.md) made and you keep is made anew, as its jobs have another `version`.

## 1.18.0

- `pixel-hexmap/rooms`, a new entry, draws the inside of houses, floor by floor, in all 14 styles. `housePlan` lays out the rooms that you tell of, of 32 kinds, with their doors and furniture, and `drawFloor` draws a floor and marks the room that somebody is in and the one that is picked, and hides those that are not to show. Furniture and cars come in several looks, jokes hang on some walls, and `noJokes` leaves those out. [More](docs/en/rooms.md).
- `FloorLights` of `pixel-hexmap/rooms` makes lamps, fires, screens and neon inside a house brighter than white on a screen with HDR, as `setHdrLights` does on a map. [More](docs/en/rooms.md#lights-brighter-than-white).
- A house can grow: with the plan that there was as `before`, each of its rooms stays where it is, as large as it is and with its things. `moveRoom` puts a room somewhere else, and others out of its way. [More](docs/en/rooms.md#a-house-that-grows).
- `ROOM_SUBJECTS` of `pixel-hexmap/prompt` has what a model is told of each kind of room.
- The schemas of `worldPrompt` and `townPrompt` have room for any size of a land or a lake and any number of bridges. A model that is held to the schema by a grammar cannot go past its `maximum`, so a size of 12000 was written as 1200. What reads the answer brings them down to the most there is; more than 50 bridges are 50 and no longer none at all.

## 1.17.0

- The lanes of a `city` are paved, in each style in its own way, such as cobbles, flagstones or asphalt with a kerb, and no longer look like the ground that the houses stand on. `lanes` of the `buildings` of a recipe does it for a city of your own. [More](docs/en/own-looks.md#a-look-of-your-own).
- The rough picture that a view shows at once is about as bright as the map where that has a `city`, seen from far away; it was darker.
- `villas`, a 31st kind of terrain: the homes of the rich, each on a plot of its own with a yard before and behind the house, in every style. Maps without it look as before. In TypeScript a `Record` or a `switch` over `TerrainKind` that has to have every kind needs this one. [More](docs/en/terrain.md#villas).
- `plots` in a recipe has pictures of whole plots that lie in rows beside each other. [More](docs/en/own-looks.md#a-look-of-your-own).
- A city in `closerWorld` can have a `life`: levers for wealth, crowding, bustle, disorder and grime, each from -1 to 1, for the whole city or for a circle in it. What stands in each ward and what its houses are follows from these. [More](docs/en/cities.md#life).
- A quarter can have a `zone` in place of a `kind`, one of the 10 `QUARTER_ZONES`, such as `homes`, `trade` or `industry`: what life is like there tells which kinds are in it. `isQuarterZone` says whether a word is one. [More](docs/en/cities.md#quarters).
- A quarter with a `kind` or a `zone` can have a `size`, as far as it goes. What is past it is in no quarter: `quarters` of `closerCells` is -1 there, and `insideByQuarter` of `closerTown` leaves it out.
- A city with any of these has groups of buildings: a large one in the middle of a quarter with a `kind` or a `zone`, and small ones here and there, such as a school with its library around a lawn or a keep inside a wall, each with a street to it. One of the `buildings` that is what the main one would be stays where it is, and the group lies around it. [More](docs/en/cities.md#groups-of-buildings).
- The homes of such a city go by how rich and how crowded it is: villas in their gardens, houses that stand alone, rows of grand houses, terraces, huts and narrow lanes, and little by little from one to the other. They differ from ward to ward, there are no small houses in even rows, and lanes run among those that stand by themselves. [More](docs/en/cities.md#homes).
- Such a city has ferries of its own, where a river is between two lively banks and the way over the nearest bridge is long. [More](docs/en/cities.md#ferries).
- `fartherSource` leaves out a `wall`, a `gate` and a `track` that are `small`, as it does a `small` `ferry`.
- A town in `closerWorld` can have a `painting`: cells that you painted by hand, a letter for each, that lie over everything else there, and where the things of the town are on it. [More](docs/en/cities.md#painted-by-hand).
- A city without any of these has the same cells as before, and its jobs are the same, so cells that you keep stay good.
- Cities have a guide of their own, [Cities](docs/en/cities.md), which the kinds of quarters are in now.

## 1.16.1

- `fittedScope` makes a map of one town one of the world where the setting says of something on it that it is farther off than such a map goes, which left that off the map. Its `askedUnit` has the unit that the model was asked for, by which `toldFromAnswer` reads the answer. Distances that the model has guessed are no reason for it.

## 1.16.0

- A place of `worldMap` can be a `bridge`, with a `size` or as large as the road over it: it stands in the nearest river, and the roads on both banks go on to it. `no-river` among the `problems` tells of one that has none near and is a `spot`. A world without one gives the same map as before. In TypeScript a `switch` over `WorldPlaceKind` or the codes of `MapProblem` that has to have them all needs these. [More](docs/en/random-maps.md#a-world-that-is-known-already).
- `worldPrompt` of `pixel-hexmap/prompt` asks which places are a `footbridge`, a `bridge`, a `great_bridge` or a `ferry`, and `worldFromTold` makes a `bridge` of the first three and a `spot` of a `ferry`. `townPrompt` asks the same of the buildings and spots of a town: `townFromAnswer` has it as `crossing`, or null. An object of the type `ToldSite` that you make yourself in TypeScript needs one, and code that has to have every key of `SITES` the four new ones. `CROSSINGS` has what a model is told of each. [More](docs/en/models.md#a-world).
- One of the `crossings` of a town in `closerWorld` can be a `ferry`: it lands in the nearest water, with a jetty on each bank of a river and a street to each. [More](docs/en/closer.md).

## 1.15.0

- A land of a told world is as large as the setting says however many places there are, or larger where a place that is in it is farther out. It leaves out a patch around each place that is not in it, for which it was smaller before, down to a twentieth of the map, and two lands that meet divide what is between them. `worldFromTold` has it as the new `cover` of a ground, which a world of your own can have too. The sea and the size of a map stay as they were, and so does a world without a `cover`.

## 1.14.0

- The boat of a `ferry` lies in open water, off the shore and off its jetties, also in a river one cell wide, where it was half on land or before a jetty and hard to tell from that. At a jetty that goes across the map it is rather to the north, where no house or mountain hides it.
- The jetties of a ferry over narrow water go out less far and leave room for a boat between them.
- `paintSample` shows a ferry at one shore of open water, with all of its boat.

## 1.13.0

- `townPrompt` asks what kind each quarter of a town is, one of the 17 `QUARTER_KINDS`, and `townFromAnswer` has it as `kind`, with `kindFrom`, which is `setting` where that says what is there and `guess` where the model picked the likeliest. It has no `look` any more, and `QUARTER_SUBJECTS` and `REST_KINDS` are there in place of `QUARTER_LOOKS`. `rest` is null where the setting does not say. [More](docs/en/models.md#a-world).

## 1.12.0

- The world of a setting has up to 40 places instead of 24, and `scopePrompt` has the model name those first that the setting says where they are, and look for names all through the setting, also where that tells of a person or an event. `scopeFromAnswer` tells in `named` what the model named as in it, also what the map has no room for. [More](docs/en/models.md#a-world).

## 1.11.1

- The wall of a city in `worldMap` is no longer built on the other shore of the sea or of a lake, nor are houses of the city. Only a pond that is all inside the city has the wall go around it, as before.
- A road goes through the wall of a city in one cell. One that went along the wall had a gate in each of them, up to five in a row, which looked like a broken wall. Near such a city some roads go elsewhere. Any other map is as it was.

## 1.11.0

- A quarter of a town can have a `kind` in `closerWorld`, one of the 17 `QUARTER_KINDS`, such as `market`, `learning` or `harbour`: its houses, squares, lawns and large buildings are those of such a quarter, in every style. Where two quarters meet they mix.
- A city that nothing is said of is made of the same kinds of quarters, so it has far more kinds of streets than before, with squares, parks, ponds, temples, schools and markets. All closer maps with a city look other than they did, inside of the city alone.
- `across` of a town in `closerWorld` says how many kilometres it is across. Without it every town is as large as it was.
- `building` of a `structure` says which building it is, one of 30: a cathedral, an academy, a guild, a keep, a town hall and more, each drawn for the style. Without it a `structure` is the one that it was.
- A `small` `ferry` is a jetty in a harbour: `fartherSource` leaves it out, where any other ferry shows from however far away.
- The package needs Node 24 or later, where it is used without a browser; its checks run on that alone.
- The README is an introduction now. All else that it had is in guides in [`docs/en`](docs/en/README.md) and [`docs/zh-TW`](docs/zh-TW/README.md), which are in the package too.

## 1.10.2

- `isTownOfMore` is true for a map of one town as soon as the setting names anything outside of it, no longer from three things on: a model does not name the same number of them each time. So take the second answer, that for the `world`, only where it has more than the town. [More](docs/en/models.md#a-world)

## 1.10.1

- The sea of `worldMap` no longer cuts off a place, a ground or a lake from the mainland, but for what is on an island or right beside one: land goes out to it. With the sea on all sides that was so on 4 maps of 10, and the first city could be alone on an island. A map where nothing was cut off is as it was.
- The wall of a city has no gap any more where three places stand cell by cell from its middle on: it goes around all of them, with their houses. Two walled cities that stand side by side, or that such places join, have one wall. Any other map is as it was.

## 1.10.0

- `scopePrompt` has a model pick what the map is of, one of the two `SCALES`: the `world` that the story goes through, or the one `town` that it stays in. It no longer asks how far across the map goes. A setting that tells of all the world gave a map of all the world, with the town of the story and all around it in one cell. `scope.across` and `scope.unit` are those of the scale, 800 km or 5000 metres. `scopeFromAnswer` reads the answers to this question, and none that you kept of the last one. [More](docs/en/models.md#a-world).
- `scopePrompt(of, scale)` leaves the model no choice of the scale. `isTownOfMore` tells of a first answer with one town where the setting has more around it, which is to be asked again for the `world`. `fittedScope` has a map of a town finer where its places are as near to each other as rooms. [More](docs/en/models.md#a-world).
- A place that is said to be more than one and a half times as far from the first one as the map goes across is not on it, and neither is such a land or lake; these were not from three times as far on. `told.outside` has it with its direction and the point `at` that it would have, and the problem `too-far` has `from`, `direction` and `distance` beside `times`. A place was put nearer, and made the map three times as large. Points that you give to `worldFromTold` are on the map as before.
- A walled city goes less far on the side of a place that the world has two or three cells from its middle, so that the place is outside of the wall. A village there was among the houses of the city. What is right beside the middle, such as a palace, is inside the wall as before, with what is right beside that, and a map without such places is as it was.
- `scopePrompt` asks for the place that the protagonist is in before the others, so that all is counted from there.
- A distance of more than a billion is read as none.
- `frameFor` tells without its third argument what `worldMap` will show, so the size of a map can be known before it is made.

## 1.9.0

- A `ferry` is a new kind of terrain: a cell of the water beside the shore with a jetty and a boat, in every style. In a river one cell wide it has a jetty on both shores. The water in it is that beside it. With `ferry` a recipe of your own is one, with one of nine boats. `fartherSource` keeps a built-in one, and `closerWorld` has the water there alone. [More](docs/en/terrain.md#ferries).

## 1.8.0

- A town of `closerWorld` takes `crossings`: bridges whose place and look are known, in it and outside, each over the river where that is the nearest, by a road that is there already or with a street to it. `bridges` is how many there are beside these, and `bridgeSize` how large those are. `closerTown` tells where each of the `crossings` is. [More](docs/en/closer.md).
- Every bridge that a town has beside the roads of the map is a `bridge`. Some of them, with a street along the river, were a `road` in the water. `version` of a job is 4, so cells that you keep are made anew.

## 1.7.0

- A road of `closerWorld` goes over a river on a `bridge`, in a town and outside: in the style of the road or of its town, and a `small` one between two ends of a `track`. It was a `road` over the water, which also cut a narrow river in two. How many bridges a town has, and the ways over them, are as they were. A `road` that goes along the river for some cells, only cuts a corner of it, or has a fork in it is as before. `looks` have a `bridge` for each look of the map, so other numbers, and `version` of a job is 3, so cells that you keep are made anew. [More](docs/en/closer.md).

## 1.6.1

- The sea of `worldMap` comes no farther in where the corner between two sides is said too: `north`, `northeast` and `east` give the coast that `north` and `east` give. With all eight sides it cut off places at the edge, which were on islands that nobody had asked for. A world with both sides and corners in its `sea` can come out as another map than before for the same `seed`.

## 1.6.0

- `HexView` takes `onWork`, which tells each time that what it is at becomes another: painting what is in sight, showing the map from another distance until that from this one is there, or nothing. [More](docs/en/on-a-page.md#large-maps).
- A river of `worldMap` that goes by more than one point rises behind the first one, away from where it goes on to, as far as there is land for that. It could rise ahead of it and turn back on itself. So a world with such a river can come out as another map than before for the same `seed`, and another point for a river that had only one, or only some close together, can move its spring.

## 1.5.0

- `scopePrompt` of `pixel-hexmap/prompt` asks a model for the style of the map too, and `scopeFromAnswer` gives it as `style`, or `null` where the setting does not tell. An object of the type `PlannedScope` that you make yourself in TypeScript needs one. `STYLE_SUBJECTS` has what each style is, in a few words. [More](docs/en/models.md#a-world).

## 1.4.0

- The houses of `closerWorld` are no longer the same all over a town. Where nothing is said of them they stand close in the middle and apart at the edge, and a `city` has wards: old ones, workshops by the water, grand houses among trees, the poor and some fields at the edge. A quarter needs no `look` now, and has the same without one; `look: undefined` was a plain colour. In one whose `look` is a `city` or a `town` without a `density` some houses stand closer than others; give a `density` to have them all alike. Streets, walls, bridges, buildings and distances are as they were, but `version` of a job is 2, so cells that you keep are made anew. [More](docs/en/closer.md).

## 1.3.0

- `HexView` shows a rough picture of a map that is given whole at once, and the map as it is comes over it piece by piece. On a phone that took up to eight seconds for the first piece of a large map. What is there in the end is the same. What shows where nothing is painted yet, also after a jump, is this picture now, without borders and lights; it was the map from the farthest away. `onFirst` and `onRough` of `show` are called when it shows. [More](docs/en/on-a-page.md#large-maps).
- `HexView` takes about a sixth less time for such a map from the farthest away, up to a quarter less where the browser runs scripts slowly.

## 1.2.0

- `HexView` takes about half the memory for a very large map, such as one of 1000 × 1000 cells, and paints it no slower. [More](docs/en/on-a-page.md#large-maps).
- All `HexView`s on a page share their workers, so that a second one takes little more memory, and let all but one of them go while nothing is to be painted. [More](docs/en/on-a-page.md#large-maps).
- `paintMap` takes a box as its third argument, and paints that part of the picture alone.
- The two small peaks of a mountain or a hill of a single cell, which stand there where no larger one fits, can be others than before.
- Roads, tracks and rivers go along the mountains they run between: a road halfway up in the rock, a river between the slopes, with peaks in front of them here and there. So a map drawn with 1.1.1 looks different where a road or a river goes through mountains. The new setting `climb: 'level'` keeps one flat, as it was; `natural` is what they have without it. Lakes, seas and liquids of your own are as before. [More](docs/en/terrain.md#roads-and-rivers-between-mountains).
- `paintInFront` of `HexCanvas` goes by the point at `feet` in the middle of `box` for whether somebody is on such a road: the mountain that carries it does not hide them. Away from these roads it gives what it gave before. [More](docs/en/engines.md#behind-trees-and-houses).
- `worldMap` of `pixel-hexmap/random` makes the map of a world that is written down: its towns, lands, rivers and lakes are where they are said to be, and the rest is made up around them. What does not fit is in its `problems` as data, and `sentenceOf` says each in English. With the `frame` of an earlier map most of the land stays as it was when something in the world changes, and with all of its frames a map can grow around what is on it, to the one that `frameFor` tells. A map of a town, a school or a space station has streets, yards or halls between its places, and no wood, hill or river that the world does not name. [More](docs/en/random-maps.md#a-world-that-is-known-already).
- `scopePrompt` and `worldPrompt` of `pixel-hexmap/prompt` have a model read such a world out of a setting in any words, and `scopeFromAnswer` and `worldFromAnswer` read its answers. `toldFromAnswer` and `worldFromTold` are the two steps of the last, with a table in between that a player can correct, and what is not to move stays where it is. How far something is from a lake is counted to the shore, so a town beside a large one does not stand in it. A land in it is as large as a number says, or `small`, `medium` or `large` for this map, of which `landRadius` makes the number. [More](docs/en/models.md#a-world).
- `townPrompt` of `pixel-hexmap/prompt` asks a model what a setting says of the inside of one town, and `townFromAnswer` reads the answer: its quarters, its buildings and spots and the land around it, each with where it is in the words of the setting. [More](docs/en/models.md#a-world).
- `closerWorld` of `pixel-hexmap/random` is all of a map as somebody sees it who is there, with cells of 150 metres: the same coasts, rivers and roads, and towns in their real size, with quarters and buildings where you say, and bridges where a river goes through and where the map has a `bridge` over water. A town by the sea, a lake or a river is at the shore, and nothing in a town stands in the water or away from the houses. A quarter, a building or a spot that is said to be at a water is at a shore close by, and the buildings and spots that are nearest to such a quarter go along with it. `closerCells` makes it part by part, in a worker if you like, `closerBend` tells the page beside that where points are, also in a town as you say it, and `closerTown` tells where things are in a town, which cells it takes up, which of its quarters each of them belongs to and how far it is to walk. [More](docs/en/closer.md).
- `CellSource` is a map that gives its cells a part at a time, for one that is too large to be made whole, and `fartherSource` the same land from farther away, with its rivers, roads, walls and settlements still to be seen. [More](docs/en/on-a-page.md#maps-made-a-part-at-a-time).
- `HexView` shows a map that opens piece by piece also where the box gets another size before the first piece is painted. It showed nothing until all in sight was there, which for a large map on a phone took many seconds. The new `onFirst` of `show` tells when the first piece shows. [More](docs/en/on-a-page.md#large-maps).
- `HexView` shows a map that is too large to be made whole: `show` takes `levels`, the same land from several distances, and asks for the cells that it needs. Its `onRough` tells when something shows, `renew` tells it that a part is another now, and a `PartFilter` lies over some cells of such a map. [More](docs/en/on-a-page.md#very-large-maps).
- A `track` one cell wide goes over water on planks, in every style, and so does the `road` of `western`; it was a strip of earth there. One that ends in the water is a pier. `planks` in the `strip` of a recipe gives a look of your own the same.
- A new kind of terrain, `bridge`: a road goes over water on it, over water of any width and around bends, in every style. Its `size` makes it a footbridge, a bridge as wide as a road or a large one with towers, gates or cables, whose lamps are lit at night. A `road` over water is drawn as before. `bridge` in a recipe builds one of your own, and `BRIDGE_FORMS`, `BRIDGE_ENDS`, `BRIDGE_MIDDLES` and `BRIDGE_PIERS` have what there is to choose from. [More](docs/en/terrain.md#bridges).
- `TERRAIN_KINDS` and `LOOK_KINDS` have `bridge` after `track`, so that each kind after it is one place further on: keep the names of kinds in what you save, not their places. A `Record` of every `TerrainKind` in TypeScript needs an entry for it. The new types are `TileBridge`, `BridgeBuild`, `LargeBridgeBuild`, `BridgeForm`, `BridgeEnds`, `BridgeMiddle` and `BridgePiers`.
- `HexView` paints only what differs where cells come into sight close to each other on a map with a road, a river or a wall. It often painted the whole map anew.
- `MapGestures` leaves alone the click on a button on the map whose `pointerdown` the page keeps to itself. After a stroke or a drag it took that click for a part of it.

## 1.1.1

- `HexView` goes along when its box is put into another window, such as one for picture-in-picture, and back. It heard of what scrolls only in the window it was made in, and of the size of the box and the time for the next frame of the water only while that one was in use.
- `HexView` goes by the size the box is laid out in, not by a `transform` it is under. In a dialog that grows as it opens it could stay at the pictures for a smaller map until somebody scrolled.
- `HexView` shows the map in a panel that slides into sight. It stayed empty there until somebody scrolled.
- The small pictures over towns from far away leave out those that would cover a cell in `keepClear`, where the page has a marker of its own.
- `randomMap` puts a house beside every town where there is room. On large continents about one town in 150 had fields and roads alone around its castle, and so no picture over it from far away. All other maps stay as they were.

## 1.1.0

- `HexView`, for maps of any size: it shows the part of a map that is in sight in whatever scrolls on the page, paints it in workers and ahead of where somebody scrolls to, and draws the map another way from far away, which fades in. A map of 300 × 300 cells is there in less than a second. [More](docs/en/on-a-page.md#large-maps).
- `pixel-hexmap/worker`, a new entry: what a worker of `HexView` runs, for bundlers that do not find it by themselves.
- `pixel-hexmap/gestures`, a new entry that draws nothing: `MapGestures` tells how the wheel, a mouse, a pen and fingers drag a map, zoom it and make strokes on it, and leaves it to the page what to do about that.
- Mountains fade into the ground at their foot, as hills do, with no dark line under them, and so does every `peak` of a look of your own.
- `randomMap` takes about a third less time for a very large map, and makes the same one.
- Maps are painted in about two thirds of the time, and with those of 300 × 300 cells and more what is known of walls and mountains takes far less memory.
- `mapFromAnswer` also gives `things`: what the model put on the map, each with its name, its terrain and the cells it shows on.

## 1.0.0

Many names are others, so that one word means one thing: a kind is a sort of terrain, a look is how it is drawn, a recipe is a look written out, and a style is the way all of a map is drawn. [The table](#names-since-040) has all of them.

- Filters, colours laid over a painted map: `daylight` gives the one for an hour of the day, `FILTERS` has some to begin with, and one with `cells` lies over those alone, for fog of war or a region. `paintMap` takes them after the scene, `setFilters` of `HexCanvas` lays them on a canvas of their own over the map as it is, where a map without filters costs no more than before, and `filterSprite` puts them over a single picture.
- What is lit at night: `shines` in a recipe says which pixels, shapes, grounds and windows shine under a filter with `lights`. Around them the filter gives way to a glow, in which the walls and the ground have their own colours again; it clears away the filters that come before that one too, so fog and regions go after the night. Cities with lit windows, signs, drones and fireflies do so from the start.
- `setHdrLights` of `HexCanvas` makes what shines at night brighter than white on a screen with HDR, in Chrome and Edge from 131 on; elsewhere the lights stay as they are. It is meant for OLED screens.
- `lit` of a layer of the ground is the colour that its pattern has at night. The sea and the lakes of `cyberpunk` have their magenta waves only then, and by day a greyish blue.
- `paintInFront` of `HexCanvas` gives what of the map stands in front of a character of yours, so that trees, mountains, houses and walls hide them in an engine or on a page. The [examples for PixiJS and Phaser](docs/en/engines.md#behind-trees-and-houses) show it.
- `HexMap.shades` and `SHADES` are gone: lay `FILTERS.remembered` over the cells that were `faded`, and twice over those that were `old`. Water moves in every cell ever seen.
- `restore` of `HexCanvas`, `showKept` until now, takes a `MapSnapshot`, which the new `snapshot` gives, in place of a canvas, and returns a promise as `show` does. `snapshot` gives null while not all of a map is painted. `pictureKey` tells maps apart that differ only in what shines.
- `onWater` is told once for each map, when all of it is painted, and null means that none of its water can move. A map with a pattern that is `lit` is told of again when it gets dark or light. It is no longer told null when a map begins to change: the canvases of the water are emptied then, and a page can leave them where they are. It is a field of the second argument now, `new HexCanvas(canvas, { onWater })`.
- `dispose` of `HexCanvas`, `stop` until now, gives back the memory that is held beside the picture as well. The canvases of the map and of its filters stay as they are. After it `show`, `restore`, `setFilters`, `setHdrLights` and `paintWater` resolve to false, and there are no more snapshots.
- `centerOf` takes the map and the number of a cell, as `neighborsOf` does and `cellAt` gives it, in place of a column and a row. It throws for a cell that the map does not have.
- `isOwnLook` and `isBuiltinLook` take all that `looks` of a map can have, a mere name too.
- `mockCanvases` fills and clears rectangles, draws a part of a canvas, clips to a rectangle, goes by `globalAlpha` and by four more ways of composing, and lays what is half transparent over what is there; its list has what each call left on the canvas.
- A look can spill over the land and the edges of the roads beside it: `spill` says how far, `splash` how much of that breaks off into pieces, and `fringe` whether the edge is natural, round or angular.
- Snow, beaches, deserts, barren land and swamps spill from the start, so maps with them look different; `spill: 'none'` draws them as before.
- The dark line between two terrains and the shadow under it are lighter, so every map looks a little softer.
- `material` says what a wall or a gate is made of: `wood`, `hedge`, `iron` or `wire`, the same in every style. In a recipe of your own the `wall` of a strip can have a `fence` of `posts` and `rails`, one line on the ground with the land going on under it.
- A gate narrower than its cell shows the way through under it, and a wall that does not run across the map goes on up to a gate with no picture of its own for that way.
- A city with flat roofs can have `shops`, the colours of the signs of the shops on its ground floors, and `panels`, the colour of solar panels on every roof. The city of `modern` has shops, that of `colony` solar roofs on houses that look more alike.
- A road with straight edges, a wall and a fence run straight down the map. They went to and fro there unless they were wide.
- Every style has looks of its own for `scale: 'village'`: houses, gardens, squares, fences, graveyards and trees. Only `medieval` and `western` had, and the others borrowed those of `medieval`. A large building, a manor, an industry and ruins are one to a cell there. The fences of `medieval` and `western` are posts and rails.
- `manor`, a 28th kind of terrain: the house of a rich household, in every style.
- A setting that a look names always counts. `normal` was taken as not said, which made a difference where a style has another value: in a city of western or wasteland, sparse without it, and in styles of your own.
- `namedParams` takes the place of `changingParams` and keeps `normal`.
- A picture of `pixels` that does not begin at the edge of its canvas no longer loses its last row or column where `size` is not `normal`.

### Names since 0.4.0

| 0.4.0 | 1.0 |
|---|---|
| the field `set` of a map and of a look | `style`; in maps that you keep as JSON change it too, or they are drawn in the default style |
| `TILE_SET_IDS`, `TileSetId`, `isTileSetId`, `DEFAULT_TILE_SET` | `STYLE_IDS`, `StyleId`, `isStyleId`, `DEFAULT_STYLE` |
| `OwnTileSet` | `OwnStyle` |
| `TileStyle` | `StyleAndScale` |
| `TILE_SCALES`, `TileScale` | `MAP_SCALES`, `MapScale` |
| `BUILTIN_TILE_IDS`, `BuiltinTileId` | `TERRAIN_KINDS`, `TerrainKind` |
| `TILE_KINDS`, `TileKind`, `isTileKind` | `LOOK_KINDS`, `LookKind`, `isLookKind` |
| `TerrainTile`, `KindTile`, `BuiltinTile` | `Look`, `KindLook`, `BuiltinLook`; a `Look` and a `BuiltinLook` can be a mere name, and where null can be too it is a `TerrainLook` |
| `readTerrainTile`, which gives `tile` | `readLook`, which gives `look` |
| `look` of a `PlannedLook` | `description` |
| `TileScene` | `HexScene` |
| `besides` | `neighborsOf` |
| `changingParams` | `namedParams` |
| `TILE_SIDE` | `CELL_SIDE` |
| `drawnCellAt`, `drawnCentre`, `sheetSpan`, `SheetPoint` | `cellAt`, `centerOf`, `mapSpan`, `MapPoint` |
| `moveWater`, `stopWater` of `HexCanvas` | `paintWater`, `clearWater` |
| `showKept`, `stop` of `HexCanvas` | `restore`, `dispose` |
| `fakeCanvas` in `pixel-hexmap/testing` | `mockCanvases` |
| `RegionTileId`, `UNKNOWN_TILE_SET`, `pageTurn` | no longer public |
| `SHADOW`, `lightness`, `mixed`, `colorOf` | no longer public |

## 0.4.0

- `HexCanvas` keeps up with a map that changes while somebody paints on it: near a city or a road it repaints far less, it shows what it has painted when the next change comes, and `moveWater` waits until the map has stayed as it is for a moment.
- `hexScene` makes each look ready once: a second map with the same looks is there much sooner. A recipe of your own that changes has to be a new object.
- `pictureKey` gives a text that is the same for scenes with the same picture and another for any other picture, to keep pictures by.
- `showKept` of `HexCanvas` puts a picture that was painted before on the canvas and goes on from there, so that a map is there at once.
- `show` of `HexCanvas` resolves to whether all of the map is on the canvas: false once a newer one or `stop` ended it.
- `fakeCanvas` takes another canvas by `drawImage`, in its own size.
- A setting of a recipe that is there but `undefined` counts as left out; with `density`, `size` or `tone` the look was drawn wrong or not at all.

## 0.3.0

- A fourteenth style, `ironfaith`: holy war in the far future, in soot and bone, with cathedrals of iron, smelters and wrecks on the ash, and every kind of place in its colours.
- `spire`, a fifth `form` for the `buildings` of a look: high as a `tower`, but slender and dark at the foot, most of them running to a point.
- `outlined` lays an edge around a picture of a place, or any other, a ring of pixels in each colour it is given; `ringsAround` says which pixels those are.
- `silhouetteOf` gives a picture its rim wherever the canvas leaves room: one that filled most of its canvas had none.

## 0.2.0

- Small pictures of 42 kinds of place, in every style: `PLACE_KINDS`, `isPlaceKind`, `drawPlace`, `ruinOf` and `silhouetteOf`, and in `pixel-hexmap/prompt` `PLACE_SUBJECTS`, which says what each kind is.

## 0.1.0

The first version: 27 kinds of terrain in 13 styles, two scales, cities whose houses fill their cells between winding lanes or straight streets, mountains and hills that rise into ranges, roads from narrow ones to a highway of four lanes, walls and wide strips with cut corners where three cells meet, at slanted gates and at the edge of the map, clouds, rain, snow, smoke, birds and lights that float over a terrain, looks and styles of one's own, fog, moving water, random maps, and the prompts by which a language model writes a look or lays out a map.
