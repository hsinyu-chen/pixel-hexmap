import { describe, expect, it } from 'vitest';
import { FAR_VIEWS } from './far-view.js';
import { cellsIn, colIn, extentOf, numberIn, rowIn, type CellRect } from './hex-layout.js';
import { UNSEEN, type HexMap } from './hex-map.js';
import { insideOf, litScene, pictureKey, scenesOf, wholeBox, type HexScene, type PixelBox } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { FILTERS } from './map-filter.js';
import { mapWithBridges } from './testing/bridge-maps.js';
import { changedBetween, firstDifference } from './testing/picture-compare.js';
import { MOUNTAIN_LOOKS, wildMountains } from './testing/mountain-ways.js';
import { partOf, roomOf } from './scene-part.js';
import { around } from './tile-box.js';
import { changedBoxes, movingBox } from './tile-change.js';
import { regionPainter } from './tile-filter.js';
import { BRIDGE_ROOM, Land } from './tile-land.js';
import { hash, noise } from './tile-noise.js';
import { frontPainter, mapPainter, waterPainter } from './tile-paint.js';
import type { Pixels } from './tile-pixels.js';

const [COLS, ROWS] = [150, 142];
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
  /** The rows that the part begins at are even for the first and odd for the second; the last is in the corner of the map. */
  const SPOTS = [['from an even row on', { west: 72, north: 66, east: 83, south: 74 }], ['from an odd row on', { west: 77, north: 65, east: 86, south: 73 }], ['with the corner of the map', { west: 138, north: 133, east: 149, south: 141 }]] as const;
  const MAPS = SPOTS.map(([, spot], i) => patchwork(3 + i, [spot]));

  /** The cells of `spot` with `room` around them, off the map too. */
  const withRoom = ({ west, north, east, south }: CellRect, room: number): CellRect => ({ west: west - room, north: north - room, east: east + room, south: south + room });

  const cases = SPOTS.flatMap(([where, spot], i) => [24, 6].map(side => [where, side, spot, i] as const));

  it.each(cases)('cut out %s, is painted as on the whole map at %i pixels a cell', (_where, side, spot, i) => {
    const { view } = FAR_VIEWS.find(far => far.side === side)!;
    const whole = scenesOf(MAPS[i])(side, view);
    const room = roomOf(whole);
    const part = partOf(whole, withRoom(spot, room + Math.abs(spot.north - room - i) % 2));
    expect([part.north % 2, part.west > 0]).toEqual([i % 2, true]);
    const box = insideOf({ left: spot.west * side, top: spot.north * side, right: (spot.east + 2) * side, bottom: (spot.south + 2) * side }, whole);
    const isIn = (col: number, row: number) => (col >> 2) + (row >> 2) & 1;
    const [own, all] = [part, whole].map(scene => picturesOf(new Land(scene), box, (col, row) => isIn(col, row) === 1));
    expect(all['wave1'] !== null && all['region'] !== null && all['front'] !== null && all['lights'] !== null).toBe(true);
    expect(differences(own, all)).toEqual([]);
  });

  it.each(cases)('cut out %s, is all that a change there takes to find what differs on the whole map at %i pixels a cell', (_where, side, spot, i) => {
    const { view } = FAR_VIEWS.find(far => far.side === side)!;
    const at = spot.north * COLS + spot.west + 1;
    const map = MAPS[i];
    const [before, next] = [map, { ...map, cells: Array.from(map.cells, (look, cell) => (cell === at ? (look + 4) % PATCHES.length : look)) }].map(each => scenesOf(each)(side, view));
    const boxes = lastOf(changedBoxes(before, next));
    expect(boxes.length).toBeGreaterThan(0);
    expect(around(boxes)).toEqual(changedBetween(new Land(before), new Land(next)));
  });

  it('takes as many cells around it as all of the map does, with a marker on that or none', () => {
    for (const keepClear of [[], [70 * COLS + 80]]) {
      for (const { side, view } of FAR_VIEWS) {
        const whole = scenesOf({ cols: COLS, rows: ROWS, cells: Array(COLS * ROWS).fill(0), looks: ['forest', 'swamp'], keepClear })(side, view);
        expect(roomOf(whole)).toBe(new Land(whole).room);
      }
    }
  });

  it('has its bridges by its own numbers for the cells, as they are on all of the map', () => {
    const whole = scenesOf(mapWithBridges(5, 60, 50))(24);
    const part = partOf(whole, { west: 21, north: 13, east: 40, south: 32 });
    const byPlace = (scene: HexScene) => new Map(scene.bridges.map(({ cell, ...bridge }) => [`${colIn(scene, cell)},${rowIn(scene, cell)}`, bridge]));
    const all = byPlace(whole);
    expect(part.bridges.length).toBeGreaterThan(20);
    expect(part.bridges.map(({ cell }) => cell)).toEqual([...part.terrain.keys()].filter(cell => whole.looks[part.terrain[cell]]?.bridge));
    for (const [at, bridge] of byPlace(part)) expect(bridge, at).toEqual(all.get(at));
    expect(partOf(whole, { west: 0, north: 0, east: 3, south: 3 }).bridges).toEqual([]);
  });

  it('takes more cells around it only where the looks of the map have a bridge', () => {
    const roomWith = (...looks: readonly TerrainLook[]) => roomOf(scenesOf({ cols: 3, rows: 1, cells: [0, 0, 0], looks })(24));
    expect(roomWith('sea', 'bridge')).toBeGreaterThanOrEqual(BRIDGE_ROOM);
    expect(roomWith('sea', 'river')).toBeLessThan(BRIDGE_ROOM);
    expect(roomWith('hills', 'bridge')).toBe(roomWith('hills'));
  });

  it('takes those around a bridge that trees and houses make room for, past the ones around these', () => {
    const roomWith = (...looks: readonly TerrainLook[]) => roomOf(scenesOf({ cols: 3, rows: 1, cells: [0, 0, 0], looks })(24));
    for (const kind of ['forest', 'city'] as const) {
      const land = new Land(scenesOf({ cols: 1, rows: 1, cells: [0], looks: [kind] })(24));
      const reach = kind === 'city' ? land.city!.room : land.propReach.changed.up;
      expect(roomWith(kind, 'bridge'), kind).toBeGreaterThanOrEqual(reach + BRIDGE_ROOM);
    }
  });

  it('takes as many around a ferry as around a bridge', () => {
    const of = (...looks: readonly TerrainLook[]) => scenesOf({ cols: 3, rows: 1, cells: [0, 0, 0], looks })(24);
    for (const look of ['sea', 'forest', 'city', { kind: 'mountain', size: 'large' }] as const) {
      const [bridged, ferried] = [of(look, 'bridge'), of(look, 'ferry')];
      expect(roomOf(ferried), JSON.stringify(look)).toBe(roomOf(bridged));
      expect(new Land(ferried).relief?.influence).toBe(new Land(bridged).relief?.influence);
      expect(new Land(ferried).propReach).toEqual(new Land(bridged).propReach);
    }
  });

  it('takes more where high mountains can hide a bridge, which a change of one can reach as far around', () => {
    const of = (...looks: readonly TerrainLook[]) => scenesOf({ cols: 3, rows: 1, cells: [0, 0, 0], looks })(24);
    const [bare, bridged] = [of({ kind: 'mountain', size: 'large' }), of({ kind: 'mountain', size: 'large' }, 'bridge')];
    expect(roomOf(bridged)).toBeGreaterThan(roomOf(bare));
    const { influence, reach: { side, up } } = new Land(bridged).relief!;
    expect(influence).toBeGreaterThanOrEqual(Math.max(side, up) + 2);
  });

  it('is another than one as large somewhere else', () => {
    const whole = scenesOf({ cols: COLS, rows: ROWS, cells: Array(COLS * ROWS).fill(0), looks: ['grass'] })(6);
    const [one, east, south] = [[20, 20], [21, 20], [20, 21]].map(([west, north]) => partOf(whole, { west, north, east: west + 9, south: north + 9 }));
    for (const other of [east, south]) {
      expect(pictureKey(other)).not.toBe(pictureKey(one));
      expect(lastOf(changedBoxes(one, other))).toEqual([wholeBox(other)]);
    }
    expect(lastOf(changedBoxes(one, one))).toEqual([]);
  });

  it('is painted otherwise where it has fewer cells around it than its widest mountains take', () => {
    const range: TerrainLook = { ground: { base: '#777777', layers: [] }, height: 6, liquid: false, size: 'large', density: 'sparse', props: [{ name: 'ridge', amount: 1, grows: true, width: 24, height: 12, shapes: [{ kind: 'peak', x: 0, y: 0, w: 24, h: 12, color: '#888888' }] }] };
    const [side, size] = [12, 420];
    const { view } = FAR_VIEWS.find(far => far.side === side)!;
    const cells = Array.from({ length: size * size }, (_, cell) => (noise(cell % size / 15, Math.floor(cell / size) / 15, 3) > 0.36 ? 0 : 1));
    const whole = scenesOf({ cols: size, rows: size, cells, looks: [range, 'grass'] })(side, view);
    const land = new Land(whole);
    const spots = Array.from({ length: 12 }, (_, i): CellRect => ({ west: 150 + 30 * (i % 4), north: 160 + 30 * (i >> 2), east: 171 + 30 * (i % 4), south: 181 + 30 * (i >> 2) }));
    const isOtherWith = (room: number) => (spot: CellRect) => {
      const box = { left: spot.west * side, top: spot.north * side, right: spot.east * side, bottom: spot.south * side };
      return firstDifference(mapPainter(new Land(partOf(whole, withRoom(spot, room))))(box).picture, mapPainter(land)(box).picture) !== null;
    };
    expect(spots.filter(isOtherWith(24))).not.toEqual([]);
    expect(spots.filter(isOtherWith(roomOf(whole)))).toEqual([]);
  });

  it('has its moving water where it is on the map', () => {
    const cells = Array.from({ length: COLS * ROWS }, (_, cell) => (cell === 70 * COLS + 80 ? 1 : 0));
    const whole = scenesOf({ cols: COLS, rows: ROWS, cells, looks: ['grass', 'lake'] })(24);
    const box = movingBox(new Land(whole));
    expect(box).not.toBeNull();
    expect(movingBox(new Land(partOf(whole, { west: 71, north: 63, east: 90, south: 78 })))).toEqual(box);
  });
});

