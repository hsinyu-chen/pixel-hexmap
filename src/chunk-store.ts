import { picturesOf, type ChunkPart } from './chunk-painter.js';
import type { PixelBox } from './hex-scene.js';
import { letGo } from './tile-pixels.js';
import { keyOf, type ChunkSpot, type ViewLevels } from './view-levels.js';

interface Chunk {
  readonly spot: ChunkSpot;
  /** By their names, each with the version of the map it shows. */
  readonly parts: Map<string, { version: number; readonly part: ChunkPart }>;
  usedAt: number;
}

/** The chunks that are painted. */
export class ChunkStore {
  private readonly chunks = new Map<string, Chunk>();
  /** Counts up with each {@link trim}. */
  private now = 0;
  /** How many pixels all of them hold, of 4 bytes each. */
  pixels = 0;

  /** The `parts` of a chunk in their order, of whatever version; null while one is not there. */
  partsOf(spot: ChunkSpot, parts: readonly string[]): readonly ChunkPart[] | null {
    const known = this.chunks.get(keyOf(spot))?.parts;
    const found = parts.flatMap(name => known?.get(name)?.part ?? []);
    return found.length === parts.length ? found : null;
  }

  /** The version of the map that a part of a chunk shows; -1 while it is not there. */
  versionOf(spot: ChunkSpot, name: string): number {
    return this.chunks.get(keyOf(spot))?.parts.get(name)?.version ?? -1;
  }

  /** Those of the `parts` of a chunk that are not there, or in a version before that which `needed` gives for each. */
  missing(spot: ChunkSpot, parts: readonly string[], needed: (name: string) => number): readonly string[] {
    return parts.filter(name => this.versionOf(spot, name) < needed(name));
  }

  add(spot: ChunkSpot, name: string, part: ChunkPart, version: number): void {
    const key = keyOf(spot);
    const chunk = this.chunks.get(key) ?? { spot, parts: new Map(), usedAt: this.now };
    this.chunks.set(key, chunk);
    this.drop(chunk, name);
    chunk.parts.set(name, { version, part });
    this.pixels += pixelsOf(part);
  }

  /** Makes all of `version` that are not in the `boxes` of their level, in its pixels, the same in the next; those of a level without any stay behind. */
  confirm(version: number, boxes: ReadonlyMap<number, readonly PixelBox[]>, levels: ViewLevels): void {
    for (const { spot, parts } of this.chunks.values()) {
      const { left, top, right, bottom } = levels.boxOfChunk(spot);
      if (boxes.get(spot.level)?.some(box => box.left < right && left < box.right && box.top < bottom && top < box.bottom) ?? true) continue;
      for (const part of parts.values()) if (part.version === version) part.version++;
    }
  }

  /** Whether any chunk has a part `name`. */
  hasAny(name: string): boolean {
    return [...this.chunks.values()].some(({ parts }) => parts.has(name));
  }

  /** Lets go of all parts of each chunk but the first there is of each of `choices`. */
  keep(choices: readonly (readonly string[])[]): void {
    for (const [key, chunk] of this.chunks) {
      const names = choices.map(choice => choice.find(name => chunk.parts.has(name)));
      for (const name of chunk.parts.keys()) if (!names.includes(name)) this.drop(chunk, name);
      if (chunk.parts.size === 0) this.chunks.delete(key);
    }
  }

  /** Lets go of the chunks longest unused that are not among `used`, until there are at most `most` pixels. */
  trim(most: number, used: readonly ChunkSpot[]): void {
    this.now++;
    for (const spot of used) {
      const chunk = this.chunks.get(keyOf(spot));
      if (chunk) chunk.usedAt = this.now;
    }
    if (this.pixels <= most) return;
    for (const [key, chunk] of [...this.chunks].filter(([, { usedAt }]) => usedAt < this.now).sort(([, a], [, b]) => a.usedAt - b.usedAt)) {
      if (this.pixels <= most) return;
      for (const name of chunk.parts.keys()) this.drop(chunk, name);
      this.chunks.delete(key);
    }
  }

  clear(): void {
    this.chunks.clear();
    this.pixels = 0;
  }

  private drop({ parts }: Chunk, name: string): void {
    const known = parts.get(name);
    if (!known) return;
    this.pixels -= pixelsOf(known.part);
    parts.delete(name);
    for (const pixels of picturesOf(known.part)) letGo(pixels);
  }
}

function pixelsOf(part: ChunkPart): number {
  return picturesOf(part).reduce((sum, { width, height }) => sum + width * height, 0);
}
