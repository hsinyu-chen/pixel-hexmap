import { wholeOf, type GridSize, type MapPart } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import { GROUND_ROOM, litScene, scenesOf, scenesOfNone, scenesOfPart, terrainsOf, type HexScene, type PixelBox, type SceneAt, type Terrains } from './hex-scene.js';
import { isOtherAllOver } from './map-change.js';
import type { MapFilter } from './map-filter.js';
import { pacedPixels, type Pace } from './page-turn.js';
import { cellsOfPart, partOf, roomOf } from './scene-part.js';
import { changedBoxes, isSamePart } from './tile-change.js';
import { regionPainter } from './tile-filter.js';
import { Land } from './tile-land.js';
import { mapPainter, piecesOf, waterPainter } from './tile-paint.js';
import { emptyPixels, type Pixels } from './tile-pixels.js';
import { roughPainter, roughRegionPainter } from './tile-rough.js';
import { recalled } from './tile-values.js';
import { ViewLevels, type ChunkSpot } from './view-levels.js';

/** The parts of a chunk that show the map, with its patterns in their usual and in their `lit` colours, and those with how its water then moves. Any other part is that of a {@link Region}, by its name. */
export const DAY = 'day';
export const LIT = 'lit';
/** Whether a part of a chunk is the map itself. */
export const isMap = (name: string) => name === DAY || name === LIT;
export const waterOf = (map: typeof DAY | typeof LIT) => `${map} water` as const;
export const isWater = (name: string) => name === waterOf(DAY) || name === waterOf(LIT);

/** A filter over some cells; those of a map in parts come with what a chunk is painted from. */
export interface Region {
  readonly name: string;
  readonly filter: MapFilter;
}

export const WAVES = ['wave1', 'wave2', 'wave3'] as const;
const PICTURES = ['picture', 'lights', 'shining', 'unseen', ...WAVES] as const;

/** What is painted for a part of a chunk, each null where nothing of it is there: of the map its picture and what filters need, of a region its picture, of water what differs from the map in each of its later frames. */
export type ChunkPart = Readonly<Record<typeof PICTURES[number], Pixels | null>>;
export const NOTHING: ChunkPart = { picture: null, lights: null, shining: null, unseen: null, wave1: null, wave2: null, wave3: null };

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

/** One of the sources of a map without its cells, how it is drawn as text like the looks of a {@link PackedMap}. */
export interface PackedSource extends GridSize {
  readonly drawn: string;
}

/** The text of how a source of a map is drawn. */
export function drawnText({ looks, style, scale }: Pick<HexMap, 'looks' | 'style' | 'scale'>): string {
  return JSON.stringify({ looks, style, scale });
}

/** What a chunk of a source is painted from: the cells of `part`, which has all that it goes by, of the `version` of the map they are, and by the name of a {@link Region} 1 for each of them that it is over. */
export interface PartCells {
  readonly version: number;
  readonly part: MapPart;
  readonly cells: Int16Array;
  readonly under: ReadonlyMap<string, Uint8Array>;
}

/** What a {@link ChunkPainter} is told: a map that is there as a whole, the sources of one that is not, or the filters over some cells. */
export type News =
  | { readonly kind: 'map'; readonly version: number; readonly map: PackedMap }
  | { readonly kind: 'sources'; readonly version: number; readonly sources: readonly PackedSource[] }
  | { readonly kind: 'regions'; readonly regions: readonly Region[] };

export function isNews(message: News | Question): message is News {
  return message.kind === 'map' || message.kind === 'sources' || message.kind === 'regions';
}

/**
 * What it is asked: which parts of the pictures of some levels changed with the last map, how many cells around a block of chunks of a level have to be known to paint that, or for some parts of a chunk, with
 * its `land` where the map is not there as a whole.
 */
export type Question =
  | { readonly kind: 'compare'; readonly levels: readonly number[]; readonly isLit: boolean }
  | { readonly kind: 'room'; readonly level: number }
  | { readonly kind: 'paint'; readonly spot: ChunkSpot; readonly parts: readonly string[]; readonly land?: PartCells };

