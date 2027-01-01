import { hash } from '../tile-noise.js';
import { byLook, type Paint } from './paint.js';
import { candle, clothFor, type Drawing } from './pictures-to-keep.js';
import { lit, toned, type Color, type RoomCanvas } from './room-canvas.js';

/** Strewn with dots, with stripes, or with something in its middle. */
function rug(canvas: RoomCanvas, x: number, y: number, [width, height]: readonly [number, number], paint: Paint, look: number): void {
  const color = clothFor(paint, look + 1);
  const trim = color === paint.trim ? paint.linen : paint.trim;
  const top = y - height;
  canvas.plate(x, top, width, height, color, toned(color, 0.6));
  canvas.frame(x + 2, top + 2, width - 4, height - 4, trim);
  const pattern = byLook(['dots', 'stripes', 'middle'] as const, look, 6);
  if (pattern === 'dots') for (let row = 5; row < height - 5; row += 5) for (let at = 5; at < width - 6; at += 6) canvas.rect(x + at + (row % 2 ? 3 : 0), top + row, 2, 2, toned(color, 1.3));
  if (pattern === 'stripes') for (let at = 5; at < width - 6; at += 7) canvas.rect(x + at, top + 4, 3, height - 8, toned(color, at % 2 ? 1.35 : 0.75));
  if (pattern === 'middle') {
    const [across, down] = [Math.round(width / 3), Math.round(height / 2) - 4];
    canvas.disc(x + width / 2, top + height / 2, across, down, toned(color, 0.7));
    canvas.disc(x + width / 2, top + height / 2, across - 2, down - 1.5, trim);
    canvas.disc(x + width / 2, top + height / 2, across - 4, Math.max(1, down - 3), toned(color, 1.25));
  }
  if (width >= height) for (let at = 1; at < height - 1; at += 2) for (const side of [x - 1, x + width]) canvas.dot(side, top + at, trim);
}

const [PANE, GLINT, HEADLIGHT, TAILLIGHT, TYRE] = ['#2d4150', '#7fa9c0', '#ffe9a0', '#d8412f', '#33393f'];

/** The cars that there are, by what they are for: a low one with two doors, one for a family, a van and one with a bed for loads. Each in its colours. */
const CARS = [
  { form: 'coupe', colors: ['#c8322e', '#e9ecee', '#c8322e', '#2f62b5'] },
  { form: 'sedan', colors: ['#5f8a8b', '#8f979f', '#e4e0d4', '#37485e'] },
  { form: 'coupe', colors: ['#3b4047', '#c8322e', '#e08a2c', '#c8322e'] },
  { form: 'van', colors: ['#e7e2d2', '#7fa2b8', '#d9a441', '#6f9a72'] },
  { form: 'pickup', colors: ['#a5493d', '#4d6a50', '#c9ccce', '#45597a'] },
] as const;

function carOf(look: number): { readonly form: typeof CARS[number]['form']; readonly color: string } {
  const { form, colors } = byLook(CARS, look);
  return { form, color: byLook(colors, look, CARS.length) };
}

/** A shape with an edge around it: for each row, how far it begins from the left and ends from the right. */
function hull(canvas: RoomCanvas, x: number, y: number, width: number, insets: readonly number[], color: Color): void {
  const isIn = (at: number, row: number) => row >= 0 && row < insets.length && at >= insets[row] && at < width - insets[row];
  for (const [row, inset] of insets.entries()) {
    for (let at = inset; at < width - inset; at++) canvas.dot(x + at, y + row, isIn(at - 1, row) && isIn(at + 1, row) && isIn(at, row - 1) && isIn(at, row + 1) ? color : canvas.ink);
  }
}

