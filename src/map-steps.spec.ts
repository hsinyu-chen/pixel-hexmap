import { describe, expect, it } from 'vitest';
import { neighborsOf, type GridSize } from './hex-layout.js';
import type { MapKind, MapShape } from './map-prompts.js';
import { stepsShown, type MapStep } from './map-steps.js';

type At = readonly [x: number, y: number];

const SIZE = { cols: 32, rows: 20 };
/** Sizes on which the land bends little and much. */
const SIZES: readonly GridSize[] = [{ cols: 9, rows: 7 }, { cols: 16, rows: 12 }, SIZE, { cols: 36, rows: 22 }, { cols: 60, rows: 40 }];

const put = (terrain: MapKind, shape: MapShape, ...points: readonly At[]): MapStep => ({ terrain, shape, points: points.map(([x, y]) => ({ x, y })) });

const cellsOf = (size: GridSize, base: MapKind, steps: readonly MapStep[]) => stepsShown(size, base, steps).map(step => step?.terrain ?? base);

/** The numbers of the cells of `kinds` on a map all `base` with `steps` put on it. */
function laid(steps: readonly MapStep[], { base = 'grass', size = SIZE }: { readonly base?: MapKind; readonly size?: GridSize } = {}) {
  const cells = cellsOf(size, base, steps);
  return (...kinds: readonly MapKind[]) => cells.flatMap((kind, cell) => (kinds.includes(kind) ? [cell] : []));
}

/** The pieces that `cells` fall into. */
function piecesOf(cells: readonly number[], size: GridSize = SIZE): number[][] {
  const left = new Set(cells);
  return cells.flatMap(start => {
    if (!left.delete(start)) return [];
    const piece = [start];
    for (const cell of piece) for (const beside of neighborsOf(size, cell)) if (left.delete(beside)) piece.push(beside);
    return [piece];
  });
}

const colOf = (cell: number, { cols }: GridSize = SIZE) => cell % cols;
const rowOf = (cell: number, { cols }: GridSize = SIZE) => Math.floor(cell / cols);
const touch = (some: readonly number[], others: readonly number[]) => some.some(cell => neighborsOf(SIZE, cell).some(beside => others.includes(beside)));

