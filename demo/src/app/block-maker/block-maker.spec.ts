import 'fake-indexeddb/auto';
import { inject } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserIndexedDBStorage, type LLMContent, type LLMStreamChunk } from '@hcs/llm-core';
import axe from 'axe-core';
import { BUILTIN_TILE_IDS } from 'pixel-hexmap';
import { LOOK_PROMPTS } from 'pixel-hexmap/prompt';
import { fakeCanvas } from 'pixel-hexmap/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { App } from '../app';
import { MOST_ADDED } from '../blocks';
import { MapState } from '../map-state';
import { CONNECT, type Connection } from '../models/asking';
import { BuiltIn, LANGUAGE_MODELS, type Availability, type LanguageModels } from '../models/built-in';
import { fakeLanguageModels } from '../models/fake-language-models';
import { BUILT_IN, MODELS_DATABASE, SavedModels } from '../models/saved-models';
import { packed } from '../share';
import { BlockMaking } from './block-making';

const GLASS = {
  look: 'Green glass that glows.', ground_color: '#2f6f6a', pattern: 'none', pattern_color: '#8ff0d8', liquid: false, height: 'low', edge: 'normal',
  things: [{ part: 'crystals', color: '#b8fff0', amount: 'some' }, { part: 'rock', color: '#123c3a', amount: 'few' }],
};

