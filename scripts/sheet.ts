import { writeFileSync } from 'node:fs';
import { PNG } from 'pngjs';
import type { Pixels } from 'pixel-hexmap/draw';

/** The letters of the labels, 5 × 7 pixels each. */
const LETTERS: Readonly<Record<string, string>> = {
  a: '..... ..... .###. ....# .#### #...# .####', b: '#.... #.... ####. #...# #...# #...# ####.', c: '..... ..... .#### #.... #.... #.... .####', d: '....# ....# .#### #...# #...# #...# .####',
  e: '..... ..... .###. #...# ##### #.... .###.', f: '..##. .#... ####. .#... .#... .#... .#...', g: '..... .#### #...# #...# .#### ....# .###.', h: '#.... #.... ####. #...# #...# #...# #...#',
  i: '..#.. ..... .##.. ..#.. ..#.. ..#.. .###.', j: '..... ..##. ...#. ...#. ...#. #..#. .##..', k: '#.... #.... #..#. #.#.. ##... #.#.. #..#.', l: '.##.. ..#.. ..#.. ..#.. ..#.. ..#.. .###.',
  m: '..... ..... ##.#. #.#.# #.#.# #.#.# #.#.#', n: '..... ..... ####. #...# #...# #...# #...#', o: '..... ..... .###. #...# #...# #...# .###.', p: '..... ####. #...# #...# ####. #.... #....',
  q: '..... .#### #...# #...# .#### ....# ....#', r: '..... ..... #.##. ##..# #.... #.... #....', s: '..... ..... .#### #.... .###. ....# ####.', t: '.#... .#... ####. .#... .#... .#... ..##.',
  u: '..... ..... #...# #...# #...# #...# .####', v: '..... ..... #...# #...# #...# .#.#. ..#..', w: '..... ..... #.#.# #.#.# #.#.# #.#.# .#.#.', x: '..... ..... #...# .#.#. ..#.. .#.#. #...#',
  y: '..... #...# #...# #...# .#### ....# .###.', z: '..... ..... ##### ...#. ..#.. .#... #####', '-': '..... ..... ..... ..... .###. ..... .....',
};
/** The letters that reach a pixel below the line. */
const LOWERED = 'gjpqy';
/** From the left of one letter to that of the next, in its pixels. */
const ADVANCE = 6;

export const LETTER_HEIGHT = 8;

/** The dots of `text` in small letters, from its top left corner. */
export function labelDots(text: string): (readonly [x: number, y: number])[] {
  return [...text].flatMap((letter, i) => (LETTERS[letter] ?? '').split(' ').flatMap((row, y) => (
    [...row].flatMap((dot, x): [number, number][] => (dot === '#' ? [[i * ADVANCE + x, LOWERED.includes(letter) ? y + 1 : y]] : []))
  )));
}

export function labelWidth(text: string): number {
  return text.length * ADVANCE - 1;
}

type Color = readonly [r: number, g: number, b: number];

/** A picture put together from others and from labels. */
export class Sheet {
  readonly width: number;
  readonly height: number;
  private readonly png: PNG;

  constructor(width: number, height: number, background: Color | null = [20, 22, 28]) {
    [this.width, this.height] = [width, height];
    this.png = new PNG({ width, height });
    if (background) for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) this.dot(x, y, background);
  }

  /** Lays `pixels` with their top left corner at `left`, `top`, each `scale` pixels large, only where `within` says so. */
  lay({ width, height, data }: Pixels, left: number, top: number, scale = 1, within: (x: number, y: number) => boolean = () => true): void {
    for (let y = 0; y < height * scale; y++) {
      for (let x = 0; x < width * scale; x++) {
        const from = (Math.floor(y / scale) * width + Math.floor(x / scale)) * 4;
        if (data[from + 3] > 0 && within(x, y)) this.dot(left + x, top + y, [data[from], data[from + 1], data[from + 2]]);
      }
    }
  }

  /** Writes `text`, in small letters, around `middle`. */
  label(text: string, middle: number, top: number, scale = 2, color: Color = [214, 218, 226]): void {
    const left = Math.round(middle - labelWidth(text) * scale / 2);
    for (const [x, y] of labelDots(text)) this.block(left + x * scale, top + y * scale, scale, color);
  }

  get pixels(): Pixels {
    return { width: this.width, height: this.height, data: new Uint8ClampedArray(this.png.data) };
  }

  save(file: string): void {
    writeFileSync(file, PNG.sync.write(this.png));
    console.log(`${file}: ${this.width} × ${this.height}`);
  }

  private block(left: number, top: number, side: number, color: Color): void {
    for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) this.dot(left + x, top + y, color);
  }

  private dot(x: number, y: number, [r, g, b]: Color): void {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return;
    this.png.data.set([r, g, b, 255], (y * this.width + x) * 4);
  }
}
