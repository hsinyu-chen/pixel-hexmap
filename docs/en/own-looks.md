# Looks and styles of your own

English | [繁體中文](../zh-TW/own-looks.md) | [All guides](README.md)

## A look of your own

A look is a recipe: a ground with patterns, and up to three things that stand on it. A thing is one of the ready-made pictures, in any colour, or drawn from shapes or pixels.

<!-- examples/looks.ts#recipe -->
```ts
import { readTileRecipe } from 'pixel-hexmap';

const { recipe: vineyard, problems } = readTileRecipe({
  height: 4,
  ground: {
    base: '#9a8a55',
    layers: [
      { pattern: 'stripes', color: '#7d7043', size: 5, amount: 4 },
      { pattern: 'grains', color: '#b3a46c', size: 1, amount: 2 },
    ],
  },
  layout: 'rows',
  props: [
    { part: 'bush', color: '#7a3b78', amount: 8 },
    {
      name: 'windmill',
      amount: 2,
      width: 11,
      height: 14,
      shapes: [{
        kind: 'pixels',
        rows: [
          'l.......l..',
          '.l.....l...',
          '..l.o.l....',
          '...lol.....',
          '..orlro....',
          '..olrlo....',
          '.ol...lo...',
          '.lwwwvwl...',
          'l.owwvo.l..',
          '..owwvo....',
          '.owwwvvo...',
          '.owwkvvo...',
          '.owwkvvo...',
          '.ooooooo...',
        ],
        palette: { o: '#3a2a22', r: '#b4472f', w: '#e9dcc0', v: '#c4b290', k: '#6b4426', l: '#fff6de' },
      }],
    },
  ],
});
for (const { path, message } of problems) console.warn(path.join('.'), message);
```

<img src="../own-look.png" width="696" alt="Rows of purple bushes with three windmills between them, beside a forest and a town.">

`readTileRecipe` takes anything, a file that somebody else wrote included. It leaves out what it cannot read and moves numbers into their range, and says so in `problems`; what is missing takes its usual value. The recipe is `null` only when there is no ground to draw.

