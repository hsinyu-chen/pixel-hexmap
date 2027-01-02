import type { CellSource, MapOfLevels } from './cell-source.js';
import type { ChunkOrder } from './chunk-crew.js';
import { drawnText, isWater, type PackedSource } from './chunk-painter.js';
import { RIM } from './farther-source.js';
import { HeldParts, type PartReader } from './held-parts.js';
import type { CellRect, MapPart } from './hex-layout.js';
import { assertHexMap, assertPart } from './hex-map.js';
import { recipeOf } from './hex-scene.js';
import type { MapFilter, PartFilter } from './map-filter.js';
import { assertStyle } from './styles.js';
import { ViewLevels, keyOf, type ChunkSpot } from './view-levels.js';

/** How many parts of the map are kept: with 2 bytes for each of 256 × 256 cells they are 32 MB. */
const MOST_PARTS = 256;
/** The same for the cells that a filter lies over: 8 MB. */
const MOST_COVERED = 128;

/** For how long something is held back for what is still missing of it, in ms. */
export const LATE_MS = 1000;

/** What a {@link PartedMap} needs of the view it is shown in. */
export interface PartedMapView {
  /** The version of the map now, and one later than that. */
  readonly version: () => number;
  readonly newVersion: () => number;
  /** Something came that can be painted, or failed. */
  readonly onAnswer: () => void;
  /** Has it found out how many cells around a block of a level have to be known: {@link PartedMap.measured} takes it. */
  readonly measure: (level: number) => void;
}

/** The cells that a filter lies over, as far as they are known. */
interface Cover {
  readonly of: PartFilter['cells'];
  readonly held: HeldParts<Uint8Array>;
  /** Nothing painted before this is of its cells. */
  readonly since: number;
}

/** Something that went wrong. */
export interface Failure {
  readonly error: unknown;
}

/** A map that is not there as a whole: what of it is known, and from which version on it is as it is. */
export class PartedMap {
  readonly levels: ViewLevels;
  readonly sources: readonly PackedSource[];
  /** A pattern of one of its terrains has other colours at night. */
  readonly hasLit: boolean;
  private readonly cells: HeldParts<Int16Array>;
  /** By a level how many cells around a block have to be known, once somebody was asked. */
  private readonly rooms: Map<number, number | Failure | null>;
  /** By a chunk what went wrong when it was painted from the cells of `version`. */
  private readonly failures = new Map<string, Failure & { readonly version: number }>();
  /** Nothing painted before this is of its cells. */
  private readonly since: number;
  /** By the names of the regions, and those of them that are to be painted. */
  private covers: ReadonlyMap<string, Cover>;
  private wanted: readonly string[] = [];
  /** By a chunk whose land and regions wait for each other since when. */
  private readonly heldSince: Map<string, number>;
  private waking: ReturnType<typeof setTimeout> | undefined;
  private wakesAt = Infinity;

  /** Throws where the map does not hold together. With the one shown before, of cells as many, what is known of that is only asked for again. */
  constructor(map: MapOfLevels, private readonly view: PartedMapView, before: PartedMap | null) {
    const { levels, style, scale } = map;
    if (levels.length === 0) throw new Error('`levels` is empty; it takes a source at least.');
    for (const { cols, rows } of levels) assertPart({ west: 0, north: 0, cols, rows }, { cols, rows });
    this.levels = ViewLevels.ofSources(levels);
    assertStyle(map);
    this.hasLit = levels.some(({ looks }) => looks.some((look, i) => recipeOf(look, map, i).ground.layers.some(({ lit }) => lit !== undefined)));
    this.sources = levels.map(({ cols, rows, looks }) => ({ cols, rows, drawn: drawnText({ looks, style, scale }) }));
    const reader = readerOf(levels);
    if (before && this.isDrawnAs(before)) {
      this.cells = before.cells;
      this.rooms = new Map([...before.rooms].filter(([, room]) => typeof room === 'number'));
      this.since = before.since;
      this.cells.readFrom(reader);
    } else {
      this.cells = new HeldParts(levels, reader, { empty: count => new Int16Array(count), most: MOST_PARTS, newVersion: view.newVersion, onAnswer: view.onAnswer });
      this.rooms = new Map();
      this.since = view.newVersion();
    }
    this.covers = before && this.isAsLarge(before) ? before.covers : new Map();
    this.heldSince = before && this.isAsLarge(before) ? before.heldSince : new Map();
    if (before?.covers === this.covers) before.covers = new Map();
    for (const { held } of this.covers.values()) held.retryAll();
    clearTimeout(before?.waking);
  }

