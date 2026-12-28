import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { eventually } from '../testing/eventually';
import { Asking, type Question } from './asking';
import { BuiltIn, LANGUAGE_MODELS, type Availability } from './built-in';
import { fakeLanguageModels } from './fake-language-models';
import { BUILT_IN, SavedModels } from './saved-models';

const QUESTION: Question<string> = { system: 'Say it.', text: 'What?', schema: { type: 'object' }, read: answer => (answer ? JSON.stringify(answer) : null) };

describe('BuiltIn', () => {
  const settled = async () => {
    TestBed.tick();
    await new Promise(resolve => setTimeout(resolve));
  };
  const visit = async (available: Availability) => {
    const browser = fakeLanguageModels(available);
    TestBed.configureTestingModule({ providers: [{ provide: LANGUAGE_MODELS, useValue: browser.api }] });
    const builtIn = TestBed.inject(BuiltIn);
    await new Promise(resolve => setTimeout(resolve));
    const models = TestBed.inject(SavedModels);
    await models.refresh();
    models.choose(BUILT_IN);
    await settled();
    const asking = TestBed.inject(Asking);
    /** Asks, and gives the answer to come once the model has the question. */
    const ask = async (question = QUESTION) => {
      const [before, answer] = [browser.asked.length, asking.ask('block', () => Promise.resolve(question))];
      await eventually(() => expect(browser.asked.length).toBe(before + 1));
      return { answer };
    };
    return { browser, builtIn, models, asking, ask };
  };

  afterEach(() => {
    vi.useRealTimers();
    localStorage.clear();
  });

  it.each([
    [undefined, 'absent'], ['unavailable', 'absent'], ['downloadable', 'downloadable'], ['downloading', 'downloadable'], ['available', 'ready'],
  ] as const)('starts nothing by itself: %s is %s', async (available, step) => {
    const browser = fakeLanguageModels(available ?? 'unavailable');
    TestBed.configureTestingModule({ providers: [{ provide: LANGUAGE_MODELS, useValue: available && browser.api }] });
    const builtIn = TestBed.inject(BuiltIn);
    await settled();
    expect([builtIn.step(), browser.createdFrom]).toEqual([step, []]);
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
      expect(await answer).toEqual({ answer: `{"n":${n}}` });
    }
    expect(browser).toMatchObject({ systems: ['Say it.'], asked: ['What?', 'What?'], basesDestroyed: 0, clonesDestroyed: 2 });
    expect(new Set(browser.languages)).toEqual(new Set(['en']));
    expect(browser.options[0]).toEqual({ responseConstraint: QUESTION.schema, omitResponseConstraintInput: true, signal: expect.any(AbortSignal) });
  });

  it.each([
    ['withheld', new DOMException('filtered', 'NotReadableError'), 1],
    ['notDone', new DOMException('The model crashed', 'UnknownError'), 2],
    ['notDone', new TypeError('what'), 2],
  ])('says why there is no answer: %s, and can be asked again', async (kind, error, bases) => {
    const { browser, ask } = await visit('available');
    const { answer } = await ask();
    browser.refuse(error);
    expect(await answer).toEqual({ failure: { kind } });
    await ask();
    expect([browser.createdFrom.length, browser.basesDestroyed, browser.clonesDestroyed]).toEqual([bases, bases - 1, 1]);
  });

  it.each([['notDone', ' '], ['unreadable', '{"look": "Green gl']])('calls an answer without an end or a word %s', async (kind, text) => {
    const { browser, ask } = await visit('available');
    const { answer } = await ask();
    browser.answer(text);
    expect(await answer).toEqual({ failure: { kind } });
  });

  it('lets go of the model when it is stopped', async () => {
    const { browser, asking, ask } = await visit('available');
    const { answer } = await ask();
    asking.stop();
    expect([asking.isRunning(), browser.options[0].signal.aborted]).toEqual([false, true]);
    expect([await answer, browser.clonesDestroyed, browser.basesDestroyed]).toEqual([null, 1, 0]);
  });

  it.each(['never comes', 'comes late', 'fails late'])('makes a new session after a stop, where the first one %s', async how => {
    const { browser, asking, ask } = await visit('available');
    browser.isSlow = true;
    const first = asking.ask('block', () => Promise.resolve(QUESTION));
    await eventually(() => expect(browser.createdFrom.length).toBe(1));
    asking.stop();
    expect(browser.signals[0]!.aborted).toBe(true);
    if (how === 'comes late') browser.arrive();
    if (how === 'fails late') browser.fail(new DOMException('no', 'UnknownError'));
    if (how !== 'never comes') expect(await first).toBeNull();
    browser.isSlow = false;
    const { answer } = await ask();
    browser.answer('{"n": 1}');
    expect(await answer).toEqual({ answer: '{"n":1}' });
    expect([browser.createdFrom.length, browser.basesDestroyed]).toEqual([2, how === 'comes late' ? 1 : 0]);
    expect(browser.signals[1]!.aborted).toBe(false);
  });

  it('lets go of the model when another one is chosen, but not of an answer on its way', async () => {
    const { browser, models, ask } = await visit('available');
    const { answer } = await ask();
    models.choose('another');
    await settled();
    expect(browser.basesDestroyed).toBe(0);
    browser.answer('{"n": 1}');
    expect(await answer).toEqual({ answer: '{"n":1}' });
    expect(browser.basesDestroyed).toBe(1);
    models.choose(BUILT_IN);
    await settled();
    const next = await ask();
    browser.answer('{"n": 2}');
    await next.answer;
    expect(browser.basesDestroyed).toBe(1);
    models.choose('another');
    await settled();
    expect([browser.createdFrom.length, browser.basesDestroyed]).toEqual([2, 2]);
  });

  it('lets go of the model when the page is left', async () => {
    const { browser, ask } = await visit('available');
    const { answer } = await ask();
    browser.answer('{"n": 1}');
    await answer;
    window.dispatchEvent(new Event('pagehide'));
    expect(browser.basesDestroyed).toBe(1);
    await ask();
    expect(browser.createdFrom.length).toBe(2);
  });

  it('lets go of the model five minutes after the last answer, and has it again for the next question', async () => {
    const { browser, asking } = await visit('available');
    vi.useFakeTimers();
    const minutes = (count: number) => vi.advanceTimersByTimeAsync(count * 60_000);
    const answered = async () => {
      const answer = asking.ask('block', () => Promise.resolve(QUESTION));
      // Longer than a session is kept that nobody asks.
      await minutes(6);
      browser.answer('{"n": 1}');
      expect(await answer).toEqual({ answer: '{"n":1}' });
    };
    await answered();
    await minutes(4.9);
    await answered();
    await minutes(4.9);
    expect([browser.createdFrom.length, browser.basesDestroyed]).toEqual([1, 0]);
    await minutes(0.2);
    expect(browser.basesDestroyed).toBe(1);
    await answered();
    expect([browser.createdFrom.length, vi.getTimerCount()]).toEqual([2, 1]);
  });

  it('takes two presses for one, also while it still looks how far the model is', async () => {
    const { browser, builtIn } = await visit('downloadable');
    const presses = [builtIn.download(), builtIn.download()];
    expect(builtIn.step()).toBe('downloading');
    await settled();
    expect(browser.createdFrom).toEqual(['downloadable']);
    browser.arrive();
    await Promise.all(presses);
    expect([builtIn.step(), browser.createdFrom.length]).toEqual(['downloaded', 1]);
  });

  it('takes a press for its own while it looks whether another page downloads', async () => {
    const { browser, builtIn, models } = await visit('downloadable');
    models.choose('another');
    TestBed.tick();
    models.choose(BUILT_IN);
    TestBed.tick();
    void builtIn.download();
    await settled();
    expect([builtIn.step(), browser.createdFrom]).toEqual(['downloading', ['downloadable']]);
  });

  it.each([
    ['is gone where the browser has none any more', 'unavailable', 'NetworkError', 'absent'],
    ['can be tried again where there is no room', 'unavailable', 'QuotaExceededError', 'failed'],
    ['can be tried again where the model is still to be had', 'downloadable', 'NetworkError', 'failed'],
  ] as const)('%s after a download that failed', async (_, available, name, step) => {
    const { browser, builtIn, models } = await visit('downloadable');
    const coming = builtIn.download();
    await settled();
    browser.available = available;
    browser.fail(new DOMException('', name));
    await coming;
    expect([builtIn.step(), models.toAsk(), models.isLost()]).toEqual([step, step === 'failed' ? BUILT_IN : null, step !== 'failed']);
  });

  it('says the same each time while the disk is full, and downloads once there is room', async () => {
    const { browser, builtIn, models } = await visit('downloadable');
    const coming = builtIn.download();
    await settled();
    browser.available = 'unavailable';
    browser.fail(new DOMException('', 'QuotaExceededError'));
    await coming;
    for (let press = 0; press < 2; press++) {
      expect([builtIn.step(), builtIn.downloadFailure(), models.toAsk()]).toEqual(['failed', 'noSpace', BUILT_IN]);
      await builtIn.download();
    }
    models.choose('another');
    await settled();
    models.choose(BUILT_IN);
    await settled();
    expect([builtIn.step(), browser.createdFrom.length]).toEqual(['failed', 1]);
    browser.available = 'downloadable';
    void builtIn.download();
    await settled();
    expect([builtIn.step(), browser.createdFrom.length]).toEqual(['downloading', 2]);
  });

  it('tells of a model that came until it is asked something', async () => {
    const { browser, builtIn, ask } = await visit('downloadable');
    const coming = builtIn.download();
    await settled();
    browser.arrive();
    await coming;
    expect([builtIn.step(), browser.basesDestroyed]).toEqual(['downloaded', 1]);
    await ask();
    expect(builtIn.step()).toBe('ready');
  });

  it.each([
    ['noNetwork', new DOMException('Download failed', 'NetworkError')],
    ['notAllowed', new DOMException('Requires a user gesture', 'NotAllowedError')],
    ['noSpace', new DOMException('The device does not have enough space for the model', 'OperationError')],
    ['noSpace', new DOMException('', 'QuotaExceededError')],
    ['unknown', new DOMException('Something', 'OperationError')],
  ])('says why a download failed as far as it is known: %s', async (why, error) => {
    const { browser, builtIn } = await visit('downloadable');
    const coming = builtIn.download();
    await settled();
    browser.fail(error);
    await coming;
    expect([builtIn.step(), builtIn.downloadFailure()]).toEqual(['failed', why]);
  });

  it.each([['downloadable', 'removed', 'downloadable'], ['downloading', 'removed', 'downloadable'], ['unavailable', 'absent', 'absent']] as const)(
    'downloads nothing for a question when the model is %s by then', async (available, kind, step) => {
      const { browser, builtIn, asking } = await visit('available');
      browser.available = available;
      expect(await asking.ask('block', () => Promise.resolve(QUESTION))).toEqual({ failure: { kind } });
      expect([builtIn.step(), browser.createdFrom]).toEqual([step, []]);
    });
});
