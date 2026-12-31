import { signal } from '@angular/core';
import { fartherSource, mapSpan, type CellSource, type MapPart, type MapPoint } from 'pixel-hexmap';
import { closerBend } from 'pixel-hexmap/random';
import type { NearPlan } from '../ready-maps';
import { LEVELS, type Cells, type NearAnswers, type NearKind, type NearQuestion, type NearReply, type NearWorld, type TownThings } from './near-work';

/** The side of the parts that a map of levels is asked for, in cells. */
const SIDE = 256;
/** A level shows down to so many pixels of the screen to one of its cells, and then the next one. */
const LEAST_PIXELS = 2;

/** What of the map is in the window, from edge to edge in cells from close up, and how many pixels of the screen one of these is wide. */
export interface Sight {
  readonly west: number;
  readonly north: number;
  readonly east: number;
  readonly south: number;
  readonly pixels: number;
}

/** A worker that is asked one thing at a time. */
class Hand {
  private asked: { readonly resolve: (answer: NearAnswers[NearKind]) => void; readonly reject: (error: unknown) => void } | null = null;
  isBusy = false;
  /** It did not start, or stopped by itself. */
  isLost = false;

  constructor(private readonly worker: Worker) {
    worker.onmessage = ({ data }: MessageEvent<NearReply>) => {
      if ('error' in data) this.asked?.reject(data.error);
      else this.asked?.resolve(data.answer);
    };
    worker.onerror = event => {
      event.preventDefault();
      this.isLost = true;
      worker.terminate();
      this.asked?.reject(new Error(`A worker for the map stopped: ${event.message || 'no reason given'}.`));
    };
  }

  async ask<Q extends NearQuestion>(question: Q): Promise<NearAnswers[Q['kind']]> {
    this.isBusy = true;
    try {
      return await new Promise<NearAnswers[NearKind]>((resolve, reject) => {
        this.asked = { resolve, reject };
        this.worker.postMessage(question);
      }) as NearAnswers[Q['kind']];
    } finally {
      this.isBusy = false;
    }
  }

  end(): void {
    this.worker.terminate();
  }
}

/** A part of one of the levels. */
class Piece {
  cells: Cells | null = null;
  /** What shows of one from farther away until its cells are made: what the first map has there, and that with all that is made already. */
  rough: Cells | null = null;
  mixed: Cells | null = null;
  /** Something was made that {@link mixed} does not have yet. */
  isBehind = false;
  isBusy = false;
  hasFailed = false;
  /** Something that shows is made from it. */
  isNeeded = false;
  readonly above: Piece[] = [];
  readonly under: Piece[] = [];
  private waiting: { readonly resolve: (cells: Cells) => void; readonly reject: (error: unknown) => void }[] = [];

  /** `middle` is where it is on the map from close up. */
  constructor(readonly level: number, readonly part: MapPart, readonly middle: MapPoint) {}

  get isAsked(): boolean {
    return this.waiting.length > 0;
  }

  get isWhole(): boolean {
    return this.level > 0 && this.under.every(({ cells }) => cells);
  }

  whenThere(): Promise<Cells> {
    this.hasFailed = false;
    return new Promise((resolve, reject) => this.waiting.push({ resolve, reject }));
  }

  answer(cells: Cells): void {
    for (const { resolve } of this.waiting.splice(0)) resolve(cells);
  }

  fail(error: unknown): void {
    this.hasFailed = true;
    for (const { reject } of this.waiting.splice(0)) reject(error);
  }
}

/** Something a worker is to do next, the least `rank` first and of those the nearest one. */
interface Job {
  readonly rank: number;
  readonly far: number;
  readonly run: (hand: Hand) => Promise<void>;
}

/** How soon something is made. */
const RANK = { rough: 0, asked: 1, farther: 2, town: 3, needed: 4, rest: 5 } as const;

/** Has the map from close up made in workers, all of it part by part, what is asked for and then what is nearest to the middle of the window first, and keeps it until it is closed. From farther away it shows roughly at once. */
export class NearMap {
  readonly levels: readonly CellSource[];
  readonly towns: NearWorld['towns'];
  /** Where a point of the first map is on this one. */
  readonly closer: (at: MapPoint) => MapPoint;
  private readonly places = signal<readonly (TownThings | null)[]>([]);
  /** Where the things of each of the towns are; null for one that is not known yet. */
  readonly things = this.places.asReadonly();

  private readonly tiers: readonly (readonly Piece[])[];
  private readonly made = signal(0);
  private readonly listeners = new Set<(part: MapPart) => void>();
  private readonly asked = new Set<number>();
  private centre: MapPoint;
  private lost: { readonly error: unknown } | null = null;
  private isClosed = false;

