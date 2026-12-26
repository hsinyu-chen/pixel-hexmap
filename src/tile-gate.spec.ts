import { describe, expect, it } from 'vitest';
import { drawnCentre } from './hex-layout.js';
import type { TerrainLook } from './hex-map.js';
import { Land } from './tile-land.js';
import { tileIn } from './tile-library.js';
import { usefulParams } from './tile-params.js';
import { landPainter, piecesOf } from './tile-paint.js';
import { rgbOf } from './tile-pixels.js';
import { TILE_SIDE, readTileRecipe, type TileRecipe, type WrittenRecipe } from './tile-recipe.js';
import { hexScene, wholeBox } from './tile-scene.js';
import { atNumber, letterMap, numberOf, seenAs, seenBut, type At, type Seen } from './testing/letter-map.js';
import { changedBetween, differencesOutside, differingPieces, wholePicture } from './testing/picture-compare.js';

const recipe = (raw: unknown): WrittenRecipe => readTileRecipe(raw).recipe!;
const block = (color: string, width: number, height: number) => ({ width, height, shapes: [{ kind: 'pixels', rows: Array<string>(height).fill('o'.repeat(width)), palette: { o: color } }] });
const [FRONT, DOWN, SLANTED, MARK] = ['#ffff00', '#ff00ff', '#00ffff', '#004040'];
/** Slanted, with a mark in its lower left corner. */
const aslant = { width: 20, height: 20, shapes: [...block(SLANTED, 20, 20).shapes, { kind: 'pixels', x: 0, y: 14, rows: Array<string>(6).fill('mmmmmm'), palette: { m: MARK } }] };
const TILES = {
  g: recipe({ ground: { base: '#ffffff' } }),
  r: recipe({ ground: { base: '#808080' }, strip: { width: 6 }, edge: 'straight' }),
  w: recipe({ height: 8, ground: { base: '#ff0000' }, strip: { width: 3, wall: { rises: 8, tower: block('#00ff00', 12, 18) } } }),
  j: recipe({ height: 8, ground: { base: '#0000ff' }, gate: { across: block(FRONT, 24, 20), down: block(DOWN, 14, 24), slanted: aslant } }),
  t: recipe({ ground: { base: '#c0a080' }, props: [block('#804020', 6, 6)], land: 'around' }),
  a: recipe({ ground: { base: '#a08060' } }),
  c: recipe({ ground: { base: '#0060ff' }, liquid: true, edge: 'straight' }),
};
const [ROAD, WALL, WATER, HOUSE] = ['r', 'w', 'c', 'j'].map(key => Object.keys(TILES).indexOf(key));
const landOf = (rows: readonly string[], sight: Seen | null = null, places: readonly At[] = [], tiles: Partial<Record<keyof typeof TILES, TerrainLook>> = {}) => new Land(hexScene(seenAs(letterMap(rows, { ...TILES, ...tiles }, places), sight)));
const terrainAt = (land: Land, cell: At, dx: number, dy: number) => {
  const { x, y } = drawnCentre(...cell);
  return Object.keys(TILES)[land.terrainAt(Math.floor((x + dx) * TILE_SIDE), Math.floor((y + dy) * TILE_SIDE))];
};

const GATE = ['ggrgggg', 'ggrgggg', 'wwwjwww', 'gggrggg', 'gggrggg'];

