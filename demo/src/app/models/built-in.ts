import { DOCUMENT, DestroyRef, Injectable, InjectionToken, computed, effect, inject, signal, untracked } from '@angular/core';
import type { Connection } from './asking';
import { Unanswered } from './failure';
import { BUILT_IN, SavedModels } from './saved-models';

/** As much of the Prompt API as is used here. */
export interface LanguageModelSession {
  clone(options: { readonly signal: AbortSignal }): Promise<LanguageModelSession>;
  prompt(text: string, options: { readonly responseConstraint: object; readonly omitResponseConstraintInput: true; readonly signal: AbortSignal }): Promise<string>;
  destroy(): void;
}

export type Availability = 'unavailable' | 'downloadable' | 'downloading' | 'available';

interface Expected {
  readonly expectedOutputs: readonly { readonly type: 'text'; readonly languages: readonly string[] }[];
}

interface SessionOptions {
  readonly initialPrompts?: readonly { readonly role: 'system'; readonly content: string }[];
  readonly monitor?: (monitor: EventTarget) => void;
  readonly signal?: AbortSignal;
}

export interface LanguageModels {
  availability(options: Expected): Promise<Availability>;
  /** Downloads the model first where it is not there yet. */
  create(options: Expected & SessionOptions): Promise<LanguageModelSession>;
}

/** What the browser gives a page to ask its own model with; undefined in most. */
export const LANGUAGE_MODELS = new InjectionToken<LanguageModels | undefined>('LANGUAGE_MODELS', {
  providedIn: 'root',
  factory: () => (inject(DOCUMENT).defaultView as { readonly LanguageModel?: LanguageModels } | null)?.LanguageModel,
});

/** A session that is asked nothing for this long, in milliseconds, is let go: it holds some 3 GB of the graphics card. */
const LONGEST_IDLE = 5 * 60_000;

const EXPECTED: Expected = { expectedOutputs: [{ type: 'text', languages: ['en'] }] };

/**
 * How far the model is: `downloaded` came while the page was open and was asked nothing yet, and `failed` is a download that can be tried again.
 */
export type BuiltInStep = 'absent' | 'downloadable' | 'downloading' | 'failed' | 'downloaded' | 'ready';

/** Why a download failed, as far as the browser tells. */
export type DownloadFailure = 'noSpace' | 'noNetwork' | 'notAllowed' | 'unknown';

/** The model that comes with the browser, which runs on the computer of the visitor. */
@Injectable({ providedIn: 'root' })
export class BuiltIn {
  private readonly api = inject(LANGUAGE_MODELS);
  private readonly models = inject(SavedModels);
  readonly step = signal<BuiltInStep>('absent');
  readonly isReady = computed(() => this.step() === 'ready' || this.step() === 'downloaded');
  readonly isChosen = computed(() => this.models.toAsk() === BUILT_IN);
  /** The step there is, if it is one to tell the visitor of. */
  readonly news = computed(() => {
    const step = this.step();
    return this.isChosen() && (step === 'downloading' || step === 'failed' || step === 'downloaded') ? step : null;
  });
  /** How much of the download is there. */
  readonly percent = signal(0);
  readonly downloadFailure = signal<DownloadFailure | null>(null);

  private isFetching = false;
  /** The visitor was told how much the download is, and pressed the button. */
  private hasAgreed = false;

  /** What every question with the same system prompt goes on from; it keeps the model in memory. */
  private base: { readonly system: string; readonly session: LanguageModelSession } | undefined;
  private idle: ReturnType<typeof setTimeout> | undefined;
  /** Not aborted while a question is being answered. */
  private asked: AbortSignal | undefined;

  readonly connection: Connection = {
    provider: {
      providerName: BUILT_IN,
      generateContentStream: (_settings, [{ parts }], system, { responseSchema, signal }) => this.answerTo(parts[0].text!, system, responseSchema!, signal!),
      getCapabilities: () => ({ supportsContextCaching: false, supportsThinking: false, supportsStructuredOutput: true, isLocalProvider: true, supportsSpeedMetrics: false }),
      isConfigured: () => true,
    },
    settings: {},
  };

  constructor() {
    if (!this.api) {
      this.models.hasBuiltIn.set(false);
      return;
    }
    void this.look().then(found => this.settle(found));
    effect(() => {
      if (this.isChosen()) void untracked(() => this.fetch());
      else if (this.asked?.aborted !== false) this.release();
    });
    const window = inject(DOCUMENT).defaultView!;
    const release = () => this.release();
    window.addEventListener('pagehide', release);
    inject(DestroyRef).onDestroy(() => window.removeEventListener('pagehide', release));
  }

