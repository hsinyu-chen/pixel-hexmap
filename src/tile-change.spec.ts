import { describe, expect, it } from 'vitest';
import { scenesOf, type PixelBox } from './hex-scene.js';
import { letterMap } from './testing/letter-map.js';
import { pixelWords, wholePicture } from './testing/picture-compare.js';
import { changedBoxes } from './tile-change.js';
import { hash } from './tile-noise.js';
import { Land } from './tile-land.js';

const LOOKS = { g: 'grass', m: 'mountain', c: 'city', r: 'river', w: 'wall', f: { kind: 'forest', above: 'clouds' }, s: { kind: 'snow', spill: 'far' }, l: 'lake' } as const;
const LETTERS = Object.keys(LOOKS);
const [COLS, ROWS] = [40, 26];

/** A map of patches of the looks. */
function patches(seed: number): string[] {
  const middles = Array.from({ length: 14 }, (_, i) => ({ x: hash(i, seed, 1) * COLS, y: hash(i, seed, 2) * ROWS, letter: LETTERS[Math.floor(hash(i, seed, 3) * LETTERS.length)] }));
  const farOff = (x: number, y: number) => (middle: { x: number; y: number }) => (middle.x - x) ** 2 + (middle.y - y) ** 2;
  return Array.from({ length: ROWS }, (_, y) => Array.from({ length: COLS }, (_, x) => middles.reduce((best, middle) => (farOff(x, y)(middle) < farOff(x, y)(best) ? middle : best)).letter).join(''));
}

function boxesBetween(before: Land, next: Land): readonly PixelBox[] {
  const steps = changedBoxes(before, next);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

const areaOf = (boxes: readonly PixelBox[]) => boxes.reduce((sum, { left, top, right, bottom }) => sum + (right - left) * (bottom - top), 0);

describe('changedBoxes', () => {
  it.each([[12, 1], [12, 2], [12, 3], [12, 4], [2, 5], [6, 6]])('has every pixel that differs once a few cells of a map with cells %i pixels wide do: %i', (side, seed) => {
    const rows = patches(seed);
    const changed = Array.from({ length: 4 }, (_, i) => Math.floor(hash(i, seed, 4) * COLS * ROWS));
    const after = rows.map((row, y) => [...row].map((letter, x) => (changed.includes(y * COLS + x) ? LETTERS[(LETTERS.indexOf(letter) + 1 + seed % 3) % LETTERS.length] : letter)).join(''));
    const [before, next] = [rows, after].map(each => new Land(scenesOf(letterMap(each, LOOKS))(side)));
    const boxes = boxesBetween(before, next);
    const [was, now] = [before, next].map(wholePicture);
    const [old, words] = [was, now].map(pixelWords);
    const outside = [...words.keys()].filter(at => old[at] !== words[at]).map(at => [at % now.width, Math.floor(at / now.width)])
      .filter(([x, y]) => boxes.every(({ left, top, right, bottom }) => x < left || x >= right || y < top || y >= bottom));
    expect(outside).toEqual([]);
  });

  const lands = (...changes: readonly (readonly [x: number, y: number])[]) => {
    const rows = Array.from({ length: 60 }, () => 'g'.repeat(60));
    const withThem = (letter: string) => rows.map((row, y) => [...row].map((own, x) => (changes.some(([cx, cy]) => cx === x && cy === y) ? letter : own)).join(''));
    return [rows, withThem('l')].map(each => new Land(scenesOf(letterMap(each, LOOKS))(6)));
  };

  it('has a box of its own for each of two cells far apart, and one for two beside each other', () => {
    const boxes = boxesBetween(...lands([3, 3], [55, 56]) as [Land, Land]);
    expect(boxes).toHaveLength(2);
    expect(areaOf(boxes)).toBeLessThan((60 * 6) ** 2 / 20);
    expect(boxesBetween(...lands([3, 3], [6, 5]) as [Land, Land])).toHaveLength(1);
  });

  it('has none for the same map, and a single one where cells changed all over', () => {
    expect(boxesBetween(...lands() as [Land, Land])).toEqual([]);
    const all = Array.from({ length: 49 }, (_, i) => [i % 7 * 8 + 4, Math.floor(i / 7) * 8 + 4] as const);
    expect(boxesBetween(...lands(...all) as [Land, Land])).toHaveLength(1);
  });
});
