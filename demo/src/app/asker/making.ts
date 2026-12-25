import { computed, inject, linkedSignal, signal } from '@angular/core';
import { Language } from '../language';
import { MapState } from '../map-state';
import { Asking, type Answered, type Made } from '../models/asking';
import { BuiltIn } from '../models/built-in';
import { SavedModels } from '../models/saved-models';

/** What became of a sentence: `dropped` when another map was opened before an answer came, `none` before one came and after it was stopped. */
export type Outcome<T> = Answered<T> | 'dropped' | 'none';

/** Makes something from sentences with the model of the visitor, which comes to a `T`, and goes on with that while another tab shows. */
export abstract class Making<T> {
  protected readonly state = inject(MapState);
  protected readonly language = inject(Language);
  protected readonly words = this.language.words;
  protected readonly builtIn = inject(BuiltIn);
  protected readonly asking = inject(Asking);
  private readonly models = inject(SavedModels);

  abstract readonly what: Made;
  /** The model in the browser can make it as well. */
  abstract readonly takesBuiltIn: boolean;

  readonly sentence = signal('');
  /** What there is to tell of the models: that the chosen one is gone, or how far the one in the browser is. */
  readonly news = computed(() => (this.models.isLost() ? 'gone' as const : this.takesBuiltIn ? this.builtIn.news() : null));
  /** That of the last sentence; null where something later is to be told, the {@link news}. */
  readonly outcome = linkedSignal<unknown, Outcome<T> | null>({
    source: this.news,
    computation: (news, previous) => (news && news !== previous?.source ? null : previous?.value ?? null),
  });

  /** What to tell of `answer`. */
  abstract linesOf(answer: T): readonly string[];

  /** Asks for what `sentence` describes; null when that was stopped. */
  protected abstract make(sentence: string): Promise<Answered<T> | null>;

  /** All is there that a sentence needs. */
  canDraw(): boolean {
    return this.models.toAsk() !== null && (!this.builtIn.isChosen() || (this.takesBuiltIn && this.builtIn.isReady()));
  }

  async draw(): Promise<void> {
    const sentence = this.sentence().trim();
    if (sentence === '' || this.asking.isRunning() || !this.canDraw()) return;
    this.outcome.set('none');
    const answered = await this.make(sentence);
    if (answered) this.outcome.set(answered);
  }

  /** Gives up what is being made, for a map that is opened in the place of the one it was meant for. */
  drop(): void {
    const isAsked = this.asking.what() === this.what;
    this.outcome.set(isAsked ? 'dropped' : 'none');
    if (isAsked) this.asking.stop();
  }
}
