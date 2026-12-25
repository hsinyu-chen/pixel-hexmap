import { DOCUMENT, InjectionToken, computed, inject, signal } from '@angular/core';
import type { LLMProvider, LLMProviderConfig } from '@hcs/llm-core';
import { BUILT_IN, BuiltIn } from './built-in';
import { Unanswered, failureOf, type Failure } from './failure';
import { SavedModels } from './saved-models';

/** The way to one model: what speaks to it, and the settings the visitor gave it. */
export interface Connection {
  readonly provider: Pick<LLMProvider, 'providerName' | 'generateContentStream' | 'getCapabilities' | 'isConfigured'>;
  readonly settings: LLMProviderConfig;
}

/** Finds the way to the model that is saved under an id; undefined when it is there no more. */
export const CONNECT = new InjectionToken<(id: string) => Promise<Connection | undefined>>('CONNECT', {
  providedIn: 'root',
  factory: () => async id => (await import('./connections')).connect(id),
});

/** What is asked of a model, and how its answer is read. */
export interface Question<T> {
  readonly system: string;
  readonly text: string;
  /** The JSON Schema of the answer. */
  readonly schema: object;
  /** What the parsed answer comes to; null for one that is of no use. */
  readonly read: (answer: unknown) => T | null;
}

/** A longer answer repeats itself. */
const LONGEST_ANSWER = 20_000;
/** Three times the 8192 tokens, some 33 000 characters, that the settings let a model think at most on a server of one's own: it goes in circles. */
const LONGEST_THOUGHT = 100_000;
/** How the providers say that an answer ran into the longest one allowed. */
const CUT_REASONS: readonly unknown[] = ['length', 'MAX_TOKENS', 'max_output_tokens'];

/** Asks the chosen model one thing at a time, and holds how that goes. Made where `inject` works. */
export class Asking {
  private readonly connect = inject(CONNECT);
  private readonly builtIn = inject(BuiltIn);
  private readonly models = inject(SavedModels);
  private readonly isSecure = inject(DOCUMENT).location.protocol === 'https:';
  private readonly running = signal<AbortController | null>(null);
  private clock: ReturnType<typeof setInterval> | undefined;

  readonly isRunning = computed(() => this.running() !== null);
  /** How long the model has been at it. */
  readonly seconds = signal(0);
  /** The model thinks, and has not begun to answer. */
  readonly isThinking = signal(false);
  /** Why the last question has no answer; null for one that was stopped. */
  readonly failure = signal<Failure | null>(null);

  /** The answer to `question`, which is loaded once it is needed; null when there is none, for what {@link failure} says or because it was stopped. */
  async ask<T>(question: () => Promise<Question<T>>): Promise<T | null> {
    const id = this.models.chosen();
    if (this.isRunning() || id === undefined) return null;
    const run = this.start();
    let connection: Connection | undefined;
    try {
      const [found, asked] = await Promise.all([id === BUILT_IN ? this.builtIn.connection : this.connect(id), question()]).catch(() => { throw new Unanswered('notLoaded'); });
      if (!found) throw new Unanswered('gone');
      connection = found;
      const answer = await this.answerTo(asked, connection, run.signal);
      return run.signal.aborted ? null : answer;
    } catch (e) {
      if (run.signal.aborted) return null;
      this.failure.set(connection ? failureOf(e, connection, this.isSecure) : { kind: (e as Unanswered).kind });
      if (this.failure()?.kind === 'gone') void this.models.refresh();
      return null;
    } finally {
      this.end(run);
    }
  }

  /** Ends the question there is at once: nothing waits for the model to notice. */
  stop(): void {
    const run = this.running();
    if (run) this.end(run);
  }

  private start(): AbortController {
    const [run, began] = [new AbortController(), Date.now()];
    this.running.set(run);
    this.failure.set(null);
    this.isThinking.set(false);
    this.seconds.set(0);
    this.clock = setInterval(() => this.seconds.set(Math.floor((Date.now() - began) / 1000)), 1000);
    return run;
  }

  private end(run: AbortController): void {
    // Also closes the connection of an answer that was given up halfway.
    run.abort();
    if (this.running() !== run) return;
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
