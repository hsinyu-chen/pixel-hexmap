import type { HexMap } from './hex-map.js';
import { litScene, scenesOf, type HexScene, type PixelBox } from './hex-scene.js';
import { isOtherAllOver } from './map-change.js';
import type { MapFilter } from './map-filter.js';
import { pacedPixels, type Pace } from './page-turn.js';
import { changedBoxes } from './tile-change.js';
import { regionPainter } from './tile-filter.js';
import { Land } from './tile-land.js';
import { mapPainter, piecesOf, waterPainter } from './tile-paint.js';
import { emptyPixels, type Pixels } from './tile-pixels.js';
import { recalled } from './tile-values.js';
import { FARTHEST, LEVELS, boxOfChunk, type ChunkSpot } from './view-levels.js';

/** The parts of a chunk that show the map, with its patterns in their usual and in their `lit` colours, and those with how its water then moves. Any other part is that of a {@link Region}, by its name. */
export const DAY = 'day';
export const LIT = 'lit';
export const waterOf = (map: typeof DAY | typeof LIT) => `${map} water` as const;

/** A filter over some cells. */
export interface Region {
  readonly name: string;
  readonly filter: MapFilter;
}

export const WAVES = ['wave1', 'wave2', 'wave3'] as const;
const PICTURES = ['picture', 'lights', 'shining', 'unseen', ...WAVES] as const;

/** What is painted for a part of a chunk, each null where nothing of it is there: of the map its picture and what filters need, of a region its picture, of water what differs from the map in each of its later frames. */
export type ChunkPart = Readonly<Record<typeof PICTURES[number], Pixels | null>>;
const NOTHING: ChunkPart = { picture: null, lights: null, shining: null, unseen: null, wave1: null, wave2: null, wave3: null };

/** A map as it goes to a worker: what its looks are made ready to is found again by their text. */
export interface PackedMap extends Pick<HexMap, 'cols' | 'rows' | 'scale' | 'keepClear' | 'gridLines'> {
  readonly cells: Int16Array;
  readonly looks: readonly string[];
  readonly style: string | undefined;
}

/** What a look that no cell has goes as: a wall, a mountain or a city takes memory for every cell of the map, whether it is on it or not. */
const PLAIN = JSON.stringify('grass');

export function packed({ cols, rows, scale, keepClear, gridLines, cells, looks, style }: HexMap): PackedMap {
  const places = Int16Array.from(cells);
  const used = new Set(places);
  return { cols, rows, scale, keepClear, gridLines, cells: places, looks: looks.map((look, i) => (used.has(i) ? JSON.stringify(look ?? null) : PLAIN)), style: JSON.stringify(style) };
}

/** What a {@link ChunkPainter} is told. */
export type News = { readonly kind: 'map'; readonly version: number; readonly map: PackedMap } | { readonly kind: 'regions'; readonly regions: readonly Region[] };

/** What it is asked: which parts of the pictures of some levels changed with the last map, or for some parts of a chunk. */
export type Question =
  | { readonly kind: 'compare'; readonly levels: readonly number[]; readonly isLit: boolean }
  | { readonly kind: 'paint'; readonly spot: ChunkSpot; readonly parts: readonly string[] };

/** What it answers, of the map of `version`. */
export type Answer =
  | { readonly kind: 'changes'; readonly version: number; readonly boxes: ReadonlyMap<number, readonly PixelBox[]> }
  | { readonly kind: 'chunk'; readonly version: number; readonly spot: ChunkSpot; readonly parts: ReadonlyMap<string, ChunkPart> };

/** How many looks and styles are kept ready. */
const MOST_READY = 200;
/** How many chunks are painted of a land before it is made anew: it keeps what stands in every cell it was asked for. */
const CHUNKS_OF_LAND = 100;

interface KeptLand {
  readonly level: number;
  readonly isLit: boolean;
  readonly land: Land;
  /** How often it was asked for. */
  count: number;
}

/** The lands of a map. Only that of the level somebody looks at is kept from one question to the next, which takes a lot of memory, and not one from the farthest: a chunk of that has as many cells as all chunks of the others together, and is painted once. */
class Lands {
  private kept: KeptLand | null = null;
  private far: KeptLand | null = null;
  private sceneAt: ReturnType<typeof scenesOf> | null = null;

  constructor(readonly version: number, readonly map: HexMap) {}

  at(level: number, isLit: boolean): Land {
    const kept = this.keptAt(level);
    if (kept?.isLit === isLit && kept.count++ < CHUNKS_OF_LAND) return kept.land;
    const { side, view } = LEVELS[level];
    const scene = (this.sceneAt ??= scenesOf(this.map))(side, view);
    const land = new Land(isLit ? litScene(scene) : scene);
    this[level >= FARTHEST ? 'far' : 'kept'] = { level, isLit, land, count: 1 };
    return land;
  }

  /** That of a level in whichever colours it is there. */
  anyAt(level: number): Land {
    return this.at(level, this.keptAt(level)?.isLit ?? false);
  }

  /** Forgets that from the farthest. */
  dropFar(): void {
    this.far = null;
  }

