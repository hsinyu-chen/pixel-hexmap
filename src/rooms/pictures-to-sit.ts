import { byLook, type Paint } from './paint.js';
import { candle, clothFor, type Drawing } from './pictures-to-keep.js';
import { lit, toned, type Color, type RoomCanvas } from './room-canvas.js';

function plate(canvas: RoomCanvas, x: number, y: number, food: Color): void {
  canvas.disc(x, y, 3, 2, '#efe7d6');
  canvas.disc(x, y, 1.6, 1, food);
}

export function mug(canvas: RoomCanvas, x: number, y: number): void {
  canvas.rect(x, y - 3, 3, 4, '#b98243');
  canvas.rect(x, y - 3, 3, 1, '#fff7e0');
  canvas.dot(x + 3, y - 2, '#7a5230');
}

/** A back or the arms of a seat, which stand up from `y`. */
function upright(canvas: RoomCanvas, x: number, y: number, width: number, high: number, color: Color): void {
  canvas.plate(x, y - high, width, high, color);
  canvas.rect(x + 1, y - high + 1, width - 2, 1, toned(color, 1.4));
}

/** A seat with a cushion in some looks. */
function seat(canvas: RoomCanvas, x: number, y: number, paint: Paint, look: number): void {
  canvas.box(x, y, 11, 8, 5, paint.wood);
  if (look % 2 === 1) canvas.rect(x + 2, y - 11, 7, 4, clothFor(paint, look));
}

/** A chair from the side: it faces the east, or else the west. */
function chairAside(canvas: RoomCanvas, x: number, y: number, paint: Paint, look: number, isEast: boolean): void {
  canvas.box(x, y, 10, 8, 5, paint.wood);
  if (look % 2 === 1) canvas.rect(x + (isEast ? 4 : 2), y - 11, 4, 5, clothFor(paint, look));
  upright(canvas, x + (isEast ? 0 : 7), y - 3, 3, 14, toned(paint.wood, 0.95));
}

function bottle(canvas: RoomCanvas, x: number, y: number, color: Color): void {
  canvas.rect(x, y - 4, 3, 5, color);
  canvas.rect(x + 1, y - 7, 1, 3, color);
}

/** An open book. */
function book(canvas: RoomCanvas, x: number, y: number): void {
  canvas.rect(x, y, 9, 5, '#f1e8d2');
  canvas.rect(x + 4, y, 1, 5, '#c4b594');
  for (const at of [1, 6]) canvas.rect(x + at, y + 2, 2, 1, '#a08f6e');
}

function legs(canvas: RoomCanvas, x: number, y: number, width: number): void {
  for (const at of [3, width - 5]) canvas.rect(x + at, y - 5, 2, 4, canvas.ink);
}

function screen(canvas: RoomCanvas, x: number, y: number, { signal }: Paint): void {
  canvas.plate(x, y, 19, 14, '#20262c');
  canvas.rect(x + 2, y + 2, 15, 9, lit(toned(signal, 0.7), 0.5));
  canvas.rect(x + 4, y + 4, 7, 1, lit(toned(signal, 1.7)));
  canvas.rect(x + 4, y + 6, 9, 1, lit(toned(signal, 1.7)));
}

