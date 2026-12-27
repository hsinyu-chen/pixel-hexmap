import { describe, expect, it } from 'vitest';
import { FAR_VIEWS } from './far-view.js';
import { scenesOf, type HexScene, type PixelBox } from './hex-scene.js';
import { letterMap, seenAs } from './testing/letter-map.js';
import { pixelWords, wholePicture } from './testing/picture-compare.js';
import { partOf } from './scene-part.js';
import { changedBoxes, isSamePart } from './tile-change.js';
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

function boxesBetween(before: HexScene, next: HexScene): readonly PixelBox[] {
  const steps = changedBoxes(before, next);
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
}

/** The pixels that differ between the whole pictures of two scenes, and those of them that are in none of the boxes. */
function differing(before: HexScene, next: HexScene): { readonly count: number; readonly outside: readonly (readonly [x: number, y: number])[] } {
  const boxes = boxesBetween(before, next);
  const [was, now] = [before, next].map(scene => wholePicture(new Land(scene)));
  const [old, words] = [was, now].map(pixelWords);
  const differ = [...words.keys()].filter(at => old[at] !== words[at]).map(at => [at % now.width, Math.floor(at / now.width)] as const);
  return { count: differ.length, outside: differ.filter(([x, y]) => boxes.every(({ left, top, right, bottom }) => x < left || x >= right || y < top || y >= bottom)) };
}

const areaOf = (boxes: readonly PixelBox[]) => boxes.reduce((sum, { left, top, right, bottom }) => sum + (right - left) * (bottom - top), 0);

describe('changedBoxes', () => {
  it.each([[12, 1], [12, 2], [12, 3], [12, 4], [2, 5], [6, 6]])('has every pixel that differs once a few cells of a map with cells %i pixels wide do: %i', (side, seed) => {
    const rows = patches(seed);
    const changed = Array.from({ length: 4 }, (_, i) => Math.floor(hash(i, seed, 4) * COLS * ROWS));
    const after = rows.map((row, y) => [...row].map((letter, x) => (changed.includes(y * COLS + x) ? LETTERS[(LETTERS.indexOf(letter) + 1 + seed % 3) % LETTERS.length] : letter)).join(''));
    const [before, next] = [rows, after].map(each => scenesOf(letterMap(each, LOOKS))(side));
    expect(differing(before, next).outside).toEqual([]);
  });

  it('has them where a road comes into sight in two places, one of them wide enough to be near the other', () => {
    const map = letterMap(['gggggggggggg', 'rrrrrrrrrrrr', 'gggggggggggg', 'gggggggggggg'], { g: 'grass', r: 'road' });
    const dark = [12 + 1, 12 + 9, 2 * 12 + 6];
    const [before, next] = [new Set(Array.from(map.cells, (_, cell) => cell).filter(cell => !dark.includes(cell))), null].map(seen => scenesOf(seenAs(map, seen))(12));
    const { count, outside } = differing(before, next);
    expect([count > 0, outside]).toEqual([true, []]);
  });

  const scenes = (...changes: readonly (readonly [x: number, y: number])[]) => {
    const rows = Array.from({ length: 60 }, () => 'g'.repeat(60));
    const withThem = (letter: string) => rows.map((row, y) => [...row].map((own, x) => (changes.some(([cx, cy]) => cx === x && cy === y) ? letter : own)).join(''));
    return [rows, withThem('l')].map(each => scenesOf(letterMap(each, LOOKS))(6));
  };

  it('has a box of its own for each of two cells far apart, and one for two beside each other', () => {
    const boxes = boxesBetween(...scenes([3, 3], [55, 56]) as [HexScene, HexScene]);
    expect(boxes).toHaveLength(2);
    expect(areaOf(boxes)).toBeLessThan((60 * 6) ** 2 / 20);
    expect(boxesBetween(...scenes([3, 3], [6, 5]) as [HexScene, HexScene])).toHaveLength(1);
  });

  it('has none for the same map, and a single one where cells changed all over', () => {
    expect(boxesBetween(...scenes() as [HexScene, HexScene])).toEqual([]);
    const all = Array.from({ length: 49 }, (_, i) => [i % 7 * 8 + 4, Math.floor(i / 7) * 8 + 4] as const);
    expect(boxesBetween(...scenes(...all) as [HexScene, HexScene])).toHaveLength(1);
  });
});

describe('isSamePart', () => {
  it('tells apart two parts with the same cells where the picture over a town that goes on past them has moved', () => {
    const { view } = FAR_VIEWS.find(({ side }) => side === 6)!;
    const townTo = (end: number) => scenesOf(letterMap(['ggggg'.repeat(12), Array.from({ length: 60 }, (_, x) => (x % 3 === 0 && x < end ? 't' : 'g')).join('')], { g: 'grass', t: 'town' }))(6, view);
    const [short, long] = [townTo(40), townTo(50)];
    const [middle, start] = [{ west: 12, north: 0, east: 32, south: 1 }, { west: 0, north: 0, east: 5, south: 1 }];
    expect([short, long].map(scene => partOf(scene, middle).marks.length)).toEqual([1, 1]);
    expect(isSamePart(partOf(short, middle), partOf(long, middle))).toBe(false);
    expect(isSamePart(partOf(short, start), partOf(long, start))).toBe(true);
  });
});
