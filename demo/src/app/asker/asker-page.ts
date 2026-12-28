import 'fake-indexeddb/auto';
import { inject } from '@angular/core';
import { TestBed, type ComponentFixture } from '@angular/core/testing';
import { BrowserIndexedDBStorage, type LLMContent, type LLMStreamChunk } from '@hcs/llm-core';
import axe from 'axe-core';
import { mockCanvases } from 'pixel-hexmap/testing';
import { afterEach, beforeEach, expect, vi } from 'vitest';
import { App } from '../app';
import { MapState } from '../map-state';
import { CONNECT, type Connection } from '../models/asking';
import { BuiltIn, LANGUAGE_MODELS, type Availability, type LanguageModels } from '../models/built-in';
import { fakeLanguageModels } from '../models/fake-language-models';
import { BUILT_IN, MODELS_DATABASE, SavedModels } from '../models/saved-models';
import { eventually } from '../testing/eventually';

/** The whole page for the tests of a file, each of which begins with the tab at `tab` open, where `selector` asks a model that answers with `usual` unless a test says otherwise. */
export function askerPage(tab: number, selector: string, usual: object) {
  /** What another tab of this browser saves with. */
  const storage = new BrowserIndexedDBStorage(MODELS_DATABASE);
  let fixture: ComponentFixture<App>;
  /** What the model was asked, and how to answer it. */
  let asked: { readonly contents: LLMContent[]; readonly system: string; readonly answer: (chunk: LLMStreamChunk | Error) => void }[];

  const host = () => fixture.nativeElement as HTMLElement;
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
    document.body.append(host());
    await fixture.whenStable();
    await openTab(tab);
  };

  beforeEach(async () => {
    for (const { id } of await storage.getAll()) await storage.delete(id);
    mockCanvases();
    asked = [];
    await open();
  });

  afterEach(() => {
    fixture.destroy();
    host().remove();
    location.hash = '';
    localStorage.clear();
    vi.restoreAllMocks();
  });

  const openTab = async (at: number) => {
    host().querySelectorAll<HTMLButtonElement>('[role=tab]')[at].click();
    await fixture.whenStable();
  };
  /** Opens the page anew in a browser whose own model is as `available` as it says. */
  const visit = async (available: Availability) => {
    fixture.destroy();
    host().remove();
    TestBed.resetTestingModule();
    const browser = fakeLanguageModels(available);
    await open(browser.api);
    return browser;
  };
  const maker = () => host().querySelector<HTMLElement>(selector)!;
  const button = (text: string) => [...maker().querySelectorAll('button')].find(({ textContent }) => textContent.trim() === text);
  const told = () => maker().querySelector('[aria-live]')!.textContent.trim();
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
  const choose = async (id: string) => {
    const select = maker().querySelector('select')!;
    select.value = id;
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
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
  /** Sends the sentence, and waits until the model has the question. */
  const draw = async () => {
    const before = asked.length;
    maker().querySelector<HTMLButtonElement>('button[type=submit]')!.click();
    await eventually(() => expect(asked.length).toBe(before + 1));
    await fixture.whenStable();
  };
  const answer = async (chunk: LLMStreamChunk | Error = { text: JSON.stringify(usual) }) => {
    asked.at(-1)!.answer(chunk);
    await eventually(() => expect(button('Stop')).toBeUndefined());
    await fixture.whenStable();
  };
  // Without a layout nothing can be said of colours.
  const violations = async () => (await axe.run(host(), { rules: { 'color-contrast': { enabled: false } } })).violations.map(({ id, nodes }) => `${id}: ${nodes[0].html}`);

  return {
    storage, openTab, visit, maker, button, told, press, refreshed, saved, choose, connected, type, draw, answer, violations,
    get fixture() { return fixture; },
    get host() { return host(); },
    get asked() { return asked; },
    get state() { return TestBed.inject(MapState); },
  };
}
