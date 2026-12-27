import { describe, expect, it } from 'vitest';
import { FAR_VIEWS } from './far-view.js';
import { cellsIn, extentOf, numberIn, type CellRect } from './hex-layout.js';
import { UNSEEN, type HexMap } from './hex-map.js';
import { insideOf, pictureKey, scenesOf, wholeBox, type HexScene, type PixelBox } from './hex-scene.js';
import { FILTERS } from './map-filter.js';
import { firstDifference } from './testing/picture-compare.js';
import { changedBoxes, movingBox } from './tile-change.js';
import { regionPainter } from './tile-filter.js';
import { Land } from './tile-land.js';
import { hash } from './tile-noise.js';
import { frontPainter, mapPainter, waterPainter } from './tile-paint.js';
import type { Pixels } from './tile-pixels.js';

const [COLS, ROWS] = [150, 142];
/** How many cells of a part lie around those that are painted from it. */
const RING = 60;
const PATCHES = [
  'mountain', 'mountain', 'hills', 'city', 'city', 'town', 'lake', { kind: 'forest', above: 'clouds' }, { kind: 'snow', spill: 'far', fringe: 'round' }, { kind: 'swamp', spill: 'far', fringe: 'angular' }, { kind: 'farmland', layout: 'rows' }, 'structure', { kind: 'forest', layout: 'each' },
] as const;
/** The last of them that rises. */
const RISES = PATCHES.lastIndexOf('hills');
const LINES = ['river', 'road', 'wall', 'gate', 'track', { kind: 'wall', material: 'wood' }] as const;
const [MOUNTAIN, CITY, TREES] = [PATCHES.indexOf('mountain'), PATCHES.indexOf('city'), PATCHES.length - 1];
const [RIVER, ROAD, WALL, GATE, TRACK, FENCE] = LINES.map((_, i) => PATCHES.length + i);

/** Patches of land with cells kept clear and some never seen; each of `spots` has mountains in the north-west, trees in the north-east, a city in the south-east, and a river, a road, a track, walls with gates and a fence through it. */
function patchwork(seed: number, spots: readonly CellRect[]): HexMap {
  const patch = 7;
  const lookAt = (x: number, y: number) => {
    const [i, j] = [Math.floor(x / patch), Math.floor(y / patch)];
    const middles = [-1, 0, 1].flatMap(b => [-1, 0, 1].map(a => {
      const [col, row] = [i + a, j + b];
      return { far: (x - (col + hash(col, row, seed)) * patch) ** 2 + (y - (row + hash(col, row, seed + 1)) * patch) ** 2, look: Math.floor(hash(col, row, seed + 2) * PATCHES.length) };
    }));
    return middles.reduce((best, middle) => (middle.far < best.far ? middle : best)).look;
  };
  const cells = Array.from({ length: COLS * ROWS }, (_, cell) => lookAt(cell % COLS, Math.floor(cell / COLS)));
  for (const { west, north, east, south } of spots) {
    for (let cell = 0; cell < cells.length; cell++) {
      const [col, row] = [cell % COLS, Math.floor(cell / COLS)];
      if (Math.hypot(col - west + 1, row - north + 1) < 7) cells[cell] = MOUNTAIN;
      if (Math.hypot(col - east, row - north) < 4) cells[cell] = TREES;
      if (Math.hypot(col - east, row - south) < 6) cells[cell] = CITY;
    }
    for (let col = 0; col < COLS; col++) {
      cells[(north + 2) * COLS + col] = col % 11 === 3 ? GATE : WALL;
      cells[(south - 1) * COLS + col] = ROAD;
      if (col % 9 > 1) cells[(south - 3 - (col % 9 >> 2)) * COLS + col] = col % 2 ? FENCE : TRACK;
    }
    for (let row = 0; row < ROWS; row++) cells[row * COLS + west + 4 + (row >> 1) % 2] = RIVER;
    for (let row = 0; row < ROWS; row++) cells[row * COLS + east - 1] = WALL;
  }
  const isDark = (cell: number) => hash(Math.floor(cell % COLS / 4), Math.floor(cell / COLS / 4), seed + 3) < 0.06;
  return {
    cols: COLS, rows: ROWS, looks: [...PATCHES, ...LINES], gridLines: true,
    cells: cells.map((look, cell) => (isDark(cell) ? UNSEEN : look)),
    // What stands under a marker on a single cell of mountains goes by the number of the cell.
    keepClear: cells.flatMap((look, cell) => (look > RISES && hash(cell, 1, seed) < 0.04 ? [cell] : [])),
  };
}

/** The cells of `scene` in `rect` as a scene of their own. */
function cutOut(scene: HexScene, rect: CellRect): HexScene {
  const { west, north, east, south } = rect;
  const cells = cellsIn(scene, rect);
  const of = (all: Int16Array) => Int16Array.from(cells, cell => all[cell]);
  const { terrain, land, ground, under, marked } = scene;
  return {
    ...scene, west, north, cols: east - west + 1, rows: south - north + 1,
    terrain: of(terrain), land: of(land), ground: of(ground), under: of(under), marked: new Set(cells.flatMap((cell, at) => (marked.has(cell) ? [at] : []))),
  };
}

const lastOf = <T>(steps: Generator<void, T>): T => {
  let step = steps.next();
  while (!step.done) step = steps.next();
  return step.value;
};

