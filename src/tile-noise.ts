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

/** {@link hash} smoothed between whole points. */
export function noise(x: number, y: number, salt: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = smooth(x - i);
  const v = smooth(y - j);
  const top = mix(hash(i, j, salt), hash(i + 1, j, salt), u);
  const bottom = mix(hash(i, j + 1, salt), hash(i + 1, j + 1, salt), u);
  return mix(top, bottom, v);
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
