import { describe, expect, it } from 'vitest';
import { centerOf, farFrom, type MapPoint } from '../hex-layout.js';
import type { TerrainLook } from '../looks.js';
import { laidOut } from './closer-cells.js';
import { TAKEN } from './closer-taken.js';
import { closerWorld, type CloserTown } from './closer-world.js';
import { stepsFrom } from './grid.js';
import { randomMap } from './random-map.js';
import { worldMap } from './world-map.js';

const DENSE = { kind: 'city', density: 'dense' } as const;
const LOOSE = { kind: 'city', density: 'sparse' } as const;
const CLOSE = { kind: 'town', density: 'dense' } as const;
const OUTLYING = { kind: 'town', density: 'sparse' } as const;
const HOMES = { kind: 'town', land: 'own' } as const;

/** The land around two settlements of a kind, on cells of a kilometre, with a river through the first. */
const country = (kind: 'city' | 'town', seed: number) => worldMap({
  world: { width: 60, height: 40, ways: 'tracks', places: [{ name: 'A', at: { x: 0, y: 0 }, kind }, { name: 'B', at: { x: 20, y: 0 }, kind }], rivers: [{ name: 'R', through: [{ x: -28, y: -5 }, { x: 0, y: 1 }, { x: 10, y: 18 }], into: 'edge' }] },
  cellSize: 1, seed,
});
/** Each cell with houses of a settlement: its look, how far it is from the middle, where that is from there, and how many steps the next water is away, up to 12. */
const housesOf = ({ map, places }: Pick<ReturnType<typeof country>, 'map' | 'places'>, seed: number, towns: readonly Omit<CloserTown, 'cell'>[] = [], place = 0) => {
  const world = closerWorld({ map, cellSize: 1, seed, towns: places.map((cell, i) => ({ cell, ...towns[i] })) });
  const { middle } = world.towns[place];
  const [west, north] = [Math.max(0, Math.round(middle.x) - 50), 2 * Math.max(0, Math.round(middle.y / 2) - 25)];
  const job = world.job({ west, north, cols: Math.min(100, world.cols - west), rows: Math.min(100, world.rows - north) });
  const { cells, taken, isInPart, spotAt, waterAt, grid, builtAt } = laidOut(job);
  const farTo = (town: number, at: MapPoint) => farFrom(job.towns[town].middle, world.straight(at)) / job.towns[town].far;
  const town = [...job.towns.keys()].reduce((best, one) => (farTo(one, middle) < farTo(best, middle) ? one : best));
  return [...cells.keys()].filter(cell => isInPart(cell) && taken[cell] === TAKEN.houses && builtAt(cell) === town).map(cell => {
    const [col, row] = spotAt(cell);
    const at = centerOf(world, row * world.cols + col);
    return {
      look: world.looks[cells[cell]], far: farTo(town, at), key: `${col - Math.floor(middle.x)} ${row - Math.floor(middle.y)}`, spot: `${col} ${row}`,
      toWater: () => [...stepsFrom(grid, cell, 12)].find(([one]) => waterAt(one) !== null)?.[1] ?? Infinity,
    };
  });
};
const shareOf = (houses: readonly { readonly look: TerrainLook }[], ...looks: readonly TerrainLook[]) => houses.filter(({ look }) => looks.some(one => JSON.stringify(one) === JSON.stringify(look))).length / houses.length;
const looksOf = (houses: readonly { readonly look: TerrainLook }[]) => [...new Set(houses.map(({ look }) => JSON.stringify(look)))].sort();
const SEEDS = [1, 2, 3, 4];