  /** Takes the regions there are, and the names of those that are to be painted; what is known of others is let go. */
  cover(regions: readonly { readonly name: string; readonly filter: MapFilter | PartFilter }[], wanted: readonly string[]): void {
    const known = [...this.covers.values()];
    const covers = new Map<string, Cover>();
    for (const { name, filter: { cells } } of regions) {
      if (typeof cells !== 'function') continue;
      let cover = known.find(({ of }) => of === cells);
      if (!cover) known.push(cover = { of: cells, held: this.heldOf(cells), since: this.view.newVersion() });
      covers.set(name, cover);
    }
    const kept = new Set(covers.values());
    for (const cover of known) if (!kept.has(cover)) cover.held.end();
    this.covers = covers;
    this.wanted = wanted.filter(name => covers.has(name));
  }

  /** Whether its pictures are as large as those of another one and lie where they do. */
  isAsLarge({ sources }: PartedMap): boolean {
    return sources.length === this.sources.length && sources.every(({ cols, rows }, i) => cols === this.sources[i].cols && rows === this.sources[i].rows);
  }

  /** Whether the same cells look the same on another one. */
  isDrawnAs(other: PartedMap): boolean {
    return this.isAsLarge(other) && other.sources.every(({ drawn }, i) => drawn === this.sources[i].drawn);
  }

  /** The version that a chunk is another since, or that a region is over other cells of it. */
  changedAt(spot: ChunkSpot, region?: string): number {
    const room = this.roomAt(spot.level);
    if (room === null) return this.since;
    const [source, rect] = [this.sourceOf(spot), this.levels.cellsOfChunk(spot, room)];
    const cover = region === undefined ? undefined : this.covers.get(region);
    return Math.max(this.since, this.cells.changedAt(source, rect), cover?.since ?? 0, cover?.held.changedAt(source, rect) ?? 0);
  }

  /** What a chunk is painted from as it is known now, asked for as far as it is not; null while that is not enough. */
  orderOf(spot: ChunkSpot, parts: readonly string[], isUrgent: boolean): ChunkOrder | null {
    const { levels, cells, view } = this;
    const room = this.roomAt(spot.level);
    if (room === null) {
      this.measure(spot.level);
      return null;
    }
    const [source, rect] = [this.sourceOf(spot), levels.cellsOfBlock(spot, room)];
    // Those of what is painted were let go of so that there is room for others.
    cells.ask(source, rect, { isUrgent, isNeeded: parts.length > 0 });
    for (const name of this.wanted) this.coverOf(name)!.ask(source, rect, { isUrgent, isNeeded: parts.includes(name) });
    const known = parts.filter(name => this.coverOf(name)?.hasAll(source, rect) ?? true);
    if (known.length === 0 || this.hasFailed(spot) || !cells.hasAll(source, rect)) return null;
    // Water shows only over the land that it belongs to, and would use up the time that this has to wait.
    if (!parts.every(isWater) && this.isHeldBack(spot, parts)) return null;
    const under = () => new Map(known.flatMap(name => {
      const covered = this.coverOf(name)?.cellsIn(source, rect);
      return covered ? [[name, covered.cells]] : [];
    }));
    return { spot, parts: known, block: levels.blockOf(spot), landOf: () => ({ version: view.version(), ...cells.cellsIn(source, rect)!, under: under() }) };
  }

