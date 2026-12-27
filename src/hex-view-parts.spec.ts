// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HexMap } from './hex-map.js';
import { WorkerHere } from './testing/scrolled-page.js';
import { ViewBench, mapOf, seenAt } from './testing/view-bench.js';
import { hash, noise } from './tile-noise.js';
import { CHUNK_SIDE, ViewLevels } from './view-levels.js';

const [COLS, ROWS] = [130, 34];
const LETTERS = ['m', 'm', 'g', 'f', 'c', 'g', 'w', 't'];
/** Land of all kinds, wider than what is painted from one land from close by. */
const WIDE = mapOf(Array.from({ length: ROWS }, (_, row) => Array.from({ length: COLS }, (_, col) => (row === 21 ? 'r' : LETTERS[Math.min(7, Math.floor((noise(col / 6, row / 6, 3) * 1.4 - 0.2) * 8))] ?? 'g')).join('')));
const LEVELS = ViewLevels.ofMap(WIDE);
const at = (col: number, row: number) => row * COLS + col;
const withCells = (map: HexMap, cells: readonly number[], look: (was: number, i: number) => number): HexMap => {
  const own = Array.from(map.cells);
  for (const [i, cell] of cells.entries()) own[cell] = look(own[cell], i);
  return { ...map, cells: own };
};
const nextLook = (was: number) => (was + 3) % 8;

describe('HexView, which paints a map from lands of parts of it', () => {
  let bench: ViewBench;
  let workers: WorkerHere[];

  beforeEach(() => {
    bench = new ViewBench();
    workers = [];
    vi.stubGlobal('navigator', { hardwareConcurrency: 8 });
  });

  afterEach(() => bench.dispose());

  const createWorker = () => {
    const worker = new WorkerHere();
    workers.push(worker);
    return worker as unknown as Worker;
  };

  /** Shows `maps` one after the other, with what is `left` and `top` of the map in sight. */
  async function expectAll(maps: readonly HexMap[], side: number, [left, top]: readonly [number, number]): Promise<void> {
    bench.open({ createWorker }, side, maps[0]);
    bench.page.scrollTo(left, top);
    for (const map of maps) {
      expect(await bench.view.show(map)).toBe(true);
      bench.expectShown(map, side);
    }
  }

  it.each([[24, 4], [6, 2]])('shows a change right where one of them ends and the next begins, with cells %i pixels wide', async (side, chunks) => {
    const edge = chunks * CHUNK_SIDE;
    const level = side === 24 ? 0 : 2;
    expect(LEVELS.blockOf({ level, x: chunks - 1, y: 0 })).not.toBe(LEVELS.blockOf({ level, x: chunks, y: 0 }));
    const col = Math.floor(edge / side);
    const changed = [-1, 0].map(off => withCells(WIDE, [at(col + off, 12)], nextLook));
    await expectAll([WIDE, ...changed], side, [edge - 100, Math.max(0, 12 * side - 80)]);
  });

  it('shows a cell that is kept clear now, and nothing else changed', async () => {
    const cells = [at(41, 12), at(43, 13), at(44, 12)];
    await expectAll([WIDE, { ...WIDE, keepClear: cells }, { ...WIDE, keepClear: cells.slice(1) }], 24, [924, 208]);
  });

  it('shows a look that is another now, and nothing else changed', async () => {
    const looks = WIDE.looks.map(look => (look === 'mountain' ? { kind: 'mountain', size: 'large' } as const : look));
    await expectAll([WIDE, { ...WIDE, looks }, { ...WIDE, looks, gridLines: true }], 24, [924, 208]);
  });

  it('shows changes in twenty places', async () => {
    const cells = Array.from({ length: 20 }, (_, i) => at(Math.floor((i % 5 + hash(i, 1, 2)) * COLS / 5), Math.floor((Math.floor(i / 5) + hash(i, 2, 2)) * ROWS / 4)));
    await expectAll([WIDE, withCells(WIDE, cells, nextLook)], 6, [420, 100]);
  });

  it('moves the picture over a town that goes on far from where it changed', async () => {
    const plain = mapOf(Array.from({ length: ROWS }, () => 'g'.repeat(COLS)));
    const [town] = [WIDE.looks.indexOf('town')];
    const long = withCells(plain, Array.from({ length: 30 }, (_, i) => at(10 + 3 * i, 30)), () => town);
    const longer = withCells(long, [at(10 + 3 * 30, 30), at(10 + 3 * 31, 30)], () => town);
    const [was, is] = [long, longer].map(map => seenAt(map, 6).marks);
    expect([was.length, is.length]).toEqual([1, 1]);
    expect(is[0].x).toBeGreaterThan(was[0].x);
    // What changed is in another block than the picture.
    const [level, y] = [2, Math.floor(30 * 6 / CHUNK_SIDE)];
    expect(LEVELS.blockOf({ level, x: Math.floor(is[0].box.right * 6 / CHUNK_SIDE), y })).not.toBe(LEVELS.blockOf({ level, x: Math.floor(100 * 6 / CHUNK_SIDE), y }));
    await expectAll([long, longer, long], 6, [260, 90]);
  });

  it('shows the last of two maps that come one right after the other while the others paint on', async () => {
    bench.open({ createWorker }, 24, WIDE);
    bench.page.scrollTo(924, 208);
    await bench.view.show(WIDE);
    expect(workers).toHaveLength(3);
    for (let round = 0; round < 2; round++) {
      const [first, second] = [withCells(WIDE, [at(40 + round, 12)], nextLook), withCells(WIDE, [at(44, 11 + round), at(41, 14)], nextLook)];
      const showing = bench.view.show(first);
      if (round > 0) await new Promise(resolve => setTimeout(resolve));
      expect(await bench.view.show(second)).toBe(true);
      expect(await showing).toBe(false);
      bench.expectShown(second);
    }
  });
});