describe('a part of a map with ways and waters that climb', () => {
  const LETTERS = Object.keys(MOUNTAIN_LOOKS);
  const [cols, rows] = [170, 160];
  const spot: CellRect = { west: 78, north: 73, east: 88, south: 82 };
  /** Mountains with ways, one of them with markings, and waters, one of them of fire, of which a road and a river go through the spot, a city in the south-east of that, trees in the south-west, and markers. */
  const maps = [7, 8].map((seed): HexMap => {
    const { looks: own, cells } = wildMountains(seed, cols, rows);
    const looks = own.map((look, i): TerrainLook => {
      if (LETTERS[i] === 'r') return { kind: 'road', climb: 'natural', markings: 'drawn' };
      return LETTERS[i] === 'w' ? { kind: 'river', climb: 'natural', style: 'infernal' } : look;
    });
    const landAt = (cell: number) => {
      const [col, row] = [cell % cols, Math.floor(cell / cols)];
      if (row === 76) return LETTERS.indexOf('r');
      if (col === 81) return LETTERS.indexOf('w');
      if (Math.hypot(col - 88, row - 82) < 4) return looks.length;
      return Math.hypot(col - 77, row - 82) < 3 ? looks.length + 1 : null;
    };
    return { cols, rows, looks: [...looks, 'city', { kind: 'forest', layout: 'each' }], cells: Array.from(cells, (of, cell) => (hash(cell, 8, seed) < 0.9 ? landAt(cell) : null) ?? of), keepClear: Array.from({ length: 200 }, (_, i) => Math.floor(hash(i, 9, seed) * cols * rows)) };
  });

  it.each([[24, 0], [12, 0], [24, 1], [12, 1]])('is painted as on the whole map at %i pixels a cell, and the same each time: %i', (side, i) => {
    const { view } = FAR_VIEWS.find(far => far.side === side)!;
    const whole = litScene(scenesOf(maps[i])(side, view));
    const room = roomOf(whole);
    const part = partOf(whole, { west: spot.west - room, north: spot.north - room, east: spot.east + room, south: spot.south + room });
    expect(part.cols).toBeLessThan(cols);
    const box = { left: spot.west * side, top: spot.north * side, right: (spot.east + 1) * side, bottom: (spot.south + 1) * side };
    const [own, all, again] = [part, whole, whole].map(scene => new Land(scene));
    expect(cellsIn(whole, spot).filter(cell => all.climbs?.climbs(cell)).length).toBeGreaterThan(5);
    const isIn = (col: number, row: number) => (col + row) % 3 === 0;
    const pictures = picturesOf(all, box, isIn);
    expect([pictures['wave1'] !== null, pictures['shining'] !== null]).toEqual([true, true]);
    expect(differences(picturesOf(own, box, isIn), pictures)).toEqual([]);
    expect(differences(picturesOf(again, box, isIn), pictures)).toEqual([]);
  });

  it('has them where they are however wide the map is', () => {
    const [narrow, wide] = [0, 1].map(more => {
      const map = wildMountains(9, cols, 60);
      const cells = Array.from({ length: (cols + more) * 60 }, (_, cell) => {
        const [col, row] = [cell % (cols + more), Math.floor(cell / (cols + more))];
        return col < cols ? map.cells[row * cols + col] : 0;
      });
      return new Land(scenesOf({ ...map, cols: cols + more, cells })(12));
    });
    const standing = [narrow, wide].map(({ scene, relief }) => cellsIn(scene, { west: 0, north: 0, east: 90, south: 59 }).flatMap(cell => relief!.standingOn(cell)));
    expect(standing[0].filter(({ cut }) => cut).length).toBeGreaterThan(20);
    expect(standing[1].map(({ x, foot, height, order, form }) => [x, foot, height, order, form])).toEqual(standing[0].map(({ x, foot, height, order, form }) => [x, foot, height, order, form]));
  });

  it('takes more cells around it only where the looks of the map have both mountains and something that climbs, whether any of it does or not', () => {
    const roomWith = (letters: string, side: number) => {
      const { view } = FAR_VIEWS.find(far => far.side === side)!;
      return roomOf(scenesOf({ cols: 3, rows: 1, cells: [0, 0, 0], looks: [...letters].map(letter => MOUNTAIN_LOOKS[letter]) })(side, view));
    };
    for (const side of [24, 12]) {
      expect(roomWith('gmr', side)).toBeGreaterThan(roomWith('gms', side));
      expect(roomWith('gmw', side)).toBeGreaterThan(roomWith('gml', side));
      expect(roomWith('gms', side)).toBe(roomWith('gm', side));
      expect(roomWith('ghr', side)).toBe(roomWith('ghs', side));
    }
    expect(roomWith('gmr', 6)).toBe(roomWith('gms', 6));
  });
});
