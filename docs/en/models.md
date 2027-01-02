# Let a model write looks and maps

English | [繁體中文](../zh-TW/models.md) | [All guides](README.md)

`pixel-hexmap/prompt` has what it takes to have a language model write a look, lay out a whole map, or read the rooms of a house from a text: the system message and the JSON Schema of the answer, and the reading of what comes back. It sends nothing itself. Here the model runs on your own machine behind an OpenAI-compatible server, llama.cpp for one; other services want a key as well. Keep a key of yours out of a page that others open: anybody who does can read it, so let a server of yours send the request.

<!-- examples/model.ts#ask -->
```ts
async function answerOf({ system, schema }: { system: string; schema: object }, question: string): Promise<unknown> {
  const response = await fetch('http://localhost:8080/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'your-model',
      max_tokens: 8192,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: question },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'answer', schema } },
    }),
  });
  if (!response.ok) throw new Error(`The model answered ${response.status}.`);
  const text: string = (await response.json()).choices[0].message.content;
  return JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1));
}
```

## A look

The user message is made from a name and a description.

<!-- examples/model.ts#look -->
```ts
import { hexScene } from 'pixel-hexmap/draw';
import { LOOK_PROMPTS, lookFromAnswer, lookQuestion } from 'pixel-hexmap/prompt';

const question = lookQuestion({ name: 'Glass desert', desc: 'Sand melted into glass that glows at night.' });
const glass = lookFromAnswer(await answerOf(LOOK_PROMPTS.parts, question), 'parts');

const scene = hexScene({
  cols: 3,
  rows: 2,
  cells: [0, 1, 1, 0, 1, 0],
  looks: ['desert', glass?.recipe ?? 'barren'],
});
if (glass) console.log(glass.description);
```

There are two ways. With `parts` the model picks from the ready-made pictures and colours them, which small models can do too. With `shapes` it draws the things itself, which takes a larger one; the list of its shapes has no limit in the schema, so give the request a `max_tokens`. To have a look of parts done anew, give `lookQuestion` the parts it has as `partsNow`, and the model is told to take others.

`lookFromAnswer` takes the parsed answer, whatever is in it; text that is no JSON is for you to catch. `recipe` is the look, and `description` says in the words of the model what one sees there. It leaves out what it cannot read, and of what the model drew itself what could not be made out on its ground, so the `props` of the recipe may come back empty. It is `null` only without a colour for the ground that can be read.

## A map

The user message is what the map is to show, in anybody's words and in any language the model knows.

<!-- examples/model.ts#map -->
```ts
import { mapFromAnswer, mapPrompt } from 'pixel-hexmap/prompt';

const size = { cols: 32, rows: 20 };
const words = 'A snowy plain with a lone castle in the north-east corner. A road runs from the castle to a small town in the south-west.';
const planned = mapFromAnswer(await answerOf(mapPrompt(size), words), size);

if (planned) console.log(planned.plan);
const winter = planned && hexScene(planned.map);
```

The model writes what lies where, and `mapFromAnswer` draws it: land with uneven borders, roads and rivers that go on to what they lead to, a gap in the wall where the river goes through it. `map` has a `style` of the model's choice, `plan` says in its words what lies where, and `things` has each thing it put there with its name and the cells it shows on, the one in its middle first: to put a label on it, or a place of your game. The same answer gives the same map every time, in every browser. Give both functions the same size, and the request a `max_tokens`: the points of a thing have no limit in the schema. An answer that is cut off there is not JSON, and `JSON.parse` throws: catch it and ask again, or allow more.

What cannot be read is left out here too, and it is `null` only when nothing is left to put on the map, or without a terrain to put it on.

This was measured on maps of 32 × 20 and 36 × 22 cells, with models from 26B up; smaller ones leave out some of what was asked for. The names of the kinds and the styles in the prompt are those of the package, but for `snow`, which is `tundra` there: a map has no looks of its own.

## A world

A setting that is written down already, on one page or on many, can become a map of the towns, lands, rivers and lakes that it tells of. It takes two questions. The first is what the map is of, and what it shows then; the second, where each of these things is. The user message is the setting both times, as it is. With a long setting, put it first and the `system` text after it in the same message: some models think before they answer only then. The map comes out better from the parts that tell where places are and how far apart than from the whole of a long setting, so give only these, word for word, where you can pick them out.