describe('the houses of a settlement', () => {
  it('are of many kinds in a city, with the rich and the shops nearer to its middle and the fields and the poor farther out', () => {
    const all = SEEDS.flatMap(seed => housesOf(country('city', seed), seed));
    const farOf = (...looks: readonly TerrainLook[]) => { const some = all.filter(({ look }) => looks.some(one => JSON.stringify(one) === JSON.stringify(look))); return some.reduce((sum, { far }) => sum + far, 0) / some.length; };
    const old: TerrainLook = { kind: 'city', density: 'dense', size: 'small', tone: 'cold' };
    expect(farOf({ kind: 'city', size: 'large', tone: 'pale' })).toBeLessThan(farOf(old));
    expect(farOf(old)).toBeLessThan(farOf({ kind: 'town', density: 'dense', land: 'own' }, 'farmland'));
    expect(looksOf(all).length).toBeGreaterThan(15);
    for (const look of looksOf(all)) expect(shareOf(all, JSON.parse(look) as TerrainLook)).toBeLessThan(0.3);
  });

  it('stand closer the nearer they are to the middle of a town', () => {
    for (const seed of SEEDS) {
      const houses = housesOf(country('town', seed), seed);
      const farOf = (look: TerrainLook) => { const all = houses.filter(one => JSON.stringify(one.look) === JSON.stringify(look)); return all.reduce((sum, { far }) => sum + far, 0) / all.length; };
      const far = [LOOSE, CLOSE, 'town', OUTLYING].map(look => farOf(look as TerrainLook));
      expect(far).toEqual([...far].sort((a, b) => a - b));
      expect(shareOf(houses, LOOSE, CLOSE, 'town', OUTLYING, 'farmland')).toBe(1);
    }
  });

  it('are those of a town around a large building in its middle too', () => {
    const { map, towns } = randomMap({ cols: 40, rows: 32, seed: 3, land: 'continent', towns: 4 });
    expect(map.looks[map.cells[towns[0]]]).toEqual('structure');
    for (const place of towns.keys()) {
      const houses = housesOf({ map, places: towns }, 3, [], place);
      expect(houses.length).toBeGreaterThan(10);
      expect(looksOf(houses).filter(look => ![LOOSE, CLOSE, 'town', OUTLYING, 'farmland'].some(one => JSON.stringify(one) === look))).toEqual([]);
    }
  });

  it('are workshops only by the water', () => {
    const works = SEEDS.flatMap(seed => housesOf(country('city', seed), seed)).filter(({ look }) => look === 'industry');
    expect(works.length).toBeGreaterThan(10);
    expect(works.filter(({ toWater }) => toWater() > 11)).toEqual([]);
  });

  it('are others in each of two cities', () => {
    const one = country('city', 1);
    const [first, second] = [0, 1].map(place => new Map(housesOf(one, 1, [], place).map(({ key, look }) => [key, JSON.stringify(look)])));
    const both = [...first].filter(([key]) => second.has(key));
    expect(both.length).toBeGreaterThan(200);
    expect(both.filter(([key, look]) => second.get(key) === look).length / both.length).toBeLessThan(0.6);
  });

  describe('of a quarter', () => {
    const withLook = (look?: TerrainLook) => housesOf(country('city', 1), 1, [{ quarters: [{ at: { x: 0, y: 0 }, ...(look !== undefined && { look }) }] }]);

    it('are as if there was none where it has no look', () => {
      const plain = new Map(housesOf(country('city', 1), 1).map(({ spot, look }) => [spot, JSON.stringify(look)]));
      const houses = withLook().filter(({ spot }) => plain.has(spot));
      expect(houses.length).toBeGreaterThan(200);
      expect(houses.filter(({ spot, look }) => plain.get(spot) !== JSON.stringify(look))).toEqual([]);
    });

    it('stand closer and looser where the look does not say how close, and are neither poor nor old nor something else', () => {
      expect(looksOf(withLook('city'))).toEqual([LOOSE, HOMES, 'city'].map(look => JSON.stringify(look)).sort());
      expect(looksOf(withLook('town'))).toEqual([CLOSE, OUTLYING, 'town'].map(look => JSON.stringify(look)).sort());
      expect(looksOf(withLook({ kind: 'city', tone: 'dark' })).every(look => look.includes('"tone":"dark"'))).toBe(true);
    });

    it('are all alike where the look says how close, and where it is of something else', () => {
      for (const look of [DENSE, { kind: 'city', density: 'normal' }, 'industry'] as const) expect(looksOf(withLook(look))).toEqual([JSON.stringify(look)]);
    });
  });
});