  /** Downloads the model; only for a press of a visitor who was told how much that is. */
  download(): Promise<void> {
    this.hasAgreed = true;
    this.percent.set(0);
    this.step.set('downloading');
    return this.fetch();
  }

  /** Waits until the model is there, if a download goes on or the visitor has agreed to one, be it while this looks. */
  private async fetch(): Promise<void> {
    if (this.isFetching) return;
    this.isFetching = true;
    try {
      const session = await this.create(found => found === 'downloading' || (found !== 'unavailable' && this.hasAgreed), {
        monitor: monitor => monitor.addEventListener('downloadprogress', event => {
          const { loaded, total } = event as ProgressEvent;
          this.percent.set(Math.floor(loaded / total * 100));
        }),
      });
      session.destroy();
      this.step.set('downloaded');
    } catch (e) {
      if (e instanceof Unanswered) return;
      const failure = downloadFailureOf(e);
      if (failure !== 'noSpace' && await this.look() === 'unavailable') return this.settle('unavailable');
      this.downloadFailure.set(failure);
      this.step.set('failed');
    } finally {
      this.isFetching = false;
      this.hasAgreed = false;
    }
  }

  /** The one way to a session. It would download a model that is not there, so it asks how far that is and goes on only where it `may`. */
  private async create(may: (found: Availability) => boolean, options: SessionOptions): Promise<LanguageModelSession> {
    const found = await this.look();
    if (!may(found)) {
      this.settle(found);
      throw new Unanswered(found === 'unavailable' ? 'absent' : 'removed');
    }
    this.downloadFailure.set(null);
    if (found !== 'available') {
      this.percent.set(0);
      this.step.set('downloading');
    }
    return this.api!.create({ ...EXPECTED, ...options });
  }

  private look(): Promise<Availability> {
    return this.api!.availability(EXPECTED).catch(() => 'unavailable');
  }

  private settle(found: Availability): void {
    // A full disk makes the model unavailable, too, and room can be made.
    const isFull = found === 'unavailable' && this.downloadFailure() === 'noSpace';
    this.models.hasBuiltIn.set(found !== 'unavailable' || isFull);
    if (isFull) this.step.set('failed');
    else if (found === 'unavailable') this.step.set('absent');
    else if (found !== 'available') this.step.set('downloadable');
    else if (!this.isReady()) this.step.set('ready');
  }

  private async *answerTo(text: string, system: string, schema: object, signal: AbortSignal): AsyncGenerator<{ readonly text: string }> {
    this.asked = signal;
    clearTimeout(this.idle);
    // That it came is no news any more.
    this.step.set('ready');
    let session: LanguageModelSession | undefined;
    let answer: string;
    try {
      session = await (await this.baseWith(system, signal)).clone({ signal });
      answer = await session.prompt(text, { responseConstraint: schema, omitResponseConstraintInput: true, signal });
    } catch (e) {
      if (signal.aborted || e instanceof Unanswered) throw e;
      if (e instanceof DOMException && e.name === 'NotReadableError') throw new Unanswered('withheld');
      // A session that broke stays broken.
      this.release();
      throw new Unanswered('notDone');
    } finally {
      session?.destroy();
      // One that was stopped can end after the next has begun.
      if (this.asked === signal) {
        if (this.isChosen()) this.idle = setTimeout(() => this.release(), LONGEST_IDLE);
        else this.release();
      }
    }
    if (answer.trim() === '') throw new Unanswered('notDone');
    yield { text: answer };
  }

  private async baseWith(system: string, signal: AbortSignal): Promise<LanguageModelSession> {
    if (this.base?.system === system) return this.base.session;
    this.release();
    // The signal of the question is aborted when that is answered, too, and a session ends with the signal it was made with.
    const making = new AbortController();
    const giveUp = () => making.abort(signal.reason);
    signal.addEventListener('abort', giveUp);
    try {
      const session = await this.create(found => found === 'available', { initialPrompts: [{ role: 'system', content: system }], signal: making.signal });
      if (signal.aborted) session.destroy();
      signal.throwIfAborted();
      this.base = { system, session };
      return session;
    } finally {
      signal.removeEventListener('abort', giveUp);
    }
  }

  private release(): void {
    clearTimeout(this.idle);
    this.base?.session.destroy();
    this.base = undefined;
  }
}

function downloadFailureOf(error: unknown): DownloadFailure {
  const { name, message } = Object(error) as { readonly name?: unknown; readonly message?: unknown };
  // No name of an error stands for a full disk.
  if (name === 'QuotaExceededError' || /\b(disk|space|storage)\b/i.test(String(message))) return 'noSpace';
  if (name === 'NetworkError') return 'noNetwork';
  return name === 'NotAllowedError' ? 'notAllowed' : 'unknown';
}