  private constructor(private readonly world: NearWorld, private hands: readonly Hand[]) {
    const { cols, rows, looks, towns, bend, overview } = world;
    this.towns = towns;
    this.closer = closerBend(bend).closer;
    const { width, height } = mapSpan(world);
    this.centre = { x: width / 2, y: height / 2 };
    this.places.set(towns.map(() => null));

    const [levels, tiers]: [CellSource[], Piece[][]] = [[], []];
    for (const [level, { across, by }] of LEVELS.entries()) {
      const under = level > 0 ? fartherSource(levels[level - 1], by) : null;
      const size = under ?? { cols, rows };
      const pieces: Piece[] = [];
      for (let north = 0; north < size.rows; north += SIDE) {
        for (let west = 0; west < size.cols; west += SIDE) {
          const part = { west, north, cols: Math.min(SIDE, size.cols - west), rows: Math.min(SIDE, size.rows - north) };
          const piece = new Piece(level, part, { x: (west + part.cols / 2) * across, y: (north + part.rows / 2) * across * height / rows });
          for (const below of under?.partsUnder(part) ?? []) {
            const one = tiers[level - 1][Math.floor(below.north / SIDE) * Math.ceil(levels[level - 1].cols / SIDE) + Math.floor(below.west / SIDE)];
            piece.under.push(one);
            one.above.push(piece);
          }
          pieces.push(piece);
        }
      }
      tiers.push(pieces);
      levels.push({ cols: size.cols, rows: size.rows, looks, cellsIn: part => this.cellsIn(level, part) });
    }
    const far = levels[levels.length - 1];
    for (const piece of tiers[tiers.length - 1]) {
      const { west, north, cols: across, rows: down } = piece.part;
      piece.rough = Uint16Array.from({ length: across * down }, (_, i) => overview[(north + Math.floor(i / across)) * far.cols + west + i % across]);
    }
    this.levels = levels;
    this.tiers = tiers;
  }

  /** Begins with the map of `settings` with `paintings` over it, and gives it once anything of it can show. Rejects where no worker can begin, and once `signal` is aborted. */
  static async open({ settings, paintings = [] }: Pick<NearPlan, 'settings' | 'paintings'>, startWorker: () => Worker, workers: number, signal: AbortSignal): Promise<NearMap> {
    signal.throwIfAborted();
    const hands = Array.from({ length: workers }, () => new Hand(startWorker()));
    const end = () => { for (const hand of hands) hand.end(); };
    const stopped = new Promise<never>((_, reject) => signal.addEventListener('abort', () => {
      end();
      reject(signal.reason);
    }, { once: true }));
    const worlds = hands.map(hand => hand.ask({ kind: 'world', settings, paintings }));
    let map: NearMap;
    try {
      map = new NearMap(await Promise.race([Promise.any(worlds), stopped]), hands);
    } catch (e) {
      end();
      throw e;
    } finally {
      // One that failed is told of where it matters.
      for (const world of [...worlds, stopped]) world.catch(() => undefined);
    }
    signal.addEventListener('abort', () => map.isClosed = true, { once: true });
    for (const [i, world] of worlds.entries()) world.then(() => map.goOn(), () => map.drop(hands[i]));
    return map;
  }

  /** Has what is nearest to `middle` made first from now on. */
  look(middle: MapPoint): void {
    this.centre = middle;
  }

