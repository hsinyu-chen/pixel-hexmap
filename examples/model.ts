// #region ask
import { hexScene } from 'pixel-hexmap/draw';
import { LOOK_PROMPTS, lookFromAnswer, lookQuestion } from 'pixel-hexmap/prompt';

async function drawnByModel(name: string, desc: string) {
  const way = 'parts';
  const { system, schema } = LOOK_PROMPTS[way];
  const response = await fetch('http://localhost:8080/v1/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model: 'your-model',
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: lookQuestion({ name, desc }) },
      ],
      response_format: { type: 'json_schema', json_schema: { name: 'look', schema } },
    }),
  });
  if (!response.ok) throw new Error(`The model answered ${response.status}.`);
  const text: string = (await response.json()).choices[0].message.content;
  return lookFromAnswer(JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1)), way);
}

const glass = await drawnByModel('Glass desert', 'Sand melted into glass that glows at night.');

const scene = hexScene({
  cols: 3,
  rows: 2,
  cells: [0, 1, 1, 0, 1, 0],
  looks: ['desert', glass ?? 'barren'],
});
// #endregion

export { glass, scene };
