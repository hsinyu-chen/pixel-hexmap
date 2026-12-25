import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Asking, type Question } from './asking';
import { BUILT_IN, BuiltIn, LANGUAGE_MODELS } from './built-in';
import { fakeLanguageModels, type Availability } from './fake-language-models';
import { SavedModels } from './saved-models';

const QUESTION: Question<string> = { system: 'Say it.', text: 'What?', schema: { type: 'object' }, read: answer => (answer ? JSON.stringify(answer) : null) };

describe('BuiltIn', () => {
  const visit = async (available?: Availability) => {
    const browser = fakeLanguageModels(available ?? 'unavailable');
    TestBed.configureTestingModule({ providers: [{ provide: LANGUAGE_MODELS, useValue: available && browser.api }] });
    const builtIn = TestBed.inject(BuiltIn);
    await new Promise(resolve => setTimeout(resolve));
    TestBed.inject(SavedModels).chosen.set(BUILT_IN);
    const asking = TestBed.runInInjectionContext(() => new Asking());
    /** Asks, and gives the answer to come once the model has the question. */
    const ask = async (question = QUESTION) => {
      const [before, answer] = [browser.asked.length, asking.ask(() => Promise.resolve(question))];
      await vi.waitFor(() => expect(browser.asked.length).toBe(before + 1));
      return { answer };
    };
    return { browser, builtIn, asking, ask };
  };

  afterEach(() => vi.restoreAllMocks());

  it.each([
    [undefined, 'absent'], ['unavailable', 'absent'], ['downloadable', 'downloadable'], ['downloading', 'elsewhere'], ['available', 'ready'],
  ] as const)('starts nothing by itself: %s is %s', async (available, step) => {
    const { browser, builtIn } = await visit(available);
    expect([builtIn.step(), browser.created]).toEqual([step, 0]);
  });

  it('is not there in a browser that will not tell', async () => {
    const { api } = fakeLanguageModels('available');
    TestBed.configureTestingModule({ providers: [{ provide: LANGUAGE_MODELS, useValue: { ...api, availability: () => Promise.reject(new Error('no')) } }] });
    const builtIn = TestBed.inject(BuiltIn);
    await new Promise(resolve => setTimeout(resolve));
    expect(builtIn.step()).toBe('absent');
  });

  it('asks each question in a session of its own, after one system prompt', async () => {
    const { browser, ask } = await visit('available');
    for (const n of [1, 2]) {
      const { answer } = await ask();
      browser.answer(`{"n": ${n}}`);
      expect(await answer).toBe(`{"n":${n}}`);
    }
    expect(browser).toMatchObject({ systems: ['Say it.'], asked: ['What?', 'What?'], destroyed: 2 });
    expect(browser.options[0]).toEqual({ responseConstraint: QUESTION.schema, omitResponseConstraintInput: true, signal: expect.any(AbortSignal) });
  });

  it.each([
    ['withheld', new DOMException('filtered', 'NotReadableError'), 1],
    ['notDone', new DOMException('The model crashed', 'UnknownError'), 2],
    ['notDone', new TypeError('what'), 2],
  ])('says why there is no answer: %s, and can be asked again', async (kind, error, created) => {
    const { browser, asking, ask } = await visit('available');
    const { answer } = await ask();
    browser.refuse(error);
    expect([await answer, asking.failure()]).toEqual([null, { kind }]);
    await ask();
    expect([browser.created, browser.destroyed]).toEqual([created, 1]);
  });

  it.each([['notDone', ' '], ['unreadable', '{"look": "Green gl']])('calls an answer without an end or a word %s', async (kind, text) => {
    const { browser, asking, ask } = await visit('available');
    const { answer } = await ask();
    browser.answer(text);
    expect([await answer, asking.failure()]).toEqual([null, { kind }]);
  });

  it('lets go of the model when it is stopped', async () => {
    const { browser, asking, ask } = await visit('available');
    const { answer } = await ask();
    asking.stop();
    expect([asking.isRunning(), browser.options[0].signal.aborted]).toEqual([false, true]);
    expect([await answer, asking.failure(), browser.destroyed]).toEqual([null, null, 1]);
  });

  it('tells of a model that came until it is asked something', async () => {
    const { browser, builtIn, ask } = await visit('downloadable');
    const coming = builtIn.download();
    browser.arrive();
    await coming;
    expect([builtIn.step(), browser.destroyed]).toEqual(['downloaded', 1]);
    await ask();
    expect(builtIn.step()).toBe('ready');
  });

  it('downloads nothing for a question when the browser has removed the model', async () => {
    const { browser, builtIn, asking } = await visit('available');
    browser.available = 'downloadable';
    expect(await asking.ask(() => Promise.resolve(QUESTION))).toBeNull();
    expect([asking.failure(), builtIn.step(), browser.created]).toEqual([{ kind: 'removed' }, 'downloadable', 0]);
  });
});
