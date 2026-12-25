import 'fake-indexeddb/auto';
import { TestBed } from '@angular/core/testing';
import { LLM_STORAGE_TOKEN } from '@hcs/llm-angular-common';
import { BrowserIndexedDBStorage, type ILLMStorage } from '@hcs/llm-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Asking, CONNECT, type Connection, type Question } from './asking';
import { BuiltIn, LANGUAGE_MODELS, type Availability, type LanguageModelSession } from './built-in';
import { ModelSettings } from './model-settings';
import { BUILT_IN, MODELS_DATABASE, SavedModels } from './saved-models';

const QUESTION: Question<boolean> = { system: 'Say it.', text: 'What?', schema: {}, read: () => true };

/** Numbers from 0 to 1 that are the same for the same `seed`. */
function numbersOf(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let mixed = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32;
  };
}

describe('The model that is asked', () => {
  /** What another tab of this browser saves with. */
  const elsewhere = new BrowserIndexedDBStorage(MODELS_DATABASE);
  let available: Availability;
  let asked: string[];
  let page: { readonly models: SavedModels; readonly asking: Asking; readonly settings: ILLMStorage };

  const settled = async () => {
    TestBed.tick();
    await new Promise(resolve => setTimeout(resolve));
    TestBed.tick();
  };

  const visit = () => {
    TestBed.resetTestingModule();
    const session: LanguageModelSession = {
      clone: () => Promise.resolve(session),
      prompt: () => {
        asked.push(BUILT_IN);
        return Promise.resolve('{}');
      },
      destroy: () => undefined,
    };
    const providerOf = (id: string): Connection['provider'] => ({
      providerName: 'fake',
      async *generateContentStream() {
        asked.push(id);
        yield { text: '{}' };
      },
      getCapabilities: () => ({ supportsContextCaching: false, supportsThinking: false, supportsStructuredOutput: true, isLocalProvider: false, supportsSpeedMetrics: false }),
      isConfigured: () => true,
    });
    TestBed.configureTestingModule({ providers: [
      { provide: LANGUAGE_MODELS, useValue: { availability: () => Promise.resolve(available), create: () => Promise.resolve(session) } },
      {
        provide: CONNECT,
        useFactory: () => async (id: string) => (id === BUILT_IN ? TestBed.inject(BuiltIn).connection : await elsewhere.getById(id) && { provider: providerOf(id), settings: {} }),
      },
    ] });
    page = {
      models: TestBed.inject(SavedModels),
      asking: TestBed.runInInjectionContext(() => new Asking()),
      settings: TestBed.createComponent(ModelSettings).debugElement.injector.get(LLM_STORAGE_TOKEN),
    };
  };

  const config = (id: string) => ({ id, name: id, provider: 'openai', settings: {} });

  beforeEach(async () => {
    localStorage.clear();
    for (const { id } of await elsewhere.getAll()) await elsewhere.delete(id);
    [available, asked] = ['available', []];
    visit();
  });
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });

  it.each(Array.from({ length: 60 }, (_, seed) => seed))('is the one the visitor set last, or none, whatever happens: %i', async seed => {
    const random = numbersOf(seed);
    const oneOf = <T>(all: readonly T[]) => all.at(Math.floor(random() * all.length));
    let set: string | null = null;
    let count = 0;
    const fails = () => vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new Error('no'); });
    const choose = (id: string | undefined) => {
      if (id === undefined) return;
      page.models.choose(id);
      set = id;
    };
    const events: Record<string, () => unknown> = {
      'chosen in the list': () => choose(oneOf([...page.models.all().map(({ id }) => id), ...(page.models.hasBuiltIn() ? [BUILT_IN] : [])])),
      'the built-in one pressed': () => choose(page.models.hasBuiltIn() ? BUILT_IN : undefined),
      'saved here': async () => {
        set = `here ${++count}`;
        await page.settings.save(config(set));
      },
      'changed here': async () => {
        const saved = oneOf(await elsewhere.getAll());
        if (saved) await page.settings.save({ ...saved, name: `${saved.name}'` });
      },
      'saved elsewhere': () => elsewhere.save(config(`elsewhere ${++count}`)),
      'several saved elsewhere': () => Promise.all([1, 2].map(() => elsewhere.save(config(`elsewhere ${++count}`)))),
      'deleted here': async () => page.settings.delete(oneOf(await elsewhere.getAll())?.id ?? ''),
      'deleted elsewhere': async () => elsewhere.delete(oneOf(await elsewhere.getAll())?.id ?? ''),
      'the chosen one deleted': () => elsewhere.delete(set ?? ''),
      'the settings closed': () => page.models.refresh(),
      'read late': () => { void page.models.refresh(); },
      'a read that fails': async () => {
        const open = fails();
        await page.models.refresh();
        open.mockRestore();
      },
      'the built-in one gone': () => { available = 'unavailable'; },
      'the built-in one back': () => { available = 'available'; },
      'opened anew': visit,
      'opened anew, and read once that works': async () => {
        const open = fails();
        visit();
        await settled();
        expect(page.models.isLost() && set !== BUILT_IN, past.join(' > ')).toBe(false);
        open.mockRestore();
      },
    };
    const past: string[] = [];
    const check = async () => {
      expect([set, null], past.join(' > ')).toContain(page.models.toAsk());
      const before = asked.length;
      await page.asking.ask(() => Promise.resolve(QUESTION));
      expect(asked.slice(before).filter(id => id !== set), past.join(' > ')).toEqual([]);
    };
    for (let step = 0; step < 30; step++) {
      const name = oneOf(Object.keys(events))!;
      past.push(name);
      await events[name]();
      await check();
      if (random() < 0.5) await settled();
    }
    // It is that one, too, once all is looked for.
    visit();
    await page.models.refresh();
    await settled();
    const isThere = set !== null && (set === BUILT_IN ? available === 'available' : await elsewhere.getById(set) !== undefined);
    expect([page.models.toAsk(), page.models.isLost()], past.join(' > ')).toEqual([isThere ? set : null, set !== null && !isThere]);
    await check();
  });
});
