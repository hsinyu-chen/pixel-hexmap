import { NgTemplateOutlet } from '@angular/common';
import { Component, DOCUMENT, ElementRef, Injector, afterNextRender, afterRenderEffect, computed, effect, inject, input, signal, untracked, viewChild } from '@angular/core';
import { Language } from '../language';
import { Asking } from '../models/asking';
import { BuiltIn } from '../models/built-in';
import { ModelSettings } from '../models/model-settings';
import { BUILT_IN, SavedModels } from '../models/saved-models';
import type { Making } from './making';

/** One thing there is to tell, beside others. */
interface Telling {
  readonly about: 'outcome' | 'model' | 'asking';
  readonly lines: readonly string[];
  readonly hasFailed?: boolean;
  /** Shows already in another way, and is only read out. */
  readonly isSeen?: boolean;
}

/** A sentence to have something made from, by a model that the visitor connects here. What is in it shows below the sentence, `below` under the buttons and `told` after what is told. */
@Component({
  selector: 'app-asker',
  imports: [ModelSettings, NgTemplateOutlet],
  templateUrl: './asker.html',
  styleUrl: './asker.css',
})
export class Asker {
  readonly making = input.required<Making<unknown>>();
  protected readonly asking = inject(Asking);
  protected readonly models = inject(SavedModels);
  protected readonly builtIn = inject(BuiltIn);
  protected readonly words = inject(Language).words;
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
  /** There are models to choose from; the one in the browser alone is offered beside connecting one until somebody chose any. */
  protected readonly hasChoice = computed(() => this.models.all().length > 0 || (this.making().takesBuiltIn && this.models.hasBuiltIn() === true && this.models.chosen() !== null));
  protected readonly mustChoose = computed(() => this.hasChoice() && this.models.toAsk() === null);
  protected readonly usesBuiltIn = computed(() => this.making().takesBuiltIn && this.builtIn.isChosen());
  protected readonly longest = 300;
  protected readonly keyNotes = computed(() => this.words().keyNotes(this.document.location.host));

  protected readonly isOpen = signal(false);
  /** The library's screen shows, and no longer what a visitor is to know before they type a key. */
  protected readonly isInformed = signal(false);

  /** All there is to tell, in the order it is read. */
  protected readonly tellings = computed<readonly Telling[]>(() => [this.ofOutcome(), this.ofModel(), this.ofAsking()].filter(({ lines }) => lines.length > 0));

  constructor() {
    this.keepFocus();
    // A list whose chosen option goes chooses another one by itself, and would show that.
    afterRenderEffect(() => {
      const select = this.model()?.nativeElement;
      this.models.all();
      this.models.hasBuiltIn();
      if (select) select.value = this.models.toAsk() ?? '';
    });
  }

  protected draw(event: Event): void {
    event.preventDefault();
    void this.making().draw();
  }

  private ofOutcome(): Telling {
    const [words, making] = [this.words(), this.making()];
    const outcome = making.outcome();
    if (outcome === null) return { about: 'outcome', lines: [] };
    if (outcome === 'dropped') return { about: 'outcome', lines: [words.dropped[making.what]] };
    if ('answer' in outcome) return { about: 'outcome', lines: making.linesOf(outcome.answer) };
    const { kind, says } = outcome.failure;
    return { about: 'outcome', lines: [words.failures(this.document.location.origin)[kind], ...(says ? [words.serviceSays(says)] : [])], hasFailed: true };
  }

  private ofModel(): Telling {
    const [words, outcome, news] = [this.words(), this.making().outcome(), this.making().news()];
    const about = 'model';
    switch (news) {
      case null: return { about, lines: [] };
      case 'unread': return { about, lines: [words.modelsUnread], hasFailed: true };
      case 'failed': return { about, lines: [words.notDownloaded[this.builtIn.downloadFailure()!]], hasFailed: true };
      case 'gone': {
        const isTold = outcome !== null && typeof outcome === 'object' && 'failure' in outcome && (outcome.failure.kind === 'gone' || outcome.failure.kind === 'absent');
        return { about, lines: [...(isTold ? [] : [words.modelGone]), ...(this.mustChoose() ? [words.chooseToGoOn] : [])], hasFailed: !isTold };
      }
      default: return { about, lines: [words[news]] };
    }
  }

  private ofAsking(): Telling {
    const what = this.asking.what();
    return { about: 'asking', lines: what ? [this.words().asking[what]] : [], isSeen: what === this.making().what };
  }

  /** Puts the focus on what comes next: the button to draw, or what it still needs. */
  focus(): void {
    this.focusFirst(this.drawButton(), this.sentence(), this.connectButton());
  }

  private focusFirst(...all: readonly (ElementRef<HTMLButtonElement | HTMLInputElement> | undefined)[]): void {
    all.find(one => one && !one.nativeElement.disabled)?.nativeElement.focus();
  }

  /** Hands the focus on from a button that goes, whatever made it go. */
  private keepFocus(): void {
    // The effects of a component come before its template changes: what has the focus is still there.
    effect(() => {
      this.asking.isRunning();
      this.models.toAsk();
      this.hasChoice();
      this.builtIn.step();
      this.making().canDraw();
      const had = this.document.activeElement;
      if (!(had instanceof HTMLElement) || !this.host.contains(had)) return;
      const wasAsking = had === untracked(this.stopButton)?.nativeElement;
      afterNextRender(() => {
        if (had.isConnected && !had.matches(':disabled')) return;
        this.focusFirst(wasAsking ? this.drawButton() : undefined, this.sentence(), this.connectButton());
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
    // The button that opened them, which a browser gives the focus back to, goes with the first model.
    const active = this.document.activeElement;
    if (!active || active === this.document.body || this.dialog().nativeElement.contains(active)) this.focusFirst(this.sentence());
  }
}
