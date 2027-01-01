# Cities

English | [繁體中文](../zh-TW/cities.md) | [All guides](README.md)

What there is where in a city on [the map from close up](closer.md): rich streets and poor ones, markets, workshops, schools. A city has all of that by itself. What you know of it goes into the `towns` of `closerWorld`, as much or as little as that is.

## What lies over what

Each of these goes over those above it. All of them but the first are only there where you write them.

| | What it says | Where |
|---|---|---|
| By itself | wards of all kinds | nothing to write |
| [Life](#life) | how rich, crowded, lively, wild and dirty it is, in all of the city or in a circle | `life` |
| [Quarters](#quarters) | what a part of it is for, or which kind it is | `quarters`, with a `zone` or a `kind` |
| Grounds and buildings | what is in one place | `grounds`, `buildings` |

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
| `crowding` | higher in the middle, lower at the edge and where the rich live | narrow lanes, houses close together | gardens, farms, large plots |
| `bustle` | higher in the middle, along the roads and by the harbour | shops, markets, and shops among the homes | quiet homes and farms |
| `disorder` | higher where it is poor, crowded or dirty, lower in the middle | the poor and ruins | temples, barracks, large houses |
| `grime` | higher by the harbour | workshops | gardens, large houses |

- **Where**: a lever without `at` and `size` is for the whole city. With both it is for a circle, all of it in the inner half and less and less to the edge.
- **More than one**: levers on the same place add up, up to 1 and down to -1. So what you have of your own, such as how safe a part of the city is, can be some of each of several levers.
- **A ward is changed as a whole**, by where its middle is. So what changes can go on for up to about a kilometre past the edge of a circle, and a circle of less than a kilometre can change nothing. A ward with its middle outside stays of its kind; only a square or a lawn of a changed one beside it can reach into it.
- **Only a `city` has wards.** In a `town` levers change only what is in quarters with a `zone` or a `kind`.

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
