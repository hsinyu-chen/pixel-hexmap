import { LIGHT_REACH, hideLight, lightOf } from './tile-lights.js';
import { BLACK, emptyPixels, layOver, mixed, rgbOf, type Ink, type Pixels, type Rgb } from './tile-pixels.js';
import { CELL_SIDE, type BoxShape, type BoxShapeKind, type PixelShape, type RiseShape, type TilePicture } from './tile-recipe.js';
import { RISES, isRise } from './tile-rises.js';
import { LIGHT, SHADOW, summitsOf, type Form, type Pen, type Summit } from './tile-summits.js';

/** Room around a prop's canvas for its outline, its glow and its shadow. */
export const RIM = 2;
const SHADED: Rgb = [10, 8, 30];
const OUTLINE_KEPT = 0.38;
/** How dark the shadow at the foot of a prop is. */
export const SHADOW_ALPHA = 56;
/** The light around a glowing shape one and two pixels off it. */
const GLOW_ALPHAS = [110, 45];
const MIN_SHADED_SIDE = 4;
const MIN_ROUNDED_SIDE = 7;
/** A prop whose shorter side is at most this many pixels loses its shape when it is drawn smaller. */
const LEAST_SHRUNK_SIDE = 4;

/** A prop drawn once: its picture, `rim` wider than the prop on every side. */
export interface Sprite {
  readonly pixels: Pixels;
  /** The room around the prop inside the picture, in the picture's pixels. */
  readonly rim: number;
  /** What of it shines under a filter with `lights`, with the glow around that: as much larger than the picture on every side as its size says. Not there for one without a light. */
  readonly light?: Pixels;
}

/** What is laid on a map: its pixels, and its {@link Sprite.light} where it has one. */
export interface Picture {
  readonly pixels: Pixels;
  readonly light?: Pixels | null;
}

/** How far the light of any of `props` reaches past its picture, in cells; 0 where none has one. */
export function lightReach(props: readonly PropSprite[]): number {
  return props.some(({ sprite }) => sprite.light) ? LIGHT_REACH : 0;
}

/** A picture as it is drawn, with what of it shines, as large, null for nothing; the glow comes once its size is known. */
export interface Drawn extends Omit<Sprite, 'light'> {
  readonly lit: Pixels | null;
}

/** A prop drawn at one size, and its width and height in cells. */
export interface PropSprite {
  readonly sprite: Sprite;
  readonly width: number;
  readonly height: number;
}

/** Whether a point of a shape's box is in the shape, `u` and `v` from 0 to 1 across and down the box. */
const INSIDE: Readonly<Record<Exclude<BoxShapeKind, 'line'>, (u: number, v: number) => boolean>> = {
  rect: () => true,
  ellipse: (u, v) => (u * 2 - 1) ** 2 + (v * 2 - 1) ** 2 <= 1,
  dome: (u, v) => (u * 2 - 1) ** 2 + (v - 1) ** 2 <= 1,
  triangle: (u, v) => Math.abs(u - 0.5) <= v / 2,
  triangle_down: (u, v) => Math.abs(u - 0.5) <= (1 - v) / 2,
  diamond: (u, v) => Math.abs(u - 0.5) + Math.abs(v - 0.5) <= 0.5,
};

/** Who draws the edge of a pixel: a `shape` gets an outline, `own` pixels and a `glow` bring their own look, and what has `faded` casts no shadow either. */
type Edge = 'shape' | 'own' | 'glow' | 'faded';

/** What rises but stands at one size is drawn the plain way, so that it keeps to its box. */
const PLAIN: Form = { seed: 0, kind: 'horn', blunt: 0 };

/** `prop`, on ground of the colour `ground`, as a picture at `side` pixels a cell: its shapes shaded from the upper left, outlined and with a shadow at its foot. */
export function drawSprite(prop: TilePicture, ground: Rgb, side: number): Sprite {
  return drawSized(prop, ground, side, rgbOf, 1).sprite;
}

/** What {@link drawSprite} draws, with its colours in `ink` and `size` times as large; its width and height are in cells. */
export function drawSized(prop: TilePicture, ground: Rgb, side: number, ink: Ink, size: number): PropSprite {
  return atSide(drawScaled(prop, ground, ink, Math.min(prop.width, prop.height) <= LEAST_SHRUNK_SIDE ? Math.max(1, size) : size), side);
}

/** What was drawn at {@link CELL_SIDE} pixels a cell, at `side` of them. */
export function atSide(drawn: Drawn, side: number): PropSprite {
  const { pixels, rim } = drawn;
  return { sprite: withGlow(fittedTo(drawn, side), side), width: (pixels.width - 2 * rim) / CELL_SIDE, height: (pixels.height - 2 * rim) / CELL_SIDE };
}