describe('an area', () => {
  it('has an uneven border, and no gap to the one beside it', () => {
    for (const size of SIZES) {
      const [right, bottom] = [size.cols - 1, size.rows - 1];
      const [col, row] = [right >> 1, bottom >> 1];
      const above = laid([put('snow', 'area', [0, 0], [right, row]), put('desert', 'area', [0, row + 1], [right, bottom])], { base: 'void', size });
      expect(above('void')).toEqual([]);
      expect(laid([put('snow', 'area', [0, 0], [col, bottom]), put('desert', 'area', [col + 1, 0], [right, bottom])], { base: 'void', size })('void')).toEqual([]);
      const lowest = Array.from({ length: size.cols }, (_, x) => Math.max(...above('snow').filter(cell => colOf(cell, size) === x).map(cell => rowOf(cell, size))));
      if (size.rows > 12) expect(new Set(lowest).size).toBeGreaterThan(1);
    }
  });

  it('leaves no hole where three or four meet, wherever that is', () => {
    for (const size of SIZES) {
      const [right, bottom] = [size.cols - 1, size.rows - 1];
      const step = size.cols > 40 ? 5 : 1;
      const holes: string[] = [];
      for (let col = 2; col < right - 2; col += step) {
        for (let row = 2; row < bottom - 2; row += step) {
          const above = [put('snow', 'area', [0, 0], [col, row]), put('desert', 'area', [col + 1, 0], [right, row])];
          const four = [...above, put('forest', 'area', [0, row + 1], [col, bottom]), put('swamp', 'area', [col + 1, row + 1], [right, bottom])];
          const three = [...above, put('forest', 'area', [0, row + 1], [right, bottom])];
          for (const steps of [four, three]) if (laid(steps, { base: 'void', size })('void').length > 0) holes.push(`${steps.length} at ${col}, ${row}`);
        }
      }
      expect(holes, `${size.cols} × ${size.rows}`).toEqual([]);
    }
  });

  it('fills the map to the edge it lies along, into the corners', () => {
    for (const size of SIZES) {
      const [right, bottom] = [size.cols - 1, size.rows - 1];
      const sea = laid([put('sea', 'area', [0, bottom - 2], [right, bottom - 2], [right, bottom], [0, bottom])], { size })('sea');
      expect(sea.filter(cell => rowOf(cell, size) === bottom)).toHaveLength(size.cols);
      const all = laid([put('sea', 'area', [0, 0], [right, bottom])], { size });
      expect(all('grass')).toEqual([]);
    }
    // Nor are its corners cut on the sides of the map.
    expect(laid([put('sea', 'area', [0, 13], [31, 19])])('sea')).toEqual(expect.arrayContaining([13 * 32, 13 * 32 + 31]));
  });

  it('is cut at its corners, unless they lie on the edge of the map', () => {
    const corners = Array.from({ length: 12 }, (_, i): At => [3 + (i % 4) * 7, 3 + Math.floor(i / 4) * 5]);
    const sizes = corners.map(([x, y]) => laid([put('forest', 'area', [x, y], [x + 3, y + 3])])('forest').length);
    expect(sizes.reduce((sum, count) => sum + count) / corners.length).toBeLessThan(14);
    expect(Math.min(...sizes)).toBeGreaterThan(8);
  });

  it('is cut at its corners on a larger one too, which shows there', () => {
    const [snow, town] = [put('snow', 'area', [0, 0], [31, 19]), put('town', 'area', [10, 7], [15, 12])];
    const cells = laid([snow, town], { base: 'void' });
    expect(cells('town')).toEqual(laid([town])('town'));
    expect(cells('town').length).toBeLessThan(36);
    expect(cells('void')).toEqual([]);
  });

  it('is in one piece, also where the land bends together at a corner', () => {
    // At 21, 15 there is one cell of the corner of this one with only its own land around it.
    const cells = laid([put('desert', 'area', [20, 0], [31, 16])]);
    expect(cells('desert')).toContain(15 * 32 + 21);
  });

  it('is a strip one cell wide where its corners are in one row or one column', () => {
    const inland = laid([put('sea', 'area', [4, 9], [27, 9])])('sea');
    expect(piecesOf(inland)).toHaveLength(1);
    expect(inland.filter(cell => neighborsOf(SIZE, cell).filter(beside => inland.includes(beside)).length > 2)).toEqual([]);
    expect(laid([put('sea', 'area', [0, 19], [31, 19], [31, 19], [0, 19])])('sea')).toEqual(Array.from({ length: 32 }, (_, x) => 19 * 32 + x));
    const down = laid([put('sea', 'area', [0, 0], [0, 19])])('sea');
    expect(down).toEqual(Array.from({ length: 20 }, (_, y) => y * 32));
  });

  it('is a small patch around its only point, and around one that is given again and again', () => {
    const patch = laid([put('town', 'area', [12, 9])])('town');
    expect(patch).toEqual(laid([put('town', 'area', [11, 8], [13, 10])])('town'));
    expect(patch).toEqual(laid([put('town', 'area', [12, 9], [12, 9], [12, 9])])('town'));
    expect(patch.length).toBeGreaterThan(4);
  });

  it('lies over larger ones, whichever comes first', () => {
    const [town, forest] = [put('town', 'area', [10, 8], [14, 11]), put('forest', 'area', [4, 3], [25, 16])];
    expect(laid([town, forest])('town')).toEqual(laid([town])('town'));
    expect(laid([town, forest])('town')).toEqual(laid([forest, town])('town'));
  });
});

