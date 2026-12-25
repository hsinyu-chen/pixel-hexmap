import { NgTemplateOutlet } from '@angular/common';
import { Component, DOCUMENT, ElementRef, Injector, afterNextRender, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { MOST_ADDED } from '../blocks';
import { Choice } from '../choice/choice';
import { Language } from '../language';
import { MapState } from '../map-state';
import { BUILT_IN, BuiltIn } from '../models/built-in';
import { ModelSettings } from '../models/model-settings';
import { SavedModels } from '../models/saved-models';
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
  private readonly drawButton = viewChild<ElementRef<HTMLButtonElement>>('drawButton');
  private readonly stopButton = viewChild<ElementRef<HTMLButtonElement>>('stopButton');

  protected readonly BUILT_IN = BUILT_IN;
  protected readonly isBuiltIn = computed(() => this.models.chosen() === BUILT_IN);
  /** The model in the browser is chosen and not there yet. */
  protected readonly isAwaited = computed(() => this.isBuiltIn() && !this.builtIn.isReady());
  protected readonly most = MOST_ADDED;
  protected readonly longest = 300;
  protected readonly keyNotes = computed(() => this.words().keyNotes(this.document.location.host));

  protected readonly isOpen = signal(false);
  /** The library's screen shows, and no longer what a visitor is to know before they type a key. */
  protected readonly isInformed = signal(false);

  protected readonly hasFailed = computed(() => this.asking.failure() !== null || (this.isBuiltIn() && this.builtIn.step() === 'failed'));
  /** What there is to tell of the last sentence, in the order it is read. */
  protected readonly told = computed<readonly string[]>(() => {
    const [words, failure, outcome] = [this.words(), this.asking.failure(), this.making.outcome()];
    if (this.asking.isRunning()) return [words.asking];
    const step = this.isBuiltIn() ? this.builtIn.step() : 'absent';
    if (step === 'downloading') return [words.downloading];
    if (step === 'failed') return [words.notDownloaded];
    if (failure) return [words.failures(this.document.location.origin)[failure.kind], ...(failure.says ? [words.serviceSays(failure.says)] : [])];
    if (outcome === 'full') return [words.noRoom];
    if (outcome === 'dropped') return [words.dropped];
    if (outcome) return [words.made(this.language.nameOf(outcome.added)), ...(outcome.says ? [words.modelSays(outcome.says)] : [])];
    return step === 'downloaded' ? [words.downloaded] : [];
  });

  constructor() {
    this.keepFocus();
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
        const next = [wasAsking ? this.drawButton() : undefined, this.sentence()].find(one => one && !one.nativeElement.matches(':disabled'));
        next?.nativeElement.focus();
      }, { injector: this.injector });
    });
  }

  protected choose(id: string): void {
    this.models.chosen.set(id);
    // Nothing is left to agree to where the download has begun.
    if (id === BUILT_IN && this.builtIn.step() === 'elsewhere') void this.builtIn.download();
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