/** A car that faces south, or north with its back in front. */
function carAlong(canvas: RoomCanvas, x: number, y: number, look: number, isBack: boolean): void {
  const { form, color } = carOf(look);
  const [light, dark] = [toned(color, 1.15), toned(color, 0.75)];
  canvas.shade(x + 2, y, 34, 3);
  for (const at of [1, 27]) canvas.rect(x + at, y - 6, 6, 6, canvas.ink);
  // Rows are counted from the end that is farther north, and turned round for a car that faces there.
  const across = (from: number, row: number, width: number, high: number, tint: Color) => canvas.rect(x + from, isBack ? y - 4 - row - high + 1 : y - 50 + row, width, high, tint);
  const glass = (from: number, row: number, width: number, high: number) => {
    across(from, row, width, high, PANE);
    canvas.rect(x + from + 2, (isBack ? y - 4 - row - high + 1 : y - 50 + row) + 1, 7, 1, GLINT);
  };
  const ends = form === 'coupe' ? [5, 3, 2, 1] : form === 'sedan' ? [3, 1, 1] : [1];
  const middle = Array.from({ length: 47 - 2 * ends.length }, (_, row) => (form === 'coupe' && row > 13 && row < 27 ? 1 : 0));
  hull(canvas, x, y - 50, 34, [...ends, ...middle, ...[...ends].reverse()], color);
  canvas.rect(x + 3, y - 12, 28, 7, dark);
  if (form === 'coupe') {
    across(4, 2, 26, 2, toned(color, 0.55));
    glass(7, 7, 20, 5);
    across(6, 12, 22, 10, light);
    for (const at of [6, 27]) across(at, 12, 1, 10, toned(color, 0.55));
    glass(6, 22, 22, 6);
    for (const at of [10, 23]) across(at, 29, 1, 8, dark);
  } else if (form === 'sedan') {
    glass(6, 5, 22, 4);
    across(5, 9, 24, 14, light);
    glass(5, 23, 24, 7);
  } else if (form === 'van') {
    across(3, 3, 28, 31, light);
    for (const row of [8, 14, 20, 26]) across(5, row, 24, 1, dark);
    glass(4, 34, 26, 5);
  } else {
    across(3, 2, 28, 18, toned(color, 0.4));
    for (const row of [6, 10, 14]) across(4, row, 26, 1, toned(color, 0.6));
    across(6, 4, 9, 9, '#b98a55');
    across(7, 5, 7, 1, '#d8b07c');
    across(4, 21, 26, 11, light);
    glass(5, 32, 24, 5);
  }
  for (const at of [3, 26]) canvas.rect(x + at, y - 11, 5, form === 'coupe' ? 2 : 3, isBack ? TAILLIGHT : HEADLIGHT);
  if (isBack) canvas.rect(x + 12, y - 9, 10, 4, '#e4e0d4');
  else canvas.rect(x + (form === 'coupe' ? 9 : 11), y - 9, form === 'coupe' ? 16 : 12, 4, '#22272d');
}

