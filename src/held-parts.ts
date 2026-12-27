import { ASKED, AT_ONCE } from './farther-source.js';
import { extentOf, wholeOf, inside, share, type CellRect, type GridSize, type MapPart } from './hex-layout.js';
import { pageTurn } from './page-turn.js';

/** How many parts are asked for at once of those that nobody waits for: the next that somebody does need not wait for all of them. */
const AT_ONCE_AHEAD = 2;
/** The side of the squares in which what changed in a part is told apart, in cells. */
const SQUARE = 64;

/** Whatever is known by its number for each cell. */
type CellList = Int16Array | Uint8Array;

/** Where the numbers come from, for the parts of several sources. */
export interface PartReader<T extends CellList> {
  readonly ask: (part: MapPart, source: number) => ArrayLike<number> | Promise<ArrayLike<number>>;
  /** What was given as it is kept; throws where it is wrong. */
  readonly read: (cells: ArrayLike<number>, part: MapPart, source: number) => T;
}

/** For how long something waits for a part, in ms, until it goes on without it. */
export const LATE_MS = 1000;

/** What a {@link HeldParts} has around it. */
export interface PartKeeping<T extends CellList> {
  readonly empty: (count: number) => T;
  /** How many parts are kept, those used last; what others are needed for is asked anew. */
  readonly most: number;
  /** Gives a version of the map later than all before. */
  readonly newVersion: () => number;
  /** Something came, or failed. */
  readonly onAnswer: () => void;
}

/** What is known of a part. */
interface Held<T extends CellList> {
  readonly part: MapPart;
  /** Null until it came, and once there was no room for it any more. */
  cells: T | null;
  /** It came once: something can be painted from it. */
  wasThere: boolean;
  /** There may be others in place of these by now. */
  isStale: boolean;
  /** What waits for the answer; null while it is not asked for. */
  asked: object | null;
  /** The answer that is on its way may be stale. */
  isAgain: boolean;
  failure: { readonly error: unknown } | null;
  /** Since when somebody lacks it; null while nobody does. */
  lackedSince: number | null;
  /** Where it became another with which version. */
  changes: readonly { readonly where: CellRect; readonly version: number }[];
  usedAt: number;
}

/** A number for each cell of several sources, asked for in parts of 256 × 256 counted from the corner, or less at the edges, as it is needed. */
export class HeldParts<T extends CellList> {
  private readonly held = new Map<string, Held<T>>();
  /** By a source how many of its parts are asked for. */
  private open: number[];
  private now = 0;

  constructor(private readonly sizes: readonly GridSize[], private reader: PartReader<T>, private readonly keeping: PartKeeping<T>) {
    this.open = sizes.map(() => 0);
  }

  /** The numbers in the cells of `rect` that the source has, with where that is; null while not all of them are there. */
  cellsIn(source: number, rect: CellRect): { readonly part: MapPart; readonly cells: T } | null {
    const all = this.on(source, rect);
    if (!all.every(({ cells }) => cells)) return null;
    const { west, north, east, south } = this.clipped(source, rect);
    const part: MapPart = { west, north, cols: east - west + 1, rows: south - north + 1 };
    const cells = this.keeping.empty(part.cols * part.rows);
    this.now++;
    for (const held of all) {
      held.usedAt = this.now;
      const { part: { west: left, north: top, cols, rows } } = held;
      const [from, to] = [Math.max(west, left), Math.min(east + 1, left + cols)];
      for (let row = Math.max(north, top); row <= Math.min(south, top + rows - 1); row++) {
        const at = (row - top) * cols - left;
        cells.set(held.cells!.subarray(at + from, at + to), (row - north) * part.cols + from - west);
      }
    }
    return { part, cells };
  }

  hasAll(source: number, rect: CellRect): boolean {
    return this.on(source, rect).every(({ cells }) => cells);
  }

  /** Whether something in `rect` that is there, or was, can turn out to be another. */
  isWaiting(source: number, rect: CellRect): boolean {
    return this.on(source, rect).some(held => isLacking(held, false));
  }

  /** How many ms are left until something that `rect` lacks is late: 0 or less once it is. */
  patienceIn(source: number, rect: CellRect): number {
    const since = this.on(source, rect).map(({ cells, lackedSince }) => (cells ? null : lackedSince)).filter(at => at !== null);
    return Math.min(...since) + LATE_MS - performance.now();
  }

  /** What went wrong in `rect`, if anything did and nothing came since. */
  failureIn(source: number, rect: CellRect): { readonly error: unknown } | null {
    return this.on(source, rect).find(({ failure }) => failure)?.failure ?? null;
  }

  /** The last version that something in `rect` is another since; 0 for none. */
  changedAt(source: number, rect: CellRect): number {
    let last = 0;
    for (const { changes } of this.on(source, rect)) for (const { where, version } of changes) if (version > last && share(where, rect)) last = version;
    return last;
  }

  /** Asks for what can be another in `rect`, and where its numbers are needed for all that is not there, as far as there is room for that. */
  ask(source: number, rect: CellRect, { isUrgent, isNeeded }: { readonly isUrgent: boolean; readonly isNeeded: boolean }): void {
    for (const held of this.on(source, rect)) {
      if (!isLacking(held, isNeeded)) continue;
      held.lackedSince ??= performance.now();
      if (held.asked || this.open[source] >= (isUrgent ? AT_ONCE : AT_ONCE_AHEAD)) continue;
      void this.fetch(held, source);
    }
  }