  /** Calls `listener` with a part of the first level each time that something from farther away is less rough than it was, until the function it gives is called. */
  onBetter(listener: (part: MapPart) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  /** Whether something of what is in the window is still to be made. A signal has it change as that is. Known limit: over a part that failed in a worker which goes on, it stays true from farther away, where the land stays rough. */
  lacks({ west, north, east, south, pixels }: Sight): boolean {
    this.made();
    const found = LEVELS.findIndex(({ across }) => pixels * across >= LEAST_PIXELS * 0.999);
    const level = found < 0 ? LEVELS.length - 1 : found;
    const { across } = LEVELS[level];
    return this.tiers[level].some(({ part, cells, hasFailed }) => !cells && !hasFailed
      && part.west * across < east && (part.west + part.cols) * across > west && part.north * across < south && (part.north + part.rows) * across > north);
  }

  private async cellsIn(level: number, { west, north }: MapPart): Promise<Cells> {
    const piece = this.tiers[level].find(({ part }) => part.west === west && part.north === north)!;
    // From the farthest that would be all of the map.
    if (level < LEVELS.length - 1) for (const under of piece.under) under.isNeeded = true;
    const there = piece.cells ?? piece.mixed ?? piece.rough;
    if (there) return there;
    if (this.lost) throw this.lost.error;
    const coming = piece.whenThere();
    this.goOn();
    return coming;
  }

  /** Gives every free worker something to do. Once nothing is left all of them go. */
  private goOn(): void {
    if (this.isClosed) return;
    for (const hand of this.hands) {
      const job = hand.isBusy || hand.isLost ? null : this.next();
      if (job) void job.run(hand).then(() => this.goOn());
    }
    if (this.hands.some(({ isBusy }) => isBusy)) return;
    for (const hand of this.hands) hand.end();
    this.lost ??= { error: new Error('This part of the map could not be made.') };
  }

  private next(): Job | null {
    let best: Job | null = null;
    for (const job of this.jobs()) if (!best || job.rank < best.rank || job.rank === best.rank && job.far < best.far) best = job;
    return best;
  }

  private *jobs(): Generator<Job> {
    const farFrom = ({ x, y }: MapPoint) => Math.hypot(x - this.centre.x, y - this.centre.y);
    for (const [place, { middle }] of this.towns.entries()) {
      if (!this.asked.has(place)) yield { rank: RANK.town, far: farFrom(middle), run: hand => this.findThings(hand, place) };
    }
    for (const piece of this.tiers.flat()) {
      if (piece.cells || piece.isBusy || piece.hasFailed) continue;
      const far = farFrom(piece.middle);
      if (piece.level === 0) yield { rank: piece.isAsked ? RANK.asked : piece.isNeeded ? RANK.needed : RANK.rest, far, run: hand => this.make(hand, piece) };
      else if (piece.isWhole || piece.isBehind) yield { rank: RANK.farther, far, run: hand => this.makeFarther(hand, piece) };
      else if (piece.isAsked) yield { rank: RANK.rough, far, run: hand => this.makeRough(hand, piece) };
    }
  }

  private make(hand: Hand, piece: Piece): Promise<void> {
    return this.doing(hand, piece, async () => this.set(piece, await hand.ask({ kind: 'cells', part: piece.part })));
  }

  private makeRough(hand: Hand, piece: Piece): Promise<void> {
    return this.doing(hand, piece, async () => {
      piece.rough = await hand.ask({ kind: 'rough', across: LEVELS[piece.level].across, part: piece.part });
      piece.answer(piece.rough);
    });
  }

  private makeFarther(hand: Hand, piece: Piece): Promise<void> {
    const { level, part, rough, under, isWhole } = piece;
    const { cols, rows, looks } = this.levels[level - 1];
    piece.isBehind = false;
    return this.doing(hand, piece, async () => {
      const cells = await hand.ask({ kind: 'farther', land: { cols, rows, looks }, by: LEVELS[level].by, part, rough: rough ?? new Uint16Array(), under: under.map(one => ({ part: one.part, cells: one.cells })) });
      if (isWhole) this.set(piece, cells);
      else piece.mixed = cells;
      this.tell(piece);
    });
  }

  private set(piece: Piece, cells: Cells): void {
    piece.cells = cells;
    piece.rough = piece.mixed = null;
    piece.answer(cells);
    // From the farthest all parts show, and each is made from many: those have what there is already.
    for (const above of piece.above) if (above.level === LEVELS.length - 1) above.isBehind = true;
    this.made.update(count => count + 1);
  }

  private tell({ level, part }: Piece): void {
    const { across } = LEVELS[level];
    const { cols, rows } = this.world;
    const at = (from: number, count: number, end: number) => Math.floor(Math.min(end - 1, (from + count / 2) * across) / SIDE) * SIDE;
    const [west, north] = [at(part.west, part.cols, cols), at(part.north, part.rows, rows)];
    for (const listener of this.listeners) listener({ west, north, cols: Math.min(SIDE, cols - west), rows: Math.min(SIDE, rows - north) });
  }

  private async findThings(hand: Hand, place: number): Promise<void> {
    this.asked.add(place);
    try {
      const things = await hand.ask({ kind: 'town', place });
      this.places.update(places => places.map((before, i) => (i === place ? things : before)));
    } catch (e) {
      if (hand.isLost) this.asked.delete(place);
      this.failed(hand, e);
    }
  }

  private async doing(hand: Hand, piece: Piece, work: () => Promise<void>): Promise<void> {
    piece.isBusy = true;
    const failure = await work().then(() => null, (error: unknown) => ({ error }));
    piece.isBusy = false;
    if (!failure) return;
    // Another worker can do what one that was lost was at.
    if (!hand.isLost) {
      piece.fail(failure.error);
      this.made.update(count => count + 1);
    }
    this.failed(hand, failure.error);
  }

  private failed(hand: Hand, error: unknown): void {
    console.error('Something of the map could not be made.', error);
    if (hand.isLost) this.drop(hand, error);
  }

  private drop(hand: Hand, error: unknown = new Error('A worker for the map did not start.')): void {
    this.hands = this.hands.filter(one => one !== hand && !one.isLost);
    if (this.hands.length > 0) return this.goOn();
    this.lost = { error };
    for (const piece of this.tiers.flat()) if (!piece.cells) piece.fail(error);
    this.made.update(count => count + 1);
  }
}
