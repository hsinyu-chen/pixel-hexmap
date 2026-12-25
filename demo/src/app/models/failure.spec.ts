import { LLMHttpError, type LLMProviderConfig } from '@hcs/llm-core';
import { describe, expect, it } from 'vitest';
import type { Connection } from './asking';
import { failureOf, withoutKey } from './failure';

const KEY = 'sk-test-4f9a2c7e1b';

const to = (settings: LLMProviderConfig, { isLocalProvider = false, isConfigured = true, providerName = 'openai' } = {}): Connection => ({
  provider: {
    providerName,
    generateContentStream: () => { throw new Error('Nothing is asked here.'); },
    getCapabilities: () => ({ supportsContextCaching: false, supportsThinking: false, supportsStructuredOutput: true, isLocalProvider, supportsSpeedMetrics: false }),
    isConfigured: () => isConfigured,
  },
  settings,
});

describe('failureOf', () => {
  it.each([
    'http://localhost:1234/v1', 'http://127.0.0.1:8080', 'http://[::1]:8080', 'http://192.168.1.9:11434/v1', 'http://172.20.0.2', 'http://10.0.0.3', 'http://100.101.1.2',
    'http://my-computer:8080', 'http://box.local', 'http://[fd00::1]:80', 'localhost:8080',
  ])('takes %s for a server near the visitor', baseUrl => {
    const error = new TypeError('Failed to fetch');
    expect(failureOf(error, to({ baseUrl }), false)).toEqual({ kind: 'noServer' });
    expect(failureOf(error, to({ baseUrl }), true)).toEqual({ kind: 'noServerFromWeb' });
  });

  it.each(['https://api.example.com/v1', 'https://172.40.0.1', 'https://100.20.1.1', 'https://10.example.com', 'https://mylocal.com'])('takes %s for a service', baseUrl => {
    expect(failureOf(new TypeError('Failed to fetch'), to({ baseUrl }, { isLocalProvider: true }), true)).toEqual({ kind: 'noService' });
  });

  it('goes by the provider where no address is given', () => {
    const error = new TypeError('Load failed');
    expect(failureOf(error, to({ baseUrl: ' ' }, { isLocalProvider: true, isConfigured: false }), false)).toEqual({ kind: 'noServer' });
    expect(failureOf(error, to({}), false)).toEqual({ kind: 'noService' });
  });

  it('goes by no address with Gemini, where one can lie in the settings from before', () => {
    expect(failureOf(new TypeError('Failed to fetch'), to({ baseUrl: 'http://localhost:1234/v1' }, { providerName: 'gemini' }), false)).toEqual({ kind: 'noService' });
  });

  it('sends nobody to look for a key where the settings have no place for one', () => {
    expect(failureOf(new LLMHttpError('llama.cpp OAI error (401): Invalid API Key', 401), to({}, { providerName: 'llama.cpp' }), false)).toEqual({ kind: 'locked', says: 'llama.cpp OAI error (401): Invalid API Key' });
  });

  it('says which settings lack something', () => {
    expect(failureOf(new Error('needs a base URL'), to({}, { isConfigured: false }), false)).toEqual({ kind: 'incomplete' });
  });

  it.each([
    [new LLMHttpError(`OpenAI API error (401): {"error": {"message": "Wrong key: ${KEY}"}}`, 401), 'refused', 'Wrong key: •••'],
    [new LLMHttpError('OpenAI API error (403): {"message": "Not for you"}', 403), 'refused', 'Not for you'],
    [Object.assign(new Error(JSON.stringify({ error: { code: 400, message: JSON.stringify({ error: { message: 'API key not valid.' } }) } })), { status: 400 }), 'refused', 'API key not valid.'],
    [new LLMHttpError('OpenAI API error (429): {"error": "Too many for this API key"}', 429), 'service', 'Too many for this API key'],
    [new LLMHttpError('llama.cpp OAI error (500): out of memory', 500), 'service', 'llama.cpp OAI error (500): out of memory'],
    ['odd', 'service', 'odd'],
  ])('reads what a service says: %s', (error, kind, says) => {
    expect(failureOf(error, to({ apiKey: ` ${KEY} ` }), false)).toEqual({ kind, says });
  });

  it('takes a key that no request can carry for a wrong one, and says nothing of it', () => {
    expect(failureOf(new TypeError('Bearer 金鑰 is an invalid header value'), to({ apiKey: '金鑰' }), false)).toEqual({ kind: 'refused' });
  });

  it('knows a part of the page that did not load', () => {
    expect(failureOf(new TypeError('Failed to fetch dynamically imported module: https://page.example/sdk.js'), to({}), true)).toEqual({ kind: 'notLoaded' });
  });

  it('makes a long text short, with no piece of the key at its end', () => {
    const { says } = failureOf(new LLMHttpError(`Error (500):\n${'x '.repeat(85)}${KEY}${' y'.repeat(200)}`, 500), to({ apiKey: KEY }), false);
    expect(says!.length).toBeLessThanOrEqual(201);
    expect(says).toMatch(/•••.*…$/);
    expect(says).not.toContain('sk-');
  });
});

describe('withoutKey', () => {
  it.each([
    [`a ${KEY} b ${KEY}`, KEY, 'a ••• b •••'],
    [`a ${KEY.slice(0, 12)}`, KEY, 'a •••'],
    [`Bearer%20${KEY}`, KEY, 'Bearer%20•••'],
    ['the end is ...7e1b', KEY, 'the end is ...7e1b'],
    ['a secret', 'secret', 'a •••'],
    ['none of it', 'none', 'none of it'],
    ['nothing', '', 'nothing'],
  ])('hides the key in %s', (text, key, shown) => {
    expect(withoutKey(text, key)).toBe(shown);
  });
});
