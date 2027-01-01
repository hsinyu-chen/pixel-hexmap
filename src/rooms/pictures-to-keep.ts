import { hash } from '../tile-noise.js';
import { byLook, type Paint } from './paint.js';
import { lit, toned, type Color, type RoomCanvas } from './room-canvas.js';

/** Draws a piece with its left side at `x` and the foot of its front at the row `y`, in one of its looks. */
export type Drawing = (canvas: RoomCanvas, x: number, y: number, paint: Paint, look: number) => void;

export function candle(canvas: RoomCanvas, x: number, y: number, { fire, linen, hasCandles }: Paint): void {
  if (hasCandles) {
    canvas.rect(x, y - 3, 2, 4, linen);
    canvas.dot(x, y - 5, lit(fire[0]));
    canvas.dot(x + 1, y - 4, lit(fire[1]));
  } else {
    canvas.rect(x - 1, y - 5, 5, 3, lit(fire[0]));
    canvas.rect(x + 1, y - 2, 1, 3, canvas.ink);
  }
  canvas.glow(x + 1, y - 3, 10, fire[0], 0.22);
}

/** Small things on the boards of a shelf, and something larger among them in some looks. */
function wares(canvas: RoomCanvas, x: number, y: number, look: number, [width, high]: readonly [number, number], colors: readonly Color[], thick: number, board: Color): void {
  const apart = Math.floor((high - 2) / 3);
  const larger = { row: look % 4, at: 4 + look % 5 * 4 };
  for (let row = 0; row < 3; row++) {
    const foot = y - high + apart + row * apart;
    for (let at = 2; at < width - thick; at += thick + (thick > 2 ? 1 : 0)) {
      if (hash(at, row + look * 5, 7) < 0.12 || row === larger.row && Math.abs(at - larger.at - 2) < 5) continue;
      const tall = 3 + Math.floor(hash(at + row * 31, look, 6) * 3);
      canvas.rect(x + at, foot - tall, thick, tall, colors[Math.floor(hash(at, row * 7 + look * 5, 8) * colors.length)]);
      canvas.dot(x + at, foot - tall, '#ffffff', 0.45);
    }
    if (row === larger.row) {
      canvas.disc(x + larger.at + 2, foot - 3, 2.4, 2.4, byLook(['#6f9fbf', '#e5dccb', '#7ea35a'], look, 20));
      canvas.rect(x + larger.at + 1, foot - 1, 3, 1, toned(board, 1.3));
    }
    canvas.rect(x + 1, foot, width - 2, 1, board);
  }
}

/** One of the colours that a style has for its cloth. */
export function clothFor({ cloth, cloth2, leaf, trim }: Paint, look: number): string {
  return byLook([cloth, cloth2, cloth, leaf, cloth2, trim], look);
}

function pillow(canvas: RoomCanvas, x: number, y: number, width: number): void {
  canvas.plate(x - 1, y - 1, width + 2, 8, '#ffffff', '#b8b0a2');
  canvas.rect(x, y + 5, width, 1, '#d5cec0');
}

/** In one colour, with stripes, chequered, or with a border. */
function blanket(canvas: RoomCanvas, x: number, y: number, width: number, height: number, color: string, look: number): void {
  canvas.rect(x, y, width, height, color);
  const pattern = byLook(['plain', 'stripes', 'checks', 'border', 'plain'] as const, look, 6);
  canvas.rect(x, y, width, 3, toned(color, 1.35));
  canvas.rect(x, y + 3, width, 1, toned(color, 0.75));
  if (pattern === 'plain') for (let row = 7; row < height - 2; row += 6) canvas.rect(x + 3, y + row, width - 6, 1, toned(color, 0.86));
  if (pattern === 'stripes') for (let row = 6; row < height - 1; row += 5) canvas.rect(x, y + row, width, 2, toned(color, 1.45));
  if (pattern === 'checks') for (let row = 4; row < height; row += 4) for (let at = row % 8 ? 0 : 4; at < width; at += 8) canvas.rect(x + at, y + row, Math.min(4, width - at), Math.min(4, height - row), toned(color, 1.3));
  if (pattern === 'border') canvas.frame(x + 2, y + 6, width - 5, height - 8, toned(color, 1.5));
  canvas.rect(x + width - 2, y + 3, 2, height - 3, toned(color, 0.8));
}

