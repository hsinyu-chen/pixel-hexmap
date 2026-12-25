import { DOCUMENT, Injectable, RendererFactory2, computed, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import type { Block } from './blocks';
import { EN, type Words } from './words/en';
import { ZH_TW } from './words/zh-tw';

/** The languages of the page by the tag of each, with what they are called in themselves. */
export const LANGUAGES = {
  en: { name: 'English', words: EN },
  'zh-TW': { name: '中文', words: ZH_TW },
} as const satisfies Record<string, { readonly name: string; readonly words: Words }>;
export type LanguageId = keyof typeof LANGUAGES;

const STORED_AS = 'pixel-hexmap-demo-language';

/** The first of `wanted`, the languages of a browser, that the page has; English without any. */
export function languageFor(wanted: readonly string[]): LanguageId {
  const known = wanted.map(tag => tag.toLowerCase().split('-')[0]).find(tag => tag === 'zh' || tag === 'en');
  return known === 'zh' ? 'zh-TW' : 'en';
}

/** The language of the page, and what it says in that. */
@Injectable({ providedIn: 'root' })
export class Language {
  private readonly window = inject(DOCUMENT).defaultView;
  private readonly chosen = signal(this.stored() ?? languageFor(this.window?.navigator.languages ?? []));
  readonly id = this.chosen.asReadonly();
  readonly words = computed<Words>(() => LANGUAGES[this.id()].words);

  constructor() {
    const root = inject(DOCUMENT).documentElement;
    const renderer = inject(RendererFactory2).createRenderer(null, null);
    const title = inject(Title);
    effect(() => {
      renderer.setAttribute(root, 'lang', this.id());
      title.setTitle(this.words().title);
    });
  }

  /** Changes to `id`, for later visits with this browser as well. */
  choose(id: LanguageId): void {
    this.chosen.set(id);
    try {
      this.window?.localStorage.setItem(STORED_AS, id);
    } catch {
      // A browser that keeps nothing asks its languages again the next time.
    }
  }

  /** What `block` is called: as somebody named it, or after what it comes from in the language of the page. */
  nameOf({ from, number, name }: Pick<Block, 'from' | 'number' | 'name'>): string {
    const word = this.words().kinds[from];
    return name ?? (number === 1 ? word : `${word} ${number}`);
  }

  private stored(): LanguageId | null {
    try {
      const stored = this.window?.localStorage.getItem(STORED_AS) ?? '';
      return Object.hasOwn(LANGUAGES, stored) ? stored as LanguageId : null;
    } catch {
      return null;
    }
  }
}
