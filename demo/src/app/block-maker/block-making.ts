import { Injectable, computed, inject, signal } from '@angular/core';
import type { TilePiece } from 'pixel-hexmap';
import type { LookWay } from 'pixel-hexmap/prompt';
import type { Block } from '../blocks';
import { MapState } from '../map-state';
import { Asking } from '../models/asking';
import { BUILT_IN } from '../models/built-in';
import { SavedModels } from '../models/saved-models';

/** What became of an answer: the block it was added as, no room for that, or another map opened before it came. */
export type Outcome = { readonly added: Block; readonly says: string } | 'full' | 'dropped';

/** Makes blocks from sentences with a model of the visitor, and goes on with that while another tab shows. */
@Injectable({ providedIn: 'root' })
export class BlockMaking {
  private readonly state = inject(MapState);
  private readonly models = inject(SavedModels);
  readonly asking = new Asking();

  readonly sentence = signal('');
  readonly way = signal<LookWay>('parts');
  /** The ways the model to ask can take: the one in the browser draws no good shapes. */
  readonly ways = computed<readonly LookWay[]>(() => (this.models.chosen() === BUILT_IN ? ['parts'] : ['parts', 'shapes']));
  readonly outcome = signal<Outcome | null>(null);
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

  /** Gives up the block that is being made, for a map that is opened in the place of the one it was meant for. */
  drop(): void {
    this.outcome.set(this.asking.isRunning() ? 'dropped' : null);
    this.asking.stop();
  }
}