/** Everything that is painted of `land` in `box`, a filter over the cells of the map that `isIn` holds for among it. */
function picturesOf(land: Land, box: PixelBox, isIn: (col: number, row: number) => boolean): Readonly<Record<string, Pixels | null>> {
  const { scene } = land;
  const { west, north, east, south } = extentOf(scene);
  const cells: number[] = [];
  for (let row = north; row <= south; row++) for (let col = west; col <= east; col++) if (isIn(col, row)) cells.push(numberIn(scene, col, row));
  const [wave1 = null, wave2 = null, wave3 = null] = waterPainter(land)(box) ?? [];
  return { ...mapPainter(land)(box), wave1, wave2, wave3, front: frontPainter(land)(box, (box.top + box.bottom) / 2), region: regionPainter(land, { ...FILTERS.remembered, cells })(box) };
}

/** The first pixel that each of the pictures differs at. */
function differences(some: ReturnType<typeof picturesOf>, others: ReturnType<typeof picturesOf>): string[] {
  return Object.keys(some).flatMap(name => {
    const [a, b] = [some[name], others[name]];
    const at = a && b ? firstDifference(a, b) : a === b ? null : 'only in one';
    return at === null ? [] : [`${name}: ${at}`];
  });
}

describe('a part of a map', () => {
  /** The rows that the cut begins at are even for the first and odd for the second; the last is in the corner of the map. */
  const SPOTS = [['from an even row on', { west: 72, north: 66, east: 83, south: 74 }], ['from an odd row on', { west: 77, north: 65, east: 86, south: 73 }], ['with the corner of the map', { west: 138, north: 133, east: 149, south: 141 }]] as const;
  const MAPS = SPOTS.map(([, spot], i) => patchwork(3 + i, [spot]));

  /** What the ring and the cells of `spot` lie in, on the map. */
  const withRing = ({ west, north, east, south }: CellRect): CellRect => ({ west: Math.max(0, west - RING), north: Math.max(0, north - RING), east: Math.min(COLS - 1, east + RING), south: Math.min(ROWS - 1, south + RING) });

  const cases = SPOTS.flatMap(([where, spot], i) => [24, 6].map(side => [where, side, spot, i] as const));

  it.each(cases)('cut out %s, is painted as on the whole map at %i pixels a cell', (_where, side, spot, i) => {
    const { view } = FAR_VIEWS.find(far => far.side === side)!;
    const whole = scenesOf(MAPS[i])(side, view);
    const part = cutOut(whole, withRing(spot));
    expect([part.north % 2, part.west > 0]).toEqual([i === 0 ? 0 : 1, true]);
    const box = insideOf({ left: spot.west * side, top: spot.north * side, right: (spot.east + 2) * side, bottom: (spot.south + 2) * side }, whole);
    const isIn = (col: number, row: number) => (col >> 2) + (row >> 2) & 1;
    const [own, all] = [part, whole].map(scene => picturesOf(new Land(scene), box, (col, row) => isIn(col, row) === 1));
    expect(all['wave1'] !== null && all['region'] !== null && all['front'] !== null && all['lights'] !== null).toBe(true);
    expect(differences(own, all)).toEqual([]);
  });

  it.each(cases)('cut out %s, has the same changes in it as the whole map at %i pixels a cell', (_where, side, spot, i) => {
    const { view } = FAR_VIEWS.find(far => far.side === side)!;
    const at = spot.north * COLS + spot.west + 1;
    const map = MAPS[i];
    const [before, next] = [map, { ...map, cells: Array.from(map.cells, (look, cell) => (cell === at ? (look + 4) % PATCHES.length : look)) }].map(each => scenesOf(each)(side, view));
    const changesOf = (cut: (scene: HexScene) => HexScene) => lastOf(changedBoxes(new Land(cut(before)), new Land(cut(next))));
    const all = changesOf(scene => scene);
    expect(all.length).toBeGreaterThan(0);
    expect(changesOf(scene => cutOut(scene, withRing(spot)))).toEqual(all);
  });

  it('is another than one as large somewhere else', () => {
    const whole = scenesOf({ cols: COLS, rows: ROWS, cells: Array(COLS * ROWS).fill(0), looks: ['grass'] })(6);
    const [one, east, south] = [[20, 20], [21, 20], [20, 21]].map(([west, north]) => cutOut(whole, { west, north, east: west + 9, south: north + 9 }));
    for (const other of [east, south]) {
      expect(pictureKey(other)).not.toBe(pictureKey(one));
      expect(lastOf(changedBoxes(new Land(one), new Land(other)))).toEqual([wholeBox(other)]);
    }
    expect(lastOf(changedBoxes(new Land(one), new Land(one)))).toEqual([]);
  });

  it('has its moving water where it is on the map', () => {
    const cells = Array.from({ length: COLS * ROWS }, (_, cell) => (cell === 70 * COLS + 80 ? 1 : 0));
    const whole = scenesOf({ cols: COLS, rows: ROWS, cells, looks: ['grass', 'lake'] })(24);
    const box = movingBox(new Land(whole));
    expect(box).not.toBeNull();
    expect(movingBox(new Land(cutOut(whole, { west: 71, north: 63, east: 90, south: 78 })))).toEqual(box);
  });
});
