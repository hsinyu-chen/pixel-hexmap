import { describe, expect, it } from 'vitest';
import { cellAt, centerAt, hexDistance, type MapPoint } from './hex-layout.js';
import { CELL_SIDE, readTileRecipe } from './tile-recipe.js';
import { Relief, boxOf, type Grown } from './tile-relief.js';
import { hexScene, scenesOf } from './hex-scene.js';
import type { TerrainLook } from './looks.js';
import { summitsOf } from './tile-summits.js';
import { Bands } from './tile-bands.js';
import { Climbs } from './tile-climb.js';
import { atNumber, letterMap, numberOf, seenAs, type At, type Seen } from './testing/letter-map.js';
import { DARK_LAND, MOUNTAIN_LOOKS, climbsOf, overlap, wildMountains } from './testing/mountain-ways.js';

const SHROOM = readTileRecipe({ ground: { base: '#000000' }, props: [{ width: 12, height: 14, grows: true, shapes: [{ kind: 'dome', w: 12, h: 8, color: '#ff0000' }] }] }).recipe;
/** A mountain on either side of the middle, and a tall one far off it with a low one. */
const PAIRS = [[{ x: 0, y: 0, w: 12, h: 15 }, { x: 12, y: 0, w: 12, h: 15 }], [{ x: 6, y: 0, w: 18, h: 15 }, { x: 0, y: 6, w: 8, h: 9 }]]
  .map(boxes => readTileRecipe({ ground: { base: '#777777' }, props: [{ width: 24, height: 15, grows: true, amount: 6, shapes: boxes.map(box => ({ ...box, kind: 'peak', color: '#888888' })) }] }).recipe);
const TILES = { m: 'mountain', l: { kind: 'mountain', size: 'large' }, g: 'grass', s: SHROOM, p: PAIRS[0], q: PAIRS[1] } as const;

const BLOB = ['ggggggggggggg', 'gggggmmmmgggg', 'gggmmmmmmmmgg', 'ggmmmmmmmmmmg', 'gmmmmmmmmmmmg', 'gmmmmmmmmmmmg', 'gmmmmmmmmmmmg', 'ggmmmmmmmmmgg', 'ggggmmmgggggg', 'ggggggggggggg', 'gmggmmgggggmg'];
const wide = (cols: number, rows: number, letter = 'm') => Array.from({ length: rows }, () => letter.repeat(cols));

function reliefOf(rows: readonly string[], sight: Seen | null = null, places: readonly At[] = []): Relief {
  const relief = Relief.of(hexScene(seenAs(letterMap(rows, TILES, places), sight)));
  if (!relief) throw new Error('nothing grows');
  return relief;
}

function allOf(relief: Relief, rows: readonly string[]): Grown[] {
  return Array.from({ length: rows.length * rows[0].length }, (_, cell) => relief.standingOn(cell)).flat();
}

/** How far a point is from every cell of `rows` that `isLand` does not hold for, on the grid or around it. */
function distanceFromEdge(rows: readonly string[], x: number, y: number, isLand: (col: number, row: number) => boolean): number {
  let nearest = Infinity;
  for (let row = -1; row <= rows.length; row++) {
    for (let col = -1; col <= rows[0].length; col++) {
      if (isLand(col, row)) continue;
      const centre = centerAt(col, row);
      nearest = Math.min(nearest, hexDistance(x - centre.x, y - centre.y));
    }
  }
  return nearest;
}

const idOf = ({ x, foot, height, form }: Grown) => [x, foot, height, form.kind, form.blunt, form.seed].join();

