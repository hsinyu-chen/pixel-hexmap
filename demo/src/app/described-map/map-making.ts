import { Injectable, computed } from '@angular/core';
import { Making } from '../asker/making';
import type { Answered } from '../models/asking';
import type { PlannedMap } from './map-question';

/** What a model laid out, and whether that is on the page: not where somebody painted or took another map while it was drawn. */
export interface DrawnMap extends PlannedMap {
  readonly isShown: boolean;
}

/** Makes maps from sentences. */
@Injectable({ providedIn: 'root' })
export class MapMaking extends Making<DrawnMap> {
  readonly what = 'map';
  readonly takesBuiltIn = false;

  /** The map that was drawn and is not on the page; null without one. */
  readonly waiting = computed(() => {
    const outcome = this.outcome();
    return outcome !== null && typeof outcome === 'object' && 'answer' in outcome && !outcome.answer.isShown ? outcome.answer : null;
  });

  linesOf({ isShown, plan }: DrawnMap): readonly string[] {
    const words = this.words();
    return [isShown ? words.mapDrawn : words.mapWaits, ...(plan ? [words.modelSays(plan)] : [])];
  }

  /** Puts the {@link waiting} map on the page. */
  showWaiting(): void {
    const waiting = this.waiting();
    if (!waiting) return;
    this.state.show(waiting.map);
    this.outcome.set({ answer: { ...waiting, isShown: true } });
  }

  protected async make(sentence: string): Promise<Answered<DrawnMap> | null> {
    const cells = this.state.cells();
    const answered = await this.asking.ask(this.what, async () => (await import('./map-question')).mapQuestion(sentence));
    if (!answered || 'failure' in answered) return answered;
    const { map, plan } = answered.answer;
    return { answer: { map, plan, isShown: this.state.cells() === cells && this.state.show(map) } };
  }
}
