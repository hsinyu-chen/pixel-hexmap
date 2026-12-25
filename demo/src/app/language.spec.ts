import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LANGUAGES, Language, languageFor } from './language';
import { EN } from './words/en';
import { ZH_TW } from './words/zh-tw';

/** Every text of a dictionary by its path, with the numbers 7, 8 and 9 for what is put into it. */
function textsOf(words: object, path = ''): [string, string][] {
  return Object.entries(words).flatMap(([key, value]: [string, unknown]): [string, string][] => {
    const at = `${path}${key}`;
    if (typeof value === 'function') return textsOf({ [key]: value(7, 8, 9) }, path);
    return typeof value === 'string' ? [[at, value]] : textsOf(value as object, `${at}.`);
  });
}

describe('the dictionaries', () => {
  it('say the same things, each in its own language', () => {
    const [en, zh] = [EN, ZH_TW].map(words => new Map(textsOf(words)));
    expect([...zh.keys()].sort()).toEqual([...en.keys()].sort());
    for (const [key, text] of zh) {
      expect(text, key).toMatch(/\p{Script=Han}/u);
      expect(en.get(key), key).toMatch(/^[^\p{Script=Han}]+$/u);
      expect([7, 8, 9].filter(put => text.includes(`${put}`)), key).toEqual([7, 8, 9].filter(put => en.get(key)!.includes(`${put}`)));
    }
  });

  it.each(Object.entries(LANGUAGES))('call no two kinds of block, tabs or styles the same: %s', (_id, { words }) => {
    for (const names of [words.kinds, words.tabs, words.styles, words.settings]) expect(new Set(Object.values(names)).size).toBe(Object.keys(names).length);
  });
});

describe('languageFor', () => {
  it.each([
    [['zh-TW', 'en'], 'zh-TW'],
    [['zh'], 'zh-TW'],
    [['ZH-Hans-CN'], 'zh-TW'],
    [['en-GB', 'zh-TW'], 'en'],
    [['fr-FR', 'zh-HK', 'en'], 'zh-TW'],
    [['fr', 'de'], 'en'],
    [['zhx'], 'en'],
    [[], 'en'],
  ])('%j gives %s', (wanted, id) => {
    expect(languageFor(wanted)).toBe(id);
  });
});

describe('Language', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
  });
  const withBrowser = (...languages: string[]) => {
    TestBed.resetTestingModule();
    vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);
    return TestBed.inject(Language);
  };

  it('is that of the browser until one is chosen, which stays for the next visit', () => {
    const one = withBrowser('zh-TW', 'en');
    expect(one.id()).toBe('zh-TW');
    TestBed.tick();
    expect([document.documentElement.lang, document.title]).toEqual(['zh-TW', ZH_TW.title]);
    one.choose('en');
    TestBed.tick();
    expect([document.documentElement.lang, document.title]).toEqual(['en', EN.title]);
    expect(withBrowser('zh-TW').id()).toBe('en');
  });

  it('works where the browser keeps nothing', () => {
    vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('denied');
    });
    const one = withBrowser('fr', 'zh');
    expect(one.id()).toBe('zh-TW');
    one.choose('en');
    expect(one.id()).toBe('en');
  });

  it('calls a block as somebody named it, or after what it comes from', () => {
    const one = withBrowser('en');
    const names = () => [{ from: 'forest', number: 1 }, { from: 'forest', number: 2 }, { from: 'vineyard', number: 1 }, { from: 'sea', number: 3, name: 'Deep' }].map(block => one.nameOf(block as Parameters<Language['nameOf']>[0]));
    expect(names()).toEqual(['Forest', 'Forest 2', 'Vineyard', 'Deep']);
    one.choose('zh-TW');
    expect(names()).toEqual(['森林', '森林 2', '葡萄園', 'Deep']);
  });
});