/** `drawn` as it is with `side` pixels a cell, still without its glow. */
export function fittedTo({ pixels, rim, lit }: Drawn, side: number): Drawn {
  const fit = side / CELL_SIDE;
  const fitted = (picture: Pixels) => (fit === 1 ? picture : shrunk(picture, fit));
  return { pixels: fitted(pixels), rim: rim * fit, lit: lit && fitted(lit) };
}

/** `drawn`, which has its size, with the glow of its light where a cell has `side` pixels. */
export function withGlow({ pixels, rim, lit }: Drawn, side: number): Sprite {
  return { pixels, rim, ...(lit && { light: lightOf(lit, side) }) };
}

/** `prop` `scale` times as large at {@link CELL_SIDE} pixels a cell, its outlines and light as wide as ever. */
export function drawScaled(prop: TilePicture, ground: Rgb, ink: Ink, scale: number): Drawn {
  const [width, height] = [prop.width, prop.height].map(length => Math.max(1, Math.round(length * scale)));
  const canvas = new PropCanvas(width, height, ink);
  for (const shape of prop.shapes) {
    if (shape.kind === 'pixels') canvas.pixels(shape, scale);
    else if (isRise(shape)) {
      const draw = RISES[shape.kind].drawer(shape, ground, ink);
      for (const summit of summitsOf(scaledShape(shape, scale), canvas, 1, PLAIN)) draw(summit, 1, canvas.penFor(summit));
    } else canvas.box(shape, scale);
  }
  return { pixels: canvas.finished(), rim: RIM, lit: canvas.lit };
}

/** `shape` with its box `scale` times as large, on whole pixels and at least one across. */
function scaledShape<S extends BoxShape | RiseShape>(shape: S, scale: number): S {
  const scaled = (length: number) => Math.round(length * scale);
  const [w, h] = [scaled(shape.w), scaled(shape.h)];
  return { ...shape, x: scaled(shape.x), y: scaled(shape.y), ...(shape.kind === 'line' ? { w, h } : { w: Math.max(1, w), h: Math.max(1, h) }) };
}

class PropCanvas {
  /** What shines, as large as the picture; null for nothing. */
  lit: Pixels | null = null;
  private readonly out: Pixels;
  private readonly edges = new Map<number, Edge>();

  constructor(readonly width: number, readonly height: number, private readonly ink: Ink) {
    this.out = emptyPixels(width + 2 * RIM, height + 2 * RIM);
  }

  box(shape: BoxShape, scale: number): void {
    const scaled = scaledShape(shape, scale);
    if (shape.kind === 'line') this.line(scaled);
    else this.fill(scaled, INSIDE[shape.kind]);
  }

  /** What draws `summit` but for its shadow, over the canvas's edge where its outline needs the room. */
  penFor(summit: Summit): Pen {
    const [middle, foot] = [Math.floor(this.width / 2 + summit.x), Math.round(this.height + summit.foot)];
    const put: Pen['put'] = (i, up, color, share) => this.put(middle + i, foot - up, color, share < 1 ? 'faded' : 'own', { room: 1, share });
    return { west: -Infinity, east: Infinity, low: 1, high: Infinity, put };
  }

