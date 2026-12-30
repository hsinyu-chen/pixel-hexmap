import { describe, expect, it } from 'vitest';
import { FAR_VIEWS } from './far-view.js';
import type { HexMap } from './hex-map.js';
import { scenesOf, wholeBox, type HexScene, type PixelBox } from './hex-scene.js';
import { letterMap, seenAs } from './testing/letter-map.js';
import { MOUNTAIN_LOOKS, wildMountains } from './testing/mountain-ways.js';
import { pixelWords, wholePicture } from './testing/picture-compare.js';
import { partOf } from './scene-part.js';
import { changedBoxes, isSamePart } from './tile-change.js';
import { hash } from './tile-noise.js';
import { Land } from './tile-land.js';
import { waterPainter } from './tile-paint.js';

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

describe('changedBoxes of a map with ways and waters that climb', () => {
  const [cols, rows] = [30, 26];
  /** `map` with other terrains in some cells. */
  const withCells = (map: HexMap, changed: ReadonlyMap<number, number>): HexMap => ({ ...map, cells: Array.from(map.cells, (terrain, cell) => changed.get(cell) ?? terrain) });
  const between = (side: number, ...maps: readonly HexMap[]) => {
    const [before, next] = maps.map(map => scenesOf(map)(side));
    return differing(before, next);
  };

  it.each([[24, 21], [12, 22], [12, 23]])('have every pixel that differs once a cell becomes another, at %i pixels a cell: %i', (side, seed) => {
    const map = wildMountains(seed, cols, rows);
    const cell = 13 * cols + 15;
    for (const terrain of side === 24 ? [4] : [0, 3, 7]) expect(between(side, map, withCells(map, new Map([[cell, terrain]]))).outside).toEqual([]);
  });

  it('have every pixel that moves otherwise too', () => {
    const map = wildMountains(24, cols, rows);
    const river = Object.keys(MOUNTAIN_LOOKS).indexOf('w');
    const [before, next] = [map, withCells(map, new Map([[13 * cols + 15, river], [13 * cols + 16, river]]))].map(each => scenesOf(each)(12));
    const boxes = boxesBetween(before, next);
    const [was, now] = [before, next].map(scene => waterPainter(new Land(scene))(wholeBox(scene))!);
    const outside = now.flatMap((frame, i) => {
      const [old, words] = [was[i], frame].map(pixelWords);
      const differ = [...words.keys()].filter(at => old[at] !== words[at]);
      expect(differ.length).toBeGreaterThan(0);
      return differ.map(at => [at % frame.width, Math.floor(at / frame.width)]).filter(([x, y]) => boxes.every(({ left, top, right, bottom }) => x < left || x >= right || y < top || y >= bottom));
    });
    expect(outside).toEqual([]);
  });

  it('have it for each cell that comes into sight after another, along a road into the mountains and a river out of them', () => {
    const map = wildMountains(25, cols, rows);
    const letters = Object.keys(MOUNTAIN_LOOKS);
    const whole = withCells(map, new Map([...Array.from({ length: cols }, (_, col) => [13 * cols + col, letters.indexOf('r')] as const), ...Array.from({ length: rows }, (_, row) => [row * cols + 17, letters.indexOf('w')] as const)]));
    const seenFrom = (at: number) => seenAs(whole, new Set(Array.from(whole.cells, (_, cell) => cell).filter(cell => Math.max(Math.abs(cell % cols - at), Math.abs(Math.floor(cell / cols) - 13)) <= 4 || cell % cols < at)));
    for (let at = 9; at < 17; at++) {
      const { count, outside } = between(12, seenFrom(at), seenFrom(at + 1));
      expect([count > 0, outside]).toEqual([true, []]);
    }
  });

  it('have it where there are only rivers, and what changes is a mountain beside one', () => {
    const letters = Object.keys(MOUNTAIN_LOOKS);
    const map = letterMap(Array.from({ length: 20 }, (_, row) => (row === 10 ? 'w'.repeat(24) : 'm'.repeat(24))), MOUNTAIN_LOOKS);
    const [grass, high] = ['g', 'M'].map(letter => letters.indexOf(letter));
    const flat = withCells(map, new Map([[9 * 24 + 11, grass], [9 * 24 + 12, grass], [11 * 24 + 11, grass], [11 * 24 + 12, grass]]));
    const [climbs, level] = [map, flat].map(each => new Land(scenesOf(each)(12)).climbs!);
    expect([climbs, level].map(each => each.climbs(10 * 24 + 11))).toEqual([true, false]);
    for (const next of [flat, withCells(map, new Map([[11 * 24 + 12, high]])), withCells(map, new Map([[9 * 24 + 11, grass]]))]) {
      const { count, outside } = between(12, map, next);
      expect([count > 0, outside]).toEqual([true, []]);
    }
  });

  it('have the mountains that are lower or gone for a road that now runs behind them', () => {
    const letters = Object.keys(MOUNTAIN_LOOKS);
    const map = letterMap(Array.from({ length: 20 }, () => 'M'.repeat(24)), MOUNTAIN_LOOKS);
    const roads = withCells(map, new Map(Array.from({ length: 24 }, (_, col) => [10 * 24 + col, letters.indexOf('r')] as const)));
    const longer = withCells(map, new Map(Array.from({ length: 14 }, (_, col) => [10 * 24 + col, letters.indexOf('r')] as const)));
    for (const [before, next] of [[map, roads], [longer, roads]]) {
      const { count, outside } = between(12, before, next);
      expect([count > 500, outside]).toEqual([true, []]);
      const [was, now] = [before, next].map(each => new Land(scenesOf(each)(12)).relief!);
      const southOf = [11, 12].flatMap(row => Array.from({ length: 10 }, (_, col) => row * 24 + col + 14));
      const highest = (relief: typeof was) => Math.max(...southOf.flatMap(cell => relief.standingOn(cell)).map(({ height }) => height));
      expect(highest(now)).toBeLessThan(highest(was) * 0.8);
    }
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
