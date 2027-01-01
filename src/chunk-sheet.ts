import { emptyLike, putPiece, type PictureSize } from './canvases.js';
import { WAVES, type ChunkPart } from './chunk-painter.js';
import { layFilters, layLights, layersOf, type FilterLayer } from './filter-layers.js';
import type { LitPicture } from './hdr-lights.js';
import type { PixelBox } from './hex-scene.js';
import { MapCanvases } from './map-canvases.js';
import type { MapFilter, PartFilter } from './map-filter.js';
import { chunksIn, type ChunkSpot, type ViewLevels } from './view-levels.js';

/** Far too little to see. Without it a screen at 125% or 150% has the middle of some of its pixels right between two of the picture, and takes now the one, now the other. */
const SHIFT = 0.03;

/** What shows of a chunk: its part of the map, those of the filters over some cells, and that of its water where it moves. */
export interface ShownChunk {
  readonly parts: readonly ChunkPart[];
  readonly water: ChunkPart | null;
}

/** A part of the picture of a level, with its water and its filters: {@link root} for the page. What was put on it stays until something else is put there. */
export class ChunkSheet implements LitPicture {
  /** Holds the canvases, so that all of them can fade as one. */
  readonly root: HTMLElement;
  private readonly map: MapCanvases;
  private readonly over: HTMLCanvasElement;
  /** The later frames of the water, each made once there is something for it; between the picture and the filters. */
  private readonly waves: (HTMLCanvasElement | undefined)[] = [];
  private frame = 0;
  private filters: readonly (MapFilter | PartFilter)[] = [];
  /** The pictures of the filters over some cells, in their order. */
  private regions: HTMLCanvasElement[] = [];
  /** Where in the picture of the level it is. */
  private box: PixelBox = { left: 0, top: 0, right: 0, bottom: 0 };

  constructor(document: Document, readonly level: number, private readonly levels: ViewLevels) {
    const [picture, over] = [canvasOn(document), canvasOn(document)];
    this.map = new MapCanvases(picture);
    this.over = over;
    this.root = document.createElement('div');
    this.root.style.cssText = 'position: absolute; left: 0; top: 0';
    this.root.append(picture, over);
  }

  private get canvases(): readonly HTMLCanvasElement[] {
    return [this.map.picture, ...this.waves.filter(wave => wave !== undefined), this.over];
  }

  /** Its size on the page in pixels of its own. */
  get size(): PictureSize {
    return this.map.picture;
  }

  /** The chunks it has room for. */
  get spots(): readonly ChunkSpot[] {
    return chunksIn(this.box, this.level);
  }

  has(spot: ChunkSpot): boolean {
    return this.covers(this.levels.boxOfChunk(spot));
  }

  covers({ left, top, right, bottom }: PixelBox): boolean {
    const { box } = this;
    return left >= box.left && top >= box.top && right <= box.right && bottom <= box.bottom;
  }

  /** Moves it to where it has all chunks that `box` has a part of, which empties it. */
  place(box: PixelBox): void {
    this.box = this.levels.wholeChunks(box, this.level);
    const { left, top, right, bottom } = this.box;
    for (const canvas of [this.map.picture, ...this.map.guides.canvases, ...this.regions]) [canvas.width, canvas.height] = [right - left, bottom - top];
  }

  /** Lies in its place in a frame of the size `frame`, its pixels squares, or run into each other unless `isSharp`. */
  fit(frame: PictureSize, isSharp: boolean): void {
    const { level, levels, box: { left, top } } = this;
    const { width, height } = levels.spanOf(level);
    const [x, y] = [frame.width / width, frame.height / height];
    const start = levels.startOf(level);
    // A browser rounds places and sizes to pixels of the screen but not transforms, so that with one no pixel of the map falls on others of the screen after the sheet moved on.
    this.map.picture.style.transform = `translate(${(left - start) * x + SHIFT}px, ${(top - start) * y + SHIFT}px) scale(${x}, ${y})`;
    this.map.picture.style.imageRendering = isSharp ? 'pixelated' : 'auto';
    for (const canvas of this.canvases) this.layLike(canvas);
  }

  /** Has `canvas`, which is as large, lie where this does. */
  layLike({ style }: HTMLCanvasElement): void {
    const { transform, imageRendering } = this.map.picture.style;
    Object.assign(style, { transform, imageRendering });
  }

  /** Puts a chunk in its place. What filters need is left out while there are none. */
  put(spot: ChunkSpot, { parts: [map, ...regions], water }: ShownChunk): void {
    const piece = this.pieceOf(spot);
    putPiece(this.map.picture, map.picture, piece);
    WAVES.forEach((name, i) => {
      const pixels = water?.[name] ?? null;
      const wave = pixels ? this.waves[i] ??= this.newWave() : this.waves[i];
      if (wave) putPiece(wave, pixels, piece);
    });
    this.showWave(this.frame);
    if (this.filters.length === 0) return;
    this.map.guides.put(map, piece);
    regions.forEach(({ picture }, i) => putPiece(this.regions[i] ??= emptyLike(this.map.picture), picture, piece));
    this.keepRegions(regions.length);
  }

  /** Whether there is water that moves. */
  get flows(): boolean {
    return this.waves.length > 0;
  }

  /** Shows a frame of the water, of which 0 is the picture itself. */
  showWave(frame: number): void {
    this.frame = frame;
    this.waves.forEach((wave, i) => {
      if (wave) wave.style.visibility = i + 1 === frame ? 'visible' : 'hidden';
    });
  }

  dropWaves(): void {
    for (const wave of this.waves.splice(0)) if (wave) drop(wave);
  }

  /** Takes `filters` for all that is put there from now on, and lays them over what is there; those over some cells by the pictures there are, in their order. */
  take(filters: readonly (MapFilter | PartFilter)[]): void {
    this.filters = filters;
    this.lay();
  }

  /** Lays the filters anew, in `box` alone or everywhere. */
  lay(box?: PixelBox): void {
    if (this.filters.length > 0) return layFilters(this.over, this.map, this.layers(), box);
    this.map.guides.drop();
    this.keepRegions(0);
    this.over.width = 0;
  }

  get shines(): boolean {
    const { lights, shining } = this.map.guides;
    return (lights ?? shining) !== null && this.filters.some(filter => (filter.lights ?? 0) > 0);
  }

  layLights(canvas: HTMLCanvasElement, box?: PixelBox): void {
    layLights(canvas, this.map.guides, this.layers(), box);
  }

  dispose(): void {
    this.take([]);
    this.dropWaves();
    for (const canvas of this.canvases) drop(canvas);
    this.root.remove();
  }

  private layers(): readonly FilterLayer[] {
    return layersOf(this.filters, this.regions);
  }

  private newWave(): HTMLCanvasElement {
    const wave = canvasOn(this.over.ownerDocument);
    [wave.width, wave.height] = [this.map.picture.width, this.map.picture.height];
    this.layLike(wave);
    this.over.before(wave);
    return wave;
  }

  private keepRegions(count: number): void {
    for (const canvas of this.regions.splice(count)) canvas.width = 0;
  }

  /** Where a chunk lies on its canvases. */
  pieceOf(spot: ChunkSpot): PixelBox {
    const { left, top, right, bottom } = this.levels.boxOfChunk(spot);
    return { left: left - this.box.left, top: top - this.box.top, right: right - this.box.left, bottom: bottom - this.box.top };
  }
}

function canvasOn(document: Document): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  Object.assign(canvas.style, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0' });
  return canvas;
}

/** Takes a canvas off the page, and gives its memory back at once, which Safari does not do by itself. */
function drop(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.remove();
}