describe('a line', () => {
  it('runs without a gap from end to end, one cell wide, on maps of any size', () => {
    for (const size of [...SIZES, { cols: 20, rows: 90 }, { cols: 3, rows: 2 }]) {
      const [right, bottom] = [size.cols - 1, size.rows - 1];
      for (const [from, to] of [[[0, 0], [right, bottom]], [[right, 0], [0, bottom]], [[0, bottom >> 1], [right, bottom >> 1]], [[right >> 1, 0], [right >> 2, bottom]]] as const) {
        const road = laid([put('road', 'path', from, to)], { size })('road');
        const besideOf = (cell: number) => neighborsOf(size, cell).filter(beside => road.includes(beside)).length;
        expect(piecesOf(road, size), `${size.cols} × ${size.rows}`).toHaveLength(1);
        expect(road.filter(cell => besideOf(cell) > 2)).toEqual([]);
        // Both ends are on the edge of the map, as was asked.
        expect(road.filter(cell => besideOf(cell) === 1 && neighborsOf(size, cell).length < 6)).toHaveLength(2);
      }
    }
  });

  it('follows the bends of the land', () => {
    const wall = laid([put('wall', 'path', [0, 10], [31, 10])])('wall');
    expect(new Set(wall.map(cell => rowOf(cell))).size).toBeGreaterThan(1);
  });

  it('is closed as a ring, also where it began', () => {
    for (const [x, y] of [[3, 3], [12, 8], [20, 4], [9, 11]] as const) {
      const wall = laid([put('wall', 'ring', [x, y], [x + 6, y + 5])])('wall');
      expect(wall.map(cell => neighborsOf(SIZE, cell).filter(beside => wall.includes(beside)).length)).toEqual(wall.map(() => 2));
      expect(piecesOf(wall)).toHaveLength(1);
    }
  });

  it('is the same ring from any of its corners and either way round, also with a river along it', () => {
    const river = put('river', 'path', [10, 0], [10, 19]);
    for (const [x, y] of Array.from({ length: 24 }, (_, i): At => [i, 2 + (i % 5) * 3])) {
      const corners: readonly At[] = [[x, y], [x + 6, y], [x + 5, y + 5], [x, y + 4]];
      const maps = corners.flatMap((_, i) => {
        const turned = [...corners.slice(i), ...corners.slice(0, i)];
        return [turned, [...turned].reverse()].map(points => cellsOf(SIZE, 'grass', [river, put('wall', 'ring', ...points)]).join());
      });
      expect(new Set(maps).size).toBe(1);
    }
  });

  it('lies over others by what it is, whichever comes first: a road over walls, these over rivers, and rivers over the rest', () => {
    const [road, river, beach] = [put('road', 'path', [16, 0], [16, 19]), put('river', 'path', [0, 4], [31, 4]), put('beach', 'path', [24, 0], [24, 19])];
    const wall = put('wall', 'path', [0, 14], [31, 14]);
    for (const steps of [[road, wall, river, beach], [beach, river, wall, road]]) {
      const cells = laid(steps);
      expect(cells('road')).toEqual(laid([road])('road'));
      expect(cells('wall', 'road')).toEqual(expect.arrayContaining(laid([wall])('wall')));
      expect(cells('river', 'road')).toEqual(expect.arrayContaining(laid([river])('river')));
      expect(cells('gate')).toEqual([]);
    }
  });

  it('as a ring lies over a river that comes after it, and as a lake or a sea over what is neither', () => {
    const [river, moat] = [put('river', 'path', [0, 9], [31, 9]), put('beach', 'ring', [10, 5], [18, 13])];
    expect(laid([moat, river])('beach')).toEqual(laid([moat])('beach'));
    for (const terrain of ['sea', 'lake'] as const) {
      const [water, beach] = [put(terrain, 'path', [0, 9], [31, 9]), put('beach', 'path', [14, 0], [14, 19])];
      expect(laid([water, beach])(terrain)).toEqual(laid([water])(terrain));
    }
  });
});

describe('a wall', () => {
  it('parts two areas that leave a row for it, without ground of neither on one of its sides', () => {
    for (const size of SIZES) {
      const [right, bottom] = [size.cols - 1, size.rows - 1];
      const row = bottom >> 1;
      const [north, south] = [put('snow', 'area', [0, 0], [right, row - 1]), put('farmland', 'area', [0, row + 1], [right, bottom])];
      const cells = laid([north, south, put('wall', 'path', [0, row], [right, row])], { base: 'void', size });
      expect(cells('void'), `${size.cols} × ${size.rows}`).toEqual([]);
      expect(piecesOf(cells('snow'), size)).toHaveLength(1);
      expect(piecesOf(cells('farmland'), size)).toHaveLength(1);
    }
  });
});

