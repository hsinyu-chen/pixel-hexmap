import type { ChunkPart } from './chunk-painter.js';
import { layFilters, layersOf } from './filter-layers.js';
import type { GridSize } from './hex-layout.js';
import type { PixelBox } from './hex-scene.js';
import { MapCanvases, emptyLike, putPiece, type PictureSize } from './map-canvases.js';
import type { MapFilter } from './map-filter.js';
import { boxOfChunk, chunksIn, levelSize, wholeChunks, type ChunkSpot } from './view-levels.js';

/** Far too little to see. Without it a screen at 125% or 150% has the middle of some of its pixels right between two of the picture, and takes now the one, now the other. */
const SHIFT = 0.03;

/** A part of the picture of a level on the page, with its filters: two canvases that lie in `frame` over what is there already. What was put on them stays until something else is put there. */
export class ChunkSheet {
  private readonly map: MapCanvases;
  private readonly over: HTMLCanvasElement;
  /** The pictures of the filters over some cells, in their order. */
  private regions: HTMLCanvasElement[] = [];
  /** Where in the picture of the level it is. */
  private box: PixelBox = { left: 0, top: 0, right: 0, bottom: 0 };

  constructor(frame: HTMLElement, readonly level: number, private readonly size: GridSize) {
    const [picture, over] = [0, 1].map(() => frame.ownerDocument.createElement('canvas'));
    for (const { style } of [picture, over]) Object.assign(style, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0' });
    frame.append(picture, over);
    this.map = new MapCanvases(picture);
    this.over = over;
  }

  /** Its pixels show as squares, or run into each other. */
  set isSharp(isSharp: boolean) {
    for (const { style } of [this.map.picture, this.over]) style.imageRendering = isSharp ? 'pixelated' : 'auto';
  }

  /** The chunks it has room for. */
  get spots(): readonly ChunkSpot[] {
    return chunksIn(this.box, this.level);
  }

  has(spot: ChunkSpot): boolean {
    return this.covers(boxOfChunk(spot, this.size));
  }

  covers({ left, top, right, bottom }: PixelBox): boolean {
    const { box } = this;
    return left >= box.left && top >= box.top && right <= box.right && bottom <= box.bottom;
  }

  /** Moves it to where it has all chunks that `box` has a part of, which empties it. */
  place(box: PixelBox): void {
    this.box = wholeChunks(box, this.level, this.size);
    const { left, top, right, bottom } = this.box;
    for (const canvas of [this.map.picture, ...this.map.guides.canvases, ...this.regions]) [canvas.width, canvas.height] = [right - left, bottom - top];
  }

  /** Lies in its place in a frame of the size `frame`. */
  fit(frame: PictureSize): void {
    const { width, height } = levelSize(this.size, this.level);
    const [x, y] = [frame.width / width, frame.height / height];
    // A browser rounds places and sizes to pixels of the screen but not transforms, so that with one no pixel of the map falls on others of the screen after the sheet moved on.
    const transform = `translate(${this.box.left * x + SHIFT}px, ${this.box.top * y + SHIFT}px) scale(${x}, ${y})`;
    for (const { style } of [this.map.picture, this.over]) style.transform = transform;
  }

  /** Puts a chunk in its place: its part of the map, and those of the filters over some cells. What filters need is left out without `isGuided`. */
  put(spot: ChunkSpot, [map, ...regions]: readonly ChunkPart[], isGuided: boolean): void {
    const piece = this.pieceOf(spot);
    putPiece(this.map.picture, map.picture, piece);
    if (!isGuided) return;
    this.map.guides.put(map, piece);
    regions.forEach(({ picture }, i) => putPiece(this.regions[i] ??= emptyLike(this.map.picture), picture, piece));
    this.keepRegions(regions.length);
  }

  /** Lays `filters` over what is there, over one chunk alone or everywhere; those over some cells by the pictures there are, in their order. */
  lay(filters: readonly MapFilter[], spot?: ChunkSpot): void {
    if (filters.length > 0) return layFilters(this.over, this.map, layersOf(filters, this.regions), spot && this.pieceOf(spot));
    this.map.guides.drop();
    this.keepRegions(0);
    this.over.width = 0;
  }

  dispose(): void {
    this.lay([]);
    this.map.dispose();
    for (const canvas of [this.map.picture, this.over]) canvas.remove();
  }

  private keepRegions(count: number): void {
    for (const canvas of this.regions.splice(count)) canvas.width = 0;
  }

  private pieceOf(spot: ChunkSpot): PixelBox {
    const { left, top, right, bottom } = boxOfChunk(spot, this.size);
    return { left: left - this.box.left, top: top - this.box.top, right: right - this.box.left, bottom: bottom - this.box.top };
  }
}
