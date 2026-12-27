import { ChunkPainter, isNews, type Answer, type News, type PartCells, type Question } from './chunk-painter.js';
import { FIRST_PIECE_PIXELS, pacedSteps, pageTurn } from './page-turn.js';
import { clamp } from './tile-values.js';
import { keyOf, type ChunkSpot } from './view-levels.js';

const USUAL_WORKERS = 3;
/** How many questions a painter has at once, so that it need not wait for the next one, and how many where nobody waits for the answer: it could keep one from being answered that somebody does. */
const MOST_WAITING = { urgent: 2, other: 1 };

/** Something that paints chunks, and answers questions in their order. */
interface Painter {
  /** What it has not answered yet, in order. */
  readonly waiting: { readonly question: Question; readonly isUrgent: boolean; readonly version: number; readonly block: string | null }[];
  /** The block of each land it has kept, as far as is known. */
  blocks: readonly string[];
  readonly post: (message: News | Question) => void;
  readonly end: () => void;
}

/** The parts of a chunk that are to be painted. */
export interface ChunkOrder {
  readonly spot: ChunkSpot;
  readonly parts: readonly string[];
  /** Tells the chunks that are painted from the same land from all others. */
  readonly block: string;
  /** Gives what it is painted from once it is, where the painters do not have the map as a whole. */
  readonly landOf?: () => PartCells;
}

/** Who paints. */
export interface CrewOptions {
  /** How many workers paint: 3 without it, and never more than the computer has cores but one. With 0 the page paints by itself, a little at a time. */
  readonly workers?: number;
  /** Starts a worker that runs `pixel-hexmap/worker`, where the bundler does not find that by itself. Where it throws or the worker does not start, the page paints by itself. */
  readonly createWorker?: () => Worker;
}

/** What a painter answers, or what went wrong. */
export type Outcome = Answer | { readonly kind: 'failed'; readonly error: unknown };

/** What a painter answers, or what went wrong with a question about the map of `version`. */
export type Reply = Answer | { readonly kind: 'failed'; readonly error: unknown; readonly version: number; readonly question: Question };

const usualWorker = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

/** The painters of a view: workers, or the page itself where there are none or none that work. Whatever is asked is answered once, whoever of them is lost. */
export class ChunkCrew {
  private painters: Painter[] = [];
  /** The last of each, for one that comes later. */
  private map: Exclude<News, { readonly kind: 'regions' }> | null = null;
  private regions: News | null = null;

  constructor(private readonly onReply: (reply: Reply) => void, { workers = USUAL_WORKERS, createWorker = usualWorker }: CrewOptions = {}) {
    const count = clamp(workers, 0, (globalThis.navigator?.hardwareConcurrency ?? 1) - 1);
    try {
      while (this.painters.length < count) this.painters.push(this.inWorker(createWorker()));
    } catch {
      // Where the page may not have any, those there are do, or the page itself.
    }
    if (this.painters.length === 0) this.painters.push(this.onPage());
  }

  tell(news: News): void {
    if (news.kind === 'regions') this.regions = news;
    else this.map = news;
    for (const { post } of this.painters) post(news);
  }

  /** Has the one that knows most of the last map find what changed. */
  compare(levels: readonly number[], isLit: boolean): void {
    this.give(this.painters[0], { question: { kind: 'compare', levels, isLit }, isUrgent: true, block: null });
  }

  /** Has one of them find how many cells around a block of a level have to be known. */
  measure(level: number): void {
    this.give(this.freest(), { question: { kind: 'room', level }, isUrgent: true, block: null });
  }

  /** Whether another chunk can be painted. */
  hasRoom(isUrgent: boolean): boolean {
    const { waiting } = this.freest();
    if (isUrgent) return waiting.length < MOST_WAITING.urgent;
    const busy = this.painters.filter(painter => painter.waiting.some(asked => !asked.isUrgent)).length;
    return waiting.length < MOST_WAITING.other && busy < Math.max(1, this.painters.length - 1);
  }

