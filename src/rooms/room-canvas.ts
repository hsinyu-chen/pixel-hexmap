import { emptyPixels, layOver, mixed, rgbOf, BLACK, type Pixels, type Rgb } from '../tile-pixels.js';

/** A colour. `shine` is how much of it is light of its own, up to 1. */
export type Tint = Rgb & { readonly shine?: number };
export type Color = string | Tint;
/** What is on a surface, by a point of it. */
export type Texture = (x: number, y: number) => Tint;

const WHITE: Rgb = [255, 255, 255];
const SHADOW: Rgb = [20, 12, 24];

export function rgb(color: Color): Tint {
  return typeof color === 'string' ? rgbOf(color) : color;
}

/** A colour darker, for `by` under 1, or that much lighter. */
export function toned(color: Color, by: number): Rgb {
  return by > 1 ? mixed(rgb(color), WHITE, by - 1) : mixed(BLACK, rgb(color), by);
}

/** A colour that shines, all of it or the share `shine`. */
export function lit(color: Color, shine = 1): Tint {
  const [r, g, b] = rgb(color);
  return Object.assign([r, g, b] as const, { shine });
}

/** Pixels to draw a house on, in the coordinates of its plan. */
export class RoomCanvas {
  readonly pixels: Pixels;
  /** What shines of them, in its own colours, and nothing elsewhere. */
  readonly lights: Pixels;

  constructor(readonly west: number, readonly north: number, width: number, height: number, readonly ink: Rgb) {
    [this.pixels, this.lights] = [emptyPixels(width, height), emptyPixels(width, height)];
  }

  dot(x: number, y: number, color: Color, share = 1): void {
    const { width, height } = this.pixels;
    const [column, row] = [Math.round(x) - this.west, Math.round(y) - this.north];
    if (column < 0 || row < 0 || column >= width || row >= height) return;
    const [at, tint] = [row * width + column, rgb(color)];
    layOver(this.pixels, at, tint, share);
    this.light(at, tint, share);
  }

  /** Hides `share` of the light at a pixel, and adds that of the colour that does so. */
  private light(at: number, color: Tint, share: number): void {
    const { data } = this.lights;
    const [behind, own] = [data[at * 4 + 3] / 255 * (1 - share), (color.shine ?? 0) * share];
    data[at * 4 + 3] = (own + behind) * 255;
    if (own > 0) for (let k = 0; k < 3; k++) data[at * 4 + k] = (color[k] * own + data[at * 4 + k] * behind) / (own + behind);
  }

  rect(x: number, y: number, width: number, height: number, color: Color, share = 1): void {
    const flat = rgb(color);
    for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) this.dot(x + column, y + row, flat, share);
  }

  frame(x: number, y: number, width: number, height: number, color: Color = this.ink): void {
    this.rect(x, y, width, 1, color);
    this.rect(x, y + height - 1, width, 1, color);
    this.rect(x, y + 1, 1, height - 2, color);
    this.rect(x + width - 1, y + 1, 1, height - 2, color);
  }

  /** A surface in one colour with an edge around it. */
  plate(x: number, y: number, width: number, height: number, color: Color, edge: Color = this.ink): void {
    this.rect(x + 1, y + 1, width - 2, height - 2, color);
    this.frame(x, y, width, height, edge);
  }

  surface(x: number, y: number, width: number, height: number, texture: Texture, from = { x: 0, y: 0 }): void {
    for (let row = 0; row < height; row++) for (let column = 0; column < width; column++) this.dot(x + column, y + row, texture(column + from.x, row + from.y));
  }

  shade(x: number, y: number, width: number, height: number, share = 0.25): void {
    this.rect(x, y, width, height, SHADOW, share);
  }

  disc(x: number, y: number, across: number, down: number, color: Color, share = 1): void {
    const flat = rgb(color);
    for (let row = -Math.ceil(down); row <= down; row++) {
      for (let column = -Math.ceil(across); column <= across; column++) {
        if (square(column / across) + square(row / down) <= 1) this.dot(x + column, y + row, flat, share);
      }
    }
  }

  /** Light around something that shines, in four rings. */
  glow(x: number, y: number, far: number, color: Color, share: number): void {
    const flat = lit(color);
    for (let row = -far; row <= far; row++) {
      for (let column = -far; column <= far; column++) {
        const off = Math.sqrt(column * column + row * row) / far;
        if (off < 1) this.dot(x + column, y + row, flat, share * Math.ceil((1 - off) * 4) / 4);
      }
    }
  }

  /** A box with its front at the row `foot`, `deep` from there to its back and `high` in front. Gives the first rows inside of its top and of its front. */
  box(x: number, foot: number, width: number, deep: number, high: number, color: Color, { top = toned(color, 1.18), front = toned(color, 0.82) }: { readonly top?: Color; readonly front?: Color } = {}): { readonly top: number; readonly front: number } {
    const back = foot - high - deep;
    this.shade(x + 1, foot, width, 2);
    this.shade(x + width, foot - high + 2, 2, high);
    this.rect(x, back, width, deep, top);
    this.rect(x, foot - high, width, high, front);
    this.frame(x, back, width, deep + high);
    if (deep > 2) this.rect(x + 1, back + 1, width - 2, 1, toned(top, 1.2));
    this.rect(x + 1, foot - high, width - 2, 1, toned(front, 0.66));
    return { top: back + 1, front: foot - high + 1 };
  }

  /** Something round that stands, `across` from its middle to its side. Gives the row of the middle of its top. */
  barrel(x: number, foot: number, across: number, high: number, color: Color, top: Color = toned(color, 1.2)): number {
    const down = Math.max(2, Math.round(across * 0.62));
    const middle = foot - down;
    this.disc(x + 1, middle + 2, across + 1, down, SHADOW, 0.28);
    for (let up = 0; up <= high; up++) this.disc(x, middle - up, across, down, this.ink);
    const [light, plain, dark] = [toned(color, 1.05), toned(color, 0.85), toned(color, 0.65)];
    for (let up = 0; up < high; up++) {
      for (let column = 1 - across; column < across; column++) {
        this.dot(x + column, middle - up + Math.round(down * Math.sqrt(1 - square(column / across))) - 1, column < -across / 3 ? light : column > across / 3 ? dark : plain);
      }
    }
    this.disc(x, middle - high, across - 1, down - 1, top);
    return middle - high;
  }

  /** A small picture, a letter for each pixel; those without a colour are left as they are. */
  picture(x: number, y: number, rows: readonly string[], colors: Readonly<Record<string, Color>>): void {
    rows.forEach((row, down) => [...row].forEach((letter, across) => {
      if (letter in colors) this.dot(x + across, y + down, colors[letter]);
    }));
  }
}

export function square(value: number): number {
  return value * value;
}