describe('a gate', () => {
  it('has the wall and the road go on to its middle, and nothing where the wall would end', () => {
    const land = landOf(GATE);
    expect([...land.scene.terrain.keys()].flatMap(cell => land.towersOf(cell))).toEqual([]);
    const reached = (terrain: number) => land.bands!.near(numberOf(7, [3, 2]), [terrain])[0].courses.filter(({ points }) => points.some(([x, y]) => {
      const middle = drawnCentre(3, 2);
      return Math.hypot(x - middle.x, y - middle.y) < 0.3;
    }));
    expect(reached(Object.keys(TILES).indexOf('w')).length).toBeGreaterThan(0);
    expect(reached(Object.keys(TILES).indexOf('r')).length).toBeGreaterThan(0);
  });

  it('has the road come straight to its door from above and from below', () => {
    const land = landOf(GATE);
    for (const dy of [-0.56, 0.5]) expect(terrainAt(land, [3, 2], 0, dy), String(dy)).toBe('r');
    const middle = drawnCentre(3, 2);
    const points = land.bands!.near(numberOf(7, [3, 2]), [ROAD])[0].courses.flatMap(course => course.points);
    const atEdge = points.filter(([x, y]) => Math.abs(x - middle.x) < 0.4 && Math.abs(Math.abs(y - middle.y) - 0.55) < 0.06).map(([x]) => Math.abs(x - middle.x));
    expect(atEdge.length).toBeGreaterThan(1);
    expect(Math.max(...atEdge)).toBeLessThan(0.15);
    const side = landOf(['ggggg', 'ggggg', 'rrjrr', 'ggggg', 'ggggg']);
    for (const dx of [-0.48, 0.48]) expect(terrainAt(side, [2, 2], dx, 0), String(dx)).toBe('r');
  });

  it('has no tower of the wall right beside it', () => {
    const land = landOf(['ggggggg', 'ggggggg', 'gwwjwww', 'wgggggg', 'wgggggg']);
    expect(land.towersOf(numberOf(7, [1, 2]))).toHaveLength(1);
    const near = landOf(['ggggggg', 'ggggggg', 'ggwjwww', 'gwggggg', 'gwggggg']);
    expect(near.towersOf(numberOf(7, [2, 2]))).toEqual([]);
  });

  it('keeps a road that comes to it from going under the wall next to it', () => {
    const land = landOf(['ggrgggg', 'ggrgggg', 'wwwjwww', 'ggrgggg', 'ggrgggg']);
    const [road] = land.bands!.near(numberOf(7, [2, 2]), [ROAD]);
    expect(road.courses.map(({ under }) => under)).not.toContain(WALL);
  });

  it('leaves the water under the road before it whole, however wide the gate is', () => {
    for (const rows of [['ggggggg', 'wwwjwww', 'cccrccc', 'gggrggg'], ['ggggggg', 'wwjjwww', 'cccrccc', 'gggrggg']]) {
      const water = landOf(rows).bands!.near(numberOf(7, [3, 2]), [WATER])[0].courses;
      expect(water.filter(({ under }) => under === ROAD), rows[1]).toHaveLength(1);
    }
  });

  it('has no ground of its own past its cell: neither over the edge of the map nor under a road between two gates', () => {
    for (const rows of [['gggjggg', 'gggjggg', 'ggggggg'], ['ggggggg', 'gggjggg', 'gggjggg'], ['ggggggj', 'ggggggg', 'ggggggg'], ['ggggggg', 'ggjrjgg', 'ggggggg']]) {
      const land = landOf(rows);
      for (const cell of land.scene.terrain.keys()) {
        const own = land.bands!.near(cell, [HOUSE])[0].courses.flatMap(({ points }) => points);
        const houses = [...land.scene.terrain.keys()].filter(at => land.scene.terrain[at] === HOUSE).map(at => drawnCentre(...atNumber(7, at)));
        expect(own.filter(([x, y]) => houses.every(house => Math.hypot(x - house.x, y - house.y) > 0.62)), rows.join()).toEqual([]);
      }
    }
  });

  it('has the road of the last cell before the edge of the map go on over that', () => {
    const [road] = landOf(['gggrggg', 'gggjggg', 'gggrggg']).bands!.near(numberOf(7, [3, 0]), [ROAD]);
    expect(Math.min(...road.courses.flatMap(({ points }) => points.map(([, y]) => y)))).toBeLessThan(drawnCentre(3, 0).y - 0.4);
  });

  it('is part of the bridge its road is on', () => {
    const [road] = landOf(['ccccccc', 'ccccccc', 'rrrjrrr', 'ccccccc', 'ccccccc']).bands!.near(numberOf(7, [3, 2]), [ROAD]);
    expect(road.courses.map(({ isBridge }) => isBridge)).toEqual(road.courses.map(() => true));
  });

  it('has a third wall come up to it', () => {
    for (const rows of [['ggwgggg', 'gggwggg', 'wwwjrrr', 'gggwggg', 'ggwgggg'], ['ggggwgg', 'gggwggg', 'rrrjwww', 'gggwggg', 'ggggwgg']]) {
      const land = landOf(rows);
      const [{ x }] = land.propsOf(numberOf(7, [3, 2]));
      const reached = land.bands!.near(numberOf(7, [3, 2]), [WALL])[0].courses.some(({ points }) => points.some(at => Math.hypot(at[0] - x, at[1] - drawnCentre(3, 2).y) < 0.05));
      expect(reached, rows[2]).toBe(true);
    }
  });

  it('stands before the walls that come to it, whole, at the same spot with a marker there', () => {
    const upright = ['ggwgggg', 'ggwgggg', 'gggjrrr', 'ggwgggg', 'ggwgggg'];
    for (const [rows, color, size] of [[GATE, FRONT, 24 * 20], [upright, DOWN, 14 * 24]] as const) {
      const land = landOf(rows);
      const cell = numberOf(7, [3, 2]);
      const [house, ...more] = land.propsOf(cell);
      expect(more).toEqual([]);
      const { data } = wholePicture(land);
      const [r, g, b] = rgbOf(color);
      expect(Array.from({ length: data.length / 4 }, (_, at) => data[at * 4] === r && data[at * 4 + 1] === g && data[at * 4 + 2] === b).filter(Boolean).length).toBe(size);
      expect(landOf(rows, null, [[3, 2]]).propsOf(cell)[0]).toMatchObject({ x: house.x, foot: house.foot });
    }
  });

  it('shows the land on each side of it up to the wall', () => {
    const land = landOf(['ggggggg', 'ggggggg', 'wwwjwww', 'aaaaaaa', 'aaaaaaa']);
    expect([terrainAt(land, [3, 2], -0.3, -0.35), terrainAt(land, [3, 2], 0.3, 0.35)]).toEqual(['g', 'a']);
  });

  it('is drawn in line with the wall, slanted ones mirrored for the other way, or across the road without any', () => {
    const picked = (rows: readonly string[]) => {
      const land = landOf(rows);
      const [{ prop }] = land.propsOf(numberOf(rows[0].length, [3, 2]));
      const { data, width, height } = prop.sprite.pixels;
      const colorAt = (x: number, y: number) => [0, 1, 2].map(k => data[(y * width + x) * 4 + k]).join();
      const name = Object.entries({ front: FRONT, down: DOWN, slanted: SLANTED }).find(([, color]) => rgbOf(color).join() === colorAt(width >> 1, height >> 1))?.[0];
      const isMarked = (x: number) => colorAt(x, height - 5) === rgbOf(MARK).join();
      return [name, ...(isMarked(4) ? ['rising'] : []), ...(isMarked(width - 5) ? ['falling'] : [])].join(' ');
    };
    expect(picked(GATE)).toBe('front');
    expect(picked(['ggggggg', 'gggwggg', 'gggjrrr', 'ggwgggg', 'ggggggg'])).toBe('slanted rising');
    expect(picked(['ggggggg', 'gggwggg', 'gggjrrr', 'gggwggg', 'ggggggg'])).toBe('down');
    expect(picked(['ggwgggg', 'ggwgggg', 'gggjrrr', 'gggwggg', 'ggggwgg'])).toBe('slanted falling');
    expect(picked(['ggggggg', 'ggggggg', 'rrrjrrr', 'ggggggg', 'ggggggg'])).toBe('down');
    expect(picked(['gggrggg', 'gggrggg', 'gggjggg', 'gggrggg', 'gggrggg'])).toBe('front');
    expect(picked(['ggggggg', 'ggggggg', 'gggjggg', 'ggggggg', 'ggggggg'])).toBe('front');
    // Two and more gates beside each other, and walls and roads wider than a cell.
    expect(picked(['gggrrrg', 'gggrrrg', 'gggjjjg', 'gggrrrg', 'gggrrrg'])).toBe('front');
    expect(picked(['ggrrrgg', 'ggrrrgg', 'wwjjjww', 'ggrrrgg', 'ggrrrgg'])).toBe('front');
    expect(picked(['gggwwgg', 'gggwwgg', 'rrrjjrr', 'gggwwgg', 'gggwwgg'])).toBe('down');
    expect(picked(['ggwwggg', 'ggwwggg', 'rrjjrrr', 'ggwwggg', 'ggwwggg'])).toBe('down');
    expect(picked(['ggwwwgg', 'ggwwwgg', 'rrjjjrr', 'ggwwwgg', 'ggwwwgg'])).toBe('down');
    expect(picked(['gggwggg', 'gggwggg', 'rrrjrrr', 'rrrjrrr', 'gggwggg'])).toBe('down');
    expect(picked(['gggwggg', 'rrrjrrr', 'rrrjrrr', 'gggwggg', 'gggwggg'])).toBe('down');
  });

  it('stands where the wall comes in and leaves, on the side of the middle that is', () => {
    const middle = drawnCentre(3, 2).x;
    const standing = (rows: readonly string[]) => landOf(rows).propsOf(numberOf(7, [3, 2]))[0].x - middle;
    expect([GATE, ['ggggggg', 'gggwggg', 'rrrjrrr', 'gggwggg', 'ggggggg'], ['ggggggg', 'ggwgggg', 'rrrjrrr', 'ggwgggg', 'ggggggg'], ['ggggggg', 'gggwggg', 'rrrjrrr', 'ggwgggg', 'ggggggg']].map(standing)).toEqual([0, 0.25, -0.25, 0]);
    expect(standing(['ggwwwgg', 'ggwwwgg', 'rrjjjrr', 'ggwwwgg', 'ggwwwgg'])).toBe(0);
  });

  it('has its foot as far before the middle of its wall as that is wide, and as far as the ones in a row with it', () => {
    const feet = (rows: readonly string[], wall = TILES.w) => {
      const land = landOf(rows, null, [], { w: wall });
      return [...rows.join('')].flatMap((letter, cell) => (letter === 'j' ? land.propsOf(cell).map(({ foot }) => foot - drawnCentre(...atNumber(7, cell)).y) : []));
    };
    const [thin] = feet(GATE);
    const [thick] = feet(GATE, { ...TILES.w, strip: { ...TILES.w.strip!, width: 9 } });
    expect(thick - thin).toBeCloseTo((9 - 3) / 10 / 2);
    expect(feet(['ggrrrgg', 'ggrrrgg', 'wwjjjww', 'ggrrrgg', 'ggrrrgg'])).toEqual([thin, thin, thin]);
  });

  it('has only its size, its tone, its material and what floats over it to set', () => {
    expect(usefulParams(tileIn({}, 'gate'))).toEqual(['size', 'tone', 'material', 'above']);
    const heightOf = (size: 'normal' | 'large') => landOf(GATE, null, [], { j: { ...TILES.j, size } }).propsOf(numberOf(7, [3, 2]))[0].prop.height;
    expect(heightOf('large')).toBeGreaterThan(heightOf('normal'));
  });

  it('looks the same whatever a look before it had for its ground, its edges and its layout', () => {
    const left = { land: 'own', edge: 'straight', layout: 'rows', density: 'dense' } as const;
    const pictureOf = (tile: object) => wholePicture(landOf(GATE, null, [], { j: tile as TileRecipe })).data;
    expect(pictureOf({ ...TILES.j, ...left })).toEqual(pictureOf(TILES.j));
    expect(usefulParams({ ...tileIn({}, 'gate'), ...left })).toEqual(['size', 'tone', 'material', 'above']);
  });

  const RANDOM = Array.from({ length: 24 }, (_, n) => {
    let seed = (n + 1) * 7919;
    const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < 5; i++) next();
    const rowsOf = () => Array.from({ length: 8 }, () => Array.from({ length: 8 }, () => ['wwjrg', 'wjrgt'][n % 2][Math.floor(next() * 5)]).join(''));
    const [rows, others] = [rowsOf(), rowsOf()];
    return { n, rows, others, dark: Array.from({ length: n % 3 ? 0 : 64 }, (_, cell) => atNumber(8, cell)).filter(() => next() < 0.25), places: n % 4 ? [] : [[1, 1], [4, 4]] as At[] };
  });

  it.each(RANDOM)('is painted the same in pieces as at once, is repainted wherever a change shows, and tells nothing of what was never seen: map $n', ({ rows, others, dark, places }) => {
    const sight = seenBut(rows, ...dark);
    const land = landOf(rows, sight, places);
    const picture = wholePicture(land);
    expect(differingPieces(landPainter(landOf(rows, sight, places)), piecesOf(wholeBox(land.scene), () => 40 * 60), picture)).toEqual([]);
    const changed = rows.map((row, r) => (r === 4 ? row.slice(0, 3) + others[0][0] + row.slice(4) : row));
    const after = landOf(changed, sight, places);
    const box = changedBetween(land, after);
    if (box) expect(differencesOutside(box, picture, wholePicture(after)).outside).toEqual([]);
    const swapped = rows.map((row, r) => [...row].map((letter, c) => (sight.has(r * 8 + c) ? letter : others[r][c])).join(''));
    expect(wholePicture(landOf(swapped, sight, places)).data).toEqual(picture.data);
  });
});
