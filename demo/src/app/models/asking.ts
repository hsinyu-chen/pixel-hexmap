import { DOCUMENT, Injectable, InjectionToken, computed, inject, signal } from '@angular/core';
import type { LLMProvider, LLMProviderConfig } from '@hcs/llm-core';
import { BuiltIn } from './built-in';
import { Unanswered, failureOf, type Failure } from './failure';
import { BUILT_IN, SavedModels } from './saved-models';

/** The way to one model: what speaks to it, and the settings the visitor gave it. */
export interface Connection {
  readonly provider: Pick<LLMProvider, 'providerName' | 'generateContentStream' | 'getCapabilities' | 'isConfigured'>;
  readonly settings: LLMProviderConfig;
}

/** Finds the way to the model of an id; undefined when it is there no more. */
export const CONNECT = new InjectionToken<(id: string) => Promise<Connection | undefined>>('CONNECT', {
  providedIn: 'root',
  factory: () => {
    const builtIn = inject(BuiltIn);
    return async id => (id === BUILT_IN ? builtIn.connection : (await import('./connections')).connect(id));
  },
});

/** What a model is asked to make on this page. */
export type Made = 'block' | 'map';

/** What is asked of a model, and how its answer is read. */
export interface Question<T> {
  readonly system: string;
  readonly text: string;
  /** The JSON Schema of the answer. */
  readonly schema: object;
  /** What the parsed answer comes to; null for one that is of no use. */
  readonly read: (answer: unknown) => T | null;
}

/** What came of a question: the answer as it was read, or why there is none. */
export type Answered<T> = { readonly answer: T } | { readonly failure: Failure };

/** A longer answer repeats itself. */
const LONGEST_ANSWER = 20_000;
/** Three times the 8192 tokens, some 33 000 characters, that the settings let a model think at most on a server of one's own: it goes in circles. */
const LONGEST_THOUGHT = 100_000;
/** How the providers say that an answer ran into the longest one allowed. */
const CUT_REASONS: readonly unknown[] = ['length', 'MAX_TOKENS', 'max_output_tokens'];

/** Asks the chosen model one thing at a time, for the whole page, and holds how that goes. */
@Injectable({ providedIn: 'root' })
export class Asking {
  private readonly connect = inject(CONNECT);
  private readonly models = inject(SavedModels);
  private readonly isSecure = inject(DOCUMENT).location.protocol === 'https:';
  private readonly running = signal<{ readonly what: Made; readonly run: AbortController } | null>(null);
  private clock: ReturnType<typeof setInterval> | undefined;

  /** What is being made; null while nothing is. */
  readonly what = computed(() => this.running()?.what ?? null);
  readonly isRunning = computed(() => this.what() !== null);
  /** How long the model has been at it. */
  readonly seconds = signal(0);
  /** The model thinks, and has not begun to answer. */
  readonly isThinking = signal(false);

  /** What comes of `question` for `what`, which is loaded once it is needed; null when it was stopped, or not asked at all. */
  async ask<T>(what: Made, question: () => Promise<Question<T>>): Promise<Answered<T> | null> {
    const id = this.models.toAsk();
    if (this.isRunning() || id === null) return null;
    const run = this.start(what);
    let connection: Connection | undefined;
    try {
      const [found, asked] = await Promise.all([this.connect(id), question()]).catch(() => { throw new Unanswered('notLoaded'); });
      if (!found) throw new Unanswered('gone');
      connection = found;
      const answer = await this.answerTo(asked, connection, run.signal);
      return run.signal.aborted ? null : { answer };
    } catch (e) {
      if (run.signal.aborted) return null;
      const failure = connection ? failureOf(e, connection, this.isSecure) : { kind: (e as Unanswered).kind };
      if (failure.kind === 'gone') void this.models.refresh();
      return { failure };
    } finally {
      this.end(run);
    }
  }

  /** Ends the question there is at once: nothing waits for the model to notice. */
  stop(): void {
    const running = this.running();
    if (running) this.end(running.run);
  }

  private start(what: Made): AbortController {
    const [run, began] = [new AbortController(), Date.now()];
    this.running.set({ what, run });
    this.isThinking.set(false);
    this.seconds.set(0);
    this.clock = setInterval(() => this.seconds.set(Math.floor((Date.now() - began) / 1000)), 1000);
    return run;
  }

  private end(run: AbortController): void {
    // Also closes the connection of an answer that was given up halfway.
    run.abort();
    if (this.running()?.run !== run) return;
    clearInterval(this.clock);
    this.running.set(null);
  }

  private async answerTo<T>({ system, text, schema, read }: Question<T>, { provider, settings }: Connection, signal: AbortSignal): Promise<T> {
    signal.throwIfAborted();
    let [answer, thought, reason, hasBegun] = ['', 0, undefined as string | undefined, false];
    try {
      for await (const chunk of provider.generateContentStream(settings, [{ role: 'user', parts: [{ text }] }], system, { responseSchema: schema, signal })) {
        signal.throwIfAborted();
        hasBegun = true;
        reason = chunk.finishReason ?? reason;
        if (!chunk.text) continue;
        this.isThinking.set(chunk.thought === true);
        if (chunk.thought) thought += chunk.text.length;
        else answer += chunk.text;
        if (answer.length > LONGEST_ANSWER || thought > LONGEST_THOUGHT) throw new Unanswered('endless');
      }
    } catch (e) {
      throw hasBegun && e instanceof TypeError ? new Unanswered('broken') : e;
    }
    const answered = read(parsed(answer));
    if (answered !== null) return answered;
    throw new Unanswered(CUT_REASONS.includes(reason) ? 'cut' : answer.trim() === '' ? 'empty' : 'unreadable');
  }
}

/** The JSON object in `answer`, which some models write words around; undefined without one. */
function parsed(answer: string): unknown {
  try {
    return JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1));
  } catch {
    return undefined;
  }
}