function bedOf(canvas: RoomCanvas, x: number, y: number, [width, deep, high]: readonly [number, number, number], { frame, cover, linen }: { readonly frame: string; readonly cover: string; readonly linen: string }, look: number): number {
  canvas.box(x, y, width, deep, high, frame);
  const head = y - high - deep;
  canvas.plate(x, head - 7, width, 9, toned(frame, 0.95));
  canvas.rect(x + 1, head - 6, width - 2, 1, toned(frame, 1.3));
  canvas.rect(x + 1, head + 2, width - 2, deep - 2, linen);
  blanket(canvas, x + 1, head + 12, width - 2, deep - 11, cover, look);
  canvas.rect(x + 1, y - high, width - 2, high - 2, toned(cover, 0.72));
  return head;
}

const DRAWERS = { handle: '#e8c468' } as const;

export const KEEPING = {
  bed: (canvas, x, y, paint, look) => pillow(canvas, x + 4, bedOf(canvas, x, y, [18, 31, 6], { frame: paint.wood, cover: clothFor(paint, look), linen: paint.linen }, look) + 4, 10),
  wideBed: (canvas, x, y, paint, look) => {
    const head = bedOf(canvas, x, y, [32, 32, 6], { frame: byLook([paint.wood, paint.dark], look, 30), cover: clothFor(paint, look), linen: paint.linen }, look);
    for (const at of [4, 18]) pillow(canvas, x + at, head + 4, 10);
  },
  canopyBed: (canvas, x, y, paint, look) => {
    const { dark, linen, trim } = paint;
    const [cloth, cloth2] = byLook([[paint.cloth, paint.cloth2], [paint.cloth2, paint.cloth], [paint.cloth2, paint.leaf]], look);
    canvas.box(x, y, 36, 30, 8, dark);
    const head = y - 38;
    canvas.rect(x + 2, head + 2, 32, 27, linen);
    for (const at of [6, 20]) pillow(canvas, x + at, head + 5, 10);
    blanket(canvas, x + 2, head + 13, 32, 16, cloth, look);
    for (const at of [x, x + 33]) {
      canvas.plate(at, y - 54, 3, 54, dark);
      canvas.rect(at + 1, y - 48, 1, 14, toned(cloth2, 1.1));
    }
    canvas.plate(x - 1, y - 57, 38, 8, dark);
    canvas.rect(x + 1, y - 56, 34, 1, toned(dark, 1.4));
    for (let at = 3; at < 34; at += 5) canvas.rect(x + at, y - 53, 3, 2, trim);
    for (const at of [x + 3, x + 28]) {
      canvas.rect(at, y - 49, 5, 20, cloth2);
      canvas.rect(at + 1, y - 49, 1, 20, toned(cloth2, 1.3));
      canvas.rect(at, y - 32, 5, 2, trim);
    }
  },
  bunk: (canvas, x, y, paint, look) => {
    const { metal, linen } = paint;
    const [cloth, under] = [clothFor(paint, look), clothFor(paint, look + 1)];
    canvas.box(x, y, 34, 15, 19, metal, { front: '#3a444e' });
    const head = y - 34;
    canvas.rect(x + 2, head + 2, 30, 11, linen);
    canvas.plate(x + 3, head + 3, 8, 9, '#ffffff', '#b6c0c8');
    canvas.rect(x + 13, head + 2, 19, 11, cloth);
    canvas.rect(x + 13, head + 2, 2, 11, toned(cloth, 1.4));
    canvas.rect(x + 2, y - 9, 30, 6, linen);
    canvas.rect(x + 13, y - 9, 19, 6, toned(under, 0.8));
    canvas.rect(x + 3, y - 9, 7, 3, '#ffffff');
    canvas.rect(x + 1, y - 3, 32, 1, toned(metal, 0.7));
    for (const at of [29, 32]) canvas.rect(x + at, y - 18, 1, 16, toned(metal, 1.5));
    for (let rung = 3; rung < 18; rung += 4) canvas.rect(x + 29, y - rung, 4, 1, toned(metal, 1.5));
    canvas.rect(x + 3, y - 17, 6, 2, lit('#ffe9a0'));
  },
  cot: (canvas, x, y, { metal, white }) => {
    pillow(canvas, x + 4, bedOf(canvas, x, y, [18, 30, 7], { frame: metal, cover: white, linen: '#ffffff' }, 0) + 4, 10);
    canvas.rect(x + 6, y - 15, 6, 2, '#c9574b');
    canvas.rect(x + 8, y - 17, 2, 6, '#c9574b');
  },
  mat: (canvas, x, y, paint, look) => {
    canvas.shade(x + 1, y, 16, 2);
    canvas.plate(x, y - 29, 16, 29, paint.linen);
    pillow(canvas, x + 3, y - 26, 10);
    blanket(canvas, x + 1, y - 17, 14, 16, clothFor(paint, look), look);
  },
  plankBed: (canvas, x, y, { wood, cloth2 }) => {
    const { top } = canvas.box(x, y, 28, 13, 7, wood);
    canvas.rect(x + 12, top, 15, 12, toned(cloth2, 0.85));
    canvas.rect(x + 12, top, 2, 12, toned(cloth2, 1.2));
    canvas.plate(x + 2, top + 2, 8, 8, '#d8cfbc', '#8f8672');
  },
  stand: (canvas, x, y, paint) => {
    const { top, front } = canvas.box(x, y, 11, 7, 8, paint.wood);
    canvas.rect(x + 4, front + 2, 3, 1, DRAWERS.handle);
    candle(canvas, x + 5, top + 4, paint);
  },
  chest: (canvas, x, y, { wood, dark, pale, metal, trim }, look) => {
    const { front } = canvas.box(x, y, 17, 8, 7, byLook([wood, dark, pale], look));
    for (const at of [3, 12]) canvas.rect(x + at, y - 14, 2, 13, byLook([toned(metal, 0.6), trim], look, 3));
    canvas.rect(x + 7, front, 3, 3, DRAWERS.handle);
  },
  wardrobe: (canvas, x, y, { wood, dark }, look) => {
    const color = byLook([dark, wood], look, 3);
    const form = byLook(['panels', 'mirror', 'drawers'] as const, look);
    const { front } = canvas.box(x, y, 22, 5, 26, color);
    const high = form === 'drawers' ? 15 : 24;
    canvas.rect(x + 11, front, 1, high, canvas.ink);
    for (const at of [2, 13]) canvas.frame(x + at, front + 2, 7, high - 5, toned(color, 0.6));
    if (form === 'mirror') {
      canvas.rect(x + 14, front + 3, 5, 17, '#b9d3dd');
      for (const at of [0, 1, 2]) canvas.rect(x + 17 - at, front + 5 + at * 2, 1, 2, '#ffffff');
    }
    if (form === 'drawers') {
      for (const row of [15, 20]) {
        canvas.rect(x + 1, front + row, 20, 1, canvas.ink);
        canvas.rect(x + 9, front + row + 2, 4, 1, DRAWERS.handle);
      }
    }
    for (const at of [9, 13]) canvas.dot(x + at, front + Math.floor(high / 2), DRAWERS.handle);
  },
  cabinet: (canvas, x, y, { wood, dark: darker, trim, linen, cloth }, look) => {
    const [dark, hasGlass] = [byLook([darker, darker, wood], look), look % 2 === 1];
    const { front } = canvas.box(x, y, 26, 6, 21, dark);
    for (const at of [2, 14]) {
      canvas.rect(x + at, front + 1, 10, 9, hasGlass ? toned(dark, 0.35) : toned(linen, 0.95));
      if (hasGlass) for (const [cup, row] of [[1, 2], [5, 2], [2, 7], [6, 7]]) canvas.rect(x + at + cup, front + row, 3, 2, cup % 2 ? '#f2f4f0' : cloth);
      else for (let line = 0; line < 10; line += 3) canvas.rect(x + at + line, front + 1, 1, 9, toned(dark, 1.1));
      canvas.rect(x + at, front + 5, 10, 1, toned(dark, 1.1));
      canvas.frame(x + at, front + 12, 10, 6, toned(dark, 0.6));
      canvas.dot(x + at + 5, front + 15, trim);
    }
    canvas.rect(x - 1, y - 27, 28, 2, toned(dark, 1.2));
  },
  shelf: (canvas, x, y, { wood }, look) => {
    canvas.box(x, y, 30, 4, 24, wood, { front: toned(wood, 0.35) });
    wares(canvas, x, y, look, [30, 24], ['#7ea35a', '#c9574b', '#e0b04a', '#8aa9bd', '#d8c7a5'], 3, toned(wood, 1.15));
  },
  bookcase: (canvas, x, y, { wood, dark: darker }, look) => {
    const dark = byLook([darker, darker, wood], look);
    canvas.box(x, y, 30, 4, 24, dark, { front: toned(dark, 0.35) });
    wares(canvas, x, y, look, [30, 24], ['#b5533c', '#4f78a0', '#6b8f4e', '#d2a24a', '#7c5a8e', '#e5dccb'], 2, toned(dark, 1.25));
  },
  locker: (canvas, x, y, { metal }) => {
    const { front } = canvas.box(x, y, 21, 5, 24, metal);
    for (const at of [0, 10]) {
      canvas.rect(x + at, front, 1, 22, canvas.ink);
      for (const row of [2, 4]) canvas.rect(x + at + 3, front + row, 5, 1, toned(metal, 0.5));
      canvas.rect(x + at + 8, front + 11, 1, 3, toned(metal, 1.6));
    }
  },
  weapons: (canvas, x, y, { wood, metal, trim, cloth }, look) => {
    const { front } = canvas.box(x, y, 32, 4, 22, wood, { front: toned(wood, 0.5) });
    const hasShield = look % 2 === 1;
    for (let at = 4; at < 29; at += 6) {
      if (hasShield && at > 9 && at < 21) continue;
      canvas.rect(x + at, front + 2, 1, 12, toned(metal, 1.4));
      canvas.rect(x + at + 1, front + 3, 1, 11, metal);
      canvas.rect(x + at - 1, front + 14, 4, 1, trim);
      canvas.rect(x + at, front + 15, 2, 3, toned(wood, 1.2));
    }
    canvas.rect(x + 1, front + 8, 30, 1, toned(wood, 1.1));
    if (!hasShield) return;
    canvas.disc(x + 16, front + 8, 6, 6, canvas.ink);
    canvas.disc(x + 16, front + 8, 5, 5, cloth);
    canvas.disc(x + 16, front + 8, 1.6, 1.6, trim);
  },
  armour: (canvas, x, y, { wood, metal, trim }) => {
    canvas.shade(x + 1, y, 13, 2);
    canvas.rect(x + 6, y - 8, 2, 8, wood);
    canvas.rect(x + 2, y - 2, 10, 2, wood);
    canvas.plate(x + 1, y - 20, 12, 12, metal);
    canvas.rect(x + 2, y - 19, 4, 9, toned(metal, 1.3));
    canvas.rect(x + 6, y - 19, 1, 10, toned(metal, 0.6));
    canvas.rect(x + 3, y - 9, 8, 1, trim);
    canvas.plate(x + 3, y - 29, 8, 9, toned(metal, 1.1));
    canvas.rect(x + 4, y - 25, 6, 1, canvas.ink);
  },
  safe: (canvas, x, y, { metal, trim }) => {
    const { front } = canvas.box(x, y, 17, 9, 16, toned(metal, 0.7));
    canvas.frame(x + 2, front + 1, 13, 12, toned(metal, 0.4));
    canvas.disc(x + 8, front + 7, 3.4, 3.4, trim);
    canvas.disc(x + 8, front + 7, 1.6, 1.6, toned(trim, 0.6));
  },
  crate: (canvas, x, y, { pale }, look) => {
    const { top, front } = canvas.box(x, y, 14, 8, 9, pale);
    const inside = byLook([null, '#c9574b', null, '#7ea35a', '#cdb585'], look);
    canvas.rect(x + 1, top + 3, 12, 1, toned(pale, 0.9));
    if (inside) {
      canvas.rect(x + 2, top, 10, 6, toned(pale, 0.35));
      for (const [at, row] of [[2, 1], [5, 0], [8, 1], [4, 3], [7, 3], [9, 3]]) canvas.rect(x + at, top + row, 2, 2, toned(inside, at % 2 ? 1.15 : 0.9));
    }
    for (const at of [2, 11]) canvas.rect(x + at, front, 1, 7, toned(pale, 0.6));
    for (let at = 0; at < 6; at++) canvas.dot(x + 3 + at, y - 2 - at, toned(pale, 0.62));
  },
  box: (canvas, x, y, paint, look) => {
    const color = clothFor(paint, look);
    const { front } = canvas.box(x, y, 18, 9, 9, color);
    canvas.rect(x + 3, front + 2, 12, 3, '#e8eef2');
    for (const at of [2, 14]) canvas.rect(x + at, y - 17, 2, 7, toned(color, 0.6));
  },
  barrel: (canvas, x, y, { wood, metal }, look) => {
    const top = canvas.barrel(x + 6, y, 6, 11, toned(wood, 1.1));
    for (const row of [6, 11]) canvas.rect(x + 1, y - row, 11, 1, toned(metal, 0.55));
    const inside = byLook([null, '#4f86a8', null, '#c9574b', '#7ea35a'], look);
    if (!inside) return canvas.disc(x + 6, top, 3.4, 1.8, toned(wood, 0.95));
    canvas.disc(x + 6, top, 4.4, 2.4, toned(inside, 0.6));
    for (const at of [3, 6, 8]) canvas.rect(x + at, top - 1 + at % 2, 2, 1, toned(inside, 1.25));
  },
  sack: (canvas, x, y, _, look) => {
    canvas.barrel(x + 5, y, 5, 5, byLook(['#cdb585', '#b9a07a'], look, 3), byLook(['#e8dcc0', '#c98a4b', '#9fb56a'], look));
    for (const at of [1, 9]) canvas.dot(x + at, y - 8, '#8f7a50');
  },
  kegs: (canvas, x, y, { wood, trim }) => {
    canvas.plate(x, y - 4, 47, 4, toned(wood, 0.7));
    for (const middle of [8, 23, 38]) {
      canvas.disc(x + middle, y - 11, 7.4, 7.4, canvas.ink);
      canvas.disc(x + middle, y - 11, 6.3, 6.3, toned(wood, 1.2));
      canvas.disc(x + middle, y - 11, 4.6, 4.6, wood);
      canvas.rect(x + middle - 4, y - 12, 9, 1, toned(wood, 0.7));
      canvas.rect(x + middle, y - 9, 2, 3, trim);
      canvas.rect(x + middle - 5, y - 16, 3, 1, toned(wood, 1.5));
    }
  },
  tanks: (canvas, x, y, { metal }) => {
    canvas.shade(x, y, 27, 2);
    ['#5f9a8a', '#c9574b', '#5f9a8a'].forEach((color, i) => {
      const left = x + i * 9;
      canvas.plate(left, y - 19, 8, 19, color);
      canvas.rect(left + 2, y - 17, 1, 15, toned(color, 1.5));
      canvas.rect(left + 1, y - 11, 6, 2, '#eef2f4');
      canvas.rect(left + 3, y - 22, 2, 3, toned(metal, 1.2));
    });
  },
  coins: (canvas, x, y, { wood, trim }) => {
    const { top } = canvas.box(x, y, 18, 9, 5, wood);
    canvas.disc(x + 9, top + 3, 7, 4, toned(trim, 0.7));
    canvas.disc(x + 9, top + 1, 5.5, 3, trim);
    for (const [at, row] of [[5, 2], [9, 0], [12, 3], [7, 4]]) canvas.dot(x + at, top + row, '#fff3c0');
    canvas.rect(x + 12, top, 2, 2, '#d5535c');
  },
} satisfies Record<string, Drawing>;
