import { hash } from '../tile-noise.js';
import type { Side } from './furnishings.js';
import { FACE, WALL } from './house-plan.js';
import { TREAD, treads } from './pictures-to-climb.js';
import { lit, toned, type Color, type RoomCanvas, type Texture } from './room-canvas.js';
import type { RoomLook } from './room-looks.js';

/** How much of the south wall of a house is seen from outside. */
export const OUTER_FACE = 14;

/** A door in front view, `high` from its upper edge to the ground. */
function leaf(canvas: RoomCanvas, x: number, y: number, width: number, high: number, { door: { form, color, trim } }: RoomLook): void {
  canvas.plate(x - 2, y - 2, width + 4, high + 3, toned(color, 0.55));
  canvas.rect(x, y, width, high, color);
  canvas.rect(x, y, width, 1, toned(color, 1.25));
  const half = width >> 1;
  const middle = y + Math.round(high * 0.55);
  if (form === 'planks') {
    for (let at = 5; at < width - 1; at += 5) canvas.rect(x + at, y, 1, high, toned(color, 0.7));
    canvas.rect(x, y + 3, width, 1, toned(color, 0.62));
    canvas.rect(x + width - 3, middle, 1, 2, trim);
  } else if (form === 'panel') {
    const leaves = width > 30 ? 1 : Math.max(1, Math.round(width / 16));
    for (let i = 0; i < leaves; i++) {
      const [from, wide] = [x + Math.round(i * width / leaves), Math.round(width / leaves)];
      if (high > 14) canvas.frame(from + 2, y + 2, wide - 4, Math.floor(high / 2) - 2, toned(color, 0.8));
      canvas.frame(from + 2, y + Math.floor(high / 2) + 1, wide - 4, Math.ceil(high / 2) - 3, toned(color, 0.8));
      canvas.rect(from + wide - 3, middle - 1, 1, 2, trim);
    }
    if (width > 30) for (let row = 3; row < high; row += 4) canvas.rect(x, y + row, width, 1, toned(color, 0.72));
  } else if (form === 'lattice') {
    canvas.rect(x + 1, y + 1, width - 2, Math.round(high * 0.6), '#f3e6bd');
    for (let at = 1; at < width; at += 3) canvas.rect(x + at, y, 1, Math.round(high * 0.6), color);
    canvas.rect(x, y + Math.round(high * 0.3), width, 1, color);
    canvas.rect(x + half, y, 1, high, toned(color, 0.55));
    for (const at of [half - 2, half + 2]) canvas.dot(x + at, middle + 2, trim);
  } else if (form === 'bars') {
    canvas.rect(x, y, width, high, '#1d1a1c');
    for (let at = 1; at < width; at += 3) canvas.rect(x + at, y, 1, high, toned(color, 1.2));
    for (const row of [0, Math.floor(high / 2), high - 1]) canvas.rect(x, y + row, width, 1, color);
    canvas.rect(x + width - 4, middle, 3, 3, trim);
  } else if (form === 'iron') {
    canvas.rect(x, y, width, high, toned(color, 0.78));
    for (const row of [2, Math.floor(high / 2), high - 4]) {
      canvas.rect(x, y + row, width, 2, toned(color, 0.7));
      for (const at of [1, half, width - 2]) canvas.dot(x + at, y + row, toned(color, 1.6));
    }
    canvas.plate(x + width - 5, middle - 1, 3, 4, trim);
  } else {
    canvas.rect(x + half, y, 1, high, canvas.ink);
    for (let at = 0; at < width; at++) canvas.rect(x + at, y + high - 4, 1, 2, at >> 1 & 1 ? trim : '#2c333a');
    for (const at of [half - 4, half + 2]) canvas.rect(x + at, y + Math.min(5, high - 8), 3, 3, trim);
  }
}

/** A door in a wall that goes across, with its upper edge at `y`, seen on the wall under it. */
export function doorAcross(canvas: RoomCanvas, x: number, y: number, length: number, isOuter: boolean, look: RoomLook): void {
  const high = isOuter ? OUTER_FACE - 2 : FACE - 3;
  canvas.rect(x + 1, y + 1, length - 2, WALL - 2, toned(look.door.color, 0.8));
  canvas.rect(x + 1, y + 2, length - 2, 1, toned(look.door.color, 1.15));
  leaf(canvas, x + 2, y + WALL + (isOuter ? 1 : 2), length - 4, high, look);
  canvas.shade(x, y + WALL + high + 2, length, 2, 0.25);
}

