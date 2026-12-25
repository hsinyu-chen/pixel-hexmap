import type { Availability, LanguageModelSession, LanguageModels } from './built-in';

interface Waiting<T> {
  readonly resolve: (value: T) => void;
  readonly reject: (error: unknown) => void;
}

/** The model of a browser for a test, which answers and arrives when it is told to. */
export function fakeLanguageModels(available: Availability) {
  let monitor = new EventTarget();
  const waiting: Waiting<void>[] = [];
  const prompts: Waiting<string>[] = [];
  const session = (isBase: boolean): LanguageModelSession => ({
    clone: ({ signal }) => (signal.aborted ? Promise.reject(signal.reason) : Promise.resolve(session(false))),
    prompt: (text, options) => new Promise((resolve, reject) => {
      fake.asked.push(text);
      fake.options.push(options);
      prompts.push({ resolve, reject });
      options.signal.addEventListener('abort', () => reject(options.signal.reason));
    }),
    destroy: () => { fake[isBase ? 'basesDestroyed' : 'clonesDestroyed']++; },
  });
  const fake = {
    available,
    /** A session takes until {@link arrive} also with the model there. */
    isSlow: false,
    /** What was asked, how, and after which system prompts. */
    asked: [] as string[],
    options: [] as Parameters<LanguageModelSession['prompt']>[1][],
    systems: [] as string[],
    /** How far the model was each time a session was made. */
    createdFrom: [] as Availability[],
    signals: [] as (AbortSignal | undefined)[],
    /** The languages that were named with each call. */
    languages: [] as string[],
    basesDestroyed: 0,
    clonesDestroyed: 0,
    answer: (text: string) => prompts.pop()!.resolve(text),
    refuse: (error: unknown) => prompts.pop()!.reject(error),
    progress: (loaded: number) => monitor.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded, total: 1 })),
    arrive: () => {
      fake.available = 'available';
      waiting.pop()!.resolve();
    },
    fail: (error: unknown) => waiting.pop()!.reject(error),
    api: {
      availability: ({ expectedOutputs }: Parameters<LanguageModels['availability']>[0]): Promise<Availability> => {
        fake.languages.push(expectedOutputs[0].languages.join());
        return Promise.resolve(fake.available);
      },
      create: async ({ expectedOutputs, initialPrompts = [], monitor: watch, signal }: Parameters<LanguageModels['create']>[0]): Promise<LanguageModelSession> => {
        fake.createdFrom.push(fake.available);
        fake.languages.push(expectedOutputs[0].languages.join());
        fake.signals.push(signal);
        fake.systems.push(...initialPrompts.map(({ content }) => content));
        monitor = new EventTarget();
        watch?.(monitor);
        if (fake.available !== 'available' || fake.isSlow) await new Promise<void>((resolve, reject) => waiting.push({ resolve, reject }));
        return session(true);
      },
    },
  };
  return fake;
}