  private fill({ x, y, w, h, color, glow, shines }: BoxShape, inside: (u: number, v: number) => boolean): void {
    const base = this.ink(color);
    const light = this.lightOf(shines);
    const on = (i: number, j: number) => i >= 0 && j >= 0 && i < w && j < h && inside((i + 0.5) / w, (j + 0.5) / h);
    const shaded = !glow && w >= MIN_SHADED_SIDE && h >= MIN_SHADED_SIDE;
    const rounded = w >= MIN_ROUNDED_SIDE;
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        if (!on(i, j)) continue;
        let tone = base;
        if (shaded) {
          if (!on(i + 1, j + 1) || (rounded && !on(i + 2, j + 1))) tone = mixed(base, SHADED, 0.3);
          else if (!on(i - 1, j - 1) || (rounded && !on(i - 1, j - 2) && !on(i - 2, j - 1))) tone = mixed(base, LIGHT, 0.35);
        }
        this.put(x + i, y + j, tone, glow ? 'glow' : 'shape', { light });
      }
    }
  }

  private line({ x, y, w, h, color, glow, shines }: BoxShape): void {
    const tone = this.ink(color);
    const light = this.lightOf(shines);
    const steps = Math.max(1, Math.abs(w), Math.abs(h));
    for (let i = 0; i <= steps; i++) this.put(Math.round(x + w * i / steps), Math.round(y + h * i / steps), tone, glow ? 'glow' : 'shape', { light });
  }

  private lightOf(shines: string | undefined): Rgb | null {
    return shines === undefined ? null : this.ink(shines);
  }

  /** Draws `rows` `scale` times as large, each pixel the one nearest to it. */
  pixels({ x, y, rows, palette, shines = {} }: PixelShape, scale: number): void {
    const inks = new Map(Object.entries(palette).map(([char, color]) => [char, { color: this.ink(color), light: this.lightOf(shines[char]) }]));
    const [across, down] = [Math.max(...rows.map(row => row.length)), rows.length];
    const [right, bottom] = [x + across, y + down].map(length => Math.round(length * scale));
    // At least one across and down, also where both edges round to the same.
    const [left, top] = [Math.min(Math.round(x * scale), right - 1), Math.min(Math.round(y * scale), bottom - 1)];
    const [width, height] = [right - left, bottom - top];
    for (let j = 0; j < height; j++) {
      const row = rows[Math.floor((j + 0.5) / height * down)];
      for (let i = 0; i < width; i++) {
        const ink = inks.get(row[Math.floor((i + 0.5) / width * across)]);
        if (ink) this.put(left + i, top + j, ink.color, 'own', { light: ink.light });
      }
    }
  }

  /** The picture with its outline, glow and shadow, each only where nothing else is drawn. */
  finished(): Pixels {
    const { width } = this.out;
    const foot = Math.max(0, ...[...this.edges.keys()].map(at => Math.floor(at / width)));
    for (const [at, edge] of this.edges) {
      if (edge === 'shape') this.around(at, 1, (near, tone) => this.set(near, mixed(BLACK, tone, OUTLINE_KEPT), 255));
    }
    for (const [i, alpha] of GLOW_ALPHAS.entries()) {
      for (const [at, edge] of this.edges) {
        if (edge === 'glow') this.around(at, i + 1, (near, tone) => this.set(near, tone, alpha));
      }
    }
    for (const [at, edge] of this.edges) {
      if (edge !== 'faded' && Math.floor(at / width) === foot) this.set(at + width, SHADOW, SHADOW_ALPHA);
    }
    return this.out;
  }

  /** Calls `paint` for the pixels `reach` away from the one at `at` along the rows and columns, with that one's colour. */
  private around(at: number, reach: number, paint: (near: number, tone: Rgb) => void): void {
    const { data, width } = this.out;
    const tone: Rgb = [data[at * 4], data[at * 4 + 1], data[at * 4 + 2]];
    for (const step of [-1, 1, -width, width]) paint(at + step * reach, tone);
  }

  /** Paints the empty pixel at index `at`. */
  private set(at: number, [r, g, b]: Rgb, alpha: number): void {
    const { data } = this.out;
    if (data[at * 4 + 3] === 0) data.set([r, g, b, alpha], at * 4);
  }

  /** Paints a pixel of the canvas, or of the `room` around it, which hides `share` of what is behind it, and shines in the colour `light`. */
  private put(x: number, y: number, color: Rgb, edge: Edge, { room = 0, share = 1, light = null }: { readonly room?: number; readonly share?: number; readonly light?: Rgb | null } = {}): void {
    if (x < -room || y < -room || x >= this.width + room || y >= this.height + room) return;
    const at = (y + RIM) * this.out.width + x + RIM;
    layOver(this.out, at, color, share);
    if (light) layOver(this.lit ??= emptyPixels(this.out.width, this.out.height), at, light, share);
    else if (this.lit) hideLight(this.lit, at, share);
    if (edge !== 'faded' || !this.edges.has(at)) this.edges.set(at, edge);
  }
}

/** `pixels` at `scale` of its size, below 1, each pixel the mean of the area it covers. */
export function shrunk({ width, height, data }: Pixels, scale: number): Pixels {
  const out = emptyPixels(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)));
  for (let y = 0; y < out.height; y++) {
    const [top, bottom] = [Math.floor(y * height / out.height), Math.ceil((y + 1) * height / out.height)];
    for (let x = 0; x < out.width; x++) {
      const [left, right] = [Math.floor(x * width / out.width), Math.ceil((x + 1) * width / out.width)];
      const sum = [0, 0, 0, 0];
      for (let j = top; j < bottom; j++) {
        for (let i = left; i < right; i++) {
          const at = (j * width + i) * 4;
          const alpha = data[at + 3];
          for (let k = 0; k < 3; k++) sum[k] += data[at + k] * alpha;
          sum[3] += alpha;
        }
      }
      if (sum[3] === 0) continue;
      const count = (bottom - top) * (right - left);
      out.data.set([sum[0] / sum[3], sum[1] / sum[3], sum[2] / sum[3], sum[3] / count], (y * out.width + x) * 4);
    }
  }
  return out;
}
