/**
 * An even value from 0 to 1 for a point of the grid of whole numbers, the same every time; `salt` picks one of many such grids.
 * The mixing at the end, `fmix32`, and the constants are those of MurmurHash3 by Austin Appleby, who put it in the public domain:
 * https://github.com/aappleby/smhasher/blob/master/src/MurmurHash3.cpp
 */
export function hash(x: number, y: number, salt: number): number {
  let h = Math.imul(x, 0xcc9e2d51) ^ Math.imul(y, 0x1b873593) ^ Math.imul(salt, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** How many squares of the grid {@link noise} keeps, each by the last bits of its salt: most points are asked for right after others in the same one. */
const KEPT = 64;
/** The column, the row and the salt of each of them, and the values at its four corners. */
const squares = new Float64Array(4 * KEPT).fill(NaN);
const corners = new Float64Array(4 * KEPT);

/** {@link hash} smoothed between whole points. */
export function noise(x: number, y: number, salt: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const at = 4 * (salt & KEPT - 1);
  if (squares[at] !== i || squares[at + 1] !== j || squares[at + 2] !== salt) keep(at, i, j, salt);
  const u = smooth(x - i);
  return mix(mix(corners[at], corners[at + 1], u), mix(corners[at + 2], corners[at + 3], u), smooth(y - j));
}

/** Apart from {@link noise}, which V8 only inlines while it is short. */
function keep(at: number, i: number, j: number, salt: number): void {
  squares[at] = i;
  squares[at + 1] = j;
  squares[at + 2] = salt;
  for (let k = 0; k < 4; k++) corners[at + k] = hash(i + (k & 1), j + (k >> 1), salt);
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
