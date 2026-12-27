import { wholeOf } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import { litScene, scenesOf, type HexScene, type PixelBox } from './hex-scene.js';
import { isOtherAllOver } from './map-change.js';
import type { MapFilter } from './map-filter.js';
import { pacedPixels, type Pace } from './page-turn.js';
import { cellsOfPart, partOf, roomOf } from './scene-part.js';
import { changedBoxes, isSamePart } from './tile-change.js';
import { regionPainter } from './tile-filter.js';
import { Land } from './tile-land.js';
import { mapPainter, piecesOf, waterPainter } from './tile-paint.js';
import { emptyPixels, type Pixels } from './tile-pixels.js';
import { recalled } from './tile-values.js';
import { LEVELS, blockOf, boxOfBlock, boxOfChunk, type ChunkSpot } from './view-levels.js';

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

/** What it answers, of the map of `version`; with a chunk also the {@link blockOf} each land it has kept. */
export type Answer =
  | { readonly kind: 'changes'; readonly version: number; readonly boxes: ReadonlyMap<number, readonly PixelBox[]> }
  | { readonly kind: 'chunk'; readonly version: number; readonly spot: ChunkSpot; readonly parts: ReadonlyMap<string, ChunkPart>; readonly blocks: readonly string[] };

/** How many looks and styles are kept ready. */
const MOST_READY = 200;
/** How many lands a painter keeps, those used last: more of them take memory and save hardly any time. */
const MOST_LANDS = 1;

/** A scene of all of a map, and how many cells around a part of it have to be known to paint that. */
interface RoomyScene {
  readonly scene: HexScene;
  readonly room: number;
}

/** A map as it is seen from each level. */
class MapScenes {
  private sceneAt: ReturnType<typeof scenesOf> | null = null;
  private readonly known = new Map<string, RoomyScene>();
  /** By a filter: 1 for each cell of the map that it is over. */
  private readonly under = new WeakMap<MapFilter, Uint8Array>();

  constructor(readonly version: number, readonly map: HexMap) {}

  at(level: number, isLit: boolean): RoomyScene {
    const key = `${level} ${isLit}`;
    let found = this.known.get(key);
    if (!found) {
      const { side, view } = LEVELS[level];
      const scene = (this.sceneAt ??= scenesOf(this.map))(side, view);
      this.known.set(key, found = { scene: isLit ? litScene(scene) : scene, room: roomOf(scene) });
    }
    return found;
  }

  /** `filter` over the cells of `part` that it is over, by their numbers there. */
  filterOn(part: HexScene, filter: MapFilter): MapFilter {
    let under = this.under.get(filter);
    if (!under) {
      this.under.set(filter, under = new Uint8Array(this.map.cells.length));
      for (const cell of filter.cells ?? []) under[cell] = 1;
    }
    return { ...filter, cells: [...cellsOfPart(part, wholeOf(this.map), cell => under[cell] === 1)] };
  }
}

/** What a block of chunks is painted from, and the last version of the map it is known to be that of. */
interface KeptLand {
  readonly version: number;
  readonly isLit: boolean;
  readonly land: Land;
}

/** Paints the chunks of maps, in a worker or on the page. */
export class ChunkPainter {
  private scenes: MapScenes | null = null;
  /** Those of the map before, until it is asked for something else than what changed. */
  private before: MapScenes | null = null;
  /** By their block, the one used last at the end. */
  private readonly lands = new Map<string, KeptLand>();
  private regions: ReadonlyMap<string, MapFilter> = new Map();
  /** By their filter, for as long as their land is kept. */
  private readonly regionPainters = new WeakMap<Land, WeakMap<MapFilter, ReturnType<typeof regionPainter>>>();
  private readonly read = recalled(MOST_READY, (text: string) => JSON.parse(text) as unknown);

  /** With a `pace` it paints piece by piece, taking a step after each. */
  constructor(private readonly pace: Pace | null = null) {}

