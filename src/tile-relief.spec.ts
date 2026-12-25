import { describe, expect, it } from 'vitest';
import { drawnCellAt, drawnCentre, hexDistance } from './hex-layout.js';
import { TILE_SIDE, readTileRecipe } from './tile-recipe.js';
import { Relief, boxOf, type Grown } from './tile-relief.js';
import { hexScene } from './tile-scene.js';
import { summitsOf } from './tile-summits.js';
import { atNumber, letterMap, numberOf, seenAs, type At, type Seen } from './testing/letter-map.js';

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
      const centre = drawnCentre(col, row);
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
      const [col, row] = atNumber(rows[0].length, drawnCellAt({ cols: rows[0].length, rows: rows.length }, { x, y: foot })!);
      const around = Array.from({ length: 49 }, (_, i): At => [col - 3 + i % 7, row - 3 + Math.floor(i / 7)]).filter(([c, r]) => isLand(c, r) && (c - col) ** 2 + (r - row) ** 2 <= 10);
      const deepest = Math.max(...around.map(cell => distanceFromEdge(rows, drawnCentre(...cell).x, drawnCentre(...cell).y, isLand)));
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
      const sight = new Map<number, number>();
      for (const [col, row] of walk.slice(0, steps)) {
        for (let i = 0; i < 25; i++) {
          const [dx, dy] = [i % 5 - 2, Math.floor(i / 5) - 2];
          if (dx * dx + dy * dy <= 5 && row + dy >= 0) sight.set((row + dy) * cols + col + dx, 0);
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
        const at = drawnCentre(col, row);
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
        const { x, y } = drawnCentre(...cells[i]);
        const box = boxOf(grown, TILE_SIDE);
        return x > box.left && x < box.right && y > box.top && y < box.bottom;
      }));
      expect(overMiddle.length > 0).toBe(places.length === 0);
    }
  });

  it('lets nothing reach over the middle of a cell with a marker', () => {
    const rows = wide(16, 16);
    const places: At[] = [[7, 7], [2, 11], [12, 2]];
    const covering = (standing: readonly Grown[]) => standing.filter(grown => places.some(place => {
      const { x, y } = drawnCentre(...place);
      const box = boxOf(grown, TILE_SIDE);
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
    const sight = new Map(Array.from({ length: cols * cols }, (_, cell): [number, number] => [cell, 0]).filter(([cell]) => isSeen(cell)));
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
            const at = drawnCellAt({ cols, rows: cols }, { x: x + summit.x / TILE_SIDE, y: foot + (summit.foot - up) / TILE_SIDE });
            const isClear = at !== null && seen(at);
            if (!isClear) covered.push(`${x},${foot} ${up} of ${summit.height}`);
          }
        }
      }
      expect(covered).toEqual([]);
    }
  });
});