/** What it answers, of the map of `version`; with a chunk also the block of each land it has kept. */
export type Answer =
  | { readonly kind: 'changes'; readonly version: number; readonly boxes: ReadonlyMap<number, readonly PixelBox[]> }
  | { readonly kind: 'room'; readonly version: number; readonly level: number; readonly room: number }
  | { readonly kind: 'chunk'; readonly version: number; readonly spot: ChunkSpot; readonly parts: ReadonlyMap<string, ChunkPart>; readonly blocks: readonly string[] };

/** How many looks and styles are kept ready. */
const MOST_READY = 200;
/** How many ways to draw a source are kept ready: far more than a map has. */
const MOST_DRAWN = 12;

/** A scene of all of a map, and how many cells around a part of it have to be known to paint that. */
interface RoomyScene {
  readonly scene: HexScene;
  readonly room: number;
}

/** A map as it is seen from each level. */
class MapScenes {
  readonly levels: ViewLevels;
  private sceneAt: SceneAt | null = null;
  private readonly known = new Map<string, RoomyScene>();
  /** By a filter: 1 for each cell of the map that it is over. */
  private readonly under = new WeakMap<MapFilter, Uint8Array>();

  constructor(readonly version: number, readonly map: HexMap) {
    this.levels = ViewLevels.ofMap(map);
  }

  at(level: number, isLit: boolean): RoomyScene {
    const { side, view } = this.levels.all[level];
    // The rough level has the scene of the farthest.
    const key = `${side} ${isLit}`;
    let found = this.known.get(key);
    if (!found) {
      const scene = (this.sceneAt ??= scenesOf(this.map))(side, view);
      this.known.set(key, found = { scene: isLit ? litScene(scene) : scene, room: roomOf(scene) });
    }
    return found;
  }

  /** The part of the map that the block of a chunk goes by. */
  sceneOf(spot: ChunkSpot, isLit: boolean): HexScene {
    const { scene, room } = this.at(spot.level, isLit);
    return partOf(scene, this.levels.cellsOfBlock(spot, room));
  }

  /** `filter` over the cells of `part` that it is over, by their numbers there. */
  filterOn(part: HexScene, filter: MapFilter): MapFilter {
    const under = this.cellsUnder(filter);
    return { ...filter, cells: [...cellsOfPart(part, wholeOf(this.map), cell => under[cell] === 1)] };
  }

  /** 1 for each cell of the map that `filter` is over. */
  cellsUnder(filter: MapFilter): Uint8Array {
    let under = this.under.get(filter);
    if (!under) {
      this.under.set(filter, under = new Uint8Array(this.map.cells.length));
      for (const cell of filter.cells ?? []) under[cell] = 1;
    }
    return under;
  }
}

/** A map in parts as it is seen from each level. */
class SourceScenes {
  readonly levels: ViewLevels;

  constructor(readonly version: number, private readonly sources: readonly PackedSource[], private readonly terrainsOf: (drawn: string) => Terrains) {
    this.levels = ViewLevels.ofSources(sources);
  }

  /** How many cells around a block of a level have to be known, whatever is there. */
  roomAt(level: number): number {
    const { side, view } = this.levels.all[level];
    return roomOf(scenesOfNone(this.terrainsAt(level))(side, view)) + GROUND_ROOM;
  }

  /** The part of the map that the block of a chunk goes by, out of `land`, which has as much around it as any could: without large mountains it takes far less. */
  sceneOf(spot: ChunkSpot, isLit: boolean, { part, cells }: PartCells): HexScene {
    const { side, view } = this.levels.all[spot.level];
    const all = scenesOfPart(part, cells, this.terrainsAt(spot.level))(side, view);
    const scene = partOf(all, this.levels.cellsOfBlock(spot, roomOf(all)));
    return isLit ? litScene(scene) : scene;
  }

  private terrainsAt(level: number): Terrains {
    return this.terrainsOf(this.sources[this.levels.all[level].source].drawn);
  }
}