  /** Takes it in without any work that can fail: a map that cannot be painted fails each question about it. */
  hear(news: News): void {
    if (news.kind === 'regions') {
      // A name is that of one filter for good, which comes to a worker as another object each time.
      this.regions = new Map(news.regions.map(({ name, filter }) => [name, this.regions.get(name) ?? filter]));
      return;
    }
    const { version, map: { looks, style, ...rest } } = news;
    const { cols = rest.cols, rows = rest.rows } = this.scenes?.map ?? {};
    // The cells of a filter have other numbers on it.
    if (cols !== rest.cols || rows !== rest.rows) this.lands.clear();
    this.before = this.scenes;
    this.scenes = new MapScenes(version, { ...rest, looks: looks.map(this.read) as HexMap['looks'], style: style === undefined ? undefined : this.read(style) as HexMap['style'] });
  }

  /** Answers `question` a step at a time, for a caller that must not hold up the page. */
  *answer(question: Question): Generator<void, Answer> {
    const { scenes, before } = this;
    if (!scenes) throw new Error('There is no map to paint.');
    this.before = null;
    const { version } = scenes;
    if (question.kind === 'compare') {
      const boxes = new Map<number, readonly PixelBox[]>();
      const compared = before && !isOtherAllOver(before.map, scenes.map) ? before : null;
      for (const level of question.levels) {
        boxes.set(level, compared ? yield* changedBoxes(compared.at(level, question.isLit).scene, scenes.at(level, question.isLit).scene) : [{ left: 0, top: 0, right: Infinity, bottom: Infinity }]);
      }
      return { kind: 'changes', version, boxes };
    }
    const { spot } = question;
    const parts = new Map<string, ChunkPart>();
    for (const name of question.parts) {
      const paint = this.painterOf(name, scenes, spot);
      if (paint) parts.set(name, yield* this.whole(boxOfChunk(spot, scenes.map), paint));
    }
    return { kind: 'chunk', version, spot, parts, blocks: [...this.lands.keys()] };
  }

  /** The land that a chunk is painted from; without `isLit` in whichever colours it is there. */
  private landOf(spot: ChunkSpot, scenes: MapScenes, isLit?: boolean): Land {
    const { lands } = this;
    const { version } = scenes;
    const key = blockOf(spot);
    const kept = lands.get(key);
    const known = kept && (isLit ?? kept.isLit) === kept.isLit ? kept : null;
    const colors = known?.isLit ?? isLit ?? false;
    let land = known?.version === version ? known.land : null;
    if (!land) {
      const part = this.sceneOf(spot, scenes.at(spot.level, colors));
      land = known && isSamePart(known.land.scene, part) ? known.land : new Land(part);
    }
    lands.delete(key);
    lands.set(key, { version, isLit: colors, land });
    for (const oldest of lands.keys()) {
      if (lands.size <= MOST_LANDS) break;
      lands.delete(oldest);
    }
    return land;
  }

  /** The part of a map that the block of a chunk goes by. */
  private sceneOf(spot: ChunkSpot, { scene, room }: RoomyScene): HexScene {
    const { left, top, right, bottom } = boxOfBlock(spot);
    const { side } = scene;
    return partOf(scene, { west: Math.floor(left / side) - room, north: Math.floor(top / side) - room, east: Math.ceil(right / side) + room, south: Math.ceil(bottom / side) + room });
  }

  /** What paints a part of a chunk; null for that of a region that is there no more. */
  private painterOf(name: string, scenes: MapScenes, spot: ChunkSpot): ((box: PixelBox) => ChunkPart) | null {
    if (name === DAY || name === LIT) {
      const paint = mapPainter(this.landOf(spot, scenes, name === LIT));
      return box => ({ ...NOTHING, ...paint(box) });
    }
    if (name === waterOf(DAY) || name === waterOf(LIT)) {
      const paint = waterPainter(this.landOf(spot, scenes, name === waterOf(LIT)));
      return box => {
        const [wave1 = null, wave2 = null, wave3 = null] = paint(box) ?? [];
        return { ...NOTHING, wave1, wave2, wave3 };
      };
    }
    const filter = this.regions.get(name);
    if (!filter) return null;
    const land = this.landOf(spot, scenes);
    const painters = this.regionPainters.get(land) ?? new WeakMap<MapFilter, ReturnType<typeof regionPainter>>();
    const paint = painters.get(filter) ?? regionPainter(land, scenes.filterOn(land.scene, filter));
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