/** A door in a wall that goes down the plan, from above. */
export function doorDown(canvas: RoomCanvas, x: number, y: number, length: number, floor: Texture, { door: { color, trim } }: RoomLook): void {
  canvas.surface(x, y, WALL, length, floor, { x, y });
  canvas.rect(x + 1, y + 1, WALL - 2, length - 2, color);
  canvas.rect(x + 1, y + 1, 1, length - 2, toned(color, 1.35));
  canvas.rect(x + WALL - 2, y + 1, 1, length - 2, toned(color, 0.65));
  for (const row of [y - 1, y + length - 1]) canvas.rect(x, row, WALL, 2, canvas.ink);
  canvas.rect(x + 2, y + length - 5, 2, 1, trim);
}

/** What a craft is made fast to, outside of a door in an outer wall; `side` is where the outside is. */
export function collar(canvas: RoomCanvas, { x, y, length }: { readonly x: number; readonly y: number; readonly length: number }, side: Side, { paint: { metal }, door: { trim } }: RoomLook): void {
  const deep = 8;
  const isAcross = side === 'north' || side === 'south';
  const [left, top] = isAcross ? [x - 4, side === 'north' ? y - deep : y + WALL + OUTER_FACE] : [side === 'west' ? x - deep : x + WALL, y - 4];
  const [width, height] = isAcross ? [length + 8, deep] : [deep, length + 8];
  canvas.shade(left + 2, top + 2, width, height, 0.3);
  canvas.plate(left, top, width, height, toned(metal, 0.95));
  for (let at = 3; at < length + 6; at += 6) canvas.rect(isAcross ? left + at : left + 2, isAcross ? top + 2 : top + at, isAcross ? 3 : 4, isAcross ? 4 : 3, trim);
}

/** A gate in what is around a place outside. */
export function gate(canvas: RoomCanvas, { x, y, length, isAcross }: { readonly x: number; readonly y: number; readonly length: number; readonly isAcross: boolean }, color: Color): void {
  if (isAcross) canvas.plate(x, y + 1, length, 5, color);
  else canvas.plate(x + 1, y, 4, length, color);
  for (const at of [-2, length - 2]) canvas.plate(isAcross ? x + at : x, isAcross ? y - 3 : y + at, isAcross ? 4 : 6, isAcross ? 11 : 4, toned(color, 1.2));
}

/** An opening in a wall: what is under foot goes on through it. `face` is for one that goes down the plan between two rooms of one height, whose walls in the north go on too. */
export function opening(canvas: RoomCanvas, { x, y, length, isAcross }: { readonly x: number; readonly y: number; readonly length: number; readonly isAcross: boolean }, floor: Texture, isOuter: boolean, face: Texture | null): void {
  if (isAcross) {
    const high = WALL + (isOuter ? OUTER_FACE : FACE);
    canvas.surface(x, y, length, high, floor, { x, y });
    for (const at of [x - 1, x + length]) canvas.rect(at, y, 1, high, canvas.ink);
    canvas.shade(x, y, length, 3);
    canvas.shade(x, y + WALL, 2, high - WALL, 0.2);
    return;
  }
  canvas.surface(x, y, WALL, length, floor, { x, y });
  if (face) canvas.surface(x, y - FACE, WALL, FACE, (column, row) => face(x + column, row));
  else canvas.rect(x, y - 1, WALL, 1, canvas.ink);
  canvas.rect(x, y + length, WALL, 1, canvas.ink);
}

/** A window on the wall in the north of a room, whose upper edge is at `y`. */
export function windowNorth(canvas: RoomCanvas, x: number, y: number, { window: { frame, glass, drapes } }: RoomLook): void {
  canvas.plate(x - 1, y + 3, 18, 13, frame);
  canvas.rect(x + 1, y + 5, 14, 9, glass);
  for (let row = 0; row < 9; row++) for (const off of [3, 4]) canvas.dot(x + off + Math.floor((11 - row) / 2), y + 5 + row, toned(glass, 1.45));
  canvas.rect(x + 7, y + 5, 2, 9, frame);
  canvas.rect(x + 1, y + 9, 14, 1, frame);
  canvas.rect(x - 2, y + 15, 20, 2, toned(frame, 1.25));
  if (drapes.length === 0) return;
  const color = drapes[Math.floor(hash(x, y, 51) * drapes.length)];
  for (const at of [x - 3, x + 15]) {
    canvas.rect(at, y + 2, 4, 15, color);
    canvas.rect(at + 1, y + 2, 1, 15, toned(color, 1.25));
    canvas.rect(at + 3, y + 2, 1, 15, toned(color, 0.7));
  }
}

/** The light that falls through a window of a wall in the north. */
export function daylight(canvas: RoomCanvas, x: number, y: number, rows: number): void {
  for (let row = 0; row < rows; row++) canvas.rect(x + Math.round(row * 0.25), y + row, 16, 1, '#fff3c4', 0.13);
}

/** A window in a wall in the south, of which the upper edge and the outside are seen. */
export function windowSouth(canvas: RoomCanvas, x: number, y: number, width: number, { window: { glass } }: RoomLook): void {
  canvas.plate(x, y + 1, width, WALL - 2, glass);
  canvas.plate(x, y + WALL + 3, width, 8, glass);
  canvas.rect(x + (width >> 1), y + WALL + 4, 1, 6, canvas.ink);
  canvas.rect(x + 2, y + WALL + 4, 2, 2, toned(glass, 1.45));
}

