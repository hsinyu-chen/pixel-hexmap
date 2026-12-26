import { vi } from 'vitest';

/** The turns of the page asked for so far, and how many of them have not come yet. */
export interface PageTurns {
  asked: number;
  waiting: number;
}

/** Counts the turns that painting piece by piece leaves the page; `vi.unstubAllGlobals` ends it. */
export function countPageTurns(): PageTurns {
  const turns: PageTurns = { asked: 0, waiting: 0 };
  const Channel = MessageChannel;
  vi.stubGlobal('MessageChannel', function () {
    const channel = new Channel();
    turns.asked++;
    turns.waiting++;
    channel.port1.addEventListener('message', () => turns.waiting--);
    return channel;
  });
  return turns;
}