/** A car from its side, facing east or west. */
function carAcross(canvas: RoomCanvas, x: number, y: number, look: number, isWest: boolean): void {
  const { form, color } = carOf(look);
  const [light, dark] = [toned(color, 1.15), toned(color, 0.78)];
  const at = (from: number, width: number) => x + (isWest ? 52 - from - width : from);
  const part = (from: number, up: number, width: number, high: number, tint: Color) => canvas.rect(at(from, width), y - up, width, high, tint);
  const panel = (from: number, up: number, width: number, high: number, tint: Color) => canvas.plate(at(from, width), y - up, width, high, tint);
  /** A roof from its back to its front, `high` above the body, with the glass that slopes down from it on all sides. */
  const cabin = (back: number, front: number, high: number, [behind, before]: readonly [number, number]) => {
    const foot = 15 + high;
    const slope = (far: number, long: number) => Math.round(far / long * high);
    for (let far = 1; far <= before; far++) part(front + far - 1, foot + 14 - slope(far, before), 1, 14, far < before ? PANE : canvas.ink);
    for (let far = 1; far <= behind; far++) part(back - far, foot + 14 - slope(far, behind), 1, 14, far < behind ? PANE : canvas.ink);
    for (let down = 0; down < high; down++) {
      const [left, right] = [Math.round(down / high * behind), Math.round(down / high * before)];
      part(back - left, foot - down, front - back + left + right, 1, PANE);
      for (const edge of [back - left, front + right - 1]) part(edge, foot - down, 1, 1, light);
    }
    part(Math.round((back + front) / 2), foot, 2, high, light);
    for (let far = 2; far < 5; far++) part(front + Math.min(far, before - 2), foot + 11 - slope(far, before), 1, 5, GLINT);
    panel(back, foot + 15, front - back, 16, light);
  };
  canvas.shade(x + 2, y, 51, 2);
  if (form === 'van') {
    panel(0, 20, 52, 17, color);
    for (let far = 1; far <= 4; far++) part(46 + far, 34 - far, 1, 15, far < 4 ? PANE : canvas.ink);
    panel(0, 35, 47, 16, light);
    for (const from of [9, 18, 27, 36]) part(from, 33, 1, 12, dark);
    for (const [from, width] of [[4, 11], [17, 11], [30, 9], [41, 8]]) part(from, 18, width, 6, PANE);
    part(1, 10, 50, 1, dark);
    part(29, 18, 1, 14, toned(color, 0.5));
  } else {
    const ends = form === 'coupe' ? [3, 1, 1] : form === 'sedan' ? [2, 1] : [0];
    hull(canvas, x, y - 30, 52, [...ends, ...Array.from({ length: 17 - 2 * ends.length }, () => 0), ...[...ends].reverse()], color);
    if (form === 'pickup') {
      part(1, 29, 26, 14, toned(color, 0.4));
      part(6, 27, 9, 9, '#b98a55');
      part(7, 26, 7, 1, '#d8b07c');
    }
    panel(0, 15, 52, 12, dark);
    if (form === 'coupe') cabin(17, 30, 4, [9, 8]);
    else if (form === 'sedan') cabin(13, 32, 5, [5, 6]);
    else cabin(28, 38, 5, [1, 5]);
    part(form === 'pickup' ? 27 : 24, 14, 1, 10, toned(color, 0.5));
    if (form === 'coupe') {
      part(0, 31, 2, 16, toned(color, 0.55));
      part(4, 5, 44, 1, '#22272d');
      part(34, 11, 2, 4, '#22272d');
      part(40, 27, 8, 1, dark);
      part(40, 19, 8, 1, dark);
    }
    part(form === 'pickup' ? 29 : 21, 12, 2, 1, toned(color, 1.4));
  }
  const wheels = form === 'coupe' ? [9, 41] : [10, 41];
  for (const from of wheels) {
    canvas.disc(at(from, 1), y - 5, 6, 6, toned(color, 0.5));
    canvas.disc(at(from, 1), y - 4, 5, 5, canvas.ink);
    canvas.disc(at(from, 1), y - 4, form === 'coupe' ? 3.2 : 2, form === 'coupe' ? 3.2 : 2, '#b9c1c8');
    if (form === 'coupe') canvas.disc(at(from, 1), y - 4, 1, 1, canvas.ink);
  }
  part(48, 13, 3, 2, HEADLIGHT);
  part(1, 13, 2, 3, TAILLIGHT);
}

function roverOf(paint: Paint, look: number): Paint {
  return { ...paint, metal: byLook([paint.metal, paint.white, paint.cloth], look) };
}

function roverAlong(canvas: RoomCanvas, x: number, y: number, { metal }: Paint): void {
  canvas.shade(x + 2, y, 36, 3);
  for (const at of [0, 30]) for (const row of [0, 18]) canvas.plate(x + at, y - row - 12, 6, 12, TYRE);
  canvas.plate(x + 4, y - 36, 28, 32, metal);
  canvas.rect(x + 5, y - 12, 26, 7, toned(metal, 0.7));
}