| Field | |
|---|---|
| `ground.base` | the colour of the ground, `#rrggbb` |
| `ground.layers` | up to 6 patterns over it: `pattern` (`grains` `blotches` `waves` `cracks` `bricks` `plates` `stripes` `dots`), `color`, `lit`, [its colour at night](light-and-water.md#what-shines-at-night), `size` 1–16, `amount` 1–9 |
| `shines` | in `ground`, in a shape and in `buildings`: [what is lit at night](light-and-water.md#what-shines-at-night) |
| `height` | 0–9; where two terrains meet, the higher one lies over the lower one, but one that spills lies over all that do not |
| `liquid` | a bank and foam where land meets it; its `waves` move |
| `props` | up to 3 things: `part` with a `color`, or `width`, `height` and `shapes`; `amount` 1–9; with `grows` those with `shapes` stand taller further inside, as mountains do, but not with `pixels`; of the shapes a `peak` rises into mountains, with a `top` of another colour if you like, and a `mound` into round, low hills that stay on their own land |
| `plots` | up to 16 pictures of homes with all that belongs to them, up to 24 pixels wide and high: they lie in rows beside each other, as [`villas`](terrain.md#villas) do, also turned left to right; `amount` 1–9 is how common each is, and the `props` stand along their edges |
| `strip` | it runs through its cells as a road does: `width` in tenths of a cell, from 2 to 9, or from 1 for a wall, `line`, the colour of its `markings` or of the line along the front of a wall, `planks`, the colour of those it goes over water on, and `wall` to stand up as one: how high it `rises`, 3–12, the colours of its `face` and its `edge`, `teeth` along the top, a `tower`, or a `fence` of `posts` every 2–9 pixels with 0–4 `rails`, which is one line on the ground |
| `gate` | what stands in the middle of a gate: a picture `across`, and for other directions `down` and `slanted`; the way through shows under one narrower than 24 pixels |
| `bridge` | it is a bridge, with the `ground` as its deck: [how it is built](#a-bridge-of-your-own) as `small`, `normal` and `large` |
| `ferry` | it is a ferry, in the water beside it: [its boat and its jetties](#a-ferry-of-your-own) |
| `buildings` | they cover all of it but the lanes, as in a city: `form` (`gabled` `curved` `flat` `tower` `spire`), up to 12 colours each for the `walls`, the `roofs`, lit `windows`, `signs` and the lit signs of `shops`, which some buildings with flat roofs have on the ground floor, one for the `beams` and one for the solar `panels` on flat roofs, `storeys` 1–12, and `width` in pixels, 4–16; `lanes` paves the lanes: a `base` and `layers` as in `ground`, and an `edge`, the colour of the ground along them, of which only the `base` shows from far away; a prop takes the place of a house now and then |
| `above` | what floats over it: one of the words of [the setting](terrain.md#settings), or `kind` (`ribbons` `puffs` `streaks` `rain` `snow` `smoke` `birds` `drones` `lights`), `amount` 1–9 and 1 to 4 `colors` |

The [settings](terrain.md#settings) go into a recipe as well. [`recipe.schema.json`](../../recipe.schema.json) has every field and its range as a JSON Schema, for an editor. A language model gets [a simpler one](models.md).

<img src="../pieces.png" width="940" alt="The 47 ready-made pictures, with their names.">

### A bridge of your own

<!-- examples/bridges.ts#recipe -->
```ts
import { readTileRecipe } from 'pixel-hexmap';

const { recipe: glassBridge, problems } = readTileRecipe({
  height: 3,
  ground: { base: '#8a8f98' },
  bridge: {
    small: { form: 'rope', color: '#a9825a' },
    large: { form: 'stays', color: '#dfe6ee', lamp: '#fff2c0', shines: '#7fd6ff' },
  },
  size: 'large',
});
```

`bridge` says how each `size` is built. One of them is enough: a size that is left out is built as the nearest one there is. `bridge: { form, color }` without a size is a normal one.

| Field | |
|---|---|
| `form` | `planks` on posts, planks on `rope` or on `boats`, `arches` of stone, `beams` on piers, a `truss`, or a deck that hangs on curved `cables` or on straight `stays` |
| `color` | what it is built of |
| `trim` | its rails, ropes, trusses or cables, or its boats |
| `planks` | planks to go over on, in place of the `ground`; those of `planks`, `rope` and `boats` have the `color` |

Only `large` has these too:

| Field | |
|---|---|
| `roof` | the colour of its roofs and banners |
| `lamp` | the colour of its lamps, which are lit at night; none without it. With `arches`, a `truss`, `cables` or `stays` they stand along the way |
| `inlay` | with `arches`, a `truss`, `cables` or `stays`: the colour of a strip along the middle of the way. The boards of `clocks` at its ends have it too, whatever the `form` |
| `shines` | with `cables` or `stays`: the colour that its edges and cables have, and are lit in at night |
| `ends` | what stands at its ends, but not with `cables` or `stays`: `turrets` `spires` `domes` `horns` `gates` `clocks` `posts` `beacons` `scrap` |
| `middle` | what stands in its middle: a `pavilion` or a `kiosk` with `arches`, `signs` with `cables` or `stays` |
| `piers` | what stands on its piers, with `arches` or a `truss`: `turrets` `statues` `flags` |

A liquid, a strip, a gate and a city cannot be a bridge, and no `props` stand on one. Where the `form` has no place for `inlay`, `shines`, `ends`, `middle` or `piers`, `problems` says so.

### A ferry of your own

<!-- examples/ferries.ts#recipe -->
```ts
import { readTileRecipe } from 'pixel-hexmap';

const { recipe: redSteamer, problems } = readTileRecipe({
  height: 1,
  liquid: true,
  ground: { base: '#3f8fbf' },
  ferry: { form: 'steam', color: '#a8322d', trim: '#f2e6c8', lamp: '#ffd98a', jetty: '#8a6a45' },
});
```

`ferry` is for a `liquid`, whose `ground` shows only where no water is beside it; nothing of `props` stands in it.

| Field | |
|---|---|
| `form` | its boat: with a square `sail` or a slanted one, `lateen`, under a round `canopy` or the roof of a `pavilion`, a `steam` boat with paddle wheels, a `raft` with a hut, a `motor` boat, a `gondola` with a high bow, or a round `pod` under a dome |
| `color` | its hull |
| `trim` | the band along the hull |
| `roof` | its roof, canopy or dome, and the stripes on a square sail; as `trim` without it |
| `sail` | its sail |
| `lamp` | its lamps, which are lit at night, and its windows with them; none are without it |
| `glass` | its windows by day; as `lamp` without it |
| `jetty` | the planks of its jetties; as `color` without it |

## A style of your own

A style is a recipe for each kind of terrain. A kind you leave out is drawn as in `medieval`.

<!-- examples/style.ts#style -->
```ts
import { readTileRecipe, type OwnStyle, type WrittenRecipe } from 'pixel-hexmap';
import { hexScene } from 'pixel-hexmap/draw';

function recipe(written: object): WrittenRecipe {
  const { recipe, problems } = readTileRecipe(written);
  if (!recipe || problems.length > 0) throw new Error(JSON.stringify(problems));
  return recipe;
}

const [paper, ink, faded, red] = ['#e6d3a8', '#5b4028', '#c9ae7c', '#a8432e'];
const grain = { pattern: 'grains', color: '#dbc594', size: 1, amount: 3 };

const parchment: OwnStyle = {
  sea: recipe({ height: 0, liquid: true, ground: { base: '#c3b489', layers: [{ pattern: 'waves', color: '#8f7d55', size: 9, amount: 4 }] } }),
  grass: recipe({ height: 3, ground: { base: paper, layers: [grain] }, props: [{ part: 'tuft', color: faded, amount: 2 }] }),
  beach: recipe({ height: 2, ground: { base: '#efe0ba', layers: [grain] } }),
  forest: recipe({ height: 4, ground: { base: '#dcc695', layers: [grain] }, props: [{ part: 'tree', color: '#8a7546', amount: 8 }] }),
  hills: recipe({ height: 5, ground: { base: '#dfca9b', layers: [{ pattern: 'waves', color: faded, size: 12, amount: 4 }] } }),
  mountain: recipe({
    height: 8,
    ground: { base: '#cfb888', layers: [grain] },
    props: [{ name: 'peak', amount: 6, width: 24, height: 20, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: 24, h: 20, color: '#a98d5f', top: '#f5e9cb' }] }],
  }),
  road: recipe({ height: 3, ground: { base: '#b08d58' }, strip: { width: 3, line: ink }, markings: 'drawn' }),
  town: recipe({ height: 3, land: 'around', ground: { base: paper }, props: [{ part: 'house', color: red, amount: 7 }] }),
};

const drawnOnPaper = (map: Parameters<typeof hexScene>[0]) => hexScene({ ...map, style: parchment });
```

<img src="../own-style.png" width="792" alt="An island drawn as an old map on parchment, in browns with red roofs.">
