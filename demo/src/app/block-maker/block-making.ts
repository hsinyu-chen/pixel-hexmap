import { Injectable, computed, inject, linkedSignal, signal } from '@angular/core';
import type { TilePiece } from 'pixel-hexmap';
import type { LookWay } from 'pixel-hexmap/prompt';
import type { Block } from '../blocks';
import { MapState } from '../map-state';
import { Asking } from '../models/asking';
import { BuiltIn } from '../models/built-in';
import type { Failure } from '../models/failure';
import { SavedModels } from '../models/saved-models';

/** What became of a sentence: the block it was added as, why there is none, no room for that, another map opened before it came, or it was stopped. */
export type Outcome = { readonly added: Block; readonly says: string } | { readonly failure: Failure } | 'full' | 'dropped' | 'stopped';

/** Makes blocks from sentences with a model of the visitor, and goes on with that while another tab shows. */
@Injectable({ providedIn: 'root' })
export class BlockMaking {
  private readonly state = inject(MapState);
  private readonly models = inject(SavedModels);
  private readonly builtIn = inject(BuiltIn);
  readonly asking = new Asking();

  readonly sentence = signal('');
  readonly way = signal<LookWay>('parts');
  /** The ways the model to ask can take: the one in the browser draws no good shapes. */
  readonly ways = computed<readonly LookWay[]>(() => (this.builtIn.isChosen() ? ['parts'] : ['parts', 'shapes']));
  /** What there is to tell of the models: that the chosen one is gone, or how far the one in the browser is. */
  readonly news = computed(() => (this.models.chosen() === null ? 'gone' as const : this.builtIn.news()));
  /** That of the last sentence; null where something later is to be told, the {@link news}. */
  readonly outcome = linkedSignal<{ readonly news: unknown; readonly failure: Failure | null }, Outcome | null>({
    source: () => ({ news: this.news(), failure: this.asking.failure() }),
    computation: ({ news, failure }, previous) => {
      if (failure && failure !== previous?.source.failure) return { failure };
      return news && news !== previous?.source.news ? null : previous?.value ?? null;
    },
  });
  /** The ready-made pictures that each sentence got last, to get others the next time. */
  private readonly partsOf = new Map<string, readonly TilePiece[]>();

  async draw(): Promise<void> {
    const [sentence, way, moment] = [this.sentence().trim(), this.ways().includes(this.way()) ? this.way() : 'parts', this.state.moment()] as const;
    if (sentence === '' || this.state.isFull() || this.asking.isRunning()) return;
    this.outcome.set(null);
    const made = await this.asking.ask(async () => (await import('./block-question')).blockQuestion(sentence, way, way === 'parts' ? this.partsOf.get(sentence) ?? [] : []));
    if (!made) return;
    if (way === 'parts') this.partsOf.set(sentence, made.parts);
    const added = this.state.addMade(made.look, sentence, moment);
    this.outcome.set(added === null ? 'full' : { added, says: made.says });
  }

  stop(): void {
    this.asking.stop();
    this.outcome.set('stopped');
  }

  /** Gives up the block that is being made, for a map that is opened in the place of the one it was meant for. */
  drop(): void {
    const wasAsking = this.asking.isRunning();
    this.stop();
    if (wasAsking) this.outcome.set('dropped');
  }
}