function roverAcross(canvas: RoomCanvas, x: number, y: number, { metal, trim, signal }: Paint, isWest: boolean): void {
  const at = (from: number, width: number) => x + (isWest ? 42 - from - width : from);
  canvas.shade(x + 2, y, 41, 2);
  canvas.plate(x, y - 32, 42, 21, metal);
  canvas.plate(x, y - 14, 42, 8, toned(metal, 0.7));
  canvas.plate(at(4, 16), y - 28, 16, 12, toned(metal, 0.85));
  canvas.rect(at(27, 9), y - 31, 9, 16, toned(signal, 0.45));
  canvas.rect(at(31, 3), y - 29, 3, 6, toned(signal, 1.3));
  canvas.rect(at(22, 3), y - 31, 3, 16, trim);
  for (const from of [7, 21, 35]) {
    canvas.disc(at(from, 1), y - 5, 5, 5, canvas.ink);
    canvas.disc(at(from, 1), y - 5, 3, 3, TYRE);
    canvas.disc(at(from, 1), y - 5, 1, 1, metal);
  }
  canvas.rect(at(39, 2), y - 12, 2, 3, HEADLIGHT);
  canvas.rect(at(1, 2), y - 12, 2, 3, TAILLIGHT);
}

function leaves(canvas: RoomCanvas, x: number, y: number, tufts: readonly (readonly [number, number])[], leaf: string, across = 3.4): void {
  for (const [at, up] of tufts) canvas.disc(x + at, y - up, across, across * 0.78, toned(leaf, 0.45));
  for (const [at, up] of tufts) {
    canvas.disc(x + at, y - up, across - 1.1, across * 0.78 - 1, leaf);
    canvas.dot(x + at - 1, y - up - 1, toned(leaf, 1.5));
  }
}

const BUSH = [[0, 21], [-4, 19], [4, 18], [-7, 15], [7, 14], [-3, 13], [3, 12], [-6, 10], [6, 10], [0, 15]] as const;
const CROWN = [[0, 40], [-7, 37], [7, 36], [-12, 31], [12, 30], [-5, 31], [5, 30], [-13, 24], [13, 24], [-7, 24], [7, 23], [0, 26], [-3, 19], [4, 19]] as const;

/** Hay, a crate, cabbages or sacks on a cart. */
function load(canvas: RoomCanvas, x: number, y: number, look: number, pale: string): void {
  const what = byLook(['hay', 'crate', 'cabbages', 'sacks'] as const, look);
  if (what === 'hay') canvas.disc(x, y, 5, 4, '#cdb585');
  if (what === 'crate') canvas.plate(x - 4, y - 5, 9, 9, pale);
  if (what === 'cabbages') for (const [at, row] of [[-3, -2], [2, -3], [-1, 1], [4, 1]]) canvas.disc(x + at, y + row, 2.2, 2, toned('#7ea35a', at > 0 ? 1.2 : 1));
  if (what === 'sacks') for (const at of [-2, 3]) {
    canvas.disc(x + at, y - 1, 3.2, 4, '#a98f5f');
    canvas.disc(x + at, y - 2, 2.2, 2.6, '#d9c59a');
  }
}

function wheel(canvas: RoomCanvas, x: number, y: number, across: number): void {
  canvas.disc(x, y, across, across, canvas.ink);
  canvas.disc(x, y, across - 2, across - 2, '#8b8f94');
}