  /** Has what failed in `rect` asked for again, and waits for what it lacks from the beginning. */
  retry(source: number, rect: CellRect): void {
    for (const held of this.on(source, rect)) held.failure = held.lackedSince = null;
  }

  /** The same for all there is. */
  retryAll(): void {
    for (const held of this.held.values()) held.failure = held.lackedSince = null;
  }

  /** Has all in `rect` asked for again once it is needed. What there is stays until then. */
  renew(source: number, rect: CellRect): void {
    for (const held of this.on(source, rect)) this.doubt(held);
  }

  /** Goes on with the numbers that `reader` gives for the same cells. */
  readFrom(reader: PartReader<T>): void {
    this.end();
    this.reader = reader;
    this.open = this.sizes.map(() => 0);
    for (const held of this.held.values()) this.doubt(held);
  }

  /** Takes no answers any more. */
  end(): void {
    for (const held of this.held.values()) held.asked = null;
  }

  private doubt(held: Held<T>): void {
    held.failure = null;
    held.isAgain = held.asked !== null;
    if (held.cells) held.isStale = true;
    // What was painted from it cannot be compared any more.
    else if (held.wasThere) this.note(held, [extentOf(held.part)]);
  }

  private async fetch(held: Held<T>, source: number): Promise<void> {
    const { reader } = this;
    const asked = held.asked = {};
    this.open[source]++;
    let cells: T | null = null;
    let failure: Held<T>['failure'] = null;
    try {
      const given = reader.ask(held.part, source);
      // One after the other that is there at once would leave the page no turn.
      if (!('then' in given)) await pageTurn();
      cells = reader.read(await given, held.part, source);
    } catch (error) {
      failure = { error };
    }
    if (held.asked !== asked) return;
    held.asked = null;
    this.open[source]--;
    if (cells) {
      if (held.cells) this.note(held, differences(held.cells, cells, held.part));
      Object.assign(held, { cells, wasThere: true, usedAt: ++this.now });
      this.trim();
    }
    held.failure = held.isAgain ? null : failure;
    held.isStale = held.isAgain || (held.isStale && failure !== null);
    held.isAgain = false;
    held.lackedSince = null;
    this.keeping.onAnswer();
  }

  private note(held: Held<T>, places: readonly CellRect[]): void {
    if (places.length === 0) return;
    const version = this.keeping.newVersion();
    held.changes = [...held.changes.filter(({ where }) => !places.some(place => isInside(where, place))), ...places.map(where => ({ where, version }))];
  }

  private trim(): void {
    const kept = [...this.held.values()].filter(({ cells }) => cells);
    if (kept.length <= this.keeping.most) return;
    for (const held of kept.sort((a, b) => a.usedAt - b.usedAt).slice(0, kept.length - this.keeping.most)) {
      held.cells = null;
      if (held.isStale) this.doubt(held);
      held.isStale = false;
    }
  }

  private clipped(source: number, rect: CellRect): CellRect {
    return inside(rect, extentOf(wholeOf(this.sizes[source])));
  }

  /** The parts that `rect` has something of. */
  private on(source: number, rect: CellRect): readonly Held<T>[] {
    const { west, north, east, south } = this.clipped(source, rect);
    const { cols, rows } = this.sizes[source];
    const found: Held<T>[] = [];
    for (let top = north - north % ASKED; top <= south; top += ASKED) {
      for (let left = west - west % ASKED; left <= east; left += ASKED) {
        const key = `${source} ${left} ${top}`;
        let held = this.held.get(key);
        if (!held) {
          const part = { west: left, north: top, cols: Math.min(ASKED, cols - left), rows: Math.min(ASKED, rows - top) };
          this.held.set(key, held = { part, cells: null, wasThere: false, isStale: false, asked: null, isAgain: false, failure: null, lackedSince: null, changes: [], usedAt: 0 });
        }
        found.push(held);
      }
    }
    return found;
  }
}

function isLacking({ cells, isStale, failure }: Held<CellList>, isNeeded: boolean): boolean {
  return !failure && (isStale || (isNeeded && !cells));
}

function isInside(a: CellRect, b: CellRect): boolean {
  return a.west >= b.west && a.north >= b.north && a.east <= b.east && a.south <= b.south;
}

/** What holds the cells of `part` that are others in `next` than in `before`, for each square of it. */
function differences(before: CellList, next: CellList, { west, north, cols, rows }: MapPart): readonly CellRect[] {
  const places: CellRect[] = [];
  for (let top = 0; top < rows; top += SQUARE) {
    for (let left = 0; left < cols; left += SQUARE) {
      let [first, last, upper, lower] = [Infinity, -1, Infinity, -1];
      for (let row = top; row < Math.min(rows, top + SQUARE); row++) {
        for (let col = left; col < Math.min(cols, left + SQUARE); col++) {
          if (before[row * cols + col] === next[row * cols + col]) continue;
          if (col < first) first = col;
          if (col > last) last = col;
          if (row < upper) upper = row;
          lower = row;
        }
      }
      if (last >= 0) places.push({ west: west + first, north: north + upper, east: west + last, south: north + lower });
    }
  }
  return places;
}
