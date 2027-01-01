import type { PixelBox } from './hex-scene.js';
import { letGo, type Pixels } from './tile-pixels.js';

/** The size of a picture in pixels. */
export interface PictureSize {
  readonly width: number;
  readonly height: number;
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
