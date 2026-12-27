import type { PixelBox } from './hex-scene.js';
import { FIRST_PIECE_PIXELS, type Pace } from './page-turn.js';
import type { FilterGuides } from './tile-filter.js';
import type { Land } from './tile-land.js';
import { landPainter, mapPainter } from './tile-paint.js';
import { letGo, type Pixels } from './tile-pixels.js';

/** The size of a picture in pixels. */
export interface PictureSize {
  readonly width: number;
  readonly height: number;
}

/** The picture of a map with what the filters over it need, as `snapshot` of {@link HexCanvas} gives it, to be put back with `restore`. */
export interface MapSnapshot {
  /** How many pixels it holds, each of 4 bytes: those of the picture, and where filters were laid as many for each thing they need, such as lights. */
  readonly pixelCount: number;
  /** Gives the memory back at once, which Safari does not do by itself. It cannot be restored any more. */
  dispose(): void;
}

/** Puts `pixels` on `canvas` with their top left corner at `left`, `top`; nothing on a canvas that gives no 2D context. */
export function putPixels(canvas: HTMLCanvasElement, { width, height, data }: Pixels, left: number, top: number): void {
  const context = canvas.getContext('2d');
  if (!context) return;
  const image = context.createImageData(width, height);
  image.data.set(data);
  context.putImageData(image, left, top);
  letGo(image);
}

/** Puts `pixels` on `canvas` in their place `piece`, or empties it for null. */
export function putPiece(canvas: HTMLCanvasElement, pixels: Pixels | null, { left, top, right, bottom }: PixelBox): void {
  if (pixels) putPixels(canvas, pixels, left, top);
  else canvas.getContext('2d')?.clearRect(left, top, right - left, bottom - top);
}

/** Gives `canvas` a size, which empties it, unless it has that already; returns whether it had not. */
export function resized(canvas: HTMLCanvasElement, { width, height }: PictureSize): boolean {
  if (canvas.width === width && canvas.height === height) return false;
  [canvas.width, canvas.height] = [width, height];
  return true;
}

/** An empty canvas as large as `picture`. */
export function emptyLike(picture: HTMLCanvasElement): HTMLCanvasElement {
  const canvas = picture.ownerDocument.createElement('canvas');
  resized(canvas, picture);
  return canvas;
}

/** Larger than every picture: the part left of something that nothing is painted of. */
export const ALL: PixelBox = { left: 0, top: 0, right: Infinity, bottom: Infinity };

/** Paints a part of something, and returns what puts that on its canvas. */
export type PiecePainter = (piece: PixelBox) => () => void;

/** Something that is painted before filters can lie over a map. */
export abstract class FilterPart {
  /** The part that is not yet painted as the map is now; null for none. */
  left: PixelBox | null = ALL;
  /** It is painted where nobody sees it, so nothing is won by waiting, and what is painted is not lost when that is stopped. */
  readonly pace: Pace = { pixels: FIRST_PIECE_PIXELS, showEvery: 0 };

  abstract painter(land: Land): PiecePainter;
}

const GUIDES = ['lights', 'shining', 'unseen'] as const;

/** A canvas as large as `picture` for each of {@link FilterGuides}, made once there is something for it. */
export class GuideCanvases extends FilterPart {
  lights: HTMLCanvasElement | null = null;
  shining: HTMLCanvasElement | null = null;
  unseen: HTMLCanvasElement | null = null;

  constructor(private readonly picture: HTMLCanvasElement) {
    super();
  }

  get canvases(): readonly HTMLCanvasElement[] {
    return GUIDES.map(name => this[name]).filter(canvas => canvas !== null);
  }

  painter(land: Land): PiecePainter {
    const paint = mapPainter(land);
    return piece => {
      const guides = paint(piece);
      return () => this.put(guides, piece);
    };
  }

  put(guides: FilterGuides, piece: PixelBox): void {
    for (const name of GUIDES) {
      const canvas = guides[name] ? this[name] ??= emptyLike(this.picture) : this[name];
      if (canvas) putPiece(canvas, guides[name], piece);
    }
  }

  /** Takes over all that `from` has, of a picture as large. */
  take(from: GuideCanvases): void {
    this.drop();
    for (const name of GUIDES) {
      const canvas = from[name];
      if (canvas) (this[name] = emptyLike(this.picture)).getContext('2d')?.drawImage(canvas, 0, 0);
    }
    this.left = from.left;
  }

  drop(): void {
    for (const canvas of this.canvases) canvas.width = 0;
    for (const name of GUIDES) this[name] = null;
    this.left = ALL;
  }
}

/** The canvas with the picture of a map, and those of what filters need beside it. */
export class MapCanvases implements MapSnapshot {
  readonly guides: GuideCanvases;
  /** Whether the patterns in the picture have their `lit` colours. */
  isLit = false;

  constructor(readonly picture: HTMLCanvasElement) {
    this.guides = new GuideCanvases(picture);
  }

  get pixelCount(): number {
    return this.all().reduce((sum, { width, height }) => sum + width * height, 0);
  }

  /** Makes room for a picture of `size`; returns whether that emptied everything, as another size does. */
  fit(size: PictureSize): boolean {
    if (!resized(this.picture, size)) return false;
    this.guides.drop();
    return true;
  }

  /** What paints parts of the picture of `land`, with the guides where `isGuided`, which take longer. */
  painter(land: Land, isGuided: boolean): PiecePainter {
    if (!isGuided) {
      const paint = landPainter(land);
      return piece => {
        const pixels = paint(piece);
        return () => putPixels(this.picture, pixels, piece.left, piece.top);
      };
    }
    const paint = mapPainter(land);
    return piece => {
      const painted = paint(piece);
      return () => {
        putPixels(this.picture, painted.picture, piece.left, piece.top);
        this.guides.put(painted, piece);
      };
    };
  }

  /** Takes over all that `from` has. */
  take(from: MapCanvases): void {
    // Also takes away what the page set on the context, which `drawImage` would go by.
    [this.picture.width, this.picture.height] = [from.picture.width, from.picture.height];
    this.picture.getContext('2d')?.drawImage(from.picture, 0, 0);
    this.guides.take(from.guides);
    this.isLit = from.isLit;
  }

  snapshot(): MapCanvases {
    const copy = new MapCanvases(emptyLike(this.picture));
    copy.take(this);
    return copy;
  }

  dispose(): void {
    for (const canvas of this.all()) canvas.width = 0;
  }

  private all(): readonly HTMLCanvasElement[] {
    return [this.picture, ...this.guides.canvases];
  }
}
