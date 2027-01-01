# Cities

English | [繁體中文](../zh-TW/cities.md) | [All guides](README.md)

What there is where in a city on [the map from close up](closer.md): rich streets and poor ones, markets, workshops, schools. A city has all of that by itself. What you know of it goes into the `towns` of `closerWorld`, as much or as little as that is.

## What lies over what

Each of these goes over those above it, but a group of buildings makes room for what you place. Those with something in the last column are only there where you write them.

| | What it says | Where |
|---|---|---|
| By itself | wards of all kinds | nothing to write |
| [Life](#life) | how rich, crowded, lively, wild and dirty it is, in all of the city or in a circle | `life` |
| [Quarters](#quarters) | what a part of it is for, or which kind it is | `quarters`, with a `zone` or a `kind` |
| [Groups of buildings](#groups-of-buildings) | a large one in the middle of a quarter, small ones here and there, in a city that goes by life | nothing to write |
| [Ferries](#ferries) | where a river is between two lively banks and the bridges are far, in a city that goes by life | nothing to write |
| Grounds and buildings | what is in one place | `grounds`, `buildings` |
| [Painted by hand](#painted-by-hand) | what single cells are | `painting` |

Places and sizes are as anywhere in `towns`: 1 is from the middle of the city to its outermost houses, `x` is eastward and `y` southward.

## By itself

A `city` has wards of about a kilometre, each of one of [the kinds that a quarter can be](#kinds-of-quarters). Where you say nothing they go by how far out they are: shops, squares and the rich more in the middle, harbours and workshops by the water, the poor, farms and gardens more at the edge.

A city with a `life`, if only an empty list, or with a quarter that has a `zone` or a `size`, goes by what life is like in each ward instead. Neighbouring wards are then like each other, the streets are busy along the roads and dirty by the harbour, all 17 kinds come up by themselves, some of them seldom, and one seat of government is in the middle, but for a city with a quarter for that.

## Life

Five values tell what life is like somewhere, and what stands there follows from them. Each has a lever, from -1 to 1: 0 leaves it as it is, and 1 is about half of all that it can be.

<!-- examples/random.ts#life -->
```ts
const lived = closerWorld({
  map: realm.map,
  cellSize: 5,
  towns: [{
    cell: harrowgate,
    across: 10,
    life: [
      { wealth: 0.3 },
      { at: { x: 0.5, y: -0.1 }, size: 0.6, wealth: -1, disorder: 1 },
    ],
    quarters: [
      { at: { x: -0.5, y: -0.4 }, size: 0.3, zone: 'campus' },
      { at: { x: 0, y: 0.5 }, size: 0.25, kind: 'harbour', by: 'river' },
    ],
  }],
});
```

<img src="../life.png" width="1434" alt="The same city six times: as it is, with more wealth, more disorder, more bustle and more grime, and poor and wild in the east alone.">

| Lever | By itself | More of it | Less of it |
|---|---|---|---|
| `wealth` | higher in the middle, lower where it is dirty | large houses, ponds and shops | the poor, farms |
| `crowding` | higher in the middle, lower at the edge and where the rich live | narrow lanes, houses close together | villas, farms, houses that stand alone |
| `bustle` | higher in the middle, along the roads and by the harbour | shops, markets, and shops among the homes | quiet homes and farms |
| `disorder` | higher where it is poor, crowded or dirty, lower in the middle | the poor and ruins | temples, barracks, large houses |
| `grime` | higher by the harbour | workshops | gardens, large houses |

- **Where**: a lever without `at` and `size` is for the whole city. With both it is for a circle, all of it in the inner half and less and less to the edge.
- **More than one**: levers on the same place add up, up to 1 and down to -1. So what you have of your own, such as how safe a part of the city is, can be some of each of several levers.
- **A ward is changed as a whole**, by where its middle is. So what changes can go on for up to about a kilometre past the edge of a circle, and a circle of less than a kilometre can change nothing. A ward with its middle outside stays of its kind; only a square, a lawn, a [group of buildings](#groups-of-buildings) or a street of a changed one beside it can reach into it, a lane among its houses that goes on into the changed one can take another way, and one of the [ferries](#ferries) can come or go.
- **In a quarter with a `kind`** levers change the houses, at 1 or -1 mostly a third to two thirds of them. It stays of its kind, with its squares, its green and its large buildings. More `disorder` brings shacks, ruins and bare ground to a market or a harbour, more `grime` workshops, more `bustle` shops, stalls and inns, and `wealth` and `crowding` bring [other homes](#homes). What a kind has much of anyway hardly gets more, and what it has little of hardly less: `works` are as dirty as they can be, and `military` is as calm. A harbour, wild and dirty as it is, gets more of either only from about 0.6 on. `gardens`, `farms` and `ruined` stay nearly as they are.
- **Only a `city` has wards.** In a `town` levers change only what is in quarters with a `zone` or a `kind`.

## Homes

Which homes there are goes by two of the five values, how rich and how crowded it is:

<img src="../homes.png" width="1812" alt="The same quarter for homes six times: rich, in between and poor, and each of these crowded.">

| | Not crowded | Crowded |
|---|---|---|
| Rich | [`villas`](terrain.md#villas), each in its garden | rows of grand houses |
| In between | houses that stand alone, with fields and trees between them | terraces and gabled town houses |
| Poor | huts here and there | the narrow lanes of the old town, and with more `disorder` slums |

- **By levers alone** it is so in the whole city or in a circle. Shops, workshops and all else that life there asks for are among the homes then.
- **In a quarter** with the `zone` `homes` there are nearly only homes, and the levers say which; more `disorder` leaves ruins and bare ground between them, and more `bustle` or `grime` brings neither shops nor workshops. One with the `kind` `fine` has villas, and grand houses where it is crowded.
- **Little by little**: between two fields of the table a part of the city has some of both, more of the one that it is closer to.
- **Lanes** run among the small houses that stand by themselves, around blocks of them, and come out at a street or a square, past a few other homes where they have to. Where people are poor they are crooked and some end blind. Other homes have theirs in their own pictures.
- A city that does not go by life has no `villas`.

## Quarters

A quarter says what a part of the city is, by one of three: a `look` for [its houses alone](closer.md), a `kind` for all that is there, or a `zone` for what it is meant for.

| `zone` | The kinds in it |
|---|---|
| `homes` | `fine`, `ordinary`, `old` and `poor` |
| `mixed` | `ordinary`, `old` and `shops`, with shops among the homes |
| `trade` | `shops`, and here and there `market` and `pleasure` |
| `industry` | `works`, and here and there `station` |
| `port` | `harbour` |
| `campus` | `learning` and `temples` |
| `civic` | `government` |
| `green` | `gardens` |
| `guard` | `military` |
| `farms` | `farms` |

- **Which kind it is** in a zone goes by what life is like there: homes are `fine` where there is wealth, and `poor` where there is none. `ruined` is in no zone.
- **How far it goes**: a quarter with a `kind` or a `zone` can have a `size`, as far as it goes from its middle. What is past it is as by itself. Where two of these lie over each other, a cell is in the nearer one.
- **Without a `size`** a quarter has all that is nearer to it than to any other, up to the edge of the city, but for what is in one with a `size`.
- **In no quarter**: where all have a `size`, some of the city is in none. `quarters` of `closerCells` is -1 there, and `insideByQuarter` of `closerTown` leaves it out.
- **What is around it**: a quarter with a `kind` or a `zone` makes life up to 2.4 kilometres around it more like its own. Homes beside workshops are dirtier and poorer than others.
- `isQuarterZone` says whether a word is one of `QUARTER_ZONES`.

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

This city goes by [life](#by-itself) too, so most of them have a [group of buildings](#groups-of-buildings) in the middle.

| `kind` | What is there |
|---|---|
| `fine` | large houses with room around them, trees and ponds; in a city that goes by life [villas](#homes) |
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
- **The first large building** of a kind stands in the middle of the quarter, and a large quarter has more of them. None is in the way of a street, of the water or of something in `towns` that has a look, none stands beside one of the `buildings` or, but for those in one [group](#groups-of-buildings), beside another, and one of the `spots` that would be on it goes beside it.
- `isQuarterKind` says whether a word is one of `QUARTER_KINDS`.

## Groups of buildings

In a city that goes by [life](#by-itself), large buildings stand together as a place of their own: a school with its library around a lawn, a palace behind ponds, a keep and its barracks inside a wall, stalls on a market square. Each group has a main building, a way in and a street to it. All kinds of quarters have some but `ordinary`, `poor`, `farms` and `ruined`. You write nothing for them, and they come in every style.

- **Where they are**: a quarter with a `kind` or a `zone` has a large one in its middle, about a kilometre and a half across. Where that has no room there is a small one, and where that has none either, its first large building alone. Other wards have a small one here and there, and the same one never comes twice side by side.
- **A building of yours leads**: where a quarter has one of your `buildings` that is what the main one of a group would be, such as an `academy` in a quarter for `learning`, the group lies around it. It stays where it is, and the group has no other one of its sort, but for stalls, storehouses, factories, inns and manors, of which there are several. Of two, the one nearer to the middle of the quarter leads.
- **They take houses alone**: streets, water, walls, your `grounds` and your other `buildings` and `spots` stay as they are, and a group is never in two quarters.
- **From far away** the wall and the gate of a group are not shown as those of a town are: they are `size: 'small'`, which [`fartherSource`](on-a-page.md#large-maps) leaves out. `gates` of `closerTown` has those of the town alone.

## Ferries

A city that goes by [life](#by-itself) has ferries of its own over its rivers, with a jetty on both banks and a street to each, as [one that you name](closer.md) has. You write nothing for them.

- **Where one comes**: both banks belong to the city and have houses, both are lively or one is a harbour, and the way on foot over the nearest bridge is 1.8 kilometres or more. A city ten kilometres across with a river through it has about one to three, one of three kilometres one or none.
- **How many**: at most one from one bridge to the next, 600 metres or more from a bridge and three kilometres or more from each other.
- **Yours come first**: no other ferry comes where one of your `crossings` is between the same two bridges, and there are as many bridges as `bridges` says. With `bridges: 0` a ferry can be the only way over.
- **They have no name**: `crossings` of `closerTown` has those that you name alone. Nobody walks over a ferry, so `walk` goes by the bridges.
- On the sea and on lakes none comes; a harbour there has its jetties.

## Painted by hand

For a place that is to be just so, a square with its temple or all of a capital, you say cell by cell what is there. A `painting` lies over everything else that the town has: its cells are as they are painted, and all others as they would be without it. Any town can have one, a castle that stands alone too.

<!-- examples/random.ts#painting -->
```ts
const painted = closerWorld({
  map: realm.map,
  cellSize: 5,
  towns: [{
    cell: harrowgate,
    across: 6,
    spots: [{ at: { x: 0, y: 0 } }],
    painting: {
      west: -4,
      north: -2,
      looks: { g: 'grass', f: 'forest', w: 'lake', r: 'road', t: { kind: 'structure', building: 'temple' } },
      rows: [
        '.rrrrrr.',
        'rfggggfr',
        'rgwwtggr',
        'rfggggfr',
        '.rrrrrr.',
      ],
      places: { spots: [[0, 0]] },   // the temple
    },
  }],
});
```

- **`rows`** have a letter for each cell, and `looks` says what each letter is: any look, [one of your own](own-looks.md) too. A dot leaves the cell as it is.
- **Where it is**: `west` and `north` are the column and the row of the first letter, counted from column `Math.round(middle.x)` and row `2 * Math.round(middle.y / 2)` of the closer map, with the `middle` that the `towns` of the world have of the town. `north` is even, so that the rows are shifted against each other as you painted them.
- **`places`** says where things of the town are on it, as `[column, row]` counted from the same cell: for `quarters`, `grounds`, `buildings`, `spots` and `crossings` a list in their order in the town. `closerTown` has them there, and null for one that is null. What is past the end of a list, or in no list, is where it would be without the painting.
- **Nothing else goes by it**: streets, bridges and buildings do not make way for it or join it, so see to its edge yourself. `within` and `quarters` of `closerCells` are as without it, and `closerTown` goes by the land as it would be without it: `on`, `houses` and `water` of a thing tell what would be there and how far it would be from houses and water, and `walk` goes through painted water or houses as if they were not there. Of a thing that `places` has far outside of the town these three can be null.
- **Where two lie over each other** the one of the later of the `towns` is seen.
- **What you keep**: the job of a part has only what is painted there, and without that it is the same as before. Where a look is painted that neither the map nor a town has, that part is made anew when any of the `towns`, also a later one, gets a new look, or the map one more.
- **Another land**: a painting stays as it is when the map, the seed or the town under it changes. So look at its edge again then.