describe('BlockMaker', () => {
  const storage = new BrowserIndexedDBStorage(MODELS_DATABASE);
  let fixture: ComponentFixture<App>;
  let host: HTMLElement;
  let state: MapState;
  /** What the model was asked, and how to answer it. */
  let asked: { readonly contents: LLMContent[]; readonly system: string; readonly answer: (chunk: LLMStreamChunk | Error) => void }[];

  const open = async (languageModels?: LanguageModels) => {
    const provider: Connection['provider'] = {
      providerName: 'fake',
      async *generateContentStream(_settings, contents, system) {
        const chunk = await new Promise<LLMStreamChunk | Error>(answer => asked.push({ contents, system, answer }));
        if (chunk instanceof Error) throw chunk;
        yield chunk;
      },
      getCapabilities: () => ({ supportsContextCaching: false, supportsThinking: false, supportsStructuredOutput: true, isLocalProvider: false, supportsSpeedMetrics: false }),
      isConfigured: () => true,
    };
    TestBed.configureTestingModule({ providers: [
      {
        provide: CONNECT,
        useFactory: () => {
          const { connection } = inject(BuiltIn);
          return (id: string) => Promise.resolve(id === BUILT_IN ? connection : { provider, settings: { apiKey: 'test-only-key' } });
        },
      },
      { provide: LANGUAGE_MODELS, useValue: languageModels },
    ] });
    fixture = TestBed.createComponent(App);
    host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    state = TestBed.inject(MapState);
    await fixture.whenStable();
    await openTab(0);
  };

  beforeEach(async () => {
    for (const { id } of await storage.getAll()) await storage.delete(id);
    fakeCanvas();
    asked = [];
    await open();
  });

  afterEach(() => {
    fixture.destroy();
    host.remove();
    location.hash = '';
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const openTab = async (at: number) => {
    host.querySelectorAll<HTMLButtonElement>('[role=tab]')[at].click();
    await fixture.whenStable();
  };
  /** Opens the page anew in a browser whose own model is as `available` as it says. */
  const visit = async (available: Availability) => {
    fixture.destroy();
    host.remove();
    TestBed.resetTestingModule();
    const browser = fakeLanguageModels(available);
    await open(browser.api);
    return browser;
  };
  const maker = () => host.querySelector<HTMLElement>('app-block-maker')!;
  const button = (text: string) => [...maker().querySelectorAll('button')].find(({ textContent }) => textContent.trim() === text);
  const told = () => maker().querySelector('.told')!.textContent.trim();
  const press = async (text: string) => {
    button(text)!.click();
    await fixture.whenStable();
  };
  /** Reads the saved models again, as when the settings are closed. */
  const refreshed = async () => {
    await TestBed.inject(SavedModels).refresh();
    await fixture.whenStable();
  };
  const saved = async (...names: string[]) => {
    for (const name of names) await storage.save({ id: name, name, provider: 'openai', settings: {} });
    await refreshed();
  };
  /** Saves models, the first of which the visitor chooses. */
  const connected = async (names = ['Mine', 'Other']) => {
    await saved(...names);
    await choose(names[0]);
  };
  const type = async (sentence: string) => {
    const field = maker().querySelector<HTMLInputElement>('input[name=sentence]')!;
    field.value = sentence;
    field.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  };
  const choose = async (id: string) => {
    const select = maker().querySelector('select')!;
    select.value = id;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
  };
  /** Presses the button, and waits until the model has the question. */
  const draw = async () => {
    const before = asked.length;
    await press('Draw it');
    await vi.waitFor(() => expect(asked.length).toBe(before + 1));
  };
  const answer = async (chunk: LLMStreamChunk | Error = { text: JSON.stringify(GLASS) }) => {
    asked.at(-1)!.answer(chunk);
    await vi.waitFor(() => expect(button('Stop')).toBeUndefined());
    await fixture.whenStable();
  };
  const violations = async () => (await axe.run(host, { rules: { 'color-contrast': { enabled: false } } })).violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`);

  it('offers to connect a model while there is none', () => {
    expect(button('Connect a model')).toBeDefined();
    expect(maker().querySelector('form')).toBeNull();
  });

  it('makes a block from a sentence, takes it and shows what the model says of it', async () => {
    await connected();
    await type('  Glass desert ');
    const undoable = state.canUndo();
    await draw();
    expect(asked[0].system).toBe(LOOK_PROMPTS.parts.system);
    expect(asked[0].contents).toEqual([{ role: 'user', parts: [{ text: 'Terrain: Glass desert' }] }]);
    await answer();
    expect(state.block()).toMatchObject({ from: 'recipe', number: 1, name: 'Glass desert', look: { props: [{ part: 'crystals' }, { part: 'rock' }] } });
    expect(told()).toContain('“Glass desert” is added');
    expect(told()).toContain('Green glass that glows.');
    state.undo();
    expect([undoable, state.canUndo(), state.isAdded()]).toEqual([false, false, false]);
  });

  it('asks for other pictures when the same sentence comes again, and only then', async () => {
    await connected();
    await type('Glass');
    await draw();
    await answer();
    await draw();
    expect(asked[1].contents[0].parts[0].text).toBe('Terrain: Glass\n\nParts it has now: crystals, rock');
    await answer();
    expect(state.block().name).toBe('Glass 2');
    maker().querySelector<HTMLInputElement>('app-choice input[value=shapes]')!.click();
    await fixture.whenStable();
    await draw();
    expect([asked[2].system, asked[2].contents[0].parts[0].text]).toEqual([LOOK_PROMPTS.shapes.system, 'Terrain: Glass']);
    await answer();
    maker().querySelector<HTMLInputElement>('app-choice input[value=parts]')!.click();
    await type('Ice');
    await draw();
    expect(asked[3].contents[0].parts[0].text).toBe('Terrain: Ice');
  });

  it.each<[string, () => void]>([
    ['took another block', () => state.take(BUILTIN_TILE_IDS.indexOf('swamp'))],
    ['took another block and the first again', () => { const was = state.chosen(); state.take(was + 1); state.take(was); }],
    ['painted', () => { state.take(BUILTIN_TILE_IDS.indexOf('void')); state.paint([0], true); }],
    ['changed the block', () => state.set('density', 'dense')],
    ['walked in the fog', () => { state.fog.set(true); state.walk(3); }],
  ])('leaves the chosen block alone when somebody %s meanwhile', async (_, act) => {
    await connected();
    await type('Glass');
    await draw();
    act();
    const chosen = state.chosen();
    await answer();
    expect(state.chosen()).toBe(chosen);
    expect(state.blocks().at(-1)!.name).toBe('Glass');
    expect(told()).toContain('“Glass” is added');
  });

  it('leaves somebody at the recipe they are typing', async () => {
    await connected();
    state.copyAsRecipe();
    state.writeRecipe('{"ground"');
    await type('Glass');
    await draw();
    state.writeRecipe('{"ground": {');
    const chosen = state.chosen();
    await answer();
    expect([state.chosen(), state.recipeText()]).toEqual([chosen, '{"ground": {']);
  });

  it('leaves somebody at the name they are typing', async () => {
    await connected();
    await type('Glass');
    await draw();
    const field = host.querySelector<HTMLInputElement>('app-block-picker .field input')!;
    field.focus();
    field.value = 'Dark for';
    await answer();
    expect(field.value).toBe('Dark for');
    field.value = 'Dark forest';
    field.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect([state.block().from, state.block().name, state.blocks().at(-1)!.name]).toEqual(['forest', 'Dark forest', 'Glass']);
  });

  it('keeps on with walking where somebody walks', async () => {
    await connected();
    state.fog.set(true);
    await type('Glass');
    await draw();
    state.walk(5);
    await answer();
    expect(state.tool()).toBe('explore');
  });

  it('goes on while another tab shows', async () => {
    await connected();
    await type('Glass');
    await draw();
    await openTab(2);
    asked[0].answer({ text: JSON.stringify(GLASS) });
    await vi.waitFor(() => expect(state.isAdded()).toBe(true));
    await openTab(0);
    expect(told()).toContain('“Glass” is added');
    expect(maker().querySelector<HTMLInputElement>('input[name=sentence]')!.value).toBe('Glass');
  });

  it('gives the block up when a link is opened meanwhile', async () => {
    await connected();
    await type('Glass');
    await draw();
    location.hash = `map=${await packed({ ...state.shared(), style: 'oasis' })}`;
    await vi.waitFor(() => expect(state.styleId()).toBe('oasis'));
    await fixture.whenStable();
    expect(button('Stop')).toBeUndefined();
    expect(told()).toContain('You opened another map');
    asked[0].answer({ text: JSON.stringify(GLASS) });
    await new Promise(resolve => setTimeout(resolve));
    expect(state.blocks().some(({ name }) => name === 'Glass')).toBe(false);
  });

  it('leaves the choice to somebody who made none, and does not call that gone', async () => {
    await saved('Mine', 'Other');
    expect([maker().querySelector('select')!.selectedOptions[0].textContent, button('Draw it')!.disabled, told()]).toEqual(['Choose a model', true, '']);
    await choose('Other');
    expect(button('Draw it')!.disabled).toBe(false);
  });

  it('stays with the chosen one when the saved ones cannot be read, and when they can again', async () => {
    await connected();
    await choose('Other');
    const reading = vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new Error('no'); });
    await refreshed();
    expect([maker().querySelector('select')!.value, told()]).toEqual(['Other', '']);
    reading.mockRestore();
    await refreshed();
    expect(maker().querySelector('select')!.value).toBe('Other');
  });

  it.each<[string, Availability]>([['nothing else', 'unavailable'], ['the one in the browser', 'available']])('says so where the saved ones cannot be read at first, beside %s, and tries again', async (_, available) => {
    await connected();
    await type('Glass');
    const reading = vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new Error('no'); });
    await visit(available);
    await vi.waitFor(() => expect(told()).toBe('Your saved models cannot be read right now.'));
    expect(await violations()).toEqual([]);
    await press('Try again');
    expect(told()).toBe('Your saved models cannot be read right now.');
    reading.mockRestore();
    button('Try again')!.focus();
    await press('Try again');
    await vi.waitFor(() => expect(maker().querySelector('select')?.value).toBe('Mine'));
    await fixture.whenStable();
    expect([button('Try again'), told(), button('Draw it')!.disabled]).toEqual([undefined, '', false]);
    expect(document.activeElement).toBe(maker().querySelector('input[name=sentence]'));
  });

  it('says why another model is to be chosen, too, after a block of one that was deleted meanwhile', async () => {
    await connected();
    await type('Glass');
    await draw();
    await storage.delete('Mine');
    await refreshed();
    await answer();
    expect([...maker().querySelectorAll('.told p')].map(({ textContent }) => textContent)).toEqual([
      '“Glass” is added to your blocks.', 'The model says: Green glass that glows.', 'The model you had chosen can no longer be used.', 'Please choose another model.',
    ]);
    await saved('Mine');
    expect([maker().querySelector('select')!.value, button('Draw it')!.disabled]).toEqual(['Mine', false]);
  });

  it('calls the list of models by its name alone', async () => {
    await connected();
    expect([...maker().querySelector('select')!.labels].map(({ textContent }) => textContent)).toEqual(['Model']);
  });

  it('asks no other model in the place of one that was deleted', async () => {
    await connected(['Mine', 'Other', 'Third']);
    await choose('Other');
    await type('Glass');
    await storage.delete('Other');
    await TestBed.inject(SavedModels).refresh();
    await fixture.whenStable();
    const select = maker().querySelector('select')!;
    expect([select.selectedOptions[0].textContent, button('Draw it')!.disabled]).toEqual(['Choose a model', true]);
    expect(told()).toContain('The model you had chosen can no longer be used.');
    maker().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(asked).toEqual([]);
    for (const id of ['Mine', 'Third']) await storage.delete(id);
    await TestBed.inject(SavedModels).refresh();
    await fixture.whenStable();
    expect([maker().querySelector('form'), button('Connect a model') !== undefined]).toEqual([null, true]);
  });

  it('stops, and hands the focus back', async () => {
    await connected();
    await type('Glass');
    await draw();
    expect(button('Draw it')!.getAttribute('aria-disabled')).toBe('true');
    button('Stop')!.focus();
    await press('Stop');
    expect(button('Stop')).toBeUndefined();
    expect(document.activeElement).toBe(button('Draw it'));
    expect(told()).toBe('');
  });

  it.each([false, true])('hands the focus back from Stop when the answer comes, after another tab: %s', async hasLeft => {
    await connected();
    await type('Glass');
    await draw();
    if (hasLeft) {
      await openTab(2);
      await openTab(0);
    }
    button('Stop')!.focus();
    await answer();
    expect(document.activeElement).toBe(button('Draw it'));
  });

  it('tells once that it asks, with the seconds outside of what is read out', async () => {
    await connected();
    await type('Glass');
    await draw();
    const live = maker().querySelector('[aria-live]')!;
    expect(live.textContent.trim()).toBe('The model is making your block.');
    expect(maker().querySelector('.clock')!.textContent).toBe('Drawing, 0 s');
    expect(live.contains(maker().querySelector('.clock'))).toBe(false);
  });

  it('says what went wrong, with the words of the service but not the key', async () => {
    await connected();
    await type('Glass');
    await draw();
    await answer(new Error('OpenAI API error (401): {"error": {"message": "Wrong key: test-only-key"}}'));
    expect(told()).toContain('did not accept your key');
    expect(told()).toContain('It said: Wrong key: •••');
    expect(host.innerHTML).not.toContain('test-only-key');
    await draw();
    await answer({ text: '{"ground_color": "green"}' });
    expect(told()).toContain('could not be read');
  });

  it('asks for nothing where there is no room for a block, and says so when that comes later', async () => {
    await connected();
    await type('Glass');
    while (!state.isFull()) state.copy();
    state.undo();
    await fixture.whenStable();
    await draw();
    state.copy();
    await answer();
    expect(told()).toContain('no room left for it');
    expect(maker().textContent).toContain(`You have added ${MOST_ADDED} blocks`);
    expect(button('Draw it')!.disabled).toBe(true);
  });

  it('asks nothing without a sentence', async () => {
    await connected();
    await type('  ');
    maker().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(button('Stop')).toBeUndefined();
  });

  it.each(['English', '中文'])('has nothing axe finds in %s with a model, while it draws and after a failure', async language => {
    if (language === '中文') {
      [...host.querySelectorAll<HTMLButtonElement>('nav button')].at(-1)!.click();
      await fixture.whenStable();
    }
    await connected();
    await type('Glass');
    expect(await violations()).toEqual([]);
    maker().querySelector<HTMLButtonElement>('.main')!.click();
    await vi.waitFor(() => expect(asked.length).toBe(1));
    await fixture.whenStable();
    expect(await violations()).toEqual([]);
    asked[0].answer(new TypeError('Failed to fetch'));
    await vi.waitFor(() => expect(maker().querySelector('.failed')).not.toBeNull());
    expect(await violations()).toEqual([]);
  });

  describe('with a model in the browser', () => {
    const parts = () => maker().querySelector('app-choice');
    const select = () => maker().querySelector('select')!;

    it('shows nothing of it where the browser has none', async () => {
      expect(button('Use the one built in')).toBeUndefined();
      await connected();
      expect([...select().options].map(({ value }) => value)).toEqual(['Mine', 'Other']);
    });

    it('is ready with one press for somebody who has connected nothing', async () => {
      const browser = await visit('available');
      button('Use the one built in')!.focus();
      await press('Use the one built in');
      expect(document.activeElement).toBe(maker().querySelector('input[name=sentence]'));
      expect(parts()).toBeNull();
      expect([...maker().querySelectorAll('.notes li')].map(({ textContent }) => textContent).join()).toContain('needs no key and costs nothing');
      await type('Glass');
      await press('Draw it');
      await vi.waitFor(() => expect(browser.asked).toEqual(['Terrain: Glass']));
      browser.answer(JSON.stringify(GLASS));
      await vi.waitFor(() => expect(state.block().name).toBe('Glass'));
      expect(asked).toEqual([]);
    });

    it('draws no shapes with it, and as before with another model', async () => {
      const browser = await visit('available');
      await connected();
      maker().querySelector<HTMLInputElement>('app-choice input[value=shapes]')!.click();
      await choose('built-in');
      expect(parts()).toBeNull();
      await type('Glass');
      await press('Draw it');
      await vi.waitFor(() => expect(browser.asked.length).toBe(1));
      expect(browser.systems.at(-1)).toBe(LOOK_PROMPTS.parts.system);
      await press('Stop');
      await choose('Mine');
      expect(parts()!.querySelector<HTMLInputElement>('input:checked')!.value).toBe('shapes');
    });

    it('stays the chosen one when another tab connects a model, and when the page is opened anew', async () => {
      await visit('available');
      await press('Use the one built in');
      await saved('Paid');
      expect(select().value).toBe(BUILT_IN);
      const browser = await visit('available');
      await vi.waitFor(() => expect(select().value).toBe(BUILT_IN));
      await type('Glass');
      await press('Draw it');
      await vi.waitFor(() => expect(browser.asked).toEqual(['Terrain: Glass']));
      expect(asked).toEqual([]);
    });

    it('is offered beside the settings only to somebody who has nothing else', async () => {
      await visit('available');
      expect([button('Use the one built in') !== undefined, maker().querySelector('form')]).toEqual([true, null]);
      await saved('Paid');
      expect([button('Use the one built in'), select().selectedOptions[0].textContent, button('Draw it')!.disabled, told()]).toEqual([undefined, 'Choose a model', true, '']);
    });

    it('downloads only what somebody agreed to, and leaves them to their map meanwhile', async () => {
      const browser = await visit('downloadable');
      await press('Use the one built in');
      expect(maker().textContent).toContain('about 4 GB');
      expect([button('Draw it')!.disabled, browser.createdFrom]).toEqual([true, []]);
      expect(await violations()).toEqual([]);
      button('Download it')!.focus();
      await press('Download it');
      expect(document.activeElement).toBe(maker().querySelector('input[name=sentence]'));
      browser.progress(0.437);
      await fixture.whenStable();
      expect(maker().querySelector('.clock')!.textContent).toBe('43% downloaded');
      expect(maker().querySelector('progress')!.value).toBe(43);
      expect(told()).toContain('You can go on with your map');
      expect(await violations()).toEqual([]);
      await openTab(2);
      browser.progress(1);
      await openTab(0);
      expect(maker().querySelector('.clock')!.textContent).toBe('Getting it ready…');
      browser.arrive();
      await vi.waitFor(() => expect(button('Draw it')!.disabled).toBe(false));
      expect(told()).toBe('The model is there now.');
    });

    it('waits for a download that another page began, without asking again', async () => {
      const browser = await visit('downloading');
      expect(browser.createdFrom).toEqual([]);
      await press('Use the one built in');
      await vi.waitFor(() => expect(maker().querySelector('progress')).not.toBeNull());
      expect([button('Download it'), browser.createdFrom]).toEqual([undefined, ['downloading']]);
      browser.progress(0.5);
      await fixture.whenStable();
      expect(maker().querySelector('.clock')!.textContent).toBe('50% downloaded');
    });

    it('says so when the download fails, and lets it be tried again', async () => {
      const browser = await visit('downloadable');
      await press('Use the one built in');
      await press('Download it');
      browser.fail(new DOMException('no network', 'NetworkError'));
      await vi.waitFor(() => expect(told()).toContain('Check your internet connection'));
      expect(maker().querySelector('.told.failed')).not.toBeNull();
      await press('Download it');
      expect(told()).toContain('is downloading the model');
      expect(browser.createdFrom.length).toBe(2);
    });

    describe('that another page began to download, and gave up', () => {
      const givenUp = async () => {
        const browser = await visit('downloading');
        browser.available = 'downloadable';
        return browser;
      };
      const isOffered = async (browser: Awaited<ReturnType<typeof visit>>) => {
        await vi.waitFor(() => expect(button('Download it')).toBeDefined());
        await new Promise(resolve => setTimeout(resolve));
        expect(browser.createdFrom).toEqual([]);
      };

      it('downloads nothing by the button of the offer', async () => {
        const browser = await givenUp();
        await press('Use the one built in');
        await isOffered(browser);
      });

      it('downloads nothing by the list of models', async () => {
        const browser = await givenUp();
        await connected();
        await choose(BUILT_IN);
        await isOffered(browser);
      });

      it('downloads nothing by the arrow keys, which choose every model they come by', async () => {
        const browser = await givenUp();
        await connected();
        for (const id of ['Other', BUILT_IN, 'Other', BUILT_IN]) await choose(id);
        await isOffered(browser);
      });

      it('downloads nothing by a sentence', async () => {
        const browser = await visit('available');
        await press('Use the one built in');
        browser.available = 'downloadable';
        await type('Glass');
        await press('Draw it');
        await vi.waitFor(() => expect(told()).toContain('has removed its model'));
        await isOffered(browser);
      });
    });

    it('tells of the last thing done: a download clears what was said before', async () => {
      const browser = await visit('available');
      await press('Use the one built in');
      browser.available = 'downloadable';
      await type('Glass');
      await press('Draw it');
      await vi.waitFor(() => expect(told()).toContain('has removed its model'));
      await fixture.whenStable();
      await press('Download it');
      expect(told()).toContain('is downloading the model');
      await connected();
      await draw();
      await answer();
      expect(told()).toContain('“Glass” is added');
      browser.arrive();
      await vi.waitFor(() => expect(TestBed.inject(BuiltIn).isReady()).toBe(true));
      await fixture.whenStable();
      expect(told()).toContain('“Glass” is added');
      await choose(BUILT_IN);
      expect(told()).toBe('The model is there now.');
      expect(maker().querySelector('.told.failed')).toBeNull();
      await press('Draw it');
      await vi.waitFor(() => expect(browser.asked.length).toBe(1));
      await press('Stop');
      expect(told()).toBe('');
    });

    describe('that is turned off', () => {
      const GONE = ['The model you had chosen can no longer be used.', 'This browser has no model of its own any more.'];
      /** What makes the page find out, by the state of the page then. */
      const finds: Record<string, (browser: Awaited<ReturnType<typeof visit>>) => Promise<void>> = {
        // Somebody comes back to it in the list.
        'while nothing is asked': async browser => {
          browser.available = 'unavailable';
          TestBed.inject(SavedModels).choose('another');
          await fixture.whenStable();
          TestBed.inject(SavedModels).choose(BUILT_IN);
        },
        'at an asking': async browser => {
          browser.available = 'unavailable';
          button('Draw it')!.focus();
          await press('Draw it');
        },
        'during a download': async browser => {
          browser.available = 'downloadable';
          await press('Draw it');
          await vi.waitFor(() => expect(button('Download it')).toBeDefined());
          await press('Download it');
          browser.available = 'unavailable';
          browser.fail(new DOMException('', 'NetworkError'));
        },
      };
      const cases = Object.keys(finds).flatMap(when => [[], ['Mine'], ['Mine', 'Other']].map(others => ({ when, others, count: others.length })));

      it.each(cases)('is not replaced by another: $when, with $count others', async ({ when, others }) => {
        const browser = await visit('available');
        if (others.length > 0) await connected(others);
        await (others.length > 0 ? choose(BUILT_IN) : press('Use the one built in'));
        await type('Glass');
        await finds[when](browser);
        await vi.waitFor(() => expect(GONE.some(text => told().includes(text))).toBe(true));
        await fixture.whenStable();
        expect(await violations()).toEqual([]);
        expect([asked, browser.asked, TestBed.inject(BlockMaking).sentence()]).toEqual([[], [], 'Glass']);
        if (others.length === 0) {
          expect([maker().querySelector('form'), button('Use the one built in')]).toEqual([null, undefined]);
          if (when === 'at an asking') expect(document.activeElement).toBe(button('Connect a model'));
          await connected(['New']);
          expect([select().value, maker().querySelector<HTMLInputElement>('input[name=sentence]')!.value]).toEqual(['New', 'Glass']);
          return;
        }
        expect(told()).toContain('Please choose another model.');
        expect([...select().options].map(({ textContent, selected }) => [textContent, selected])).toEqual([['Choose a model', true], ...others.map(name => [name, false])]);
        expect(maker().querySelector<HTMLInputElement>('input[name=sentence]')!.value).toBe('Glass');
        expect(button('Draw it')!.disabled).toBe(true);
        maker().querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
        await new Promise(resolve => setTimeout(resolve, 20));
        expect(asked).toEqual([]);
        await choose(others.at(-1)!);
        expect([told().includes('Please choose'), button('Draw it')!.disabled]).toEqual([false, false]);
        await draw();
        expect(asked[0].contents[0].parts[0].text).toBe('Terrain: Glass');
      });
    });

    it('does not take the place of a saved one that is gone', async () => {
      const browser = await visit('available');
      await connected(['Mine']);
      await type('Glass');
      await storage.delete('Mine');
      await TestBed.inject(SavedModels).refresh();
      await fixture.whenStable();
      expect([...select().options].map(({ value }) => value)).toEqual(['', BUILT_IN]);
      expect([select().value, button('Draw it')!.disabled, told()]).toEqual(['', true, 'The model you had chosen can no longer be used.Please choose another model.']);
      expect([asked, browser.asked, browser.createdFrom]).toEqual([[], [], []]);
    });

    it('is gone where that is found out as the download is pressed', async () => {
      const browser = await visit('downloadable');
      await press('Use the one built in');
      browser.available = 'unavailable';
      button('Download it')!.focus();
      await press('Download it');
      await vi.waitFor(() => expect(told()).toBe('The model you had chosen can no longer be used.'));
      await fixture.whenStable();
      expect([button('Use the one built in'), maker().querySelector('form'), browser.createdFrom]).toEqual([undefined, null, []]);
      expect(document.activeElement).toBe(button('Connect a model'));
    });

    it('says the same of a full disk however often the download is pressed', async () => {
      const browser = await visit('downloadable');
      await press('Use the one built in');
      await press('Download it');
      browser.available = 'unavailable';
      browser.fail(new DOMException('', 'QuotaExceededError'));
      for (let time = 0; time < 2; time++) {
        await vi.waitFor(() => expect(told()).toContain('not enough free space'));
        await fixture.whenStable();
        await press('Download it');
      }
      expect(browser.createdFrom.length).toBe(1);
    });

    it('takes two presses of the download for one', async () => {
      const browser = await visit('downloadable');
      await press('Use the one built in');
      const download = button('Download it')!;
      download.click();
      download.click();
      await fixture.whenStable();
      expect(browser.createdFrom).toEqual(['downloadable']);
    });
  });

  describe('with the settings open', () => {
    const dialog = () => maker().querySelector('dialog')!;
    const shown = <T extends HTMLElement>(selector: string) => vi.waitFor(() => {
      const found = dialog().querySelector<T>(selector);
      expect(found).not.toBeNull();
      return found!;
    }, { timeout: 5000 });

    it('says first what becomes of a key, and leads to the screen of the library in the language of the page', async () => {
      [...host.querySelectorAll<HTMLButtonElement>('nav button')].at(-1)!.click();
      await fixture.whenStable();
      await press('接上模型');
      expect([dialog().open, dialog().querySelectorAll('.notes li').length]).toEqual([true, 4]);
      expect(dialog().querySelector('hcs-llm-settings')).toBeNull();
      expect(await violations()).toEqual([]);
      await press('繼續');
      expect((await shown('hcs-llm-settings h2')).textContent).toBe('LLM 設定管理');
      expect(await violations()).toEqual([]);
    });

    it('says so before the settings where the browser would lose them', async () => {
      // The one the page began with is not to end last.
      await TestBed.inject(SavedModels).refresh();
      vi.spyOn(indexedDB, 'open').mockImplementation(() => { throw new DOMException('denied', 'SecurityError'); });
      await TestBed.inject(SavedModels).refresh();
      await press('Connect a model');
      expect(dialog().textContent).toContain('keeps nothing for this page');
      expect(button('Go on')).toBeUndefined();
      await press('Cancel');
      expect(dialog().open).toBe(false);
    });

    it('undoes nothing on the map behind it', async () => {
      state.another();
      const cells = state.cells();
      await press('Connect a model');
      const undo = () => button('Go on')?.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      undo();
      expect(state.cells()).toBe(cells);
      dialog().close();
      dialog().dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
      expect(state.cells()).not.toBe(cells);
    });

    const newOne = async () => {
      (await shown('.primary-btn')).click();
      (await shown<HTMLButtonElement>('.final-actions .primary-btn')).click();
      await shown('.config-card');
    };

    it('chooses the one that is saved there, the last of several, but not one that is only changed', async () => {
      await connected();
      await press('Model settings');
      await newOne();
      const first = TestBed.inject(SavedModels).toAsk();
      await newOne();
      const [second, all] = [TestBed.inject(SavedModels).toAsk(), await storage.getAll()];
      expect(new Set([first, second, 'Mine', 'Other'])).toEqual(new Set(all.map(({ id }) => id)));
      dialog().close();
      await fixture.whenStable();
      expect(maker().querySelector('select')!.value).toBe(second);
      await choose('Mine');
      await press('Model settings');
      const edit = await shown<HTMLButtonElement>('.config-card .edit-btn, .config-card button');
      edit.click();
      (await shown<HTMLButtonElement>('.final-actions .primary-btn')).click();
      await shown('.config-card');
      dialog().close();
      await fixture.whenStable();
      expect(maker().querySelector('select')!.value).toBe('Mine');
    });

    it('changes nothing for a model that another tab connects meanwhile', async () => {
      await connected();
      await press('Model settings');
      await storage.save({ id: 'Another', name: 'Another', provider: 'openai', settings: {} });
      dialog().close();
      await vi.waitFor(() => expect(maker().querySelectorAll('option').length).toBe(3));
      expect(maker().querySelector('select')!.value).toBe('Mine');
    });

    it('shows the model that was connected, and puts the focus on the sentence', async () => {
      await press('Connect a model');
      await press('Go on');
      (await shown('.primary-btn')).click();
      (await shown<HTMLButtonElement>('.final-actions .primary-btn')).click();
      await shown('.config-card');
      dialog().close();
      await vi.waitFor(() => expect(maker().querySelector('select')?.textContent.trim()).toBe('New Profile'));
      await fixture.whenStable();
      expect(document.activeElement).toBe(maker().querySelector('input[name=sentence]'));
      await vi.waitFor(() => expect(dialog().querySelector('hcs-llm-settings')).toBeNull());
      await press('Model settings');
      await shown('.config-card');
    });
  });
});
