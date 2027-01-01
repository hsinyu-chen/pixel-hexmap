// #region ask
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
// #endregion

// #region look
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
// #endregion

// #region map
import { mapFromAnswer, mapPrompt } from 'pixel-hexmap/prompt';

const size = { cols: 32, rows: 20 };
const words = 'A snowy plain with a lone castle in the north-east corner. A road runs from the castle to a small town in the south-west.';
const planned = mapFromAnswer(await answerOf(mapPrompt(size), words), size);

if (planned) console.log(planned.plan);
const winter = planned && hexScene(planned.map);
// #endregion

// #region world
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
// #endregion

// #region house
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
// #endregion

export { duchy, glass, lantern, planned, scene, told, winter };