  private keptAt(level: number): KeptLand | null {
    const kept = level >= FARTHEST ? this.far : this.kept;
    return kept?.level === level ? kept : null;
  }

  boxOf(spot: ChunkSpot): PixelBox {
    return boxOfChunk(spot, this.map);
  }
}

/** Paints the chunks of maps, in a worker or on the page. */
export class ChunkPainter {
  private lands: Lands | null = null;
  /** Those of the map before, until it is asked for something else than what changed. */
  private before: Lands | null = null;
  private regions: ReadonlyMap<string, MapFilter> = new Map();
  /** By their filter, for as long as their land is kept. */
  private readonly regionPainters = new WeakMap<Land, Map<MapFilter, ReturnType<typeof regionPainter>>>();
  private readonly read = recalled(MOST_READY, (text: string) => JSON.parse(text) as unknown);

  /** With a `pace` it paints piece by piece, taking a step after each. */
  constructor(private readonly pace: Pace | null = null) {}

  /** Takes it in without any work that can fail: a map that cannot be painted fails each question about it. */
  hear(news: News): void {
    if (news.kind === 'regions') {
      this.regions = new Map(news.regions.map(({ name, filter }) => [name, filter]));
      return;
    }
    const { version, map: { looks, style, ...rest } } = news;
    this.before = this.lands;
    this.lands = new Lands(version, { ...rest, looks: looks.map(this.read) as HexMap['looks'], style: style === undefined ? undefined : this.read(style) as HexMap['style'] });
  }

  /** Answers `question` a step at a time, for a caller that must not hold up the page. */
  *answer(question: Question): Generator<void, Answer> {
    const { lands, before } = this;
    if (!lands) throw new Error('There is no map to paint.');
    this.before = null;
    try {
      return yield* this.answerOf(question, lands, before);
    } finally {
      lands.dropFar();
    }
  }

  private *answerOf(question: Question, lands: Lands, before: Lands | null): Generator<void, Answer> {
    const { version } = lands;
    if (question.kind === 'compare') {
      const boxes = new Map<number, readonly PixelBox[]>();
      const compared = before && !isOtherAllOver(before.map, lands.map) ? before : null;
      for (const level of question.levels) {
        const land = lands.at(level, question.isLit);
        boxes.set(level, compared ? yield* changedBoxes(compared.at(level, question.isLit), land) : [{ left: 0, top: 0, right: Infinity, bottom: Infinity }]);
      }
      return { kind: 'changes', version, boxes };
    }
    const { spot } = question;
    const parts = new Map<string, ChunkPart>();
    for (const name of question.parts) {
      const paint = this.painterOf(name, lands, spot.level);
      if (paint) parts.set(name, yield* this.whole(lands.boxOf(spot), paint));
    }
    return { kind: 'chunk', version, spot, parts };
  }

  /** What paints a part of chunks; null for that of a region that is there no more. */
  private painterOf(name: string, lands: Lands, level: number): ((box: PixelBox) => ChunkPart) | null {
    if (name === DAY || name === LIT) {
      const paint = mapPainter(lands.at(level, name === LIT));
      return box => ({ ...NOTHING, ...paint(box) });
    }
    if (name === waterOf(DAY) || name === waterOf(LIT)) {
      const paint = waterPainter(lands.at(level, name === waterOf(LIT)));
      return box => {
        const [wave1 = null, wave2 = null, wave3 = null] = paint(box) ?? [];
        return { ...NOTHING, wave1, wave2, wave3 };
      };
    }
    const filter = this.regions.get(name);
    if (!filter) return null;
    const land = lands.anyAt(level);
    const painters = this.regionPainters.get(land) ?? new Map<MapFilter, ReturnType<typeof regionPainter>>();
    const paint = painters.get(filter) ?? regionPainter(land, filter);
    this.regionPainters.set(land, painters.set(filter, paint));
    return box => ({ ...NOTHING, picture: paint(box) });
  }

  private *whole(box: PixelBox, paint: (box: PixelBox) => ChunkPart): Generator<void, ChunkPart> {
    const { pace } = this;
    if (!pace) return paint(box);
    const whole: Record<(typeof PICTURES)[number], Pixels | null> = { ...NOTHING };
    const [width, height] = [box.right - box.left, box.bottom - box.top];
    for (const piece of piecesOf(box, () => pace.pixels)) {
      const start = performance.now();
      const part = paint(piece);
      pace.pixels = pacedPixels((piece.right - piece.left) * (piece.bottom - piece.top), performance.now() - start);
      for (const name of PICTURES) {
        const from = part[name];
        if (!from) continue;
        const { data } = whole[name] ??= emptyPixels(width, height);
        for (let y = 0; y < from.height; y++) data.set(from.data.subarray(y * from.width * 4, (y + 1) * from.width * 4), ((piece.top - box.top + y) * width + piece.left - box.left) * 4);
      }
      yield;
    }
    return whole;
  }
}

/** The pictures of a part that are there. */
export function picturesOf(part: ChunkPart): readonly Pixels[] {
  return PICTURES.map(name => part[name]).filter(pixels => pixels !== null);
}