describe('Relief', () => {
  it('is none for a map where nothing grows', () => {
    expect(Relief.of(hexScene(letterMap(['gg'], TILES)))).not.toBeNull();
    expect(Relief.of(hexScene(letterMap(['gg'], { g: 'grass' })))).toBeNull();
  });

  it('counts a cell as at most three cells deep, and one of another terrain as not deep', () => {
    const rows = wide(20, 20);
    const relief = reliefOf(rows);
    const depths = Array.from({ length: 400 }, (_, cell) => relief.depthOf(cell));
    expect(Math.max(...depths)).toBe(3);
    expect(depths[0]).toBeCloseTo(0.5);
    expect(depths[10 * 20 + 1]).toBeGreaterThan(depths[10 * 20]);
    expect(reliefOf(['mgm']).depthOf(1)).toBe(0);
  });

  it.each([['mountains', BLOB], ['mushrooms', BLOB.map(row => row.replaceAll('m', 's'))]])('leaves the edge of %s bare, and lets the ones further in be larger', (_case, rows) => {
    const isLand = (col: number, row: number) => (rows[row]?.[col] ?? 'g') !== 'g';
    const standing = allOf(reliefOf(rows), rows).map(({ x, foot, height }) => {
      const [col, row] = atNumber(rows[0].length, cellAt({ cols: rows[0].length, rows: rows.length }, { x, y: foot })!);
      const around = Array.from({ length: 49 }, (_, i): At => [col - 3 + i % 7, row - 3 + Math.floor(i / 7)]).filter(([c, r]) => isLand(c, r) && (c - col) ** 2 + (r - row) ** 2 <= 10);
      const deepest = Math.max(...around.map(cell => distanceFromEdge(rows, centerAt(...cell).x, centerAt(...cell).y, isLand)));
      return { height, inside: distanceFromEdge(rows, x, foot, isLand) / Math.min(3, deepest) };
    });
    expect(standing.length).toBeGreaterThan(50);
    expect(Math.min(...standing.map(({ inside }) => inside))).toBeGreaterThan(0.15);
    const mean = (heights: number[]) => heights.reduce((sum, height) => sum + height, 0) / heights.length;
    const [outer, inner] = [standing.filter(({ inside }) => inside < 0.5), standing.filter(({ inside }) => inside > 0.8)].map(part => Math.max(...part.map(({ height }) => height)));
    expect(inner).toBeGreaterThan(outer * 1.5);
    expect(inner).toBeLessThanOrEqual(66);
    expect(mean(standing.map(({ height }) => height))).toBeLessThan(inner / 2);
  });

  it('puts the same things in the same places whichever cell is asked for first', () => {
    const relief = reliefOf(BLOB);
    const cells = Array.from({ length: BLOB.length * BLOB[0].length }, (_, cell) => cell);
    const backwards = new Map([...cells].reverse().map(cell => [cell, relief.standingOn(cell).map(idOf)]));
    expect(cells.flatMap(cell => backwards.get(cell) ?? [])).toEqual(allOf(reliefOf(BLOB), BLOB).map(idOf));
  });

  describe('while someone walks through mountains, there and back beside the way', () => {
    const [cols, rows] = [40, 16];
    const land = wide(cols, rows);
    const walk = [...Array.from({ length: 28 }, (_, i): At => [4 + i, 5]), ...Array.from({ length: 16 }, (_, i): At => [31 - i, 9])];
    /** What stands once the first `steps` cells of the walk have been looked around from. */
    const standingAfter = (steps: number): Grown[] => {
      const sight = new Set<number>();
      for (const [col, row] of walk.slice(0, steps)) {
        for (let i = 0; i < 25; i++) {
          const [dx, dy] = [i % 5 - 2, Math.floor(i / 5) - 2];
          if (dx * dx + dy * dy <= 5 && row + dy >= 0) sight.add((row + dy) * cols + col + dx);
        }
      }
      return allOf(reliefOf(land, sight), land);
    };

    it.each([[1, 14, 80], [15, 20, 200], [21, 25, 250], [26, 30, 300], [31, 35, 250], [36, 40, 250], [41, 44, 200]])('keeps each one more than eight cells away as it is at each of the steps %i to %i', (first, last, least) => {
      let before = first === 1 ? [] : standingAfter(first - 1);
      let far = 0;
      const changed: string[] = [];
      for (let step = first; step <= last; step++) {
        const [col, row] = walk[step - 1];
        const now = standingAfter(step);
        const at = centerAt(col, row);
        const ids = new Set(now.map(idOf));
        for (const grown of before.filter(({ x, foot, height }) => height >= 12 && Math.hypot(x - at.x, foot - at.y) > 8)) {
          far++;
          if (!ids.has(idOf(grown))) changed.push(`${grown.x},${grown.foot} at ${col},${row}`);
        }
        before = now;
      }
      expect(changed).toEqual([]);
      expect(far).toBeGreaterThan(least);
    });
  });

  it.each(['m', 'l'])('has something in every cell of it that stands alone, off the middle where a marker is: %s', letter => {
    const side = 24;
    const rows = Array.from({ length: side }, (_, r) => Array.from({ length: side }, (_, c) => (r % 2 === 1 && c % 2 === 1 ? letter : 'g')).join(''));
    const cells = rows.flatMap((row, r) => [...row].flatMap((at, c): At[] => (at === letter ? [[c, r]] : [])));
    for (const places of [[], cells]) {
      const relief = reliefOf(rows, null, places);
      const standing = cells.map(cell => relief.standingOn(numberOf(side, cell)));
      expect(standing.filter(all => all.length === 0)).toEqual([]);
      const overMiddle = standing.filter((all, i) => all.some(grown => {
        const { x, y } = centerAt(...cells[i]);
        const box = boxOf(grown, CELL_SIDE);
        return x > box.left && x < box.right && y > box.top && y < box.bottom;
      }));
      expect(overMiddle.length > 0).toBe(places.length === 0);
    }
  });

  it('lets nothing reach over the middle of a cell with a marker', () => {
    const rows = wide(16, 16);
    const places: At[] = [[7, 7], [2, 11], [12, 2]];
    const covering = (standing: readonly Grown[]) => standing.filter(grown => places.some(place => {
      const { x, y } = centerAt(...place);
      const box = boxOf(grown, CELL_SIDE);
      return x > box.left && x < box.right && y > box.top && y < box.bottom;
    }));
    expect(covering(allOf(reliefOf(rows), rows)).length).toBeGreaterThan(0);
    const around = allOf(reliefOf(rows, null, places), rows);
    expect(covering(around)).toEqual([]);
    expect(around.length).toBeGreaterThan(100);
  });

  it.each([['mountains', 'm'], ['pairs of mountains', 'p'], ['tall mountains beside low ones', 'q']])('keeps every top of %s clear of the dark and of the edge of the map', (_case, letter) => {
    const cols = 18;
    const isSeen = (cell: number) => (cell % cols - 8) ** 2 + (Math.floor(cell / cols) - 8) ** 2 <= 22;
    const sight = new Set([...Array(cols * cols).keys()].filter(isSeen));
    const rows = wide(cols, cols, letter);
    for (const [relief, seen] of [[reliefOf(rows, sight), isSeen], [reliefOf(rows), () => true]] as const) {
      const standing = allOf(relief, rows);
      expect(standing.some(({ height }) => height > 40)).toBe(true);
      const covered: string[] = [];
      for (const { prop, x, foot, height, form } of standing) {
        const summits = prop.parts.flatMap(part => ('shape' in part ? summitsOf(part.shape, prop, height / prop.height, form) : []));
        expect(summits.length).toBeGreaterThan(0);
        for (const summit of summits) {
          for (let up = 0; up <= summit.height; up++) {
            const at = cellAt({ cols, rows: cols }, { x: x + summit.x / CELL_SIDE, y: foot + (summit.foot - up) / CELL_SIDE });
            const isClear = at !== null && seen(at);
            if (!isClear) covered.push(`${x},${foot} ${up} of ${summit.height}`);
          }
        }
      }
      expect(covered).toEqual([]);
    }
  });
});

