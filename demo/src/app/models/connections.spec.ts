import { afterEach, describe, expect, it, vi } from 'vitest';
import { blockQuestion } from '../block-maker/block-question';
import { mapQuestion } from '../described-map/map-question';
import type { Connection, Question } from './asking';
import { PROVIDERS } from './connections';
import { failureOf } from './failure';

const QUESTIONS: Readonly<Record<string, Question<unknown>>> = {
  'a block of parts': blockQuestion('A bog', 'parts', []), 'a block of shapes': blockQuestion('A bog', 'shapes', []), 'a map': mapQuestion('A bog'),
};
const NAMES = ['llama.cpp', 'openai', 'openai-responses', 'gemini'];

const to = (name: string): Connection => ({ provider: PROVIDERS.getProvider(name)!, settings: { baseUrl: 'http://127.0.0.1:9/v1', apiKey: 'test-only' } });

/** Has every request answered with `status`, and gives the error that comes of `question` with what was sent. */
async function refusal(status: number, { provider, settings }: Connection, { system, text, schema }: Question<unknown>) {
  const sent: string[] = [];
  vi.stubGlobal('fetch', (_address: unknown, init?: RequestInit) => {
    if (typeof init?.body === 'string') sent.push(init.body);
    return Promise.resolve(Response.json({ error: { message: 'No.' } }, { status }));
  });
  try {
    for await (const chunk of provider.generateContentStream(settings, [{ role: 'user', parts: [{ text }] }], system, { responseSchema: schema })) void chunk;
  } catch (error) {
    return { error, sent };
  }
  throw new Error('Nothing was refused.');
}

/** Every description of an object in `value`. */
function objectsIn(value: unknown): { readonly properties: object; readonly required?: readonly string[] }[] {
  if (typeof value !== 'object' || value === null) return [];
  const inside = Object.values(value).flatMap(objectsIn);
  return 'properties' in value ? [value as { properties: object }, ...inside] : inside;
}

describe.each(NAMES)('%s', name => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(Object.entries(QUESTIONS))('is asked for every key of %s', async (_what, question) => {
    const { sent } = await refusal(400, to(name), question);
    const objects = objectsIn(JSON.parse(sent.at(-1)!));
    expect(objects.length).toBe(objectsIn(question.schema).length);
    for (const { properties, required } of objects) expect(required).toEqual(Object.keys(properties));
  });

  it.each([[401, name === 'llama.cpp' ? 'locked' : 'refused'], [404, 'service']])('says with %i what is wrong', async (status, kind) => {
    const { error } = await refusal(status, to(name), QUESTIONS['a map']);
    expect(failureOf(error, to(name), false).kind).toBe(kind);
  });
});
