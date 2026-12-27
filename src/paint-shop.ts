import { ChunkPainter, isNews, type Answer, type News, type Question } from './chunk-painter.js';
import { FIRST_PIECE_PIXELS, pacedSteps, pageTurn, type Pace } from './page-turn.js';

/** How long nothing has to be asked for until all painters but one go: each takes up to 200 MB, and what it knew for the next chunk is made again in less than one of these seconds. */
const IDLE_MS = 5_000;

/** What a painter is sent: something for one of the views it paints for, by the number of that, or that this one is no more. */
export type Errand = (News | Question | { readonly kind: 'gone' }) & { readonly view: number };

/** What a painter answers, or what went wrong. */
export type Outcome = Answer | { readonly kind: 'failed'; readonly error: unknown };

/** Whoever has painters paint for a view. */
export interface PaintCustomer {
  readonly view: number;
  /** What all painters have to know: the last map and the last filters over some cells. */
  readonly news: readonly News[];
  /** Takes what came of a question. */
  readonly take: (asked: Asked, outcome: Outcome) => void;
  /** Another question was answered: there is room for one more. */
  readonly onRoom: () => void;
}

/** A question that is not answered yet. */
export interface Asked {
  readonly of: PaintCustomer;
  readonly question: Question;
  readonly isUrgent: boolean;
  /** The version of the map it is about. */
  readonly version: number;
  readonly block: string | null;
}

/** Something that paints chunks, and answers questions in their order. */
export interface Painter {
  /** What it has not answered yet, in order. */
  readonly waiting: Asked[];
  /** By a view the block of each land it has kept, as far as is known. */
  readonly blocks: Map<number, readonly string[]>;
  readonly post: (errand: Errand) => void;
  readonly end: () => void;
}

/** Paints for several views, in a worker or on the page. */
export class ViewPainters {
  private readonly painters = new Map<number, ChunkPainter>();

  constructor(private readonly pace: Pace | null = null) {}

  /** Takes it in, and gives the steps to the answer where it is a question. */
  take(errand: Errand): Generator<void, Answer> | null {
    const { view } = errand;
    if (errand.kind === 'gone') {
      this.painters.delete(view);
      return null;
    }
    let painter = this.painters.get(view);
    if (!painter) this.painters.set(view, painter = new ChunkPainter(this.pace));
    if (!isNews(errand)) return painter.answer(errand);
    painter.hear(errand);
    return null;
  }
}