/** What a block of chunks is painted from, the last version of the map it is known to be that of, and the cells it was made of where those came with the question. */
interface KeptLand {
  readonly version: number;
  readonly isLit: boolean;
  readonly land: Land;
  readonly from: PartCells | null;
}

/** Paints the chunks of maps, in a worker or on the page. */
export class ChunkPainter {
  private scenes: MapScenes | SourceScenes | null = null;
  /** Those of the map before, until it is asked for something else than what changed. */
  private before: MapScenes | null = null;
  /** By their block, the one used last at the end. */
  private readonly lands = new Map<string, KeptLand>();
  private regions: ReadonlyMap<string, MapFilter> = new Map();
  /** By their filter, for as long as their land is kept, with the cells it is over where those came with the question. */
  private readonly regionPainters = new WeakMap<Land, WeakMap<MapFilter, { readonly under: Uint8Array | null; readonly paint: ReturnType<typeof regionPainter> }>>();
  private readonly read = recalled(MOST_READY, (text: string) => JSON.parse(text) as unknown);
  private readonly terrainsOf = recalled(MOST_DRAWN, (text: string) => terrainsOf(JSON.parse(text) as HexMap));

  /** With a `pace` it paints piece by piece, taking a step after each. */
  constructor(private readonly pace: Pace | null = null) {}

  /** Takes it in without any work that can fail: a map that cannot be painted fails each question about it. */
  hear(news: News): void {
    if (news.kind === 'regions') {
      // A name is that of one filter for good, which comes to a worker as another object each time.
      this.regions = new Map(news.regions.map(({ name, filter }) => [name, this.regions.get(name) ?? filter]));
      return;
    }
    const known = this.scenes instanceof MapScenes ? this.scenes : null;
    if (news.kind === 'sources') {
      this.lands.clear();
      this.before = null;
      this.scenes = new SourceScenes(news.version, news.sources, this.terrainsOf);
      return;
    }
    const { version, map: { looks, style, ...rest } } = news;
    // The cells of a filter have other numbers on it.
    if (known?.map.cols !== rest.cols || known.map.rows !== rest.rows) this.lands.clear();
    this.before = known;
    this.scenes = new MapScenes(version, { ...rest, looks: looks.map(this.read) as HexMap['looks'], style: style === undefined ? undefined : this.read(style) as HexMap['style'] });
  }

  /** Answers `question` a step at a time, for a caller that must not hold up the page. */
  *answer(question: Question): Generator<void, Answer> {
    const { scenes, before } = this;
    if (!scenes) throw new Error('There is no map to paint.');
    this.before = null;
    const { version } = scenes;
    if (question.kind === 'room') {
      if (scenes instanceof MapScenes) throw new Error('The map is there as a whole.');
      return { kind: 'room', version, level: question.level, room: scenes.roomAt(question.level) };
    }
    if (question.kind === 'compare') {
      const boxes = new Map<number, readonly PixelBox[]>();
      const [was, is] = [before, scenes].map(one => (one instanceof MapScenes ? one : null));
      const compared = was && is && !isOtherAllOver(was.map, is.map);
      for (const level of question.levels) {
        boxes.set(level, compared ? yield* changedBoxes(was.at(level, question.isLit).scene, is.at(level, question.isLit).scene) : [{ left: 0, top: 0, right: Infinity, bottom: Infinity }]);
      }
      return { kind: 'changes', version, boxes };
    }
    const { spot, land = null } = question;
    const parts = new Map<string, ChunkPart>();
    for (const name of question.parts) {
      const paint = this.painterOf(name, scenes, spot, land);
      if (paint) parts.set(name, yield* this.whole(scenes.levels.boxOfChunk(spot), paint));
    }
    return { kind: 'chunk', version: land?.version ?? version, spot, parts, blocks: [...this.lands.keys()] };
  }

