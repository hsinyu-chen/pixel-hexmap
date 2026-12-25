import type { LanguageModelSession, LanguageModels } from './built-in';

export type Availability = Awaited<ReturnType<LanguageModels['availability']>>;

/** The model of a browser for a test, which answers and arrives when it is told to. */
export function fakeLanguageModels(available: Availability) {
  let monitor = new EventTarget();
  const waiting: { resolve: () => void; reject: (error: unknown) => void }[] = [];
  const prompts: { resolve: (text: string) => void; reject: (error: unknown) => void }[] = [];
  const session = (): LanguageModelSession => ({
    clone: ({ signal }) => (signal.aborted ? Promise.reject(signal.reason) : Promise.resolve(session())),
    prompt: (text, options) => new Promise((resolve, reject) => {
      fake.asked.push(text);
      fake.options.push(options);
      prompts.push({ resolve, reject });
      options.signal.addEventListener('abort', () => reject(options.signal.reason));
    }),
    destroy: () => { fake.destroyed++; },
  });
  const fake = {
    available,
    /** What was asked, how, and after which system prompts. */
    asked: [] as string[],
    options: [] as Parameters<LanguageModelSession['prompt']>[1][],
    systems: [] as string[],
    created: 0,
    destroyed: 0,
    answer: (text: string) => prompts.pop()!.resolve(text),
    refuse: (error: unknown) => prompts.pop()!.reject(error),
    progress: (loaded: number) => monitor.dispatchEvent(Object.assign(new Event('downloadprogress'), { loaded, total: 1 })),
    arrive: () => {
      fake.available = 'available';
      waiting.pop()!.resolve();
    },
    fail: (error: unknown) => waiting.pop()!.reject(error),
    api: {
      availability: (): Promise<Availability> => Promise.resolve(fake.available),
      create: async (options: Parameters<LanguageModels['create']>[0]): Promise<LanguageModelSession> => {
        fake.created++;
        fake.systems.push(...(options.initialPrompts ?? []).map(({ content }) => content));
        monitor = new EventTarget();
        options.monitor?.(monitor);
        if (fake.available !== 'available') await new Promise<void>((resolve, reject) => waiting.push({ resolve, reject }));
        return session();
      },
    },
  };
  return fake;
}
