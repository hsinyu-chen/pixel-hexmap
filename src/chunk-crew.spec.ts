import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ChunkCrew, type Reply } from './chunk-crew.js';
import type { Answer, News, Question } from './chunk-painter.js';
import { ViewLevels, type ChunkSpot } from './view-levels.js';

/** A worker that keeps what it is asked, and answers when it is told to. */
class AskedWorker {
  readonly asked: ChunkSpot[] = [];
  onmessage: ((event: { readonly data: Answer }) => void) | null = null;

  postMessage(message: News | Question): void {
    if (message.kind === 'paint') this.asked.push(message.spot);
  }

  terminate(): void {
    this.onmessage = null;
  }

  /** Answers the first question that it has not, as one that has kept lands of `blocks`. */
  answer(blocks: readonly string[]): void {
    this.onmessage?.({ data: { kind: 'chunk', version: 0, spot: this.asked[this.answered++], parts: new Map(), blocks } });
  }

  private answered = 0;
}

const LEVELS = ViewLevels.ofMap({ cols: 1000, rows: 100 });
/** Chunks of the closest level, by their column in the first row: four beside each other are of one block. */
const chunks = (...columns: readonly number[]) => columns.map(x => ({ spot: { level: 0, x, y: 0 }, parts: ['day'], block: LEVELS.blockOf({ level: 0, x, y: 0 }) }));
const columnsOf = ({ asked }: AskedWorker) => asked.map(({ x }) => x);

describe('ChunkCrew', () => {
  let workers: AskedWorker[];
  let replies: Reply[];
  let crew: ChunkCrew;

  beforeEach(() => {
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
    [workers, replies] = [[], []];
    crew = new ChunkCrew(reply => replies.push(reply), { workers: 2, createWorker: () => {
      const worker = new AskedWorker();
      workers.push(worker);
      return worker as unknown as Worker;
    } });
  });

  afterEach(() => {
    crew.end();
    vi.unstubAllGlobals();
  });

  it('has each painter begin with another block, and go on with its own', () => {
    crew.paint(chunks(0, 1, 2, 4, 5), true);
    expect(workers.map(columnsOf)).toEqual([[0, 1], [4, 5]]);
    expect(crew.hasRoom(true)).toBe(false);
  });

  it('has a painter begin with a block of its own before it helps with that of another', () => {
    crew.paint(chunks(0, 4), true);
    crew.paint(chunks(1, 8), true);
    expect(workers.map(columnsOf)).toEqual([[0, 1], [4, 8]]);
    crew.paint(chunks(2, 3), true);
    workers[1].answer([LEVELS.blockOf(workers[1].asked[0])]);
    crew.paint(chunks(2, 3), true);
    expect(columnsOf(workers[1])).toEqual([4, 8, 2]);
  });

  it('goes by the blocks that a painter says it has kept, and by those it is asked for since', () => {
    crew.paint(chunks(0, 4), true);
    workers[0].answer([LEVELS.blockOf({ level: 0, x: 8, y: 0 })]);
    crew.paint(chunks(0, 12, 9), true);
    expect(columnsOf(workers[0])).toEqual([0, 9, 0]);
    expect(replies).toHaveLength(1);
  });

  it('leaves what there is no room for to be asked for again', () => {
    crew.paint(chunks(0, 1, 2, 3), false);
    expect(workers.map(columnsOf)).toEqual([[0], []]);
    expect(crew.isPainting({ level: 0, x: 0, y: 0 }, ['day'])).toBe(true);
    expect(crew.isPainting({ level: 0, x: 1, y: 0 }, ['day'])).toBe(false);
  });
});