<!-- examples/model.ts#world -->
```ts
import { scopeFromAnswer, scopePrompt, worldFromAnswer, worldPrompt } from 'pixel-hexmap/prompt';
import { sentenceOf, worldMap } from 'pixel-hexmap/random';

const setting = `
Harrowgate is a walled city on the Harrow, which comes from the mountains in the east and flows into the western sea.
Saltmouth, its harbour, is a day's ride down the river. Between the two there is farmland, and north of it the Kings' Wood.
`;
const scope = scopeFromAnswer(await answerOf(scopePrompt(), setting));
const told = scope && worldFromAnswer(await answerOf(worldPrompt(scope), setting), scope);

const duchy = told && worldMap({ world: told.world, cellSize: scope.across / 160 });
if (duchy) for (const problem of [...told.problems, ...duchy.problems]) console.warn(sentenceOf(problem));
```

No cell is written by the model: it says how far and which way one thing is from another, as the setting does, and [`worldMap`](random-maps.md#a-world-that-is-known-already) makes the land of that. So the map can have any size, and the answer does not get longer with it. What the map is of the model picks from the two `SCALES`: the `world` that the story goes through, or the one `town` that it stays in. `scope.across` is how far across such a map goes at first, 800 km or 5000 metres, and `scope.unit` is `km` or `m`. A world with things farther off gets a larger map, so give `worldMap` the same `cellSize` for any world: with 5 km a village has a cell of its own beside the town, however large the world is. A map has at most a million cells: `frameFor(world, cellSize)` tells its `frame` before it is made. Give `scopePrompt` the name of a place, `scopePrompt('the old school')`, for a map of that alone, or the scale, `scopePrompt(undefined, 'world')`, to leave it no choice. A town, a school or a space station has [no wilderness between its places](random-maps.md#a-world-that-is-known-already).

A model does not always pick the right scale, so there are two checks, which take no model:

- `isTownOfMore(scope)` is true where the first answer is of one town though the setting names something outside of it. Ask once more then, with `scopePrompt(undefined, 'world')`, unless you had asked for that town. Take the second answer where it has two or more places, or two or more lands, that are not all in the town, and the first one otherwise. An answer that has more of the town's own buildings for places than places elsewhere is of that town again.
- `fittedScope(answer, scope)` takes the answer to the second question and gives the `scope` to read it with. For a town whose places are as near to each other as rooms, as in a school or a station, `across` is 1000 metres. Where the setting says of something that it is farther off than the map of a town goes, such as a mine two hours away, it is the scope of a world. Give what it returns to `worldFromAnswer` or `toldFromAnswer` in place of `scope`.

`scopeFromAnswer` gives null only for an answer without a place on the map, and a map that the model gave no name has that of its first place. What `scope` has can be changed before the second question, by your game or by the player: other names, a wider map with more `across`, no sea with `sea: []`. `scope.places` has with each place the names of what is `inside` it, which is what a map of that place would show; `scope.guessed` has those of them that the setting does not say the town of, which the model put where they most likely are, so tell the player of them. A model overlooks some. `scope.outside` has what is not on this map. Where the setting does not say which side the sea is on, `sea` is `null`, and it goes where the places by the sea are. `scope.style` is the style that the buildings of that world look most like, for the `style` of the map, or `null` where the setting does not tell; `STYLE_SUBJECTS` says in a few words what each style is. `scope.contradictions` has what the setting says in two ways, and `told.problems` has what cannot be placed as it was written: `sentenceOf` makes of each a sentence that can go to the player or back to the model. The names in `told.problems`, which are its `name`, `from`, `other` and `stop`, are always names of `scope`, and all else in it is numbers and fixed words; those in `duchy.problems` are names of `told.world`, where a model can have added a place, a lake or a river of its own. What concerns a thing that `scope` does not have is not in `told.problems`. `scope.contradictions` has whole sentences with words of the setting in them, so keep those out of a log where the setting is private. `told.places` has a line about each place, in the order of `duchy.places`, and `told.lands` and `told.lakes` have the names of the lands and the lakes, the lands in the order of `duchy.grounds`: the cells to put labels on. Each of all three has a `guess`, true where the setting does not say which way the thing is from what it is placed by, so that it could as well be on another side of that, also where the model wrote a direction, and in `guesses` whether the `direction` or the `distance` is made up. `words` has what the setting says of the two, copied by the model: it is as private as the setting. `told.outside` has in which direction one leaves the map for what is not on it. That is also so for a place, a land or a lake that would be more than one and a half times as far from the first place as the map goes across, which has there also the point `at` that it would have, and which `told.problems` have as `too-far` with its `distance` and `direction`; a river goes over the edge towards it. Where such a place has a point in the third argument of `worldFromTold`, which is told of below, it is on the map all the same.

To let the player correct what the model read, take `worldFromAnswer` in its two steps. `const table = toldFromAnswer(answer, scope)` is a table without any points: what the setting says of each thing, from which other it is, which way and how far. A `distance` from a lake, or of a lake from something else, is to its shore, and one from any other land to the middle of that. The `in` of a place is the name of the land that it is in, or null where it is in none of them, and it is left out where the answer does not say. It goes beside `where`, which still says where the place is: what the setting has words for there stands, as far as two radii from the middle of the land, and all else gives way so that the place is in it. A place with an `in` and nothing else is somewhere in that land. One that the setting has farther off than that is told in the `problems` of `worldFromTold`. Where a lake and a town are both placed by the same mountains, and nothing says how they lie to each other, the point of the town can be in the lake: `worldMap` has it on the nearest dry cell. `worldFromTold(table, scope)` places what is in it, as often as you like and without a model. `HEIGHTS` and `COVERS` have what there is to choose from for the `height` and the `cover` of a land, `SIZES` for its `radius`, `SITES` and `WATERS` for the `kind` of a place and what it is `by` (a `footbridge`, `bridge` or `great_bridge` becomes a `bridge` of `worldMap`, a `ferry` a `spot`, a `ship` a `spot`, which is `afloat` where it is `by` some water, a `large_building` a `castle`), and `BETWEEN` for what `scope` has `between` the places. `coversOf(scope.between)` leaves out the `cover` that is not for such a map: a land can be `built` over only where people made all of the land, and is `grass` elsewhere, which is told in the `problems` of `worldFromTold`. The `radius` of a land is a number or one of these sizes, which goes along where the player changes `scope.across`: `landRadius(land.radius, scope.across)` is the number for it. Any other word is taken for `medium`, and told in the `problems` of `worldFromTold`. Leave out the `words` of what the player changed or added, as they are those of the setting. An empty one, `words.direction` or `words.distance`, tells that the value beside it is made up, by the model or here: leave that in where the player changed only the other. `USUAL_OFF` times `scope.across` is how far a place is from another where neither the setting nor the model says it. Add the name of something new to `scope` as well, and take out that of what is gone: the problems are told of the names there. `table.problems` has only what was misread in the answer; what cannot be placed is in the `problems` of `worldFromTold`.

After a change, only what belongs to it is to move. The third argument has the points that are settled, by name and as in `world`: `worldFromTold(table, scope, new Map([['Saltmouth', { x: -90, y: 40 }]]))`. All else is placed by what is said of it from there, so a village "10 km north of it" goes along.

- Give the old points of all that is to stay too, as they are and not rounded, or it may come to lie elsewhere.
- All is counted from the first place, or from what that is placed by in the end, such as a land in the middle. To move it alone, give the points of all the others.
- Where `scope.sea` is `null` and the `sea` of the first world has sides, set it to these, or the sea may change sides. Leave it `null` where that is empty: `[]` is for no sea at all, and no islands.
- Give `worldMap` the [`frame`](random-maps.md#a-world-that-is-known-already) of the first map, or all that it had once it grew.
- Where a place, a land and a lake have the same name, the point is that of the first of these. Give things names of their own to hold each.

`guess` still tells of the setting alone, and a point that does not fit what that says is told as `not-as-said`. After a change that can be an island or a harbour on it too, as they were brought together when they were placed.

The more places there are, the longer the second answer: give the request a `max_tokens` with room for it. A map has 40 places at most, 14 lands, 8 lakes and 8 rivers, and of the places those first that the setting says where they are.

`scope.named` has the names of all that is on the map, and after them what else the model named as in it: what there was no room for, and at times a family or an order that it took for a place. A name that is not in the text you gave it is missing. Compare them with the names `inside` the places too, which are not on the map either, to tell a player what is left out.

What is inside of a town is a question of its own, one for each. `townPrompt('Harrowgate')` asks for its quarters, its buildings and spots, the land right around it and its bridges, with the same setting as the user message, and `townFromAnswer(answer, 'Harrowgate')` reads the answer. `townPrompt` takes the names in the `inside` of the place as a second argument. Every quarter has a `kind`, one of the `QUARTER_KINDS`, and `kindFrom`: `setting` where that says what is there, or `guess` where the model picked the likeliest. Everything has the `side` of the town that it is on and how far `out`, null where the setting does not say, the water it is `by`, or `none`, and `near`: the ways to it from other things, each with its `direction` and its `metres`, and `minutes` where the setting has it so. A building or a spot has the quarter it is `in` too, and as its `crossing` whether it is itself a `footbridge`, `bridge`, `great_bridge` or `ferry`, null for all others. A bridge or a ferry without a name is not among them. `bridges` is the number that the setting gives, 50 at most, which can be with or without these. `words` has the words of the setting that the model copied for it, none where it made the value up, and is as private as the setting. `townFromAnswer` gives null where the answer cannot be read, and what the model can choose from is in `QUARTER_SUBJECTS`, `CROSSINGS`, `OUTS`, `TOWN_COVERS` and `GROUND_SIZES`. `rest` is the kind of the houses in no quarter, one of `REST_KINDS`, or null. No point is in it: work out the `at` of each for the `towns` of [`closerWorld`](closer.md).

## A house

A text that tells how a house is laid out can become its [rooms](rooms.md). The user message is the text alone, and `housePrompt` takes what the house is called.

<!-- examples/model.ts#house -->
```ts
import { houseFromAnswer, housePrompt, roomsFromTold } from 'pixel-hexmap/prompt';
import { housePlan } from 'pixel-hexmap/rooms';

const text = `
Ground floor: a taproom with four round tables, four chairs at each. The bar is at its east end, with no wall between.
Behind the kitchen is the office, which has no other door. Two guest rooms upstairs.
A passage leads from the cellar to the old mill.
`;
const inn = houseFromAnswer(await answerOf(housePrompt('The Lantern'), text), text);
const rooms = inn && roomsFromTold(inn);
const lantern = rooms && housePlan({ rooms, style: 'medieval' });
```

The model writes down only what the text says: which rooms there are, on which floor, of which kind, and what of their furniture, size, place, joins and ways out is told. `housePlan` makes up the rest.

- `houseFromAnswer` takes the text as well, to compare the names with it. `isCopied` of a room is false where the text does not have its name, so you can ask the player about that one. It gives null for an answer without a room.
- `problems` says what was left out: a kind, a floor or a thing that there is none of, another room that the house does not have, more rooms than there is place for. It is in English and has words of the text in it, so it is as private as the text.
- `floor` of a told room counts as people do: 1 is at the height of the street, 2 above it, -1 under it. `roomsFromTold` makes of that the floors of the plan, where the ground is 0. An `attic` comes above all numbered floors, what is on the `roof` above that, and a `yard` on the ground.
- The ids of the rooms are their names, with a number for the second of a name. For ids of your own, give `roomsFromTold(inn, ids)` one for each room, in the order of `inn.rooms`.
- What has no place in the house is in [`missingIn`](rooms.md#what-stands-in-a-room) and [`missingWays`](rooms.md#ways-between-rooms).
- At most 40 rooms are read, with 14 things, 4 joins and 4 ways out each. A `size` in square feet, ping or tatami comes out in square metres. That of the whole house is for you to know: a plan goes by its rooms.

Ask once and keep the plan, or the rooms: another answer can have other names and other kinds. `THING_SUBJECTS` says of each thing that can be told what it is, as `ROOM_SUBJECTS` does of the rooms.