  /** The land that a chunk is painted from; without `isLit` in whichever colours it is there. */
  private landOf(spot: ChunkSpot, scenes: MapScenes | SourceScenes, from: PartCells | null, isLit?: boolean): Land {
    const { lands } = this;
    const { version } = from ?? scenes;
    const key = scenes.levels.blockOf(spot);
    const kept = lands.get(key);
    const known = kept && (isLit ?? kept.isLit) === kept.isLit ? kept : null;
    const colors = known?.isLit ?? isLit ?? false;
    // More than one land takes memory and saves hardly any time, and that before goes while the next is made.
    for (const other of lands.keys()) if (other !== key) lands.delete(other);
    let land = known && (known.version === version || (from && known.from && isSameList(from.cells, known.from.cells))) ? known.land : null;
    if (!land) {
      const part = sceneFor(spot, scenes, colors, from);
      land = known && isSamePart(known.land.scene, part) ? known.land : new Land(part);
    }
    lands.set(key, { version, isLit: colors, land, from });
    return land;
  }

  /** What paints a part of a chunk of a rough level, which needs no {@link Land}; null for that of a region that is there no more. */
  private roughPainterOf(name: string, scenes: MapScenes, { level }: ChunkSpot): ((box: PixelBox) => ChunkPart) | null {
    const { scene } = scenes.at(level, name === LIT);
    if (isMap(name)) {
      const paint = roughPainter(scene);
      return box => ({ ...NOTHING, ...paint(box) });
    }
    const filter = this.regions.get(name);
    if (!filter) return null;
    const paint = roughRegionPainter(scene, filter, scenes.cellsUnder(filter));
    return box => ({ ...NOTHING, picture: paint(box) });
  }

  /** What paints a part of a chunk; null for that of a region that is there no more. */
  private painterOf(name: string, scenes: MapScenes | SourceScenes, spot: ChunkSpot, from: PartCells | null): ((box: PixelBox) => ChunkPart) | null {
    if (scenes instanceof MapScenes && scenes.levels.all[spot.level].isRough) return this.roughPainterOf(name, scenes, spot);
    if (isMap(name)) {
      const paint = mapPainter(this.landOf(spot, scenes, from, name === LIT));
      return box => ({ ...NOTHING, ...paint(box) });
    }
    if (isWater(name)) {
      const paint = waterPainter(this.landOf(spot, scenes, from, name === waterOf(LIT)));
      return box => {
        const [wave1 = null, wave2 = null, wave3 = null] = paint(box) ?? [];
        return { ...NOTHING, wave1, wave2, wave3 };
      };
    }
    const filter = this.regions.get(name);
    const under = from?.under.get(name) ?? null;
    if (!filter || (from && !under)) return null;
    const land = this.landOf(spot, scenes, from);
    const painters = this.regionPainters.get(land) ?? new WeakMap<MapFilter, { readonly under: Uint8Array | null; readonly paint: ReturnType<typeof regionPainter> }>();
    const known = painters.get(filter);
    const isSame = known && (under === known.under || (under && known.under && isSameList(under, known.under)));
    const filterOn = () => (scenes instanceof MapScenes ? scenes.filterOn(land.scene, filter) : { ...filter, cells: [...cellsOfPart(land.scene, from!.part, cell => under![cell] === 1)] });
    const paint = isSame ? known.paint : regionPainter(land, filterOn());
    this.regionPainters.set(land, painters.set(filter, { under, paint }));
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

function sceneFor(spot: ChunkSpot, scenes: MapScenes | SourceScenes, isLit: boolean, from: PartCells | null): HexScene {
  if (scenes instanceof MapScenes) return scenes.sceneOf(spot, isLit);
  if (!from) throw new Error('A map in parts is painted from its cells.');
  return scenes.sceneOf(spot, isLit, from);
}

function isSameList(a: ArrayLike<number>, b: ArrayLike<number>): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
  return true;
}

/** The pictures of a part that are there. */
export function picturesOf(part: ChunkPart): readonly Pixels[] {
  return PICTURES.map(name => part[name]).filter(pixels => pixels !== null);
}