describe('a road', () => {
  const town = put('town', 'area', [20, 7], [25, 12]);

  it('goes on to what it ends up to three cells short of, and no further', () => {
    for (const goal of [town, { ...town, terrain: 'ruins' }, { ...town, terrain: 'industry' }, put('structure', 'spot', [19, 10])] satisfies MapStep[]) {
      const leads = (end: number) => {
        const cells = laid([put('road', 'path', [4, 10], [end, 10]), goal]);
        return touch(cells('road'), cells(goal.terrain));
      };
      expect([leads(17), leads(13)], goal.terrain).toEqual([true, false]);
    }
    const back = laid([put('road', 'path', [17, 10], [4, 10]), town]);
    expect(touch(back('road'), back('town'))).toBe(true);
  });

  it('that ends beside what it leads to does not go into it', () => {
    const houses = laid([town])('town');
    const beside = Array.from({ length: 9 }, (_, y) => put('road', 'path', [4, y + 5], [19, y + 5])).filter(road => {
      const alone = laid([road])('road');
      return touch(alone, houses) && !alone.some(cell => houses.includes(cell));
    });
    expect(beside.length).toBeGreaterThan(1);
    for (const road of beside) expect(laid([road, town])('road')).toEqual(laid([road])('road'));
  });

  it('goes on by three cells and not by four, counted from where it ends', () => {
    const building = put('structure', 'spot', [19, 10]);
    const [stands] = laid([building])('structure');
    const offs = Array.from({ length: 12 }, (_, x) => {
      const road = put('road', 'path', [2, 10], [x + 7, 10]);
      const end = Math.max(...laid([road])('road').filter(cell => rowOf(cell) === rowOf(stands)));
      const cells = laid([road, building]);
      return { off: stands - end, leads: touch(cells('road'), [stands]) };
    }).filter(({ off }) => off > 0);
    expect(offs.map(({ off }) => off)).toEqual(expect.arrayContaining([3, 4]));
    for (const { off, leads } of offs) expect(leads, `${off} off`).toBe(off <= 3);
  });

  it('ends at the edge of the map where it leaves it there', () => {
    const road = put('road', 'path', [4, 4], [31, 4]);
    expect(laid([road, put('town', 'area', [27, 6], [30, 9])])('road')).toEqual(laid([road])('road'));
  });
});

describe('a structure', () => {
  it('is one building however large it is wanted, and a road that ends on its land goes on to it', () => {
    const cells = laid([put('structure', 'area', [20, 2], [30, 12]), put('road', 'path', [4, 16], [21, 11])]);
    expect(cells('structure')).toHaveLength(1);
    expect(touch(cells('road'), cells('structure'))).toBe(true);
  });
});

describe('a spot', () => {
  it('stands at each of its points, but for a structure, which stands in their middle', () => {
    const points: readonly At[] = [[4, 4], [20, 6], [12, 14]];
    const each = points.flatMap(point => laid([put('town', 'spot', point)])('town')).sort((a, b) => a - b);
    expect(each).toHaveLength(3);
    expect(laid([put('town', 'spot', ...points)])('town')).toEqual(each);
    expect(laid([put('structure', 'spot', ...points)])('structure')).toEqual(laid([put('structure', 'spot', [12, 9])])('structure'));
  });
});

