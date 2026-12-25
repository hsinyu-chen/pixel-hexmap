import { DOCUMENT, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import type { Connection } from './asking';
import { Unanswered } from './failure';

/** The id of the model that comes with the browser, beside those of the saved ones. */
export const BUILT_IN = 'built-in';

/** As much of the Prompt API as is used here. */
export interface LanguageModelSession {
  clone(options: { readonly signal: AbortSignal }): Promise<LanguageModelSession>;
  prompt(text: string, options: { readonly responseConstraint: object; readonly omitResponseConstraintInput: true; readonly signal: AbortSignal }): Promise<string>;
  destroy(): void;
}

export interface LanguageModels {
  availability(): Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>;
  /** Downloads the model first where it is not there yet; that takes a press of the visitor. */
  create(options: {
    readonly initialPrompts?: readonly { readonly role: 'system'; readonly content: string }[];
    readonly monitor?: (monitor: EventTarget) => void;
  }): Promise<LanguageModelSession>;
}

/** What the browser gives a page to ask its own model with; undefined in most. */
export const LANGUAGE_MODELS = new InjectionToken<LanguageModels | undefined>('LANGUAGE_MODELS', {
  providedIn: 'root',
  factory: () => (inject(DOCUMENT).defaultView as { readonly LanguageModel?: LanguageModels } | null)?.LanguageModel,
});

/**
 * How far the model is: `elsewhere` is a download that another page began, `downloading` one that this page waits for, and `downloaded` a model
 * that came with it; `failed` can be tried again.
 */
export type BuiltInStep = 'absent' | 'downloadable' | 'elsewhere' | 'downloading' | 'failed' | 'downloaded' | 'ready';

/** The model that comes with the browser, which runs on the computer of the visitor. */
@Injectable({ providedIn: 'root' })
export class BuiltIn {
  private readonly api = inject(LANGUAGE_MODELS);
  readonly step = signal<BuiltInStep>('absent');
  readonly isReady = computed(() => this.step() === 'ready' || this.step() === 'downloaded');
  /** How much of the download is there. */
  readonly percent = signal(0);
  /** What every question with the same system prompt goes on from. */
  private base: { readonly system: string; readonly session: Promise<LanguageModelSession> } | undefined;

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
    void this.look();
  }

  /** Downloads the model, or waits for a download that another page began; called from a press of the visitor. */
  async download(): Promise<void> {
    if (!this.api || this.step() === 'downloading' || this.isReady()) return;
    this.percent.set(0);
    this.step.set('downloading');
    try {
      const session = await this.api.create({
        monitor: monitor => monitor.addEventListener('downloadprogress', event => {
          const { loaded, total } = event as ProgressEvent;
          this.percent.set(Math.floor(loaded / total * 100));
        }),
      });
      session.destroy();
      this.step.set('downloaded');
    } catch {
      this.step.set('failed');
    }
  }

  private async look(): Promise<void> {
    const found = await this.api?.availability().catch(() => undefined) ?? 'unavailable';
    this.step.set(({ unavailable: 'absent', downloadable: 'downloadable', downloading: 'elsewhere', available: 'ready' } as const)[found]);
  }

  private async *answerTo(text: string, system: string, schema: object, signal: AbortSignal): AsyncGenerator<{ readonly text: string }> {
    // That it came is no news any more.
    this.step.set('ready');
    let session: LanguageModelSession | undefined;
    let answer: string;
    try {
      session = await (await this.baseWith(system)).clone({ signal });
      answer = await session.prompt(text, { responseConstraint: schema, omitResponseConstraintInput: true, signal });
    } catch (e) {
      if (signal.aborted || e instanceof Unanswered) throw e;
      if (e instanceof DOMException && e.name === 'NotReadableError') throw new Unanswered('withheld');
      // A session that broke stays broken.
      this.base = undefined;
      throw new Unanswered('notDone');
    } finally {
      session?.destroy();
    }
    if (answer.trim() === '') throw new Unanswered('notDone');
    yield { text: answer };
  }

  private async baseWith(system: string): Promise<LanguageModelSession> {
    if (this.base?.system === system) return this.base.session;
    // The browser removes the model when the disk fills up, and making a session would download it again, unasked.
    if (await this.api!.availability() !== 'available') {
      this.step.set('downloadable');
      throw new Unanswered('removed');
    }
    this.base = { system, session: this.api!.create({ initialPrompts: [{ role: 'system', content: system }] }) };
    return this.base.session;
  }
}
