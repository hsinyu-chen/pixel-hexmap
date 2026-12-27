import type { Answer, News, PartCells, Question } from './chunk-painter.js';
import { PaintShop, type Asked, type Outcome, type PaintCustomer, type Painter } from './paint-shop.js';
import { clamp } from './tile-values.js';
import { keyOf, type ChunkSpot } from './view-levels.js';

const USUAL_WORKERS = 3;
/** How many questions a painter has at once, so that it need not wait for the next one, and how many where nobody waits for the answer: it could keep one from being answered that somebody does. */
const MOST_WAITING = { urgent: 2, other: 1 };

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
  /** How many workers paint: 3 without it, and never more than the computer has cores but one; for views that share them the most that one of them asks for. With 0 the page paints by itself, a little at a time. */
  readonly workers?: number;
  /** Starts a worker that runs `pixel-hexmap/worker`, where the bundler does not find that by itself. Where it throws or the worker does not start, the page paints by itself. All views that are given the same function, or none, share their workers. */
  readonly createWorker?: () => Worker;
}

/** What a painter answers, or what went wrong with a question about the map of `version`. */
export type Reply = Answer | { readonly kind: 'failed'; readonly error: unknown; readonly version: number; readonly question: Question };

const usualWorker = () => new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });

/** By what starts their workers the painters that the views on the page share: each worker takes much memory, and what is in sight of one view goes before what is not of another. */
const SHOPS = new Map<() => Worker, PaintShop>();
let viewCount = 0;

/** Has the chunks of a view painted, by the painters it shares with all others. */
export class ChunkCrew {
  /** The last of each, for a painter that comes later. */
  private map: Exclude<News, { readonly kind: 'regions' }> | null = null;
  private regions: News | null = null;
  private readonly shop: PaintShop;
  private readonly customer: PaintCustomer;

  /** `onRoom` is told when a painter has done something for another view. */
  constructor(private readonly onReply: (reply: Reply) => void, onRoom: () => void, { workers = USUAL_WORKERS, createWorker = usualWorker }: CrewOptions = {}) {
    const count = clamp(workers, 0, (globalThis.navigator?.hardwareConcurrency ?? 1) - 1);
    const newsOf = () => [this.map, this.regions].filter(news => news !== null);
    this.customer = { view: viewCount++, get news() { return newsOf(); }, take: (asked, outcome) => this.take(asked, outcome), onRoom };
    // The page paints for each view by itself where that has no workers.
    const shop = (count > 0 ? SHOPS.get(createWorker) : null) ?? new PaintShop(createWorker);
    if (count > 0) SHOPS.set(createWorker, shop);
    this.shop = shop;
    shop.join(this.customer, count);
  }

  tell(news: News): void {
    if (news.kind === 'regions') this.regions = news;
    else this.map = news;
    this.shop.tell(this.customer, news);
  }

  /** Has the one that knows most of the last map find what changed. */
  compare(levels: readonly number[], isLit: boolean): void {
    this.give(this.shop.painters[0], { kind: 'compare', levels, isLit }, true);
  }

  /** Has one of them find how many cells around a block of a level have to be known. */
  measure(level: number): void {
    this.give(this.shop.freest(), { kind: 'room', level }, true);
  }

  /** Whether another chunk can be painted. */
  hasRoom(isUrgent: boolean): boolean {
    const { painters, size } = this.shop;
    const least = painters.length < size ? 0 : Math.min(...painters.map(({ waiting }) => waiting.length));
    if (isUrgent) return least < MOST_WAITING.urgent;
    const busy = painters.filter(({ waiting }) => waiting.some(asked => !asked.isUrgent)).length;
    return least < MOST_WAITING.other && busy < Math.max(1, size - 1);
  }

  /** Has as many of `orders`, the first of them first, painted as there is room for: by each painter one of a block that it has a land of already before one of a block that nobody has, and that before any other. */
  paint(orders: readonly ChunkOrder[], isUrgent: boolean): void {
    let left = orders;
    while (left.length > 0 && this.hasRoom(isUrgent)) {
      const painter = this.shop.freest();
      const next = this.nextFor(painter, left);
      left = left.filter(order => order !== next);
      this.give(painter, { kind: 'paint', spot: next.spot, parts: next.parts, land: next.landOf?.() }, isUrgent, next.block);
    }
  }

  private nextFor(painter: Painter, orders: readonly ChunkOrder[]): ChunkOrder {
    const { view } = this.customer;
    const [own, taken] = [painter.blocks.get(view) ?? [], new Set(this.shop.painters.flatMap(({ blocks }) => blocks.get(view) ?? []))];
    return orders.find(({ block }) => own.includes(block)) ?? orders.find(({ block }) => !taken.has(block)) ?? orders[0];
  }

  /** Whether any of the `parts` of a chunk is asked for already. */
  isPainting(spot: ChunkSpot, parts: readonly string[]): boolean {
    return this.shop.painters.some(({ waiting }) => waiting.some(({ of, question }) => of === this.customer && question.kind === 'paint' && keyOf(question.spot) === keyOf(spot) && question.parts.some(name => parts.includes(name))));
  }

  end(): void {
    this.shop.leave(this.customer);
    for (const [key, shop] of SHOPS) if (shop.isEmpty) SHOPS.delete(key);
  }

  private give(painter: Painter, question: Question, isUrgent: boolean, block: string | null = null): void {
    const version = (question.kind === 'paint' ? question.land?.version : null) ?? this.map?.version ?? 0;
    this.shop.give(painter, { of: this.customer, question, isUrgent, version, block });
  }

  private take({ version, question }: Asked, outcome: Outcome): void {
    if (outcome.kind !== 'failed') this.onReply(outcome);
    // It can be the map before that cannot be painted: nothing is known to be the same then.
    else if (question.kind === 'compare') this.onReply({ kind: 'changes', version, boxes: new Map() });
    else this.onReply({ ...outcome, version, question });
  }
}
