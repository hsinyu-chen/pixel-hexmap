import { hash } from '../tile-noise.js';
import { byLook, type Paint } from './paint.js';
import type { Drawing } from './pictures-to-keep.js';
import { mug } from './pictures-to-sit.js';
import { lit, square, toned, type Color, type RoomCanvas } from './room-canvas.js';

/** The edge of a disc. */
function ring(canvas: RoomCanvas, x: number, y: number, across: number, down: number, color: Color): void {
  for (let at = 0; at <= across; at++) {
    for (const row of [down * Math.sqrt(1 - square(at / across)), ...(at < across ? [down * Math.sqrt(1 - square((at + 0.5) / across))] : [])]) {
      for (const [left, up] of [[at, row], [-at, row], [at, -row], [-at, -row]]) canvas.dot(x + left, y + up, color);
    }
  }
}

/** Lines between stones on the front of something. */
function courses(canvas: RoomCanvas, x: number, y: number, width: number, high: number, stone: string): void {
  for (let row = 0; row < high; row++) {
    for (let at = 1; at < width - 1; at++) if (row % 4 === 3 || (at + (row >> 2) % 2 * 4) % 8 === 0) canvas.dot(x + at, y + row, toned(stone, 0.72));
  }
}

/** A fire on the row `y`. */
function flames(canvas: RoomCanvas, x: number, y: number, width: number, high: number, { fire }: Paint): void {
  for (let at = 0; at < width; at++) {
    const near = 1 - Math.abs(2 * (at + 0.5) / width - 1);
    const tall = Math.max(2, Math.round(high * (0.3 + 0.7 * near) + hash(at, x, 2) * 2 - 1));
    for (let row = 0; row < tall; row++) canvas.dot(x + at, y - row, lit(fire[row < tall * 0.4 ? 0 : row < tall * 0.75 ? 1 : 2]));
  }
}

function pot(canvas: RoomCanvas, x: number, y: number, food: Color): void {
  canvas.disc(x, y + 2, 5, 3.6, canvas.ink);
  canvas.disc(x, y, 5, 3.4, '#5b5653');
  canvas.disc(x, y, 3.6, 2.2, food);
}

/** Rows of text on a screen. */
function readout(canvas: RoomCanvas, x: number, y: number, width: number, high: number, color: string): void {
  canvas.rect(x, y, width, high, lit(toned(color, 0.35), 0.5));
  for (let row = 2; row < high - 1; row += 3) canvas.rect(x + 1, y + row, 3 + Math.floor(hash(x, row, 1) * (width - 5)), 1, lit(toned(color, 1.3)));
}

const LIGHTS = ['#ff6a4d', '#6be36b', '#ffe27a', '#e8eef2'].map(color => lit(color));