describe('the mountains by ways and waters that climb', () => {
  const [cols, rows] = [36, 30];
  const wild = (seed: number) => {
    const scene = scenesOf(wildMountains(seed, cols, rows))(seed % 2 === 0 ? 24 : 12);
    const climbs = Climbs.of(scene, Bands.of(scene), DARK_LAND)!;
    return { scene, climbs, relief: Relief.of(climbs.risen, climbs)!, ...climbsOf(scene) };
  };

  /** All that stands in the columns `cols` of a range that runs down the map for 40 rows, all of them `row`. */
  const alongRange = (row: string, cols: readonly number[]) => {
    const scene = scenesOf(letterMap(Array<string>(40).fill(row), MOUNTAIN_LOOKS))(24);
    const climbs = Climbs.of(scene, Bands.of(scene), DARK_LAND);
    const relief = Relief.of(climbs?.risen ?? scene, climbs)!;
    return Array.from({ length: 40 }, (_, at) => cols.flatMap(col => relief.standingOn(at * row.length + col))).flat();
  };

  it('come first in their cell, and have all others stand off what climbs and low enough to hide none of it', () => {
    let [byThem, others, cut] = [0, 0, 0];
    for (const seed of [31, 32, 33, 34]) {
      const { scene, climbs, relief, ways, mountains } = wild(seed);
      scene.terrain.forEach((_, cell) => {
        const standing = relief.standingOn(cell);
        const hosts = climbs.climbs(cell) ? mountains.hostsOf(cell) : [];
        for (const [i, grown] of standing.entries()) {
          const { prop, x, foot, height, order } = grown;
          const host = hosts.find(each => each.x === x && each.foot === foot);
          if (host) {
            expect([i < hosts.length, order]).toEqual([true, host.order]);
            byThem++;
            if (grown.cut) cut++;
            continue;
          }
          others++;
          expect([order, grown.cut, mountains.isTaken({ x, y: foot })]).toEqual([foot, null, false]);
          for (const { stops } of ways.linesNear({ west: x - 6, north: foot - 6, east: x + 5, south: foot })) {
            const over = Math.max(...stops.filter((_, at) => at % 2 === 0).map(stop => overlap(x, foot, height, prop.width / prop.height / 2, stop)));
            expect(over, `${cell} of ${seed}`).toBeLessThan(1e-9);
          }
        }
      });
    }
    expect([byThem > 200, others > 1000, cut > 20]).toEqual([true, true, true]);
  });

  it.each([['river', 'w'], ['road', 'r']])('cover the land beside a %s about as much as they do with none there, in a narrow range and in wider ones', (_what, letter) => {
    /** The share of the columns `beside` that mountains hide. */
    const covered = (row: string, beside: readonly number[]) => {
      const all = alongRange(row, [...row].map((_, col) => col));
      const points = Array.from({ length: 30 }, (_, i) => beside.map(col => centerAt(col, i + 5))).flat()
        .flatMap(({ x, y }) => Array.from({ length: 36 }, (_, i) => ({ x: x + (i % 6 - 2.5) / 6, y: y + (Math.floor(i / 6) - 2.5) / 6 })));
      const isHidden = ({ x, y }: MapPoint) => all.some(({ prop, x: atX, foot, height }) => {
        const up = (foot - y) * CELL_SIDE;
        return up >= 0 && up < height && Math.abs(x - atX) * CELL_SIDE < prop.width / prop.height / 2 * (height - up);
      });
      return points.filter(isHidden).length / points.length;
    };
    for (const [row, beside] of [['gggm.mggg', [3, 5]], ['ggmm.mmgg', [2, 3, 5, 6]], ['gmmm.mmmg', [3, 5]]] as const) {
      expect(covered(row.replace('.', letter), beside), row).toBeGreaterThan(0.8 * covered(row.replace('.', 'm'), beside));
    }
  });

  it.each([['river', 'w'], ['road', 'r']])('leave room for others in the cells beside a %s, though the range is deepest where that runs', (_what, letter) => {
    const highOnes = (row: string) => alongRange(row, [2, 3, 5, 6]).filter(({ height }) => height > 12).length;
    expect(highOnes(`ggmm${letter}mmgg`)).toBeGreaterThan(highOnes('ggmmmmmgg'));
  });

  it('let others rise as high right north of a river as in the middle of the range, since that is as deep in it', () => {
    const rows = Array.from({ length: 9 }, (_, row) => (row === 4 ? 'w' : 'm').repeat(30));
    const scene = scenesOf(letterMap(rows, MOUNTAIN_LOOKS))(24);
    const climbs = Climbs.of(scene, Bands.of(scene), DARK_LAND)!;
    const relief = Relief.of(climbs.risen, climbs)!;
    const north = Array.from({ length: 30 }, (_, col) => relief.standingOn(3 * 30 + col)).flat();
    expect(north.filter(({ height }) => height > 40).length).toBeGreaterThan(5);
  });

  it('are peaks, and as high as those get, where hills grow among them', () => {
    const shape = (kind: 'peak' | 'mound', w: number, h: number) => ({ name: kind, amount: 5, width: w, height: h, grows: true, shapes: [{ kind, x: 0, y: 0, w, h, color: '#808080' }] });
    const mixed: TerrainLook = { ground: { base: '#777777', layers: [] }, height: 6, liquid: false, props: [shape('mound', 12, 24), shape('peak', 24, 8), shape('mound', 20, 20), shape('peak', 24, 10)] };
    const scene = scenesOf(letterMap(Array.from({ length: 7 }, (_, row) => (row === 3 ? 'r' : 'z').repeat(24)), { ...MOUNTAIN_LOOKS, z: mixed }))(24);
    const climbs = Climbs.of(scene, Bands.of(scene), DARK_LAND)!;
    const relief = Relief.of(climbs.risen, climbs)!;
    const hosts = Array.from({ length: 24 }, (_, col) => relief.standingOn(3 * 24 + col).slice(0, climbs.hostsOf(3 * 24 + col).length)).flat();
    expect(hosts.length).toBeGreaterThan(10);
    expect(hosts.filter(({ prop, height }) => !prop.isPeak || height > prop.tallest)).toEqual([]);
    // As often the one as the other, though the hills are listed before each.
    const low = hosts.filter(({ prop }) => prop.height === 8).length / hosts.length;
    expect(Math.abs(low - 0.5)).toBeLessThan(0.25);
    const all = Array.from(scene.terrain, (_, cell) => relief.standingOn(cell)).flat();
    expect(all.some(({ prop }) => !prop.isPeak)).toBe(true);
  });

  it('are drawn no further off the cell that has them than it says', () => {
    for (const seed of [35, 36, 37, 38]) {
      const { scene: { side, terrain }, relief } = wild(seed);
      const { side: aside, up, down } = relief.reach;
      terrain.forEach((_, cell) => {
        const [col, row] = atNumber(cols, cell);
        for (const grown of relief.standingOn(cell)) {
          const { left, top, right, bottom } = boxOf(grown, side);
          const { x, y } = centerAt(col, row);
          expect([left > x - 0.5 - aside, right < x + 0.5 + aside, top > y - 0.75 - up, bottom < y + 0.75 + down], `${cell} of ${seed}`).toEqual([true, true, true, true]);
        }
      });
    }
  });

  it('are in the cells of a way through them, where a flat one has none, and leave those far from it where they are', () => {
    const letters = Array.from({ length: 24 }, (_, row) => (row === 3 ? 'r' : 'm').repeat(20));
    const [scene, level] = [letters, letters.map(line => line.replaceAll('r', 's'))].map(each => scenesOf(letterMap(each, MOUNTAIN_LOOKS))(24));
    const climbs = Climbs.of(scene, Bands.of(scene), DARK_LAND)!;
    const [near, flat] = [Relief.of(climbs.risen, climbs)!, Relief.of(level)!];
    const row = (relief: Relief, at: number) => Array.from({ length: 20 }, (_, col) => relief.standingOn(at * 20 + col)).flat();
    expect(row(near, 3).some(({ cut }) => cut)).toBe(true);
    expect(row(flat, 3)).toEqual([]);
    expect(row(near, 22).map(({ x, foot }) => [x, foot])).toEqual(row(flat, 22).map(({ x, foot }) => [x, foot]));
  });
});
