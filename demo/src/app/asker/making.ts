import { computed, inject, linkedSignal, signal } from '@angular/core';
import { Asking, type Made } from '../models/asking';
import { BuiltIn } from '../models/built-in';
import type { Failure } from '../models/failure';
import { SavedModels } from '../models/saved-models';

/** Why nothing came of a sentence: `dropped` when another map was opened before the answer came, `full` when there was no room left for it. */
export type NoAnswer = Failure | 'dropped' | 'full';

/** What a sentence came to. */
export type Outcome<T> = { readonly answer: T } | { readonly failure: NoAnswer };

/** Makes something from sentences with the model of the visitor, which comes to a `T`, and goes on with that while another tab shows. */
export abstract class Making<T> {
  protected readonly builtIn = inject(BuiltIn);
  protected readonly asking = inject(Asking);
  private readonly models = inject(SavedModels);

  abstract readonly what: Made;
  /** The model in the browser can make it as well. */
  abstract readonly takesBuiltIn: boolean;

  readonly sentence = signal('');
  /** What there is to tell of the models: that the saved ones cannot be read, that the chosen one is gone, or how far the one in the browser is. */
  readonly news = computed(() => (this.models.isUnread() ? 'unread' as const : this.models.isLost() ? 'gone' as const : this.takesBuiltIn ? this.builtIn.news() : null));
  /** The last answer there was; null without one. Only a new one takes its place. */
  readonly answer = signal<T | null>(null);
  /** Why the last sentence has none; null where it has, where it was stopped, and once there are later {@link news}. */
  readonly noAnswer = linkedSignal<unknown, NoAnswer | null>({
    source: this.news,
    computation: (news, previous) => (news && news !== previous?.source ? null : previous?.value ?? null),
  });

  /** What to tell of `answer`; nothing where that is of no use any more. */
  abstract linesOf(answer: T): readonly string[];

  /** Asks for what `sentence` describes; null when that was stopped. */
  protected abstract make(sentence: string): Promise<Outcome<T> | null>;

  /** All is there that a sentence needs. */
  canDraw(): boolean {
    return this.models.toAsk() !== null && (!this.builtIn.isChosen() || (this.takesBuiltIn && this.builtIn.isReady()));
  }

  async draw(): Promise<void> {
    const sentence = this.sentence().trim();
    if (sentence === '' || this.asking.isRunning() || !this.canDraw()) return;
    this.noAnswer.set(null);
    const answered = await this.make(sentence);
    if (!answered) return;
    if ('failure' in answered) this.noAnswer.set(answered.failure);
    else this.answer.set(answered.answer);
  }

  /** Forgets the answer and gives up what is being made, for a map that is opened in the place of the one they were meant for. */
  drop(): void {
    const isAsked = this.asking.what() === this.what;
    this.answer.set(null);
    this.noAnswer.set(isAsked ? 'dropped' : null);
    if (isAsked) this.asking.stop();
  }
}
