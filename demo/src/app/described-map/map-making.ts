import { Injectable, computed, inject } from '@angular/core';
import { Making } from '../asker/making';
import { Language } from '../language';
import { MapState } from '../map-state';
import type { Answered } from '../models/asking';
import type { PlannedMap } from './map-question';

/** Makes maps from sentences. */
@Injectable({ providedIn: 'root' })
export class MapMaking extends Making<PlannedMap> {
  private readonly state = inject(MapState);
  private readonly words = inject(Language).words;

  readonly what = 'map';
  readonly takesBuiltIn = false;

  /** A map was drawn, and the page shows another: that was painted on or taken meanwhile, or since. */
  readonly isWaiting = computed(() => {
    const drawn = this.answer();
    return drawn !== null && !this.state.shows(drawn.map);
  });

  linesOf({ plan }: PlannedMap): readonly string[] {
    const words = this.words();
    return [this.isWaiting() ? words.mapWaits : words.mapDrawn, ...(plan ? [words.modelSays(plan)] : [])];
  }

  /** Puts the map that was drawn on the page. */
  showDrawn(): void {
    const drawn = this.answer();
    if (drawn) this.state.show(drawn.map);
  }

  protected async make(sentence: string): Promise<Answered<PlannedMap> | null> {
    const cells = this.state.cells();
    const answered = await this.asking.ask(this.what, async () => (await import('./map-question')).mapQuestion(sentence));
    if (answered && 'answer' in answered && this.state.cells() === cells && !this.state.isMaking()) this.state.show(answered.answer.map);
    return answered;
  }
}