export const SEEN = {
  rug: (canvas, x, y, paint, look) => rug(canvas, x, y, [48, 26], paint, look),
  runner: (canvas, x, y, paint, look) => rug(canvas, x, y, [72, 16], paint, look),
  plant: (canvas, x, y, { leaf, stone, white, hasCandles }, look) => {
    canvas.barrel(x + 7, y, 4, 5, byLook([hasCandles ? '#b5744f' : toned(stone, 1.2), toned(stone, 1.1), white], look, 4), '#4a3526');
    const form = byLook(['bush', 'blades', 'flowers', 'palm'] as const, look);
    if (form === 'blades') {
      for (const [at, high, lean] of [[7, 21, 0], [4, 17, -1], [10, 18, 1], [5, 13, -3], [10, 13, 3]]) {
        for (let up = 0; up < high; up++) canvas.rect(x + at + Math.round(lean * up / 6), y - 8 - up, up > high - 4 ? 1 : 2, 1, up % 4 ? leaf : toned(leaf, 1.4));
      }
      return;
    }
    if (form === 'palm') {
      canvas.rect(x + 7, y - 20, 2, 13, '#7a5a3c');
      for (const [side, drop] of [[-1, 0.5], [1, 0.5], [-1, 0.05], [1, 0.05], [-1, 1.1], [1, 1.1]]) {
        for (let far = 0; far < 8; far++) canvas.rect(x + 7 + side * far, y - 21 + Math.round(far * far * drop / 6 - far * (1 - drop) / 2), 2, 2, far % 2 ? leaf : toned(leaf, 0.7));
      }
      return;
    }
    leaves(canvas, x + 7, y, BUSH, leaf);
    if (form === 'flowers') for (const [at, up] of [[2, 20], [8, 23], [12, 18], [5, 15], [10, 13]]) canvas.rect(x + at, y - up, 2, 2, byLook(['#e86f8a', '#ffe27a', '#ffffff'], look, 4));
  },
  vase: (canvas, x, y, paint, look) => {
    const { white, leaf } = paint;
    const [color, band] = byLook([[white, paint.cloth], [paint.cloth, white], [paint.cloth2, paint.trim]] as const, look, 3);
    canvas.barrel(x + 4, y, 4, 7, color, toned(color, 0.6));
    canvas.rect(x + 1, y - 7, 7, 2, band);
    if (look % 3 === 2) {
      for (const [at, high] of [[2, 12], [4, 15], [6, 11]]) {
        canvas.rect(x + at, y - 9 - high, 1, high, '#8f7a50');
        canvas.rect(x + at, y - 11 - high, 2, 4, '#c9a86a');
      }
      return;
    }
    leaves(canvas, x + 4, y, [[0, 17], [-3, 14], [3, 15]], leaf, 2.6);
    for (const [at, up] of look % 3 ? [[1, 16], [5, 19], [7, 15]] : [[3, 20]]) canvas.rect(x + at, y - up, 2, 2, byLook(['#e39aa4', '#ffe27a', '#ffffff', '#b58fd0'], look, 15));
  },
  screen: (canvas, x, y, { dark, linen, leaf, trim }) => {
    canvas.shade(x + 1, y, 36, 2);
    for (const [i, at] of [0, 12, 24].entries()) {
      const foot = y - i % 2;
      canvas.plate(x + at, foot - 23, 12, 23, toned(linen, 0.98), dark);
      canvas.rect(x + at + 1, foot - 5, 10, 4, toned(dark, 1.15));
      canvas.rect(x + at + 5, foot - 18 + i, 1, 11, toned(leaf, 0.7));
      for (const [off, up] of [[3, 15], [7, 13], [4, 11]]) canvas.rect(x + at + off, foot - up - i, 2, 1, leaf);
    }
    canvas.disc(x + 30, y - 18, 2, 2, trim);
  },
  altar: (canvas, x, y, paint, look) => {
    const cloth = byLook([paint.cloth, paint.cloth2], look);
    const { top } = canvas.box(x, y, 36, 11, 12, paint.stone);
    canvas.rect(x + 11, top, 14, 10, cloth);
    canvas.rect(x + 11, y - 12, 14, 9, toned(cloth, 0.8));
    canvas.rect(x + 11, y - 4, 14, 1, paint.trim);
    canvas.rect(x + 15, top + 3, 6, 4, '#f4efe4');
    for (const at of [5, 29]) candle(canvas, x + at, top + 6, paint);
  },
  statue: (canvas, x, y, { stone }) => {
    canvas.box(x, y, 15, 9, 9, toned(stone, 0.9));
    const light = toned(stone, 1.35);
    canvas.plate(x + 3, y - 30, 9, 18, light);
    canvas.rect(x + 9, y - 29, 2, 16, toned(stone, 0.95));
    for (const at of [5, 7]) canvas.rect(x + at, y - 24, 1, 10, toned(stone, 1.05));
    canvas.disc(x + 7, y - 33, 3.6, 3.8, canvas.ink);
    canvas.disc(x + 7, y - 33, 2.6, 2.8, light);
  },
  candles: (canvas, x, y, paint) => {
    canvas.shade(x + 1, y, 11, 1);
    canvas.rect(x + 5, y - 14, 1, 14, paint.trim);
    canvas.rect(x + 2, y - 2, 7, 2, toned(paint.trim, 0.7));
    canvas.rect(x, y - 15, 11, 1, paint.trim);
    for (const at of [0, 4, 9]) candle(canvas, x + at, y - 16, paint);
  },
  burner: (canvas, x, y, { trim, fire }) => {
    for (const at of [2, 11]) canvas.rect(x + at, y - 4, 2, 4, toned(trim, 0.6));
    const top = canvas.barrel(x + 7, y - 2, 7, 6, toned(trim, 0.85), '#6b5a4a');
    for (const at of [5, 7, 9]) {
      canvas.rect(x + at, top - 5, 1, 5, '#c9574b');
      canvas.dot(x + at, top - 6, lit(fire[0]));
      for (let up = 8; up < 18; up += 2) canvas.dot(x + at + Math.round(hash(at, up, 1) * 2 - 1), top - up, '#ffffff', 0.35);
    }
  },
  lamp: (canvas, x, y, { dark, fire }) => {
    canvas.shade(x + 1, y, 9, 1);
    canvas.rect(x + 4, y - 18, 1, 18, dark);
    canvas.rect(x + 2, y - 2, 5, 2, dark);
    canvas.plate(x, y - 27, 9, 10, lit(toned(fire[0], 1.2)));
    canvas.glow(x + 4, y - 20, 16, fire[0], 0.24);
  },
  well: (canvas, x, y, { stone, wood }) => {
    const top = canvas.barrel(x + 12, y, 12, 9, stone);
    canvas.disc(x + 12, top, 8, 4.5, '#24414f');
    canvas.rect(x + 8, top + 1, 6, 1, '#6fb0c8');
    for (const at of [1, 21]) canvas.plate(x + at, top - 18, 3, 20, wood);
    canvas.plate(x - 2, top - 24, 29, 8, toned(wood, 0.8));
    canvas.rect(x - 1, top - 23, 27, 1, toned(wood, 1.3));
  },
  tree: (canvas, x, y, { leaf, wood }, look) => {
    canvas.disc(x + 7, y - 1, 13, 5, [20, 12, 24], 0.22);
    canvas.plate(x + 4, y - 16, 5, 16, toned(wood, 0.85));
    leaves(canvas, x + 6, y, CROWN, leaf, 5.4);
    const fruit = byLook([null, '#d9503f', '#f3b6c4'], look);
    if (fruit) for (const [at, up] of [[-7, 33], [2, 38], [13, 29], [6, 27], [-3, 24], [16, 23]]) canvas.rect(x + at, y - up, 2, 2, fruit);
  },
  planter: (canvas, x, y, { stone, leaf }) => {
    canvas.box(x, y, 30, 6, 6, stone);
    for (let at = 3; at < 28; at += 4) {
      leaves(canvas, x + at, y, [[0, 10 + at % 3]], leaf, 2.8);
      if (at % 8 < 4) canvas.dot(x + at, y - 12, ['#e86f8a', '#ffe27a', '#ffffff'][at % 3]);
    }
  },
  laundry: (canvas, x, y, { metal }, look) => {
    canvas.shade(x, y, 34, 2, 0.15);
    for (const at of [0, 33]) canvas.rect(x + at, y - 24, 2, 24, toned(metal, 0.8));
    canvas.rect(x, y - 24, 34, 1, canvas.ink);
    const [shirt, towel] = byLook([['#6a9fc4', '#e39aa4'], ['#d9a441', '#7ea88a'], ['#c9574b', '#8fa4c9']] as const, look);
    for (const [at, width, color] of [[3, 9, '#ffffff'], [14, 7, shirt], [23, 9, towel]] as const) canvas.plate(x + at, y - 23, width, 13, color, toned(color, 0.6));
  },
  stoneLamp: (canvas, x, y, { stone, fire }) => {
    canvas.box(x + 1, y, 9, 5, 2, stone);
    canvas.plate(x + 3, y - 12, 5, 8, stone);
    canvas.plate(x + 1, y - 18, 9, 7, toned(stone, 1.1));
    canvas.rect(x + 4, y - 16, 3, 3, lit(fire[0]));
    canvas.plate(x - 1, y - 22, 13, 5, toned(stone, 0.85));
    canvas.glow(x + 5, y - 15, 11, fire[0], 0.25);
  },
  cart: (canvas, x, y, { wood, pale }, look) => {
    const { top } = canvas.box(x + 3, y - 3, 28, 17, 6, wood);
    for (const row of [4, 8, 12]) canvas.rect(x + 4, top + row, 26, 1, toned(wood, 0.8));
    load(canvas, x + 11, top + 7, look, pale);
    load(canvas, x + 22, top + 7, look + 1, pale);
    for (const at of [5, 29]) wheel(canvas, x + at, y - 5, 5.4);
  },
  cartAlong: (canvas, x, y, { wood, pale }, look) => {
    for (const at of [6, 16]) canvas.plate(x + at, y - 12, 3, 12, toned(wood, 0.9));
    for (const at of [0, 21]) canvas.plate(x + at, y - 29, 4, 15, toned(wood, 0.7));
    const { top } = canvas.box(x + 3, y - 8, 19, 28, 5, wood);
    for (const row of [5, 10, 15, 20]) canvas.rect(x + 4, top + row, 17, 1, toned(wood, 0.8));
    load(canvas, x + 12, top + 7, look, pale);
    load(canvas, x + 12, top + 18, look + 1, pale);
  },
  car: (canvas, x, y, _, look) => carAlong(canvas, x, y, look, false),
  carBack: (canvas, x, y, _, look) => carAlong(canvas, x, y, look, true),
  carEast: (canvas, x, y, _, look) => carAcross(canvas, x, y, look, false),
  carWest: (canvas, x, y, _, look) => carAcross(canvas, x, y, look, true),
  rover: (canvas, x, y, paint, look) => {
    roverAlong(canvas, x, y, roverOf(paint, look));
    canvas.rect(x + 7, y - 22, 22, 8, toned(paint.signal, 0.45));
    canvas.rect(x + 9, y - 21, 7, 2, toned(paint.signal, 1.3));
    canvas.rect(x + 7, y - 33, 22, 3, paint.trim);
    for (const at of [7, 25]) canvas.rect(x + at, y - 10, 4, 3, HEADLIGHT);
  },
  roverBack: (canvas, x, y, paint, look) => {
    roverAlong(canvas, x, y, roverOf(paint, look));
    canvas.rect(x + 7, y - 34, 22, 6, toned(paint.signal, 0.45));
    canvas.plate(x + 8, y - 25, 20, 11, toned(paint.metal, 0.85));
    canvas.rect(x + 10, y - 20, 16, 1, toned(paint.metal, 0.6));
    for (const at of [7, 25]) canvas.rect(x + at, y - 10, 4, 3, TAILLIGHT);
  },
  roverEast: (canvas, x, y, paint, look) => roverAcross(canvas, x, y, roverOf(paint, look), false),
  roverWest: (canvas, x, y, paint, look) => roverAcross(canvas, x, y, roverOf(paint, look), true),
} satisfies Record<string, Drawing>;
