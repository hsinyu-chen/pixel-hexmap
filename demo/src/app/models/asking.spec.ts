import { TestBed } from '@angular/core/testing';
import type { LLMStreamChunk } from '@hcs/llm-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Asking, CONNECT, type Connection, type Question } from './asking';
import { SavedModels } from './saved-models';

type Stream = Connection['provider']['generateContentStream'];

const QUESTION: Question<string> = {
  system: 'Say it.', text: 'What?', schema: { type: 'object' },
  read: answer => (typeof answer === 'object' && answer !== null && 'said' in answer ? String(answer.said) : null),
};

describe('Asking', () => {
  let stream: Stream;
  let connect: (id: string) => Promise<Connection | undefined>;
  let models: SavedModels;
  let asking: Asking;

  const answers = (...chunks: LLMStreamChunk[]) => { stream = async function* () { yield* chunks; }; };
  const ask = () => asking.ask(() => Promise.resolve(QUESTION));

  beforeEach(async () => {
    const provider: Connection['provider'] = {
      providerName: 'fake',
      generateContentStream: (...args) => stream(...args),
      getCapabilities: () => ({ supportsContextCaching: false, supportsThinking: false, supportsStructuredOutput: true, isLocalProvider: true, supportsSpeedMetrics: false }),
      isConfigured: () => true,
    };
    connect = () => Promise.resolve({ provider, settings: { temperature: 0.4 } });
    TestBed.configureTestingModule({ providers: [{ provide: CONNECT, useValue: (id: string) => connect(id) }] });
    models = TestBed.inject(SavedModels);
    await models.refresh();
    models.add({ id: 'a', name: 'Mine' });
    asking = TestBed.runInInjectionContext(() => new Asking());
  });

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it('reads the JSON among the words of an answer, without what the model thought', async () => {
    answers({ text: '{"said": "thought"}', thought: true }, { text: 'Here:\n```json\n{"said": ' }, { text: '"yes"}\n```' }, { finishReason: 'stop' });
    expect(await ask()).toBe('yes');
    expect([asking.isRunning(), asking.failure()]).toEqual([false, null]);
  });

  it('sends the prompt, the schema and the signal, and leaves the settings as they are', async () => {
    const sent = vi.fn<Stream>(async function* () { yield { text: '{"said": 1}' }; });
    stream = sent;
    await ask();
    expect(sent).toHaveBeenCalledWith({ temperature: 0.4 }, [{ role: 'user', parts: [{ text: 'What?' }] }], 'Say it.', { responseSchema: QUESTION.schema, signal: expect.any(AbortSignal) });
  });

  it('counts the seconds, and tells thinking from answering', async () => {
    vi.useFakeTimers();
    const steps: (() => void)[] = [];
    const step = () => new Promise<void>(resolve => steps.push(resolve));
    stream = async function* () {
      yield { text: 'Hm.', thought: true };
      await step();
      yield { text: '{"said": ' };
      await step();
      yield { text: '"yes"}' };
    };
    const answer = ask();
    await vi.advanceTimersByTimeAsync(3100);
    expect([asking.isRunning(), asking.seconds(), asking.isThinking()]).toEqual([true, 3, true]);
    steps[0]();
    await vi.advanceTimersByTimeAsync(1000);
    expect([asking.seconds(), asking.isThinking()]).toEqual([4, false]);
    steps[1]();
    expect(await answer).toBe('yes');
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops at once with a provider that never notices, and can be asked again', async () => {
    let signal: AbortSignal | undefined;
    stream = async function* (_settings, _contents, _system, config) {
      signal = config.signal;
      await new Promise(() => undefined);
      yield { text: '' };
    };
    void ask();
    await vi.waitFor(() => expect(signal).toBeDefined());
    asking.stop();
    expect([asking.isRunning(), signal?.aborted, asking.failure()]).toEqual([false, true, null]);
    answers({ text: '{"said": "again"}' });
    expect(await ask()).toBe('again');
  });

  it('has no use for an answer that comes after the stop, nor for its failure', async () => {
    let end: (fails: boolean) => void = () => undefined;
    stream = async function* () {
      if (await new Promise<boolean>(resolve => { end = resolve; })) throw new Error('late');
      yield { text: '{"said": "late"}' };
    };
    for (const fails of [false, true]) {
      const first = ask();
      await vi.waitFor(() => expect(asking.isRunning()).toBe(true));
      await Promise.resolve();
      await new Promise(resolve => setTimeout(resolve));
      asking.stop();
      const late = end;
      const second = ask();
      late(fails);
      expect(await first).toBeNull();
      expect([asking.isRunning(), asking.failure()]).toEqual([true, null]);
      await new Promise(resolve => setTimeout(resolve));
      asking.stop();
      end(false);
      expect(await second).toBeNull();
    }
  });

  it('stops while the part that asks is still loading', async () => {
    let load: (question: Question<string>) => void = () => undefined;
    const sent = vi.fn<Stream>();
    stream = sent;
    const answer = asking.ask(() => new Promise<Question<string>>(resolve => { load = resolve; }));
    asking.stop();
    expect(asking.isRunning()).toBe(false);
    load(QUESTION);
    expect(await answer).toBeNull();
    expect(sent).not.toHaveBeenCalled();
  });

  it.each<[string, LLMStreamChunk[]]>([
    ['empty', [{ finishReason: 'stop' }]],
    ['empty', [{ text: '{"said": 1}', thought: true }, { text: ' \n' }]],
    ['cut', [{ text: '{"said": "y' }, { finishReason: 'length' }]],
    ['cut', [{ text: 'Hm', thought: true }, { finishReason: 'MAX_TOKENS' }]],
    ['cut', [{ finishReason: 'max_output_tokens' }]],
    ['unreadable', [{ text: 'I cannot do that.' }, { finishReason: 'stop' }]],
    ['unreadable', [{ text: '{"else": 1}' }]],
    ['endless', [{ text: '{"said": "yes"}' }, { text: ' '.repeat(20_000) }]],
    ['endless', [{ text: 'Hm. '.repeat(13_000), thought: true }, { text: 'Hm. '.repeat(13_000), thought: true }, { text: '{"said": "yes"}' }]],
  ])('calls it %s', async (kind, chunks) => {
    answers(...chunks);
    expect(await ask()).toBeNull();
    expect([asking.failure(), asking.isRunning()]).toEqual([{ kind }, false]);
  });

  it('lets a model think for longer than it may answer', async () => {
    answers({ text: 'Hm. '.repeat(13_000), thought: true }, { text: '{"said": "yes"}' });
    expect(await ask()).toBe('yes');
  });

  it('takes an answer that is whole although it ran into the longest one', async () => {
    answers({ text: '{"said": "yes"}' }, { finishReason: 'length' });
    expect(await ask()).toBe('yes');
  });

  it('closes the connection of an answer without an end', async () => {
    let signal: AbortSignal | undefined;
    stream = async function* (_settings, _contents, _system, config) {
      signal = config.signal;
      for (;;) yield { text: 'again and again ' };
    };
    await ask();
    expect(signal?.aborted).toBe(true);
  });

  it('tells a connection that broke from one that was never made', async () => {
    stream = async function* () {
      yield { text: '{' };
      throw new TypeError('network error');
    };
    await ask();
    expect(asking.failure()).toEqual({ kind: 'broken' });
    // eslint-disable-next-line require-yield
    stream = async function* () { throw new TypeError('Failed to fetch'); };
    await ask();
    expect(asking.failure()).toEqual({ kind: 'noServer' });
  });

  it('says so when the settings are gone, and looks again which there are', async () => {
    const refresh = vi.spyOn(models, 'refresh').mockResolvedValue();
    connect = () => Promise.resolve(undefined);
    await ask();
    expect(asking.failure()).toEqual({ kind: 'gone' });
    expect(refresh).toHaveBeenCalled();
  });

  it('says so when the part that asks does not load, and forgets that with the next question', async () => {
    connect = () => Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
    await ask();
    expect(asking.failure()).toEqual({ kind: 'notLoaded' });
    void ask();
    expect(asking.failure()).toBeNull();
  });

  it('asks nothing without a model, and one thing at a time', async () => {
    const sent = vi.fn<Stream>(async function* () { yield { text: '{"said": "yes"}' }; });
    stream = sent;
    const [first, second] = [ask(), ask()];
    expect([await first, await second]).toEqual(['yes', null]);
    models.choose('gone');
    expect(await ask()).toBeNull();
    expect(sent).toHaveBeenCalledTimes(1);
  });
});