export const WORKING = {
  hearth: (canvas, x, y, paint) => {
    const { stone, dark, fire } = paint;
    canvas.box(x, y, 38, 7, 18, stone, { front: stone });
    courses(canvas, x, y - 18, 38, 17, stone);
    canvas.plate(x + 7, y - 14, 24, 14, '#1d1210', toned(stone, 0.5));
    canvas.rect(x + 11, y - 3, 16, 2, toned(dark, 0.9));
    flames(canvas, x + 11, y - 4, 16, 8, paint);
    canvas.plate(x - 2, y - 28, 42, 5, dark);
    canvas.glow(x + 19, y + 4, 34, fire[1], 0.26);
  },
  firepit: (canvas, x, y, paint, look) => {
    const { stone, dark, metal, fire } = paint;
    canvas.box(x, y, 28, 18, 3, byLook([dark, stone], look));
    canvas.plate(x + 4, y - 17, 20, 11, '#b9b0a4', toned(stone, 0.5));
    canvas.rect(x + 9, y - 10, 10, 2, toned(dark, 0.9));
    flames(canvas, x + 9, y - 11, 10, 5, paint);
    if (look % 3 > 0) {
      canvas.disc(x + 14, y - 16, 5, 3.4, toned(metal, 0.45));
      canvas.disc(x + 14, y - 17, 3.6, 2, toned(metal, 0.7));
      canvas.rect(x + 14, y - 24, 1, 5, canvas.ink);
    }
    canvas.glow(x + 14, y - 8, 28, fire[1], 0.26);
  },
  projector: (canvas, x, y, { metal, signal }, look) => {
    const top = canvas.barrel(x + 13, y, 13, 6, toned(metal, 0.8), toned(metal, 0.5));
    canvas.disc(x + 13, top, 9, 5, lit(toned(signal, 0.7), 0.6));
    for (let up = 2; up < 20; up++) canvas.rect(x + 13 - 4 - Math.round(up * 0.45), top - up, 8 + Math.round(up * 0.45) * 2, 1, lit(signal), 0.16);
    const shown = byLook(['globe', 'map', 'stars'] as const, look);
    const line = lit(toned(signal, 1.6));
    if (shown === 'globe') {
      canvas.disc(x + 13, top - 14, 7, 7, lit(signal), 0.45);
      for (const across of [8, 3]) ring(canvas, x + 13, top - 14, across, 8, line);
      canvas.rect(x + 6, top - 14, 15, 1, line);
    } else if (shown === 'map') {
      canvas.rect(x + 3, top - 20, 21, 13, lit(signal), 0.35);
      canvas.frame(x + 3, top - 20, 21, 13, line);
      for (const [at, row] of [[6, -11], [8, -13], [11, -12], [14, -15], [17, -16], [20, -14]]) canvas.rect(x + at, top + row, 2, 1, line);
      canvas.rect(x + 16, top - 18, 2, 2, lit('#ff8a6a'));
    } else {
      for (let star = 0; star < 14; star++) canvas.dot(x + 4 + Math.floor(hash(star, look, 3) * 19), top - 6 - Math.floor(hash(star, look, 4) * 16), line);
      canvas.disc(x + 13, top - 14, 2.4, 2.4, lit('#ffe0a0'));
      ring(canvas, x + 13, top - 14, 10, 4, line);
    }
    canvas.glow(x + 13, top - 12, 22, signal, 0.22);
  },
  crystal: (canvas, x, y, { stone, signal, fire }, look) => {
    const color = byLook([signal, '#b58af0', '#6fd6c8', fire[1]], look);
    const top = canvas.barrel(x + 8, y, 8, 5, stone);
    const shard = (at: number, foot: number, width: number, high: number) => {
      for (let up = 0; up < high; up++) {
        const half = Math.max(0, Math.round(width / 2 * Math.min(1, (high - up) / (width * 0.9))));
        canvas.rect(x + at - half - 1, foot - up, half * 2 + 2, 1, canvas.ink);
        canvas.rect(x + at - half, foot - up, half, 1, lit(toned(color, 1.45)));
        canvas.rect(x + at, foot - up, half, 1, lit(toned(color, 0.9)));
      }
    };
    shard(4, top + 1, 4, 10);
    shard(13, top + 1, 4, 8);
    shard(8, top + 2, 7, 21);
    canvas.glow(x + 8, top - 8, 24, color, 0.26);
  },
  stove: (canvas, x, y, paint) => {
    const { top } = canvas.box(x, y, 34, 12, 13, paint.stone, { front: paint.stone });
    courses(canvas, x, y - 13, 34, 12, paint.stone);
    canvas.rect(x + 4, y - 9, 10, 8, '#1d1210');
    flames(canvas, x + 5, y - 2, 8, 4, paint);
    pot(canvas, x + 9, top + 3, '#c9743a');
    pot(canvas, x + 24, top + 4, '#8fa05a');
    canvas.glow(x + 9, y, 14, paint.fire[1], 0.22);
  },
  range: (canvas, x, y, { white, metal }) => {
    const { front, top } = canvas.box(x, y, 46, 11, 11, white, { top: toned(metal, 1.05) });
    for (const at of [15, 30]) canvas.rect(x + at, front, 1, 9, toned(white, 0.6));
    for (const at of [5, 20, 35]) canvas.rect(x + at, front + 2, 5, 1, toned(metal, 0.7));
    canvas.rect(x + 3, top + 2, 14, 6, toned(metal, 0.65));
    canvas.rect(x + 4, top + 3, 12, 4, '#a9c6d4');
    canvas.rect(x + 9, top, 2, 4, '#e2e8eb');
    canvas.rect(x + 20, top + 1, 17, 8, '#2b3035');
    for (const [at, row] of [[24, 3], [32, 3], [24, 6], [32, 6]]) canvas.disc(x + at, top + row, 2.2, 1.3, '#6f4038');
    canvas.disc(x + 24, top, 4, 2.6, canvas.ink);
    canvas.disc(x + 24, top - 1, 4, 2.4, '#c9574b');
    canvas.disc(x + 24, top - 1, 2.8, 1.4, '#e0b04a');
    canvas.rect(x + 39, top + 2, 4, 5, '#dcc39a');
  },
  worktop: (canvas, x, y, { pale }) => {
    const { top } = canvas.box(x, y, 36, 13, 8, pale);
    canvas.rect(x + 4, top + 2, 10, 6, toned(pale, 1.5));
    canvas.rect(x + 6, top + 3, 2, 4, '#c9574b');
    canvas.rect(x + 10, top + 3, 2, 3, '#7ea35a');
    canvas.rect(x + 17, top + 3, 7, 1, '#e4eaee');
    canvas.rect(x + 23, top + 3, 3, 1, canvas.ink);
    canvas.disc(x + 30, top + 5, 3.4, 2.6, '#d9a863');
    canvas.dot(x + 29, top + 4, '#f2d59b');
  },
  fridge: (canvas, x, y, { white, metal }, look) => {
    const { front } = canvas.box(x, y, 17, 9, 25, byLook([white, metal, '#8fc0b0', white, '#c9574b'], look));
    canvas.rect(x + 1, front + 8, 15, 1, toned(metal, 0.7));
    canvas.rect(x + 13, front + 3, 1, 4, toned(metal, 0.7));
    canvas.rect(x + 13, front + 11, 1, 8, toned(metal, 0.7));
    for (const [at, row, color] of byLook([[[3, 11, '#e0b04a']], [[3, 10, '#ffffff'], [8, 12, '#ffe27a']], [[4, 14, '#6a9fc4'], [8, 10, '#ffffff']]] as const, look, 5)) canvas.rect(x + at, front + row, 4, 4, color);
  },
  bar: (canvas, x, y, { wood, trim }) => {
    const { front, top } = canvas.box(x, y, 52, 9, 11, wood, { top: toned(wood, 1.3) });
    for (let at = 6; at < 50; at += 9) canvas.rect(x + at, front + 1, 1, 9, toned(wood, 0.6));
    canvas.rect(x + 1, y - 3, 50, 1, trim);
    mug(canvas, x + 7, top + 6);
    mug(canvas, x + 13, top + 5);
    canvas.rect(x + 24, top, 4, 6, '#5d7f4a');
    canvas.rect(x + 25, top - 3, 2, 3, '#5d7f4a');
    canvas.disc(x + 37, top + 4, 3, 2, '#efe7d6');
    canvas.disc(x + 37, top + 4, 1.6, 1, '#d9a441');
  },
  till: (canvas, x, y, { wood, trim, metal }) => {
    const { front, top } = canvas.box(x, y, 44, 10, 11, wood, { top: toned(wood, 1.3) });
    for (const at of [3, 17, 31]) canvas.frame(x + at, front + 2, 10, 6, toned(wood, 0.55));
    canvas.plate(x + 29, top - 5, 11, 9, metal);
    canvas.rect(x + 31, top - 3, 7, 2, '#d8f0c8');
    canvas.rect(x + 5, top + 3, 9, 4, '#f4efe4');
    for (const [at, row] of [[18, 4], [21, 5], [19, 6]]) canvas.dot(x + at, top + row, trim);
  },
  wares: (canvas, x, y, { wood, pale }, look) => {
    canvas.box(x, y, 34, 9, 14, wood, { front: toned(wood, 0.45) });
    const goods = ['#d9a441', '#c9574b', '#7ea35a', '#6a8fb5', '#d8c7a5', '#b56a9a'];
    const turned = [...goods.slice(look % 6), ...goods.slice(0, look % 6)];
    for (const [row, colors] of [turned.slice(0, 3), turned.slice(3)].entries()) {
      const top = y - 22 + row * 8;
      for (const [i, color] of colors.entries()) {
        canvas.plate(x + 2 + i * 10, top, 10, 7, pale, toned(pale, 0.5));
        for (const [at, down] of [[2, 2], [5, 1], [7, 3], [4, 4]]) canvas.rect(x + 2 + i * 10 + at - 1, top + down, 2, 2, toned(color, at > 4 ? 1.2 : 1));
      }
    }
  },
  tub: (canvas, x, y, { white }) => {
    canvas.box(x, y, 20, 32, 7, white);
    const head = y - 39;
    canvas.plate(x + 3, head + 3, 14, 26, '#7cc0de', toned(white, 0.6));
    for (const [at, row] of [[6, 9], [8, 17], [5, 22]]) canvas.rect(x + at, head + row, 5, 1, '#c8ecf8');
    canvas.rect(x + 9, head + 1, 3, 4, '#aab6bc');
  },
  woodTub: (canvas, x, y, { wood, metal }) => {
    const top = canvas.barrel(x + 12, y, 12, 9, toned(wood, 1.1), '#7cc0de');
    for (const row of [5, 9]) canvas.rect(x + 1, y - row, 23, 1, toned(metal, 0.55));
    for (const [at, row] of [[7, -1], [13, 2], [11, -3]]) canvas.rect(x + at, top + row, 5, 1, '#c8ecf8');
    canvas.rect(x + 2, top - 4, 7, 2, '#efe7d6');
  },
  toilet: (canvas, x, y, { white }) => {
    canvas.box(x, y - 10, 13, 4, 9, white);
    canvas.disc(x + 6, y - 6, 6.4, 5.8, canvas.ink);
    canvas.disc(x + 6, y - 6, 5.4, 4.8, toned(white, 1.3));
    canvas.disc(x + 6, y - 6, 3.4, 2.8, '#a9c6d4');
    canvas.rect(x + 3, y - 1, 7, 2, toned(white, 0.8));
  },
  basin: (canvas, x, y, { white, wood }) => {
    canvas.plate(x, y - 35, 16, 14, '#cfe6ee', '#7f98a3');
    for (let at = 0; at < 8; at++) canvas.dot(x + 4 + at, y - 25 - at, '#ffffff');
    const { top } = canvas.box(x, y, 16, 8, 10, wood, { top: toned(white, 1.3) });
    canvas.disc(x + 8, top + 3, 5, 2.6, '#a9c6d4');
    canvas.rect(x + 7, top - 1, 2, 3, '#8b979d');
  },
  washstand: (canvas, x, y, { wood }) => {
    const { top } = canvas.box(x, y, 14, 8, 9, wood);
    canvas.disc(x + 7, top + 3, 5, 3, canvas.ink);
    canvas.disc(x + 7, top + 3, 4, 2.2, '#dfe9ee');
    canvas.disc(x + 7, top + 3, 2.6, 1.3, '#7fb9d6');
  },
  washer: (canvas, x, y, { white }) => {
    const { front } = canvas.box(x, y, 16, 9, 15, white);
    canvas.disc(x + 8, front + 8, 5, 5, '#7f8a91');
    canvas.disc(x + 8, front + 8, 3.6, 3.6, '#3c6f8e');
    canvas.rect(x + 2, front, 5, 2, '#8fb0c0');
  },
  console: (canvas, x, y, { metal, signal }) => {
    const { front, top } = canvas.box(x, y, 40, 9, 10, toned(metal, 0.85));
    canvas.plate(x + 1, top - 14, 38, 17, '#1c242c');
    [signal, '#4fae6a', '#d09a3c'].forEach((color, i) => readout(canvas, x + 3 + i * 12, top - 12, 11, 12, color));
    for (let at = 3; at < 37; at += 3) canvas.dot(x + at, top + 5, LIGHTS[Math.floor(hash(at, x, 1) * 4)]);
    canvas.rect(x + 3, front + 4, 34, 1, toned(metal, 0.5));
  },
  rack: (canvas, x, y, { metal, signal }) => {
    const { front } = canvas.box(x, y, 16, 6, 26, toned(metal, 0.55));
    for (let unit = 0; unit < 6; unit++) {
      canvas.rect(x + 2, front + 1 + unit * 4, 12, 3, '#262e36');
      canvas.dot(x + 4, front + 2 + unit * 4, unit % 2 ? LIGHTS[1] : lit(toned(signal, 1.4)));
      canvas.dot(x + 6, front + 2 + unit * 4, LIGHTS[2]);
      canvas.rect(x + 9, front + 2 + unit * 4, 4, 1, '#5d6a76');
    }
  },
  core: (canvas, x, y, { metal, signal }) => {
    const top = canvas.barrel(x + 15, y, 15, 7, metal, toned(metal, 0.75));
    canvas.disc(x + 15, top, 10, 6, canvas.ink);
    for (let up = 0; up < 20; up++) {
      const half = 6 - Math.round(1.4 * Math.abs(up % 10 - 5) / 5);
      canvas.rect(x + 15 - half, top - up, half * 2, 1, lit(signal));
      canvas.rect(x + 17 - half, top - up, half * 2 - 6, 1, lit(toned(signal, 1.8)));
      canvas.dot(x + 14 - half, top - up, canvas.ink);
      canvas.dot(x + 15 + half, top - up, canvas.ink);
    }
    canvas.disc(x + 15, top - 21, 9, 5, canvas.ink);
    canvas.disc(x + 15, top - 22, 8, 4, toned(metal, 1.3));
    canvas.disc(x + 15, top - 22, 4, 2, toned(metal, 0.75));
    canvas.glow(x + 15, top - 4, 36, signal, 0.28);
  },
  boiler: (canvas, x, y, paint) => {
    const { metal, trim, fire } = paint;
    canvas.box(x, y, 34, 14, 22, toned(trim, 0.85), { top: toned(trim, 1.1) });
    for (const at of [3, 16, 30]) canvas.rect(x + at, y - 21, 1, 20, toned(trim, 0.5));
    for (let at = 3; at < 32; at += 5) canvas.dot(x + at, y - 20, toned(trim, 1.6));
    canvas.plate(x + 6, y - 11, 12, 9, '#1d1210', toned(metal, 0.5));
    flames(canvas, x + 7, y - 3, 10, 5, paint);
    canvas.disc(x + 24, y - 14, 3.4, 3.4, '#f4efe4');
    canvas.rect(x + 24, y - 16, 1, 3, '#c9574b');
    for (const at of [5, 24]) canvas.plate(x + at, y - 50, 6, 18, toned(trim, 0.95));
    canvas.glow(x + 12, y, 16, fire[1], 0.24);
  },
  generator: (canvas, x, y, { metal, trim }) => {
    const { front } = canvas.box(x, y, 36, 14, 14, metal);
    for (let at = 4; at < 20; at += 3) canvas.rect(x + at, front + 2, 2, 9, toned(metal, 0.45));
    canvas.rect(x + 23, front + 2, 9, 5, '#262e36');
    for (const [i, color] of LIGHTS.slice(0, 3).entries()) canvas.dot(x + 25 + i * 2, front + 4, color);
    canvas.rect(x + 23, front + 9, 9, 2, trim);
    for (const at of [8, 22]) canvas.disc(x + at, y - 21, 5, 3.4, toned(metal, 0.5));
    for (const at of [8, 22]) canvas.disc(x + at, y - 21, 3, 2, toned(metal, 1.3));
  },
  forge: (canvas, x, y, paint) => {
    const { top } = canvas.box(x, y, 34, 12, 12, paint.stone, { front: paint.stone });
    courses(canvas, x, y - 12, 34, 11, paint.stone);
    canvas.rect(x + 5, top + 1, 24, 8, '#3a1c14');
    for (let at = 0; at < 24; at++) for (let row = 0; row < 8; row++) canvas.dot(x + 5 + at, top + 1 + row, lit(paint.fire[Math.floor(hash(at, row, 3) * 3)]), 0.85);
    flames(canvas, x + 11, top + 5, 12, 5, paint);
    canvas.plate(x + 2, y - 35, 30, 7, toned(paint.stone, 0.8));
    canvas.rect(x + 3, y - 34, 28, 1, paint.stone);
    canvas.glow(x + 17, top + 6, 26, paint.fire[1], 0.28);
  },
  anvil: (canvas, x, y, { metal, wood }) => {
    canvas.barrel(x + 7, y, 6, 4, wood);
    canvas.plate(x + 3, y - 11, 9, 5, toned(metal, 0.7));
    canvas.plate(x, y - 15, 15, 5, metal);
    canvas.rect(x + 1, y - 14, 13, 1, toned(metal, 1.5));
  },
  workbench: (canvas, x, y, { wood, metal }, look) => {
    const { top } = canvas.box(x, y, 36, 12, 9, wood);
    canvas.rect(x + 3, y - 7, 30, 6, toned(wood, 0.45));
    if (look % 2 === 1) {
      canvas.disc(x + 8, top + 5, 4, 3, toned(metal, 0.6));
      canvas.disc(x + 8, top + 5, 2, 1.5, toned(metal, 1.3));
      canvas.plate(x + 15, top + 2, 8, 6, '#b5533c');
      canvas.rect(x + 17, top + 1, 4, 1, toned(metal, 1.4));
      canvas.rect(x + 26, top + 3, 6, 1, toned(metal, 1.4));
      canvas.rect(x + 27, top + 6, 5, 1, toned(wood, 1.7));
      return;
    }
    canvas.plate(x + 3, top + 2, 7, 6, metal);
    canvas.rect(x + 13, top + 3, 9, 1, toned(metal, 1.4));
    canvas.rect(x + 20, top + 2, 2, 3, toned(metal, 0.6));
    canvas.rect(x + 25, top + 5, 7, 2, '#c9574b');
    canvas.rect(x + 14, top + 6, 6, 2, toned(wood, 1.6));
  },
  labBench: (canvas, x, y, { white, wood, signal, hasCandles }) => {
    const color = hasCandles ? wood : white;
    const { front, top } = canvas.box(x, y, 42, 11, 10, color);
    for (const at of [14, 28]) canvas.rect(x + at, front, 1, 8, toned(color, 0.6));
    for (const [at, brew] of [[6, '#63b85a'], [14, '#c9574b'], [21, signal], [34, '#b56ad0']] as const) {
      canvas.rect(x + at, top - 2, 2, 4, '#dfeaf0');
      canvas.disc(x + at, top + 4, 3, 2.4, toned(brew, 0.7));
      canvas.disc(x + at, top + 4, 2, 1.5, brew);
    }
    canvas.rect(x + 26, top + 1, 4, 6, '#3c4650');
  },
  board: (canvas, x, y, { wood }) => {
    canvas.plate(x, y - 20, 54, 20, '#2f4f40', wood);
    canvas.rect(x + 1, y - 2, 52, 2, toned(wood, 1.2));
    for (const [at, row, long] of [[5, 15, 16], [5, 11, 22], [5, 7, 12], [34, 14, 13], [36, 10, 9]]) canvas.rect(x + at, y - row, long, 1, '#d8e4dc', 0.8);
    canvas.rect(x + 42, y - 3, 4, 1, '#ffffff');
  },
  screens: (canvas, x, y, { metal, signal }) => {
    canvas.plate(x, y - 22, 56, 20, '#1c242c', toned(metal, 0.5));
    [signal, '#4fae6a', signal].forEach((color, i) => readout(canvas, x + 2 + i * 18, y - 20, 16, 16, color));
    canvas.glow(x + 28, y - 8, 30, signal, 0.14);
  },
  television: (canvas, x, y, { wood, signal }, look) => {
    const { front, top } = canvas.box(x, y, 42, 8, 8, wood);
    canvas.rect(x + 21, front, 1, 6, canvas.ink);
    canvas.plate(x + 5, top - 17, 32, 21, '#1b2026');
    canvas.rect(x + 8, top - 14, 26, 14, lit(toned(signal, 0.75), 0.5));
    canvas.rect(x + 8, top - 4, 26, 4, lit(byLook(['#5f9a52', '#3f6f9a', '#b07a3c'], look), 0.5));
    canvas.disc(x + byLook([26, 14, 20], look), top - 10, 3, 3, lit('#ffe9a0'));
  },
  suit: (canvas, x, y, { metal, white, trim }) => {
    canvas.box(x, y, 16, 5, 25, toned(metal, 0.6), { front: '#2c353e' });
    canvas.disc(x + 8, y - 18, 4.4, 4.4, canvas.ink);
    canvas.disc(x + 8, y - 18, 3.6, 3.6, white);
    canvas.rect(x + 6, y - 20, 5, 3, trim);
    canvas.rect(x + 4, y - 14, 9, 8, white);
    for (const at of [2, 13]) canvas.rect(x + at, y - 13, 2, 6, toned(white, 0.8));
    canvas.rect(x + 6, y - 12, 5, 3, '#c9574b');
    for (const at of [5, 9]) canvas.rect(x + at, y - 6, 3, 5, toned(white, 0.85));
  },
  growing: (canvas, x, y, { white, leaf }) => {
    canvas.box(x, y, 24, 9, 9, white);
    for (let at = 4; at < 22; at += 5) {
      canvas.disc(x + at, y - 16, 3, 3, toned(leaf, 0.5));
      canvas.disc(x + at, y - 17, 2, 2, leaf);
      canvas.dot(x + at - 1, y - 18, toned(leaf, 1.5));
    }
    canvas.rect(x + 2, y - 27, 20, 2, lit('#e39aff'));
    canvas.glow(x + 12, y - 20, 14, '#e9b3ff', 0.28);
  },
} satisfies Record<string, Drawing>;
