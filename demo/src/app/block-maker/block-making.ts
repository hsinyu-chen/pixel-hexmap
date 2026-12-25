import { Injectable, computed, inject, signal } from '@angular/core';
import type { TilePiece } from 'pixel-hexmap';
import type { LookWay } from 'pixel-hexmap/prompt';
import { Making, type Outcome } from '../asker/making';
import { isSameLook, type Block } from '../blocks';
import { Language } from '../language';
import { MapState } from '../map-state';

/** The block that was added, with what the model says of it. */
export interface MadeBlock {
  readonly added: Block;
  readonly says: string;
}

/** Makes blocks from sentences. */
@Injectable({ providedIn: 'root' })
export class BlockMaking extends Making<MadeBlock> {
  private readonly state = inject(MapState);
  private readonly language = inject(Language);

  readonly what = 'block';
  readonly takesBuiltIn = true;
  readonly way = signal<LookWay>('parts');
  /** The ways the model to ask can take: the one in the browser draws no good shapes. */
  readonly ways = computed<readonly LookWay[]>(() => (this.builtIn.isChosen() ? ['parts'] : ['parts', 'shapes']));
  /** The ready-made pictures that each sentence got last, to get others the next time. */
  private readonly partsOf = new Map<string, readonly TilePiece[]>();

  linesOf({ added, says }: MadeBlock): readonly string[] {
    const words = this.language.words();
    // The number of a block that was removed goes to the next one.
    const block = this.state.blocks().find(({ from, number, look }) => from === added.from && number === added.number && isSameLook(look, added.look));
    return block ? [words.made(this.language.nameOf(block)), ...(says ? [words.modelSays(says)] : [])] : [];
  }

  override canDraw(): boolean {
    return super.canDraw() && !this.state.isFull();
  }

  protected async make(sentence: string): Promise<Outcome<MadeBlock> | null> {
    const [way, moment] = [this.ways().includes(this.way()) ? this.way() : 'parts', this.state.moment()] as const;
    const answered = await this.asking.ask(this.what, async () => (await import('./block-question')).blockQuestion(sentence, way, way === 'parts' ? this.partsOf.get(sentence) ?? [] : []));
    if (!answered || 'failure' in answered) return answered;
    const { look, says, parts } = answered.answer;
    if (way === 'parts') this.partsOf.set(sentence, parts);
    const added = this.state.addMade(look, sentence, moment);
    return added === null ? { failure: 'full' } : { answer: { added, says } };
  }
}
