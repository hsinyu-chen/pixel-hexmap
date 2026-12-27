import { beforeEach, describe, expect, it, vi } from 'vitest';
import { HeldParts, type PartReader } from './held-parts.js';
import type { CellRect, MapPart } from './hex-layout.js';

const SIZES = [{ cols: 1000, rows: 300 }, { cols: 200, rows: 60 }];
const URGENT = { isUrgent: true, isNeeded: true };
const at = (west: number, north: number, east = west, south = north): CellRect => ({ west, north, east, south });

describe('HeldParts', () => {
  let asked: (MapPart & { readonly source: number })[];
  let version: number;
  let numberAt: (col: number, row: number) => number;
  let held: HeldParts<Int16Array>;

  const cellsOf = ({ west, north, cols, rows }: MapPart) => Array.from({ length: cols * rows }, (_, cell) => numberAt(west + cell % cols, north + Math.floor(cell / cols)));
  const reader: PartReader<Int16Array> = { ask: async (part, source) => { asked.push({ ...part, source }); return cellsOf(part); }, read: cells => Int16Array.from(cells) };
  const made = (most: number) => new HeldParts<Int16Array>(SIZES, reader, { empty: count => new Int16Array(count), most, newVersion: () => ++version, onAnswer: () => undefined });
  const got = async (rect: CellRect, source = 0) => {
    await vi.waitFor(() => {
      held.ask(source, rect, URGENT);
      expect([held.hasAll(source, rect), held.isWaiting(source, rect)]).toEqual([true, false]);
    }, { timeout: 200_000 });
  };

  beforeEach(() => {
    [asked, version] = [[], 0];
    numberAt = (col, row) => col + row;
    held = made(100);
  });

  it('puts what was asked for together, whatever parts that lies on', async () => {
    const rect = at(-5, 250, 600, 400);
    expect(held.cellsIn(0, rect)).toBeNull();
    await got(rect);
    const { part, cells } = held.cellsIn(0, rect)!;
    expect(part).toEqual({ west: 0, north: 250, cols: 601, rows: 50 });
    expect([...cells]).toEqual(cellsOf(part));
    expect(asked.map(({ west, north, cols, rows }) => [west, north, cols, rows]).sort(([a, b], [c, d]) => b - d || a - c)).toEqual([[0, 0, 256, 256], [256, 0, 256, 256], [512, 0, 256, 256], [0, 256, 256, 44], [256, 256, 256, 44], [512, 256, 256, 44]]);
  });

  it('asks for four parts of a source at once, and for two where nobody waits for them', () => {
    held.ask(0, at(0, 0, 999, 299), { ...URGENT, isUrgent: false });
    expect(asked).toHaveLength(2);
    held.ask(0, at(0, 0, 999, 299), URGENT);
    expect(asked).toHaveLength(4);
    held.ask(1, at(0, 0), URGENT);
    expect(asked).toHaveLength(5);
  });

  it('knows where a renewed part is another, and since when', async () => {
    await got(at(0, 0, 300, 10));
    held.renew(0, at(3, 3));
    expect(held.changedAt(0, at(0, 0, 999, 299))).toBe(0);
    numberAt = (col, row) => (col === 70 && row === 5 ? -1 : col + row);
    await got(at(0, 0, 300, 10));
    expect([at(70, 5), at(60, 0, 80, 9), at(71, 5), at(0, 5, 69, 9), at(300, 5)].map(rect => held.changedAt(0, rect))).toEqual([1, 1, 0, 0, 0]);
    expect(asked).toHaveLength(3);
  });

  it('asks again for what it let go of only where that is needed', async () => {
    held = made(1);
    await got(at(0, 0));
    await got(at(300, 0));
    held.ask(0, at(0, 0), { isUrgent: true, isNeeded: false });
    expect([held.isWaiting(0, at(0, 0)), asked.length]).toEqual([false, 2]);
    held.renew(0, at(300, 0));
    held.ask(0, at(300, 0), { isUrgent: true, isNeeded: false });
    expect([held.isWaiting(0, at(300, 0)), asked.length]).toEqual([true, 3]);
    held.ask(0, at(0, 0), URGENT);
    expect(asked).toHaveLength(4);
  });

  it('takes a part that it let go of for another once that is renewed, and not before', async () => {
    held = made(1);
    await got(at(0, 0));
    await got(at(300, 0));
    expect([held.hasAll(0, at(0, 0)), held.hasAll(0, at(300, 0)), version]).toEqual([false, true, 0]);
    held.renew(0, at(0, 0));
    expect([held.changedAt(0, at(200, 200)), held.changedAt(0, at(300, 0))]).toEqual([1, 0]);
    held.renew(0, at(300, 0));
    await got(at(0, 0));
    expect(held.changedAt(0, at(300, 0))).toBe(2);
  });
});