  /** Has as many of `orders`, the first of them first, painted as there is room for: by each painter one of a block that it has a land of already before one of a block that nobody has, and that before any other. */
  paint(orders: readonly ChunkOrder[], isUrgent: boolean): void {
    let left = orders;
    while (left.length > 0 && this.hasRoom(isUrgent)) {
      const painter = this.freest();
      const next = this.nextFor(painter, left);
      left = left.filter(order => order !== next);
      this.give(painter, { question: { kind: 'paint', spot: next.spot, parts: next.parts, land: next.landOf?.() }, isUrgent, block: next.block });
    }
  }

  private nextFor({ blocks }: Painter, orders: readonly ChunkOrder[]): ChunkOrder {
    const taken = new Set(this.painters.flatMap(painter => painter.blocks));
    return orders.find(({ block }) => blocks.includes(block)) ?? orders.find(({ block }) => !taken.has(block)) ?? orders[0];
  }

  /** Whether any of the `parts` of a chunk is asked for already. */
  isPainting(spot: ChunkSpot, parts: readonly string[]): boolean {
    return this.painters.some(({ waiting }) => waiting.some(({ question }) => question.kind === 'paint' && keyOf(question.spot) === keyOf(spot) && question.parts.some(name => parts.includes(name))));
  }

  end(): void {
    for (const { end } of this.painters) end();
    this.painters = [];
  }

  private freest(): Painter {
    return this.painters.reduce((best, painter) => (painter.waiting.length < best.waiting.length ? painter : best));
  }

  private give(painter: Painter, { question, isUrgent, block, version }: Omit<Painter['waiting'][number], 'version'> & { readonly version?: number }): void {
    painter.waiting.push({ question, isUrgent, block, version: version ?? (question.kind === 'paint' ? question.land?.version : null) ?? this.map?.version ?? 0 });
    if (block !== null) painter.blocks = [...painter.blocks, block];
    painter.post(question);
  }

  /** Passes on what `painter` made of the first question that waits. */
  private take(painter: Painter, outcome: Outcome): void {
    const asked = painter.waiting.shift();
    if (!asked) return;
    const { version, question } = asked;
    if (outcome.kind === 'chunk') painter.blocks = [...outcome.blocks, ...painter.waiting.flatMap(({ block }) => block ?? [])];
    if (outcome.kind !== 'failed') this.onReply(outcome);
    // It can be the map before that cannot be painted: nothing is known to be the same then.
    else if (question.kind === 'compare') this.onReply({ kind: 'changes', version, boxes: new Map() });
    else this.onReply({ ...outcome, version, question });
  }

  private inWorker(worker: Worker): Painter {
    const painter: Painter = { waiting: [], blocks: [], post: message => worker.postMessage(message), end: () => worker.terminate() };
    worker.onmessage = ({ data }: MessageEvent<Outcome>) => this.take(painter, data);
    // Also comes, later, where its file is not there.
    worker.onerror = event => {
      event.preventDefault();
      this.lose(painter);
    };
    worker.onmessageerror = () => this.lose(painter);
    return painter;
  }

  private onPage(): Painter {
    const chunks = new ChunkPainter({ pixels: FIRST_PIECE_PIXELS, showEvery: 0 });
    const over = new AbortController();
    const answer = async (question: Question) => {
      let outcome: Outcome | undefined;
      try {
        outcome = (await pacedSteps(chunks.answer(question), over.signal))?.result;
      } catch (error) {
        outcome = { kind: 'failed', error };
      }
      await pageTurn();
      if (!over.signal.aborted && outcome) this.take(painter, outcome);
    };
    let last = Promise.resolve();
    const post = (message: News | Question) => {
      last = last.then(() => (isNews(message) ? chunks.hear(message) : answer(message)));
    };
    const painter: Painter = { waiting: [], blocks: [], post, end: () => over.abort() };
    return painter;
  }

  /** Goes on without `painter`, and has the others answer what it did not. */
  private lose(painter: Painter): void {
    if (!this.painters.includes(painter)) return;
    painter.end();
    this.painters = this.painters.filter(other => other !== painter);
    if (this.painters.length === 0) {
      this.painters.push(this.onPage());
      for (const news of [this.map, this.regions]) if (news) this.painters[0].post(news);
    }
    // Each stays a question about the map it was asked of: the one there is by now can be of another kind.
    for (const asked of painter.waiting) this.give(this.freest(), asked);
  }
}