  /** Whether a chunk whose cells are there, where `parts` are to be painted, still waits for what can be another by now of these or of the regions over them, as one of them without the others could show what is hidden before and after: for a second at most, whatever comes of either meanwhile. */
  private isHeldBack(spot: ChunkSpot, parts: readonly string[]): boolean {
    if (this.covers.size === 0 || !this.isAwaited(spot, parts)) return false;
    const now = performance.now();
    const since = this.heldSince.get(keyOf(spot)) ?? now;
    this.heldSince.set(keyOf(spot), since);
    const at = since + LATE_MS;
    if (at <= now) return false;
    if (at < this.wakesAt) {
      clearTimeout(this.waking);
      this.wakesAt = at;
      this.waking = setTimeout(() => {
        this.wakesAt = Infinity;
        this.view.onAnswer();
      }, at - now);
    }
    return true;
  }

  /** Whether an answer is on its way that can make a chunk another, or that `parts` of it need. */
  private isAwaited(spot: ChunkSpot, parts: readonly string[]): boolean {
    const [source, rect] = [this.sourceOf(spot), this.levels.cellsOfBlock(spot, this.roomAt(spot.level)!)];
    return this.cells.isAwaited(source, rect, false) || this.wanted.some(name => this.coverOf(name)!.isAwaited(source, rect, parts.includes(name)));
  }

  /** Nothing is to be painted of a chunk by now: unless something on its way can change that, what comes next can wait again. */
  settle(spot: ChunkSpot): void {
    if (this.roomAt(spot.level) !== null && !this.isAwaited(spot, [])) this.painted(spot);
  }

  /** Has been told that the land of a chunk is painted, or a region of it: what comes next can wait again. */
  painted(spot: ChunkSpot): void {
    this.heldSince.delete(keyOf(spot));
  }

  /** Whether a region of a chunk is not to be had. */
  isLost(spot: ChunkSpot, region: string): boolean {
    const [cover, room] = [this.coverOf(region), this.roomAt(spot.level)];
    if (!cover || room === null) return false;
    const [source, rect] = [this.sourceOf(spot), this.levels.cellsOfBlock(spot, room)];
    return cover.failuresIn(source, rect).length > 0 && !cover.hasAll(source, rect);
  }

  /** Whether a chunk can be another than it is once what was asked for is there. */
  isWaiting(spot: ChunkSpot): boolean {
    const room = this.roomAt(spot.level);
    if (room === null) return !this.rooms.get(spot.level);
    const [source, rect] = [this.sourceOf(spot), this.levels.cellsOfChunk(spot, room)];
    return this.cells.isWaiting(source, rect) || this.wanted.some(name => this.coverOf(name)!.isWaiting(source, rect));
  }

  /** Whether nothing comes of a chunk any more: something it is painted from is not there, or it could not be painted. */
  isGivenUp(spot: ChunkSpot): boolean {
    const room = this.roomAt(spot.level);
    if (room === null) return this.failuresOf(spot).length > 0;
    const [source, rect] = [this.sourceOf(spot), this.levels.cellsOfBlock(spot, room)];
    return this.hasFailed(spot) || (this.cells.failuresIn(source, rect).length > 0 && !this.cells.hasAll(source, rect));
  }

  /** All that went wrong with a chunk, and then with what it is painted from: the land first, and the filters as they lie over it. */
  failuresOf(spot: ChunkSpot): readonly Failure[] {
    const room = this.rooms.get(spot.level) ?? null;
    if (room === null) return [];
    if (typeof room !== 'number') return [room];
    const [source, rect] = [this.sourceOf(spot), this.levels.cellsOfBlock(spot, room)];
    const own = this.hasFailed(spot) ? [this.failures.get(keyOf(spot))!] : [];
    return [...own, ...[this.cells, ...this.wanted.map(name => this.coverOf(name)!)].flatMap(held => held.failuresIn(source, rect))];
  }