export const SITTING = {
  stool: (canvas, x, y, { wood }) => void canvas.barrel(x + 4, y, 4, 4, wood),
  chair: (canvas, x, y, paint, look) => {
    const { wood } = paint;
    upright(canvas, x, y - 12, 11, 9, toned(wood, 0.95));
    seat(canvas, x, y, paint, look);
    canvas.rect(x + 2, y - 17, 7, 1, toned(wood, 0.55));
  },
  chairBack: (canvas, x, y, paint, look) => {
    const { wood } = paint;
    seat(canvas, x, y, paint, look);
    upright(canvas, x, y - 3, 11, 12, toned(wood, 0.9));
    canvas.rect(x + 2, y - 11, 7, 1, toned(wood, 0.55));
  },
  chairEast: (canvas, x, y, paint, look) => chairAside(canvas, x, y, paint, look, true),
  chairWest: (canvas, x, y, paint, look) => chairAside(canvas, x, y, paint, look, false),
  cushion: (canvas, x, y, paint, look) => {
    const { trim } = paint;
    const color = clothFor(paint, look + 1);
    canvas.shade(x + 1, y, 11, 1);
    canvas.plate(x, y - 9, 11, 9, color);
    canvas.rect(x + 1, y - 3, 9, 2, toned(color, 0.7));
    canvas.rect(x + 4, y - 7, 3, 2, color === trim ? paint.linen : trim);
  },
  bench: (canvas, x, y, { wood }) => void canvas.box(x, y, 34, 4, 4, wood),
  sofa: (canvas, x, y, paint, look) => {
    const { trim, linen } = paint;
    const cloth = clothFor(paint, look);
    const pillowed = cloth === trim ? linen : trim;
    upright(canvas, x, y - 16, 46, 11, toned(cloth, 0.9));
    canvas.box(x, y, 46, 12, 6, cloth);
    canvas.rect(x + 23, y - 17, 1, 12, toned(cloth, 0.65));
    for (const at of [0, 39]) upright(canvas, x + at, y, 7, 21, toned(cloth, 1.05));
    const form = byLook(['one', 'two', 'throw'] as const, look, 6);
    if (form !== 'throw') canvas.plate(x + 9, y - 20, 8, 7, pillowed, toned(pillowed, 0.7));
    if (form === 'two') canvas.plate(x + 29, y - 20, 8, 7, pillowed, toned(pillowed, 0.7));
    if (form === 'throw') {
      canvas.rect(x + 27, y - 26, 10, 24, pillowed);
      for (let row = 2; row < 24; row += 5) canvas.rect(x + 27, y - 26 + row, 10, 1, toned(pillowed, 0.75));
    }
  },
  sofaBack: (canvas, x, y, paint, look) => {
    const { trim, linen } = paint;
    const cloth = clothFor(paint, look);
    const pillowed = cloth === trim ? linen : trim;
    canvas.rect(x + 1, y - 19, 44, 12, toned(cloth, 1.15));
    const form = byLook(['one', 'two', 'throw'] as const, look, 6);
    if (form !== 'throw') canvas.plate(x + 9, y - 18, 8, 7, pillowed, toned(pillowed, 0.7));
    if (form === 'two') canvas.plate(x + 29, y - 18, 8, 7, pillowed, toned(pillowed, 0.7));
    for (const at of [0, 39]) upright(canvas, x + at, y, 7, 20, toned(cloth, 1.05));
    canvas.shade(x + 1, y, 46, 2);
    upright(canvas, x, y, 46, 12, toned(cloth, 0.85));
    canvas.rect(x + 23, y - 10, 1, 9, toned(cloth, 0.6));
    if (form === 'throw') {
      canvas.rect(x + 27, y - 12, 10, 9, pillowed);
      for (let row = 1; row < 9; row += 4) canvas.rect(x + 27, y - 12 + row, 10, 1, toned(pillowed, 0.75));
    }
  },
  cornerSofa: (canvas, x, y, paint, look) => {
    const { trim, linen } = paint;
    const cloth = clothFor(paint, look);
    const pillowed = cloth === trim ? linen : trim;
    const isWest = look % 2 === 0;
    const wing = x + (isWest ? 0 : 44);
    const back = y - 22;
    upright(canvas, x, back - 16, 60, 11, toned(cloth, 0.9));
    canvas.box(x, back, 60, 12, 6, cloth);
    canvas.box(wing, y, 16, 28, 6, cloth);
    canvas.rect(wing + 1, back - 17, 14, 14, toned(cloth, 1.18));
    upright(canvas, isWest ? x : x + 53, y - 6, 7, 43, toned(cloth, 1.05));
    upright(canvas, isWest ? x + 53 : x, back, 7, 21, toned(cloth, 1.05));
    for (const at of [22, 37]) canvas.rect(x + at, back - 17, 1, 11, toned(cloth, 0.65));
    canvas.rect(isWest ? wing + 7 : wing + 1, y - 20, 8, 1, toned(cloth, 0.65));
    canvas.plate(x + 26, back - 20, 8, 7, pillowed, toned(pillowed, 0.7));
    if (look % 3 > 0) canvas.plate(isWest ? x + 7 : x + 45, back - 18, 8, 7, pillowed, toned(pillowed, 0.7));
  },
  armchairBack: (canvas, x, y, paint, look) => {
    const color = clothFor(paint, look + look % 2);
    canvas.rect(x + 1, y - 17, 18, 11, toned(color, 1.15));
    for (const at of [0, 15]) upright(canvas, x + at, y, 5, 18, toned(color, 1.05));
    canvas.shade(x + 1, y, 20, 2);
    upright(canvas, x, y, 20, 11, toned(color, 0.85));
  },
  armchair: (canvas, x, y, paint, look) => {
    const color = clothFor(paint, look + look % 2);
    upright(canvas, x, y - 14, 20, 10, toned(color, 0.9));
    canvas.box(x, y, 20, 10, 6, color);
    for (const at of [0, 15]) upright(canvas, x + at, y, 5, 19, toned(color, 1.05));
  },
  swivel: (canvas, x, y, paint, look) => {
    const color = clothFor(paint, look + 1);
    canvas.barrel(x + 6, y, 6, 5, toned(color, 0.8));
    upright(canvas, x + 1, y + 1, 11, 10, color);
  },
  deckChair: (canvas, x, y, paint, look) => {
    canvas.box(x, y, 13, 18, 4, '#f4efe4');
    for (const at of [1, 5, 9]) canvas.rect(x + at, y - 21, 2, 17, clothFor(paint, look));
  },
  roundTable: (canvas, x, y, paint, look) => {
    const top = canvas.barrel(x + 11, y, 11, 7, paint.wood);
    canvas.disc(x + 11, top, 8, 4, toned(paint.wood, 1.27));
    const laid = byLook(['meal', 'cards', 'book', 'bottle'] as const, look);
    if (laid === 'cards') {
      for (const [at, row] of [[5, -2], [13, -1], [9, 2]]) canvas.rect(x + at, top + row, 3, 2, '#f7f1e2');
      for (const [at, row] of [[10, -1], [11, 0], [17, 1]]) canvas.dot(x + at, top + row, '#e8c468');
      return mug(canvas, x + 5, top + 2);
    }
    if (laid === 'book') book(canvas, x + 6, top - 1);
    else plate(canvas, x + 6, top, byLook(['#b5533c', '#d9a441', '#7ea35a'], look, 4));
    if (laid === 'bottle') {
      bottle(canvas, x + 11, top + 1, '#3f7a5c');
      return mug(canvas, x + 15, top + 2);
    }
    if (laid === 'meal') mug(canvas, x + 14, top + 1);
    candle(canvas, x + (laid === 'book' ? 17 : 10), top - 2, paint);
  },
  longTable: (canvas, x, y, paint, look) => {
    const { top } = canvas.box(x, y, 42, 13, 7, paint.wood);
    canvas.rect(x + 1, top + 6, 40, 1, paint.wood);
    legs(canvas, x, y, 42);
    const laid = byLook(['meal', 'feast', 'runner'] as const, look);
    if (laid === 'runner') canvas.rect(x + 1, top + 4, 40, 5, clothFor(paint, look));
    candle(canvas, x + 20, top + 7, paint);
    if (laid === 'feast') {
      canvas.disc(x + 11, top + 5, 6, 3.2, '#efe7d6');
      canvas.disc(x + 11, top + 4, 4, 2.4, '#b9713a');
      canvas.disc(x + 31, top + 6, 3.4, 2.4, '#8a5a34');
      for (const [at, row, color] of [[29, 5, '#c9574b'], [31, 4, '#7ea35a'], [32, 6, '#e0b04a']] as const) canvas.rect(x + at, top + row, 2, 2, color);
      return mug(canvas, x + 36, top + 9);
    }
    plate(canvas, x + 8, top + 5, '#b5533c');
    mug(canvas, x + 14, top + 8);
    plate(canvas, x + 28, top + 6, '#d9a441');
    mug(canvas, x + 34, top + 5);
  },
  diningTable: (canvas, x, y, paint, look) => {
    const { top } = canvas.box(x, y, 32, 16, 7, byLook([paint.pale, paint.white, paint.wood], look, 3));
    legs(canvas, x, y, 32);
    const laid = byLook(['flowers', 'fruit', 'cloth'] as const, look);
    if (laid === 'cloth') canvas.rect(x + 11, top, 10, 15, clothFor(paint, look));
    for (const [at, row, food] of [[9, 6, '#d8e3e8'], [23, 9, '#e0b04a']] as const) {
      canvas.disc(x + at, top + row, 4, 2.8, '#ffffff');
      canvas.disc(x + at, top + row, 2.4, 1.4, food);
    }
    if (laid === 'fruit') {
      canvas.disc(x + 16, top + 6, 3.4, 2.4, '#6b8fa8');
      for (const [at, row, color] of [[14, 4, '#c9574b'], [16, 3, '#e0b04a'], [17, 5, '#7ea35a']] as const) canvas.rect(x + at, top + row, 2, 2, color);
      return;
    }
    canvas.rect(x + 15, top + 3, 3, 4, '#6f9fbf');
    for (const at of [15, 17]) canvas.dot(x + at, top + 1, byLook([['#c9574b', '#e0b04a'], ['#e39aa4', '#ffffff'], ['#8f7ac0', '#ffe27a']], look, 3)[(at - 15) / 2]);
    canvas.dot(x + 16, top + 2, '#4b9150');
  },
  lowTable: (canvas, x, y, { wood, dark, pale, leaf }, look) => {
    const { top } = canvas.box(x, y, 28, 11, 5, byLook([wood, dark, pale], look, 3));
    const laid = byLook(['paper', 'chess', 'plant'] as const, look);
    if (laid === 'chess') {
      for (let row = 0; row < 4; row++) for (let at = 0; at < 4; at++) canvas.rect(x + 10 + at * 2, top + 1 + row * 2, 2, 2, (row + at) % 2 ? '#3a2a22' : '#f0e4cc');
      for (const [at, color] of [[11, '#c9574b'], [14, '#f8f4ea'], [16, '#c9574b']] as const) canvas.rect(x + at, top + 2 + at % 3, 1, 2, color);
      return;
    }
    if (laid === 'plant') {
      canvas.rect(x + 5, top + 4, 4, 3, '#f4efe4');
      canvas.disc(x + 6, top + 2, 3.2, 2.4, toned(leaf, 0.6));
      canvas.disc(x + 6, top + 1, 2.2, 1.6, leaf);
      return book(canvas, x + 14, top + 3);
    }
    canvas.rect(x + 5, top + 3, 8, 5, '#f4efe4');
    canvas.rect(x + 9, top + 3, 1, 5, '#c9c0b0');
    canvas.rect(x + 19, top + 3, 3, 4, '#c9574b');
    canvas.rect(x + 19, top + 3, 3, 1, '#5a3422');
  },
  teaTable: (canvas, x, y, { dark, trim }, look) => {
    const { top } = canvas.box(x, y, 26, 14, 5, dark);
    canvas.frame(x + 2, top + 1, 22, 11, toned(dark, 1.45));
    if (look % 3 === 2) {
      canvas.plate(x + 8, top + 2, 11, 9, '#d9b26a', toned(dark, 1.2));
      for (const at of [10, 13, 16]) {
        canvas.rect(x + at, top + 3, 1, 7, '#a07c3e');
        canvas.rect(x + 9, top + at - 6, 9, 1, '#a07c3e');
      }
      for (const [at, row, color] of [[10, 4, '#26221f'], [13, 7, '#26221f'], [13, 4, '#ffffff'], [16, 7, '#ffffff']] as const) canvas.dot(x + at, top + row, color);
      return;
    }
    canvas.disc(x + 13, top + 6, 3.4, 2.6, '#7fa6a0');
    canvas.rect(x + 16, top + 5, 2, 1, '#7fa6a0');
    canvas.rect(x + 12, top + 3, 2, 1, trim);
    for (const [at, row] of [[6, 4], [19, 9], [7, 9]]) canvas.disc(x + at, top + row, 1.6, 1.2, '#eef2ec');
  },
  meetingTable: (canvas, x, y, { wood }, look) => {
    const { top } = canvas.box(x, y, 56, 20, 7, wood);
    canvas.frame(x + 3, top + 2, 50, 15, toned(wood, 1.05));
    legs(canvas, x, y, 56);
    if (look % 2 === 1) {
      canvas.plate(x + 15, top + 3, 27, 13, '#e6d6ae', '#a08a5c');
      canvas.disc(x + 23, top + 8, 4, 3, '#9fbf86');
      canvas.disc(x + 34, top + 10, 5, 3, '#9fbf86');
      canvas.rect(x + 27, top + 5, 2, 9, '#7fb0c9');
      for (const [at, row] of [[22, 7], [35, 9], [31, 6]]) canvas.rect(x + at, top + row, 2, 2, '#c9574b');
      return mug(canvas, x + 47, top + 10);
    }
    for (const [at, row] of [[8, 4], [24, 11], [40, 4]]) {
      canvas.rect(x + at, top + row, 8, 5, '#f4efe4');
      canvas.rect(x + at + 2, top + row + 1, 4, 1, '#a59c8c');
    }
    canvas.rect(x + 34, top + 10, 2, 4, '#6f9fbf');
  },
  banquetTable: (canvas, x, y, paint, look) => {
    const { top } = canvas.box(x, y, 92, 16, 7, paint.wood);
    legs(canvas, x, y, 92);
    canvas.rect(x + 45, y - 5, 2, 4, canvas.ink);
    const isLaid = look % 3 > 0;
    if (isLaid) canvas.rect(x + 1, top + 5, 90, 6, clothFor(paint, look));
    for (const at of [22, 68]) candle(canvas, x + at, top + 8, paint);
    for (const at of [7, 32, 55, 79]) {
      plate(canvas, x + at, top + 3, byLook(['#b5533c', '#d9a441', '#7ea35a'], look + at));
      mug(canvas, x + at + 6, top + 13);
    }
    canvas.disc(x + 45, top + 7, 6, 3.4, '#efe7d6');
    canvas.disc(x + 45, top + 6, 4, 2.4, byLook(['#b9713a', '#c9574b', '#e0b04a'], look));
  },
  desk: (canvas, x, y, paint, look) => {
    const { top } = canvas.box(x, y, 34, 12, 9, paint.wood);
    canvas.rect(x + 23, y - 8, 9, 6, toned(paint.wood, 0.7));
    canvas.rect(x + 26, y - 6, 3, 1, '#e8c468');
    const laid = byLook(['book', 'papers', 'map'] as const, look);
    if (laid === 'papers') {
      for (const [at, row] of [[8, 4], [11, 2], [14, 5]]) canvas.plate(x + at, top + row, 8, 5, '#f6f0e0', '#c4b594');
      canvas.rect(x + 19, top + 6, 2, 2, '#c9574b');
    } else {
      canvas.rect(x + 9, top + 3, 13, 7, laid === 'map' ? '#e6d6ae' : '#f1e8d2');
      if (laid === 'map') {
        canvas.disc(x + 13, top + 6, 2.6, 1.8, '#9fbf86');
        canvas.rect(x + 17, top + 4, 1, 5, '#7fb0c9');
        canvas.rect(x + 19, top + 7, 2, 2, '#c9574b');
      } else {
        canvas.rect(x + 15, top + 3, 1, 7, '#c4b594');
        for (const row of [5, 7]) canvas.rect(x + 10, top + row, 4, 1, '#a08f6e');
      }
    }
    canvas.rect(x + 25, top + 6, 3, 3, '#33405a');
    canvas.rect(x + 27, top + 2, 1, 4, '#f4f0e6');
    candle(canvas, x + 4, top + 6, paint);
  },
  computer: (canvas, x, y, paint, look) => {
    const wood = byLook([paint.wood, paint.white, paint.dark], look);
    const { top } = canvas.box(x, y, 34, 12, 9, wood);
    canvas.rect(x + 23, y - 8, 9, 6, toned(wood, 0.7));
    screen(canvas, x + 7, top - 10, paint);
    canvas.rect(x + 8, top + 7, 15, 3, '#e4e0d8');
    canvas.rect(x + 26, top + 7, 3, 3, '#e4e0d8');
    if (look % 2 === 1) mug(canvas, x + 29, top + 4);
  },
  schoolDesk: (canvas, x, y, { pale }, look) => {
    const { top } = canvas.box(x, y, 18, 9, 8, pale);
    canvas.rect(x + 2, y - 6, 14, 5, toned(pale, 0.5));
    canvas.rect(x + 5, top + 2, 7, 4, byLook(['#f4efe4', '#8fb3cf', '#f4efe4', '#e0b9a0'], look));
    canvas.rect(x + 13, top + 2, 1, 4, byLook(['#c9574b', '#3f6f9a', '#e0b04a'], look));
  },
  lectern: (canvas, x, y, { dark, trim }) => {
    const { top, front } = canvas.box(x, y, 13, 6, 12, dark);
    canvas.rect(x + 2, top, 9, 4, '#f4efe4');
    canvas.rect(x + 6, top, 1, 4, '#c9c0b0');
    canvas.rect(x + 5, front + 3, 3, 3, trim);
  },
} satisfies Record<string, Drawing>;
