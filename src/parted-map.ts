import type { CellSource, MapOfLevels } from './cell-source.js';
import type { ChunkOrder } from './chunk-crew.js';
import { drawnText, type PackedSource } from './chunk-painter.js';
import { RIM } from './farther-source.js';
import { HeldParts, type PartReader } from './held-parts.js';
import type { CellRect, MapPart } from './hex-layout.js';
import { assertHexMap, assertPart } from './hex-map.js';
import { recipeOf } from './hex-scene.js';
import { assertStyle } from './styles.js';
import { ViewLevels, keyOf, type ChunkSpot } from './view-levels.js';

/** How many parts of the map are kept: with 2 bytes for each of 256 × 256 cells they are 32 MB. */
const MOST_PARTS = 256;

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
  }

  /** Whether its pictures are as large as those of another one and lie where they do. */
  isAsLarge({ sources }: PartedMap): boolean {
    return sources.length === this.sources.length && sources.every(({ cols, rows }, i) => cols === this.sources[i].cols && rows === this.sources[i].rows);
  }

  /** Whether the same cells look the same on another one. */
  isDrawnAs(other: PartedMap): boolean {
    return this.isAsLarge(other) && other.sources.every(({ drawn }, i) => drawn === this.sources[i].drawn);
  }

  /** The version that a chunk is another since. */
  changedAt(spot: ChunkSpot): number {
    const room = this.roomAt(spot.level);
    return room === null ? this.since : Math.max(this.since, this.cells.changedAt(this.sourceOf(spot), this.levels.cellsOfChunk(spot, room)));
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
    // Those of a chunk that is painted were let go of so that there is room for others.
    cells.ask(source, rect, { isUrgent, isNeeded: parts.length > 0 });
    if (parts.length === 0 || this.hasFailed(spot) || !cells.hasAll(source, rect)) return null;
    return { spot, parts, block: levels.blockOf(spot), landOf: () => ({ version: view.version(), ...cells.cellsIn(source, rect)! }) };
  }

  /** Whether a chunk can be another than it is once what was asked for is there. */
  isWaiting(spot: ChunkSpot): boolean {
    const room = this.roomAt(spot.level);
    return room === null ? !this.rooms.get(spot.level) : this.cells.isWaiting(this.sourceOf(spot), this.levels.cellsOfChunk(spot, room));
  }

  /** Whether nothing comes of a chunk any more: something it is painted from is not there, or it could not be painted. */
  isGivenUp(spot: ChunkSpot): boolean {
    const room = this.roomAt(spot.level);
    if (room === null) return this.failureOf(spot) !== null;
    const [source, rect] = [this.sourceOf(spot), this.levels.cellsOfBlock(spot, room)];
    return this.hasFailed(spot) || (this.cells.failureIn(source, rect) !== null && !this.cells.hasAll(source, rect));
  }

  /** What went wrong with a chunk, or with something it is painted from. */
  failureOf(spot: ChunkSpot): Failure | null {
    const room = this.rooms.get(spot.level) ?? null;
    if (room === null) return null;
    if (typeof room !== 'number') return room;
    return (this.hasFailed(spot) ? this.failures.get(keyOf(spot)) : null) ?? this.cells.failureIn(this.sourceOf(spot), this.levels.cellsOfBlock(spot, room));
  }

  /** Has what failed of a chunk tried again. */
  retry(spot: ChunkSpot): void {
    this.failures.delete(keyOf(spot));
    const room = this.roomAt(spot.level);
    if (room !== null) this.cells.retry(this.sourceOf(spot), this.levels.cellsOfBlock(spot, room));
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
      this.cells.renew(source, rect);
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
    this.cells.end();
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

function readerOf(levels: readonly CellSource[]): PartReader<Int16Array> {
  return {
    ask: (part, source) => levels[source].cellsIn(part),
    read: (cells, { cols, rows }, source) => {
      assertHexMap({ cols, rows, cells, looks: levels[source].looks });
      return Int16Array.from(cells);
    },
  };
}
