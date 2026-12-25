import { NgTemplateOutlet } from '@angular/common';
import { Component, DOCUMENT, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { MOST_ADDED } from '../blocks';
import { Choice } from '../choice/choice';
import { Language } from '../language';
import { MapState } from '../map-state';
import { BuiltIn } from '../models/built-in';
import { ModelSettings } from '../models/model-settings';
import { BUILT_IN, SavedModels } from '../models/saved-models';
import { BlockMaking } from './block-making';

/** A sentence to have a new block made from, by a model that the visitor connects here. */
@Component({
  selector: 'app-block-maker',
  imports: [Choice, ModelSettings, NgTemplateOutlet],
  templateUrl: './block-maker.html',
  styleUrl: './block-maker.css',
})
export class BlockMaker {
  protected readonly making = inject(BlockMaking);
  protected readonly asking = this.making.asking;
  protected readonly models = inject(SavedModels);
  protected readonly builtIn = inject(BuiltIn);
  protected readonly state = inject(MapState);
  private readonly language = inject(Language);
  protected readonly words = this.language.words;
  private readonly document = inject(DOCUMENT);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly injector = inject(Injector);

  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly sentence = viewChild<ElementRef<HTMLInputElement>>('sentence');
  private readonly model = viewChild<ElementRef<HTMLSelectElement>>('model');
  private readonly drawButton = viewChild<ElementRef<HTMLButtonElement>>('drawButton');
  private readonly connectButton = viewChild<ElementRef<HTMLButtonElement>>('connectButton');
  private readonly stopButton = viewChild<ElementRef<HTMLButtonElement>>('stopButton');

  protected readonly BUILT_IN = BUILT_IN;
  /** The chosen model is gone, and there are others: which one is for the visitor to say. */
  protected readonly mustChoose = computed(() => this.models.chosen() === null && !this.models.isNone());
  /** There is a model to ask, or one to choose. */
  protected readonly isConnected = computed(() => typeof this.models.chosen() === 'string' || this.mustChoose());
  /** The model in the browser is chosen and not there yet. */
  protected readonly isAwaited = computed(() => this.builtIn.isChosen() && !this.builtIn.isReady());
  protected readonly most = MOST_ADDED;
  protected readonly longest = 300;
  protected readonly keyNotes = computed(() => this.words().keyNotes(this.document.location.host));

  protected readonly isOpen = signal(false);
  /** The library's screen shows, and no longer what a visitor is to know before they type a key. */
  protected readonly isInformed = signal(false);

  protected readonly hasFailed = computed(() => {
    const [outcome, news] = [this.making.outcome(), this.making.news()];
    return outcome ? typeof outcome === 'object' && 'failure' in outcome : news === 'failed' || news === 'gone';
  });
  /** What there is to tell, in the order it is read. */
  protected readonly told = computed<readonly string[]>(() => {
    if (this.asking.isRunning()) return [this.words().asking];
    return this.mustChoose() ? [...this.toldLast(), this.words().chooseToGoOn] : this.toldLast();
  });
  private readonly toldLast = computed<readonly string[]>(() => {
    const [words, outcome, news] = [this.words(), this.making.outcome(), this.making.news()];
    const failures = words.failures(this.document.location.origin);
    switch (outcome) {
      case null: break;
      case 'full': return [words.noRoom];
      case 'dropped': return [words.dropped];
      case 'stopped': return [];
      default:
        if ('failure' in outcome) return [failures[outcome.failure.kind], ...(outcome.failure.says ? [words.serviceSays(outcome.failure.says)] : [])];
        return [words.made(this.language.nameOf(outcome.added)), ...(outcome.says ? [words.modelSays(outcome.says)] : [])];
    }
    switch (news) {
      case null: return [];
      case 'gone': return [words.modelGone];
      case 'failed': return [words.notDownloaded[this.builtIn.downloadFailure()]];
      default: return [words[news]];
    }
  });

  constructor() {
    this.keepFocus();
    // A list whose chosen option goes chooses another one by itself, and would show that.
    afterRenderEffect(() => {
      const select = this.model()?.nativeElement;
      this.models.all();
      this.models.hasBuiltIn();
      if (select) select.value = this.models.chosen() ?? '';
    });
  }

  protected draw(event: Event): void {
    event.preventDefault();
    void this.making.draw();
  }

  /** Hands the focus on from a button that goes, whatever made it go. */
  private keepFocus(): void {
    // The effects of a component come before its template changes: what has the focus is still there.
    effect(() => {
      this.asking.isRunning();
      this.models.chosen();
      this.builtIn.step();
      this.state.isFull();
      const had = this.document.activeElement;
      if (!(had instanceof HTMLElement) || !this.host.contains(had)) return;
      const wasAsking = had === untracked(this.stopButton)?.nativeElement;
      afterNextRender(() => {
        if (had.isConnected && !had.matches(':disabled')) return;
        const next = [wasAsking ? this.drawButton() : undefined, this.sentence(), this.connectButton()].find(one => one && !one.nativeElement.matches(':disabled'));
        next?.nativeElement.focus();
      }, { injector: this.injector });
    });
  }

  protected openSettings(): void {
    this.isInformed.set(this.models.all().length > 0);
    this.isOpen.set(true);
    this.dialog().nativeElement.showModal();
  }

  protected goOn(): void {
    this.isInformed.set(true);
    // The button that was pressed goes.
    this.dialog().nativeElement.focus();
  }

  protected closeSettings(): void {
    this.dialog().nativeElement.close();
  }

  protected settingsClosed(): void {
    this.isOpen.set(false);
    void this.models.refresh();
  }
}