  /** Has what failed of a chunk tried again. */
  retry(spot: ChunkSpot): void {
    this.failures.delete(keyOf(spot));
    this.heldSince.delete(keyOf(spot));
    const room = this.roomAt(spot.level);
    if (room !== null) for (const held of this.all) held.retry(this.sourceOf(spot), this.levels.cellsOfBlock(spot, room));
  }

  /** `part` of the closest source can be another now, and so what others have made of it. */
  renew(part: MapPart): void {
    const { all } = this.levels;
    assertPart(part, this.sources[0]);
    this.failures.clear();
    let [across, rim] = [1, 0];
    this.sources.forEach((_, source) => {
      const { across: wide } = all.find(level => level.source === source)!;
      // What a source makes of the one before goes by that a little around it as well.
      if (source > 0) rim = Math.ceil(rim * across / wide) + RIM;
      across = wide;
      const rect: CellRect = {
        west: Math.floor(part.west / wide) - rim, north: Math.floor(part.north / wide) - rim,
        east: Math.floor((part.west + part.cols - 1) / wide) + rim, south: Math.floor((part.north + part.rows - 1) / wide) + rim,
      };
      for (const held of this.all) held.renew(source, rect);
    });
  }

  /** Takes how many cells around a block of a level have to be known on the map of `version`, or that nobody can tell. */
  measured(level: number, version: number, room: number | Failure): void {
    if (version >= this.since) this.rooms.set(level, room);
  }

  /** A chunk could not be painted from the cells of `version`. */
  fail(spot: ChunkSpot, version: number, error: unknown): void {
    this.failures.set(keyOf(spot), { error, version });
  }

  /** Takes no answers any more. */
  end(): void {
    clearTimeout(this.waking);
    for (const held of this.all) held.end();
  }

  /** What is known for each cell: its look, and whether a filter lies over it. */
  private get all(): readonly HeldParts<Int16Array | Uint8Array>[] {
    return [this.cells, ...new Set([...this.covers.values()].map(({ held }) => held))];
  }

  private coverOf(region: string | undefined): HeldParts<Uint8Array> | null {
    return (region !== undefined && this.covers.get(region)?.held) || null;
  }

  private heldOf(cells: PartFilter['cells']): HeldParts<Uint8Array> {
    return new HeldParts<Uint8Array>(this.sources, { ask: cells, read: coverIn }, { empty: count => new Uint8Array(count), most: MOST_COVERED, newVersion: this.view.newVersion, onAnswer: this.view.onAnswer });
  }

  private hasFailed(spot: ChunkSpot): boolean {
    const failure = this.failures.get(keyOf(spot));
    return failure !== undefined && failure.version >= this.changedAt(spot);
  }

  private sourceOf({ level }: ChunkSpot): number {
    return this.levels.all[level].source;
  }

  /** Null while it is not known. */
  private roomAt(level: number): number | null {
    const room = this.rooms.get(level);
    return typeof room === 'number' ? room : null;
  }

  private measure(level: number): void {
    if (this.rooms.has(level)) return;
    this.rooms.set(level, null);
    this.view.measure(level);
  }
}

/** What the function of a filter gave for `part`; throws where that is not one 0 or 1 for each cell. */
function coverIn(given: ArrayLike<number>, { cols, rows }: MapPart): Uint8Array {
  if (given.length !== cols * rows) throw new Error(`\`cells\` of a filter gave ${given.length} numbers; it takes one for each of the ${cols * rows} cells.`);
  const wrong = Array.from(given).findIndex(value => value !== 0 && value !== 1);
  if (wrong >= 0) throw new Error(`\`cells\` of a filter gave ${String(given[wrong])}; it takes 1 for a cell under the filter and 0 for any other.`);
  return Uint8Array.from(given);
}

function readerOf(levels: readonly CellSource[]): PartReader<Int16Array> {
  return {
    ask: (part, source) => levels[source].cellsIn(part),
    read: (cells, { cols, rows }, source) => {
      assertHexMap({ cols, rows, cells, looks: levels[source].looks });
      return Int16Array.from(cells);
    },
  };
}