describe('a river', () => {
  const river = put('river', 'path', [8, 0], [8, 19]);

  it('ends in the sea or a lake, which it goes on to from up to three cells off', () => {
    for (const terrain of ['sea', 'lake'] as const) {
      const water = put(terrain, 'area', [0, 13], [31, 19]);
      expect(laid([river, water])(terrain)).toEqual(laid([water])(terrain));
      const short = laid([put('river', 'path', [8, 0], [8, 10]), water]);
      expect(touch(short('river'), short(terrain))).toBe(true);
    }
  });

  it('has a gap in a wall that it crosses, straight or at a slant, however long it is in it', () => {
    const wall = put('wall', 'path', [0, 10], [31, 10]);
    const slanting = [put('river', 'path', [2, 5], [29, 15]), put('river', 'path', [4, 4], [8, 10], [20, 10], [24, 16])];
    for (const crossing of [river, ...slanting]) {
      const crossed = laid([crossing, wall]);
      expect(crossed('river')).toEqual(laid([crossing])('river'));
      expect(piecesOf(crossed('wall'))).toHaveLength(2);
    }
    expect(laid([slanting[1], wall])('wall').length).toBeLessThan(laid([wall])('wall').length - 8);
  });

  it('has no gap in a wall that it runs along, ends on or comes back from', () => {
    const wall = put('wall', 'path', [0, 10], [31, 10]);
    const sameSide = [
      put('river', 'path', [4, 4], [8, 10], [20, 10], [24, 4]),
      put('river', 'path', [4, 10], [20, 10]),
      put('river', 'path', [12, 2], [12, 10]),
    ];
    for (const along of sameSide) expect(laid([along, wall])('wall')).toEqual(laid([wall])('wall'));
    const short = put('wall', 'path', [8, 5], [8, 15]);
    expect(laid([river, short])('wall')).toEqual(laid([short])('wall'));
  });

  it('goes round a wall that it runs along, in one piece and one cell wide, from any corner of the wall and either way round', () => {
    for (const height of [4, 5, 6, 7]) {
      for (const [left, top] of [[13, 6], [5, 3], [21, 9]] as const) {
        const [right, bottom] = [left + 5, top + height - 1];
        const corners: readonly At[] = [[left, top], [right, top], [right, bottom], [left, bottom]];
        const whole = laid([put('wall', 'ring', ...corners)])('wall');
        const sides: readonly (readonly At[])[] = [
          [[left, 0], [left, 19]], [[right, 0], [right, 19]], [[0, top], [31, top]], [[0, bottom], [31, bottom]], [[left, 0], [left, bottom], [31, bottom]],
        ];
        for (const points of sides) {
          const river = put('river', 'path', ...points);
          const maps = corners.flatMap((_, i) => {
            const turned = [...corners.slice(i), ...corners.slice(0, i)];
            return [turned, [...turned].reverse()].map(ring => laid([river, put('wall', 'ring', ...ring)]));
          });
          const where = `${height} high at ${left}, ${top}: ${points.join(' ')}`;
          for (const cells of maps) {
            const wet = cells('river');
            expect(cells('wall'), where).toEqual(whole);
            expect(wet, where).toEqual(maps[0]('river'));
            expect(piecesOf(wet), where).toHaveLength(1);
            expect(wet.filter(cell => neighborsOf(SIZE, cell).filter(beside => wet.includes(beside)).length > 2), where).toEqual([]);
          }
        }
      }
    }
  });

  it('past a town that is built on a long wall stays whole, along each side of the town and straight through', () => {
    for (const [left, top] of [[8, 7], [13, 5], [20, 8]] as const) {
      for (const [width, height] of [[5, 4], [6, 6]] as const) {
        const [right, bottom] = [left + width - 1, top + height - 1];
        for (const row of [top, bottom]) {
          const [town, long] = [put('wall', 'ring', [left, top], [right, bottom]), put('wall', 'path', [0, row], [31, row])];
          const standing = laid([town, long])('wall');
          const middle = (left + right) >> 1;
          for (const points of [
            [[left, 0], [left, 19]], [[right, 0], [right, 19]], [[middle, 0], [middle, 19]],
            [[0, top - 2], [left, top], [right, top], [31, top - 2]], [[0, bottom + 2], [left, bottom], [right, bottom], [31, bottom + 2]],
          ] as const) {
            const river = put('river', 'path', ...points);
            const alone = laid([river])('river');
            for (const walls of [[town, long], [long, town]]) {
              const cells = laid([river, ...walls]);
              const where = `${width} × ${height} at ${left}, ${top} on ${row}: ${points.join(' ')}`;
              const wet = cells('river');
              expect(piecesOf(wet), where).toHaveLength(1);
              expect(wet.filter(cell => neighborsOf(SIZE, cell).length < 6), where).toEqual(alone.filter(cell => neighborsOf(SIZE, cell).length < 6));
              // It does not go all the way round, and has every gap to itself.
              expect(wet.length, where).toBeLessThan(alone.length + 12);
              expect(cells('wall'), where).toEqual(standing.filter(cell => !wet.includes(cell)));
            }
          }
        }
      }
    }
  });

  it('gets through between two towns that stand too close for it', () => {
    for (const [x, ...rings] of [
      [15, put('wall', 'ring', [11, 9], [15, 14]), put('wall', 'ring', [17, 10], [22, 14])],
      [7, put('wall', 'ring', [3, 9], [7, 16]), put('wall', 'ring', [9, 9], [14, 16])],
    ] as const) {
      const cells = laid([put('river', 'path', [x, 0], [x, 19]), ...rings]);
      expect(piecesOf(cells('river'))).toHaveLength(1);
      expect(cells('wall').length).toBeGreaterThan(laid(rings)('wall').length - 4);
    }
  });

  it('past two towns beside each other stays whole', () => {
    const rings = [put('wall', 'ring', [10, 7], [17, 13]), put('wall', 'ring', [19, 8], [26, 13])];
    for (const walls of [rings, [...rings].reverse()]) {
      expect(piecesOf(laid([put('river', 'path', [0, 10], [31, 8]), ...walls])('river'))).toHaveLength(1);
    }
  });

  it('that comes from the corner where a town meets a long wall goes out through both', () => {
    for (const [river, long, town] of [
      [[[8, 12], [31, 19]], 12, [[8, 12], [13, 18]]],
      [[[27, 15], [6, 0]], 15, [[22, 10], [27, 15]]],
    ] as const) {
      const cells = laid([put('river', 'path', ...river), put('wall', 'path', [0, long], [31, long]), put('wall', 'ring', ...town)]);
      expect(piecesOf(cells('river'))).toHaveLength(1);
    }
  });

  it('that lies in a wall all along opens no gap where another wall crosses it', () => {
    const walls = [put('wall', 'path', [0, 13], [31, 13]), put('wall', 'path', [16, 0], [16, 19])];
    const cells = laid([put('river', 'path', [0, 13], [31, 13]), ...walls]);
    expect(cells('river')).toEqual([]);
    expect(cells('wall')).toEqual(laid(walls)('wall'));
  });

  it('goes round one wall without running into another', () => {
    const walls = [put('wall', 'path', [6, 10], [20, 10]), put('wall', 'path', [6, 8], [20, 8])];
    const cells = laid([put('river', 'path', [2, 9], [6, 10], [20, 10], [25, 9]), ...walls]);
    expect(cells('wall')).toEqual(laid(walls)('wall'));
    expect(piecesOf(cells('river'))).toHaveLength(1);
  });

  it('that goes through a wall keeps the spur it turns back from', () => {
    const spurred = put('river', 'path', [10, 2], [10, 15], [20, 15], [12, 15], [12, 19]);
    expect(laid([spurred, put('wall', 'path', [0, 10], [31, 10])])('river')).toEqual(laid([spurred])('river'));
  });

  it('between two walls beside each other leaves both whole', () => {
    const walls = [put('wall', 'path', [0, 9], [31, 9]), put('wall', 'path', [0, 10], [31, 10])];
    for (const river of [put('river', 'path', [4, 9], [8, 10], [20, 10], [24, 9]), put('river', 'path', [4, 10], [8, 9], [20, 9], [24, 10])]) {
      expect(laid([river, ...walls])('wall')).toEqual(laid(walls)('wall'));
    }
  });

  it('that ends on a wall goes round it to the sea on the side it is on', () => {
    const [sea, wall] = [put('sea', 'area', [20, 0], [31, 9]), put('wall', 'path', [0, 10], [31, 10])];
    const cells = laid([sea, wall, put('river', 'path', [6, 4], [8, 10], [19, 10])]);
    expect(cells('wall')).toEqual(laid([sea, wall])('wall'));
    expect(piecesOf(cells('river'))).toHaveLength(1);
    expect(touch(cells('river'), cells('sea'))).toBe(true);
  });

  it('that follows a wall all along from edge to edge has nowhere to go round to, and lies under it', () => {
    const [along, wall] = [put('river', 'path', [0, 10], [31, 10]), put('wall', 'path', [0, 10], [31, 10])];
    expect(laid([along, wall])('wall')).toEqual(laid([wall])('wall'));
    expect(laid([along, wall])('river')).toEqual([]);
  });

  it('leaves the wall of a small town whole along each side and round a corner, and opens it on both sides where it runs across', () => {
    for (const height of [4, 5, 6, 7]) {
      const [left, top, right, bottom] = [12, 6, 17, 5 + height];
      const ring = put('wall', 'ring', [left, top], [right, bottom]);
      const whole = laid([ring])('wall');
      const wallWith = (...points: readonly At[]) => laid([put('river', 'path', ...points), ring])('wall');
      const outside: readonly (readonly At[])[] = [
        [[left, 0], [left, 19]], [[right, 0], [right, 19]], [[0, top], [31, top]], [[0, bottom], [31, bottom]], [[left, 0], [left, bottom], [31, bottom]],
      ];
      for (const points of outside) expect(wallWith(...points), `${height} high, ${points.join(' ')}`).toEqual(whole);
      for (const points of [[[14, 0], [14, 19]], [[0, 8], [31, 8]]] as const) expect(piecesOf(wallWith(...points)), `${height} high, ${points.join(' ')}`).toHaveLength(2);
    }
  });

  it('runs along a wall also where that bends away from it for a cell', () => {
    // The wall is a cell further out than the river at one place each time, on the east and on the south side.
    for (const [ring, along] of [
      [put('wall', 'ring', [13, 6], [16, 10]), put('river', 'path', [16, 0], [16, 19])],
      [put('wall', 'ring', [12, 6], [17, 12]), put('river', 'path', [0, 12], [31, 12])],
    ] as const) {
      const whole = laid([ring])('wall');
      const river = laid([along])('river');
      expect(river.some(cell => whole.includes(cell))).toBe(true);
      expect(laid([along, ring])('wall')).toEqual(whole);
    }
  });

  it('that runs in a ring opens the wall on both sides, whichever of its corners is on the wall', () => {
    const wall = put('wall', 'path', [0, 10], [31, 10]);
    // The second ring begins on the wall, amid the cells it has in it.
    const across: readonly At[] = [[10, 5], [20, 5], [20, 15], [10, 15]];
    const along: readonly At[] = [[11, 5], [11, 10], [8, 10], [9, 15], [18, 15], [18, 5]];
    for (const corners of [across, along]) {
      const ring = put('river', 'ring', ...corners);
      for (const steps of [[ring, wall], [wall, ring]]) {
        expect(piecesOf(laid(steps)('wall'))).toHaveLength(3);
        expect(laid(steps)('river')).toEqual(laid([ring])('river'));
      }
    }
  });

  it('runs on past the end of a wall that ends in it', () => {
    for (const x of [10, 16, 23]) {
      const [down, wall] = [put('river', 'path', [x, 0], [x, 19]), put('wall', 'path', [0, 10], [x, 10])];
      const alone = laid([down])('river');
      expect(touch(alone, laid([wall])('wall'))).toBe(true);
      expect(laid([down, wall])('river')).toEqual(alone);
    }
  });

  it('that begins or ends on a wall gets through to the sea beside it', () => {
    const [sea, wall] = [put('sea', 'area', [0, 13], [31, 19]), put('wall', 'path', [0, 12], [31, 12])];
    const water = laid([sea])('sea');
    const whole = laid([sea, wall])('wall');
    const ends = Array.from({ length: 20 }, (_, x) => [[x + 6, 5], [x + 6, 12]] as const).filter(points => {
      const alone = laid([put('river', 'path', ...points)])('river');
      const end = alone[alone.length - 1];
      return whole.includes(end) && touch([end], water);
    });
    expect(ends.length).toBeGreaterThan(2);
    for (const [spring, mouth] of ends) {
      for (const points of [[spring, mouth], [mouth, spring]]) {
        const cells = laid([sea, wall, put('river', 'path', ...points)]);
        expect(touch(cells('river'), cells('sea'))).toBe(true);
        expect(piecesOf(cells('wall'))).toHaveLength(2);
      }
    }
  });
});

