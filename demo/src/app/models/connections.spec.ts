import { afterEach, describe, expect, it, vi } from 'vitest';
import { blockQuestion } from '../block-maker/block-question';
import { mapQuestion } from '../described-map/map-question';
import type { Connection, Question } from './asking';
import { PROVIDERS } from './connections';

const QUESTIONS: Readonly<Record<string, Question<unknown>>> = {
  'a block of parts': blockQuestion('A bog', 'parts', []), 'a block of shapes': blockQuestion('A bog', 'shapes', []), 'a map': mapQuestion('A bog'),
};
const NAMES = ['llama.cpp', 'openai', 'openai-responses', 'gemini'];

const to = (name: string): Connection => ({ provider: PROVIDERS.getProvider(name)!, settings: { baseUrl: 'http://127.0.0.1:9/v1', apiKey: 'test-only' } });

/** Refuses every request, and gives what was sent for `question`. */
async function sentFor({ provider, settings }: Connection, { system, text, schema }: Question<unknown>) {
  const sent: string[] = [];
  vi.stubGlobal('fetch', (_address: unknown, init?: RequestInit) => {
    if (typeof init?.body === 'string') sent.push(init.body);
    return Promise.resolve(Response.json({ error: { message: 'No.' } }, { status: 400 }));
  });
  await expect(async () => {
    for await (const chunk of provider.generateContentStream(settings, [{ role: 'user', parts: [{ text }] }], system, { responseSchema: schema })) void chunk;
  }).rejects.toThrow();
  return sent;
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
    const sent = await sentFor(to(name), question);
    const objects = objectsIn(JSON.parse(sent.at(-1)!));
    expect(objects.length).toBe(objectsIn(question.schema).length);
    for (const { properties, required } of objects) expect(required).toEqual(Object.keys(properties));
  });
});