export function windowAside(canvas: RoomCanvas, x: number, y: number, length: number, { window: { glass } }: RoomLook): void {
  canvas.plate(x + 1, y, WALL - 2, length, glass);
}

/** The stairs of a stairwell. */
export function flight(canvas: RoomCanvas, x: number, y: number, isUp: boolean, { paint }: RoomLook): void {
  const [width, steps, { wood }] = [20, 8, paint];
  treads(canvas, x, y, width, steps, isUp, paint);
  for (const at of [x - 3, x + width]) {
    canvas.plate(at, y - 2, 3, steps * TREAD + 5, toned(wood, 1.05));
    canvas.plate(at, y + steps * TREAD - 4, 3, 9, toned(wood, 1.25));
  }
  if (!isUp) canvas.plate(x - 3, y - 3, width + 6, 3, toned(wood, 1.05));
}

/** A light on a wall, with its middle at `x`. */
export function wallLight(canvas: RoomCanvas, x: number, y: number, { hanging: { light }, paint: { fire, trim, dark } }: RoomLook): void {
  if (light === 'torch') {
    canvas.rect(x - 1, y + 9, 2, 6, dark);
    canvas.rect(x - 2, y + 6, 4, 4, lit(fire[1]));
    canvas.rect(x - 1, y + 4, 2, 4, lit(fire[0]));
    canvas.glow(x, y + 8, 16, fire[1], 0.2);
  } else if (light === 'lantern') {
    canvas.rect(x - 1, y + 1, 1, 3, canvas.ink);
    canvas.disc(x, y + 8, 4.4, 4.6, canvas.ink);
    canvas.disc(x, y + 8, 3.5, 3.7, lit('#d8452f', 0.5));
    canvas.rect(x - 1, y + 6, 2, 5, lit(fire[0]));
    canvas.rect(x - 2, y + 12, 4, 1, trim);
    canvas.rect(x - 1, y + 13, 1, 3, trim);
    canvas.glow(x, y + 9, 15, fire[0], 0.18);
  } else if (light === 'strip' || light === 'neon') {
    const color = lit(light === 'neon' ? trim : fire[0]);
    canvas.plate(x - 11, y + 2, 22, 4, color);
    for (let row = 1; row < 8; row++) canvas.rect(x - 9 - row, y + 5 + row, 18 + 2 * row, 1, color, 0.09);
  }
}

/** Something to look at on a wall, its left side at `x`, 14 pixels wide. */
export function wallPicture(canvas: RoomCanvas, x: number, y: number, { hanging: { picture }, paint: { trim, cloth, linen, wood, metal } }: RoomLook): void {
  if (picture === 'painting') {
    canvas.plate(x, y + 5, 13, 10, trim);
    canvas.rect(x + 2, y + 7, 9, 6, '#a9d3e6');
    canvas.rect(x + 2, y + 10, 9, 3, hash(x, y, 52) > 0.5 ? '#6fa06a' : '#c98a5a');
  } else if (picture === 'scroll') {
    canvas.plate(x + 2, y + 3, 9, 15, linen, toned(wood, 0.8));
    canvas.rect(x + 1, y + 2, 11, 2, toned(wood, 0.7));
    canvas.rect(x + 1, y + 17, 11, 2, toned(wood, 0.7));
    canvas.rect(x + 5, y + 6, 1, 8, '#5a5a5a');
    for (const [at, row] of [[6, 7], [7, 9], [4, 11]]) canvas.rect(x + at, y + row, 2, 1, '#8a8a80');
  } else if (picture === 'banner') {
    canvas.rect(x + 1, y + 2, 11, 1, trim);
    canvas.plate(x + 2, y + 3, 9, 13, cloth, toned(cloth, 0.55));
    canvas.rect(x + 4, y + 6, 5, 1, trim);
    canvas.rect(x + 6, y + 5, 1, 7, trim);
    canvas.rect(x + 5, y + 15, 3, 2, toned(cloth, 0.8));
  } else if (picture === 'sign') {
    canvas.plate(x, y + 4, 14, 9, toned(metal, 0.6));
    canvas.rect(x + 2, y + 6, 6, 1, trim);
    canvas.rect(x + 2, y + 9, 10, 1, trim);
  } else if (picture === 'trophy') {
    canvas.plate(x + 3, y + 9, 7, 7, wood);
    for (const [at, row] of [[1, 5], [2, 7], [3, 8], [11, 5], [10, 7], [9, 8]]) canvas.rect(x + at, y + row, 1, 2, linen);
    canvas.rect(x + 5, y + 10, 3, 4, toned(wood, 1.4));
  }
}