describe('a gate', () => {
  it('is moved to a wall up to two cells off, not into the river, and stays where there is none', () => {
    const wall = put('wall', 'path', [0, 10], [31, 10]);
    const walled = laid([wall])('wall');
    const near = laid([wall, put('gate', 'spot', [16, 12])]);
    expect(walled).toEqual(expect.arrayContaining(near('gate')));
    expect(near('gate', 'wall')).toEqual(walled);
    expect(walled).not.toEqual(expect.arrayContaining(laid([wall, put('gate', 'spot', [16, 15])])('gate')));

    const river = put('river', 'path', [16, 0], [16, 19]);
    expect(laid([wall, river, put('gate', 'spot', [16, 10])])('river')).toEqual(laid([river])('river'));
  });

  it('is moved to where a road goes through, of two cells of the wall as near', () => {
    const wall = put('wall', 'path', [0, 10], [31, 10]);
    for (const [x, y, col] of [[8, 12, 8], [15, 12, 16], [23, 11, 24]] as const) {
      const [road, spot] = [put('road', 'path', [col, 2], [col, 18]), put('gate', 'spot', [x, y])];
      const through = laid([wall, road])('road');
      const [gate] = laid([wall, road, spot])('gate');
      expect(through).toContain(gate);
      expect(through).not.toContain(laid([wall, spot])('gate')[0]);
    }
  });
});
