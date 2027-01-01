import { describe, expect, it } from 'vitest';
import { centerAt } from '../hex-layout.js';
import { kindOf } from '../hex-map.js';
import { LETTERS, drawn, partAt } from '../testing/closer-parts.js';
import { closerCells, furnished } from './closer-cells.js';
import type { CloserJob } from './closer-job.js';
import { TAKEN } from './closer-taken.js';
import { closerTown } from './closer-town.js';
import { closerWorld, type CloserTown } from './closer-world.js';
import { pieceFrom } from './grid.js';

const SEEDS = [1, 2, 3];
const CITY = drawn(`
  g g g g r g g g g
  g g g c r c g g g
  g g c c r c c g g
  g g c c r c c g g
  g g c c r c c g g
  g g g c r c g g g
  g g g g r g g g g`, LETTERS);
const ROOMY = { wealth: -0.5, crowding: -0.7 } as const;

const cityWith = (town: Omit<CloserTown, 'cell'>, seed = 1) => {
  const world = closerWorld({ map: CITY, cellSize: 5, seed, towns: [{ cell: 3 * 9 + 3, across: 10, ...town }] });
  const townJob = world.townJob(0);
  const { land } = townJob;
  const [laid, bare] = [furnished(land), furnished({ ...land, lanes: undefined })];
  const lanes = new Set((land.lanes ?? []).map(spot => laid.cellAt(spot)!).filter(cell => bare.taken[cell] === TAKEN.houses));
  return { world, townJob, land, laid, bare, lanes };
};

describe('lanes among small houses', () => {
  it('are in a city that goes by life, in its style, and in no other', () => {
    const at = { x: 0.4, y: 0 };
    for (const town of [{}, { quarters: [{ at, kind: 'poor' }] }, { quarters: [{ at, look: 'town' }] }] as const) expect(cityWith(town).land).not.toHaveProperty('lanes');
    for (const seed of SEEDS) {
      const { world, laid, lanes } = cityWith({ life: [ROOMY] }, seed);
      expect(lanes.size, `${seed}`).toBeGreaterThan(100);
      expect(new Set([...lanes].map(cell => world.looks[laid.cells[cell]]))).toEqual(new Set([{ kind: 'track', size: 'small', width: 'narrow' }]));
    }
  });

  it('take the place of houses alone, and of nothing that has a name', () => {
    for (const seed of SEEDS) {
      const spots = [-0.6, -0.4, -0.2, 0.2, 0.4, 0.6].flatMap(x => [-0.6, -0.3, 0.3, 0.6].map(y => ({ at: { x, y } })));
      const { townJob, laid, bare, lanes, world } = cityWith({ life: [ROOMY], spots, quarters: [{ at: { x: 0.5, y: 0.4 }, zone: 'homes' }], buildings: spots.slice(0, 6) }, seed);
      const others = [...laid.cells.keys()].filter(cell => laid.cells[cell] !== bare.cells[cell] && !lanes.has(cell));
      // Where lanes are all around a few houses these have a yard.
      expect(others.length, `${seed}`).toBeLessThan(lanes.size / 10);
      expect(others.filter(cell => laid.taken[cell] !== TAKEN.houses || ![laid, bare].some(({ cells }) => world.looks[cells[cell]] === 'grass'))).toEqual([]);
      const { spots: found, buildings, quarters } = closerTown(townJob);
      for (const thing of [...found, ...buildings, ...quarters]) expect(world.looks[thing!.on!]).not.toHaveProperty('width');
    }
  });

  it('hang together and come out at a street or an open place, around blocks of houses', () => {
    for (const seed of SEEDS) {
      const { laid: { grid, taken, waterAt }, lanes } = cityWith({ life: [ROOMY] }, seed);
      const pieces = new Set([...lanes].map(cell => Math.min(...pieceFrom(grid, cell, one => lanes.has(one)))));
      const isOut = (cell: number) => !lanes.has(cell) && waterAt(cell) === null && ([TAKEN.road, TAKEN.ground, TAKEN.building] as number[]).includes(taken[cell]);
      for (const start of pieces) expect([...pieceFrom(grid, start, one => lanes.has(one))].some(cell => grid.neighbours[cell].some(isOut)), `${seed}`).toBe(true);
      expect(lanes.size / pieces.size, `${seed}`).toBeGreaterThan(8);
      expect([...lanes].filter(cell => grid.neighbours[cell].every(beside => lanes.has(beside)))).toEqual([]);
      const forks = [...lanes].filter(cell => grid.neighbours[cell].filter(beside => lanes.has(beside)).length > 2);
      expect(forks.length, `${seed}`).toBeGreaterThan(10);
    }
  });

  it('end blind among the houses where people are poor more often than elsewhere', () => {
    const blindWith = (wealth: number) => {
      const cities = SEEDS.map(seed => cityWith({ life: [{ wealth, crowding: -1 }], quarters: [{ at: { x: 0.4, y: 0 }, zone: 'homes', size: 0.6 }] }, seed));
      // A lane that only ends where the small houses do is none of these.
      const isAmong = ({ world, laid }: typeof cities[number], cell: number) => laid.taken[cell] === TAKEN.houses && !['city', 'villas'].includes(kindOf(world.looks[laid.cells[cell]])!);
      const all = cities.flatMap(city => [...city.lanes].map(cell => city.laid.grid.neighbours[cell].filter(beside => isAmong(city, beside)).length));
      return all.filter(count => count === 5).length / all.length;
    };
    expect(blindWith(-1)).toBeGreaterThan(0.035);
    expect(blindWith(0)).toBeLessThan(0.01);
  });

  it('leave a quarter as it is whose look the settings say, and a bridge its street', () => {
    for (const seed of [...SEEDS, 4, 5, 6]) {
      const { world, laid, lanes } = cityWith({ life: [ROOMY], quarters: [{ at: { x: 0.4, y: 0 }, zone: 'homes' }, { at: { x: -0.4, y: 0 }, look: 'city' }, { at: { x: 0.4, y: -0.6 }, look: { kind: 'town', size: 'large' } }] }, seed);
      const { grid, cells, taken, waterAt, quarterKindAt } = laid;
      expect(Math.max(...cells), `${seed}`).toBeLessThan(world.looks.length);
      expect([...lanes].filter(cell => quarterKindAt(cell) === null)).toEqual([]);
      expect([...lanes].filter(cell => grid.neighbours[cell].some(beside => taken[beside] === TAKEN.road && waterAt(beside) !== null))).toEqual([]);
    }
  });

  it('are the same on every part, from a job that went to a worker and back', () => {
    const { world, land, laid, lanes } = cityWith({ life: [ROOMY] }, 2);
    for (const lane of [...lanes].filter((_, i) => i % 25 === 0)) {
      const part = partAt(world, centerAt(...laid.spotAt(lane)), 12, 12);
      const job = JSON.parse(JSON.stringify(world.job(part))) as CloserJob;
      const { cells } = closerCells(job);
      expect([...cells]).toEqual([...cells.keys()].map(cell => laid.cells[laid.cellAt([part.west + cell % part.cols, part.north + Math.floor(cell / part.cols)])!]));
    }
    expect(land.lanes!.length).toBeGreaterThan(0);
  });
});
