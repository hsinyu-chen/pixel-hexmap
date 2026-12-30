import { mountainsOf } from './climb-cells.js';
import type { Box } from './tile-box.js';
import type { TileLook } from './tile-look.js';
import { emptyPixels, mixed, type Pixels, type Rgb } from './tile-pixels.js';
import { CELL_SIDE } from './tile-recipe.js';
import { LIGHT, SHADE } from './tile-summits.js';

/** An empty picture of a box of the map of `side` pixels a cell. */
export interface Canvas {
  readonly pixels: Pixels;
  readonly left: number;
  readonly top: number;
  /** Pixels of the picture to one at {@link CELL_SIDE} a cell. */
  readonly unit: number;
}

export function canvasOn({ left, top, right, bottom }: Box, side: number): Canvas {
  return { pixels: emptyPixels(right - left, bottom - top), left, top, unit: side / CELL_SIDE };
}

export function put({ pixels: { data } }: Canvas, at: number, color: Rgb, alpha = 255): void {
  for (let k = 0; k < 3; k++) data[at * 4 + k] = color[k];
  data[at * 4 + 3] = alpha;
}

/** A picture of a way or a water in a cell that climbs, or of the rock that a way lies in, with the upper left pixel at `left`, `top`. */
export interface ClimbPiece {
  readonly pixels: Pixels;
  readonly left: number;
  readonly top: number;
  /** Where in the order from north to south it comes, in cells. */
  readonly order: number;
  /** Of a water: how `pixels` are in each later frame of moving water. */
  readonly moved?: readonly Pixels[];
  /** What of it shines as it is and what that lights around it, with how strongly as the alpha; null for nothing. */
  readonly shining?: Omit<ClimbPiece, 'order'> | null;
}

/** What is not empty of a canvas, to be drawn at `order`; none where all of it is. */
export function cropped({ pixels: { width, height, data }, left, top }: Canvas, order: number): readonly ClimbPiece[] {
  let [west, north, east, south] = [width, height, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      west = Math.min(west, x);
      north = Math.min(north, y);
      east = Math.max(east, x + 1);
      south = y + 1;
    }
  }
  if (south === 0) return [];
  const pixels = emptyPixels(east - west, south - north);
  for (let y = north; y < south; y++) pixels.data.set(data.subarray((y * width + west) * 4, (y * width + east) * 4), (y - north) * pixels.width * 4);
  return [{ pixels, left: left + west, top: top + north, order }];
}

/** The colours of the rock around what climbs: its own, in the light and in the shade, in a crack, there and where it is only a little darker. */
export interface Rock {
  readonly color: Rgb;
  readonly lit: Rgb;
  readonly face: Rgb;
  readonly dim: Rgb;
  readonly line: Rgb;
}

export function rockOf(look: TileLook): Rock {
  const { color } = mountainsOf(look)[0];
  return { color, lit: mixed(color, LIGHT, 0.34), face: mixed(color, SHADE, 0.12), dim: mixed(color, SHADE, 0.45), line: mixed(color, SHADE, 0.76) };
}
