import { expect, vi } from 'vitest';
import { FAR_VIEWS } from '../far-view.js';
import type { HexMap } from '../hex-map.js';
import { insideOf, litScene, scenesOf, type HexScene } from '../hex-scene.js';
import { HexView, type HexViewOptions } from '../hex-view.js';
import { FILTERS, areLitBy, type MapFilter } from '../map-filter.js';
import { applyFilters, regionPainter } from '../tile-filter.js';
import { Land } from '../tile-land.js';
import { mapPainter } from '../tile-paint.js';
import type { Pixels } from '../tile-pixels.js';
import { letterMap } from './letter-map.js';
import { mockCanvases } from './mock-canvases.js';
import { firstDifference } from './picture-compare.js';
import { ScrolledPage } from './scrolled-page.js';

const COLS = 30;
const ROWS = 20;
const LOOKS = { g: 'grass', f: 'forest', m: 'mountain', w: 'lake', t: 'town', r: 'road', c: { kind: 'city', style: 'cyberpunk' }, s: { kind: 'sea', style: 'cyberpunk' } } as const;
/** Pieces of four cells of one terrain after the other, with a road through them and a dark corner. */
const ROWS_OF_LAND = Array.from({ length: ROWS }, (_, r) => Array.from({ length: COLS }, (_, c) => (r > 16 && c > 24 ? '?' : r === 5 ? 'r' : 'gfmwtcsg'[(Math.floor(c / 4) + 3 * Math.floor(r / 4)) % 8])).join(''));
export const mapOf = (rows: readonly string[]) => letterMap(rows, LOOKS);
export const MAP = mapOf(ROWS_OF_LAND);
/** One that takes far less time to lay filters over, with all looks. */
export const SMALL = mapOf(ROWS_OF_LAND.slice(1, 11).map(row => row.slice(8, 22)));
export const SEA = mapOf(Array.from({ length: 14 }, () => 's'.repeat(24)));
/** With a look nobody can paint. */
export const BROKEN: HexMap = { ...MAP, looks: [{ height: 3, liquid: false, ground: { base: '#808080', layers: [{ pattern: 'nothing' }] }, props: [] } as unknown as HexMap['looks'][number], ...MAP.looks.slice(1)] };

/** The cell of {@link MAP} in a column and a row. */
export const cellAt = (col: number, row: number) => row * COLS + col;
/** `map` with another look in each of `cells`. */
export const changedAt = (map: HexMap, ...cells: readonly number[]): HexMap => ({ ...map, cells: Array.from(map.cells, (look, at) => (cells.includes(at) ? (look + 1) % 8 : look)) });
/** A filter over some columns of a map. */
export const veil = (from: number, to: number, { cols, rows } = SMALL): MapFilter => ({ ...FILTERS.remembered, cells: Array.from({ length: cols * rows }, (_, cell) => cell).filter(cell => cell % cols >= from && cell % cols < to) });

/** A map as it is drawn where a cell is `side` pixels wide. */
export const seenAt = (map: HexMap, side: number): HexScene => scenesOf(map)(side, FAR_VIEWS.find(from => from.side === side)!.view);

const NONE: readonly MapFilter[] = [];

/** What is in sight of a map, painted at once: the map, and what it is under filters. */
interface Goal {
  readonly map: Pixels;
  readonly filtered: Pixels;
}

/** Less than a test may take, so that it tells what is wrong and not only that it took too long. */
const LONGEST_MS = 200_000;
const wait = (ms: number) => new Promise<void>(resolve => { setTimeout(resolve, ms); });

/** Resolves once `check` throws no more. It leaves the page most of the time, which paints where the check runs: what shows only for a moment it can miss. */
export async function eventually(check: () => void): Promise<void> {
  for (const begun = performance.now(); ;) {
    const start = performance.now();
    try {
      return check();
    } catch (error) {
      if (start - begun > LONGEST_MS) throw error;
    }
    await wait(Math.max(20, 4 * (performance.now() - start)));
  }
}

/** A page with a {@link HexView}, and what it is to show. */
export class ViewBench {
  /** Those of `mockCanvases`. */
  readonly puts = mockCanvases();
  page = new ScrolledPage(this.puts);
  view!: HexView;
  /** {@link expected} of what was asked last: painting it over and over would leave the page no time for the view. */
  private last: { readonly key: readonly unknown[]; readonly goal: Goal } | null = null;

  setWindow(width: number, height: number): void {
    this.page = new ScrolledPage(this.puts, { width, height });
  }

  open(options: HexViewOptions = { workers: 0 }, side = 24, map = MAP): void {
    this.view = new HexView(this.page.box, options);
    this.page.zoom(map, side);
  }

  dispose(): void {
    this.view.dispose();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }

  /** The later frames of the water, over the picture they belong to. */
  get waves(): readonly HTMLCanvasElement[] {
    return this.page.canvases.filter(({ style }) => style.visibility !== '');
  }

  /** The picture of the level that is looked at. */
  get picture(): HTMLCanvasElement {
    return this.page.canvases.filter(canvas => !this.waves.includes(canvas)).at(-2)!;
  }

  expected(map: HexMap, side: number, filters: readonly MapFilter[] = NONE): Goal {
    const scene = seenAt(map, side);
    const land = new Land(areLitBy(filters) ? litScene(scene) : scene);
    const box = insideOf(this.page.sight, scene);
    const { picture, ...guides } = mapPainter(land)(box);
    const filtered = { ...picture, data: picture.data.slice() };
    applyFilters(filtered, guides, filters, filter => regionPainter(land, filter)(box));
    return { map: picture, filtered };
  }

  /** Expects the topmost picture and its filters to show `map` as if both were painted at once. */
  expectShown(map: HexMap, side = 24, filters: readonly MapFilter[] = NONE): void {
    const over = this.page.canvases[this.page.canvases.length - 1];
    const goal = this.goalOf(map, side, filters);
    if (filters.length > 0) return this.expectOn([this.picture, over], goal);
    expect(firstDifference(this.page.shownOn(this.picture), goal.map)).toBeNull();
    expect(over.width).toBe(0);
  }

  /** Expects a picture and the filters over it to show `goal`. */
  expectOn([picture, over]: readonly HTMLCanvasElement[], goal: Goal): void {
    const { page } = this;
    const shown = page.shownOn(picture);
    expect(firstDifference(shown, goal.map)).toBeNull();
    const layer = page.shownOn(over);
    const apart = shown.data.map((value, i) => {
      const share = layer.data[i - i % 4 + 3] / 255;
      return i % 4 === 3 ? 0 : Math.abs(value * (1 - share) + layer.data[i] * share - goal.filtered.data[i]);
    });
    expect(apart.reduce((most, by) => Math.max(most, by))).toBeLessThan(3);
  }

  /** Waits until nothing more was painted for many turns of the page, however long those take. */
  async untilStill(): Promise<void> {
    for (let turns = 0, before = -1; turns < 100; turns++) {
      if (before !== this.puts.length) [turns, before] = [0, this.puts.length];
      await wait(6);
    }
  }

  private goalOf(map: HexMap, side: number, filters: readonly MapFilter[]): Goal {
    const { page } = this;
    const key = [map, side, filters, page, page.sight.left, page.sight.top];
    if (this.last?.key.some((part, i) => part !== key[i]) ?? true) this.last = { key, goal: this.expected(map, side, filters) };
    return this.last!.goal;
  }
}
