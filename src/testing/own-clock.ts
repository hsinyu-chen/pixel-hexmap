import { vi } from 'vitest';

/** The time of a page that goes on only when it is told to, and then from one timer to the next, however long what they do takes: whatever is done in it happens in the same order each time. */
export class OwnClock {
  private now = 1000;
  private count = 0;
  private readonly due = new Map<number, { readonly at: number; readonly then: () => void }>();

  /** Takes the place of the timers and of `performance.now` until all that is stubbed and mocked is taken back. */
  constructor() {
    vi.stubGlobal('setTimeout', (then: () => void, ms = 0) => {
      this.due.set(++this.count, { at: this.now + ms, then });
      return this.count;
    });
    vi.stubGlobal('clearTimeout', (timer: number) => this.due.delete(timer));
    vi.spyOn(performance, 'now').mockImplementation(() => this.now);
  }

  /** Lets `ms` go by; `look` is called whenever something was done in them. */
  async go(ms: number, look: () => void = () => undefined): Promise<void> {
    const end = this.now + ms;
    await settled();
    look();
    for (;;) {
      const next = [...this.due].filter(([, { at }]) => at <= end).sort(([a, one], [b, other]) => one.at - other.at || a - b)[0];
      if (!next) break;
      const [timer, { at, then }] = next;
      this.due.delete(timer);
      this.now = Math.max(this.now, at);
      then();
      await settled();
      look();
    }
    this.now = end;
  }
}

/** Resolves once all promises went on that could. */
async function settled(): Promise<void> {
  for (let i = 0; i < 4; i++) await new Promise(resolve => { setImmediate(resolve); });
}