/** The painters that some views share: workers, or the page itself where there are none or none that work. Whatever is asked is answered once, whoever of them is lost. */
export class PaintShop {
  /** Each with how many workers it asks for, the one that was served last at the end. */
  private readonly customers = new Map<PaintCustomer, number>();
  private open: Painter[] = [];
  /** How many workers there can be: one that is lost is not made up for. */
  private most = Infinity;
  private resting: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly createWorker: () => Worker) {}

  get painters(): readonly Painter[] {
    return this.open;
  }

  private get count(): number {
    return Math.min(this.most, Math.max(0, ...this.customers.values()));
  }

  /** How many there are once all are needed. */
  get size(): number {
    return Math.max(this.count, this.open.length);
  }

  get isEmpty(): boolean {
    return this.customers.size === 0;
  }

  /** Paints for `customer` too from now on, with `count` workers at least where that many can be had. */
  join(customer: PaintCustomer, count: number): void {
    this.customers.set(customer, count);
    while (this.open.length < this.count && this.hire());
    if (this.open.length === 0) this.open.push(this.onPage());
    this.rest();
  }

  /** Forgets `customer`, and closes once nobody is left. */
  leave(customer: PaintCustomer): void {
    if (!this.customers.delete(customer)) return;
    for (const { post, blocks } of this.open) {
      post({ kind: 'gone', view: customer.view });
      blocks.delete(customer.view);
    }
    if (!this.isEmpty) return;
    clearTimeout(this.resting);
    for (const { end } of this.open) end();
    this.open = [];
  }

  tell({ view }: PaintCustomer, news: News): void {
    for (const { post } of this.open) post({ ...news, view });
  }

  /** The painter with the least to do, one more where all have something. */
  freest(): Painter {
    const least = this.open.reduce((best, painter) => (painter.waiting.length < best.waiting.length ? painter : best));
    if (least.waiting.length > 0 && this.open.length < this.count && this.hire()) return this.open[this.open.length - 1];
    return least;
  }

  give(painter: Painter, asked: Asked): void {
    const { of: { view }, question, block } = asked;
    clearTimeout(this.resting);
    painter.waiting.push(asked);
    if (block !== null) painter.blocks.set(view, [...painter.blocks.get(view) ?? [], block]);
    painter.post({ ...question, view });
  }

  /** Has another worker paint; false where the page may not have one. */
  private hire(): boolean {
    try {
      const painter = this.inWorker(this.createWorker());
      this.open.push(painter);
      this.brief(painter);
      return true;
    } catch {
      this.most = this.open.length;
      return false;
    }
  }

  private brief({ post }: Painter): void {
    for (const { view, news } of this.customers.keys()) for (const each of news) post({ ...each, view });
  }

  /** Passes on what `painter` made of the first question that waits. */
  private take(painter: Painter, outcome: Outcome): void {
    const asked = painter.waiting.shift();
    if (!asked) return;
    const { of } = asked;
    if (outcome.kind === 'chunk') painter.blocks.set(of.view, [...outcome.blocks, ...painter.waiting.flatMap(other => (other.of === of ? other.block ?? [] : []))]);
    const count = this.customers.get(of);
    if (count !== undefined) {
      // It goes to the end, so that a view with much to paint leaves some room to each of the others.
      this.customers.delete(of);
      this.customers.set(of, count);
    }
    for (const customer of [...this.customers.keys()]) if (customer !== of) customer.onRoom();
    if (this.customers.has(of)) of.take(asked, outcome);
    this.rest();
  }

  /** Lets all painters but one go once nobody needed any for a while: that one knows the last map, to tell what changed in the next. */
  private rest(): void {
    clearTimeout(this.resting);
    if (this.open.some(({ waiting }) => waiting.length > 0)) return;
    this.resting = setTimeout(() => {
      for (const { end } of this.open.splice(1)) end();
    }, IDLE_MS);
  }

  private inWorker(worker: Worker): Painter {
    const painter: Painter = { waiting: [], blocks: new Map(), post: errand => worker.postMessage(errand), end: () => worker.terminate() };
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
    const painters = new ViewPainters({ pixels: FIRST_PIECE_PIXELS, showEvery: 0 });
    const over = new AbortController();
    const answer = async (steps: () => Generator<void, Answer> | null) => {
      let outcome: Outcome | undefined;
      try {
        const answering = steps();
        if (!answering) return;
        outcome = (await pacedSteps(answering, over.signal))?.result;
      } catch (error) {
        outcome = { kind: 'failed', error };
      }
      await pageTurn();
      if (!over.signal.aborted && outcome) this.take(painter, outcome);
    };
    let last = Promise.resolve();
    const post = (errand: Errand) => {
      last = last.then(() => answer(() => painters.take(errand)));
    };
    const painter: Painter = { waiting: [], blocks: new Map(), post, end: () => over.abort() };
    this.brief(painter);
    return painter;
  }

  /** Goes on without `painter`, and has the others answer what it did not. */
  private lose(painter: Painter): void {
    if (!this.open.includes(painter)) return;
    const { size } = this;
    painter.end();
    this.open = this.open.filter(other => other !== painter);
    this.most = Math.max(0, size - 1);
    if (this.open.length === 0 && (this.count === 0 || !this.hire())) this.open.push(this.onPage());
    // Each stays a question about the map it was asked of: the one there is by now can be of another kind.
    for (const asked of painter.waiting) if (this.customers.has(asked.of)) this.give(this.freest(), asked);
    // What it had for views that are gone left room that no answer tells of.
    for (const { onRoom } of [...this.customers.keys()]) onRoom();
    this.rest();
  }
}
