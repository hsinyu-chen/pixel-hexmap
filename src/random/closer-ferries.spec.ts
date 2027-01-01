import { describe, expect, it } from 'vitest';
import { centerAt, farFrom } from '../hex-layout.js';
import { LETTERS, drawn, partAt } from '../testing/closer-parts.js';
import { closerCells, furnished } from './closer-cells.js';
import type { CloserJob } from './closer-job.js';
import { TAKEN } from './closer-taken.js';
import { closerTown } from './closer-town.js';
import { closerWorld, type CloserTown } from './closer-world.js';
import { piecesOf } from './grid.js';

const SEEDS = [1, 2, 3, 4];
/** A city with a river through it from north to south. */
const RIVER = drawn(`
  g g g g r g g g g
  g g g c r c g g g
  g g g c r c c g g
  g g c c r c c g g
  g g g c r c c g g
  g g g c r c g g g
  g g g g r g g g g
  g g g g r g g g g`, LETTERS);
const MIDDLE = 3 * 9 + 3;

const cityWith = (town: Omit<CloserTown, 'cell'>, seed = 1, map = RIVER) => {
  const world = closerWorld({ map, cellSize: 5, seed, towns: [{ cell: MIDDLE, across: 10, ...town }] });
  const townJob = world.townJob(0);
  const laid = furnished(townJob.land);
  const { grid, taken, rivers, cellAt, isBarred } = laid;
  const metersTo = (one: number, other: number) => farFrom(grid.centres[one], grid.centres[other]) * 5000 / world.by;
  const landings = townJob.land.landings.map(({ at, look }) => ({ cell: cellAt(at)!, look: world.looks[look] }));
  const stretchOf = piecesOf(grid, cell => rivers.has(cell) && taken[cell] !== TAKEN.road);
  /** The landings by the stretch of river from one bridge to the next that they are in. */
  const ferries = [...new Set(landings.map(({ cell }) => stretchOf[cell]))].map(stretch => landings.filter(({ cell }) => stretchOf[cell] === stretch));
  const over = [...rivers.keys()].filter(cell => taken[cell] === TAKEN.road && !isBarred(cell));
  const shoresOf = (ferry: typeof landings) => [...new Set(ferry.flatMap(({ cell }) => grid.neighbours[cell]))].filter(cell => taken[cell] === TAKEN.road && !rivers.has(cell));
  return { world, land: townJob.land, plan: closerTown(townJob), laid, metersTo, landings, stretchOf, ferries, over, shoresOf };
};

describe('ferries that come of themselves', () => {
  it('are in a city that goes by life, and in no other', () => {
    const at = { x: 0.4, y: 0 };
    for (const town of [{}, { quarters: [{ at, kind: 'harbour' }] }, { quarters: [{ at, look: 'city' }] }, { bridges: 1 }] as const) expect(cityWith(town).landings).toEqual([]);
    for (const town of [{ life: [] }, { quarters: [{ at, zone: 'port' }] }, { quarters: [{ at, kind: 'harbour', size: 0.3 }] }] as const) expect(cityWith(town).ferries.length).toBeGreaterThan(0);
  });

  it('join two banks that the way over the nearest bridge is long between, one to a stretch of river, far from bridges and from each other', () => {
    for (const seed of SEEDS) {
      const { plan, laid: { grid, taken, lifeAt, quarterKindAt }, metersTo, ferries, over, shoresOf } = cityWith({ life: [] }, seed);
      expect(ferries.length, `${seed}`).toBeGreaterThan(0);
      expect(ferries.length, `${seed}`).toBeLessThan(5);
      const roadOf = piecesOf(grid, cell => taken[cell] === TAKEN.road);
      for (const [i, ferry] of ferries.entries()) {
        expect(ferry.length, `${seed}`).toBeLessThanOrEqual(2);
        for (const { cell, look } of ferry) {
          expect(look).toBe('ferry');
          for (const bridge of over) expect(metersTo(cell, bridge), `${seed}`).toBeGreaterThanOrEqual(600);
          for (const other of ferries.slice(0, i).flat()) expect(metersTo(cell, other.cell), `${seed}`).toBeGreaterThanOrEqual(3000);
        }
        const shores = shoresOf(ferry);
        const ways = shores.map(shore => plan.walk(grid.centres[shores[0]], grid.centres[shore])?.meters ?? Infinity);
        expect(Math.max(...ways), `${seed}`).toBeGreaterThanOrEqual(1800);
        // Each jetty is on a street that goes on.
        for (const shore of shores) expect(roadOf.filter(piece => piece === roadOf[shore]).length, `${seed}`).toBeGreaterThan(5);
        expect(shores.some(shore => grid.neighbours[shore].some(beside => quarterKindAt(beside) === 'harbour')) || shores.every(shore => lifeAt(shore)!.bustle > 0.3), `${seed}`).toBe(true);
      }
    }
  });

  it('leave a stretch to one that the settings have there, which is where it would be, and as many bridges as they say', () => {
    for (const seed of SEEDS) {
      const named = { bridges: 2, crossings: [{ at: { x: 0.2, y: 0 }, look: { kind: 'ferry', style: 'modern' } }] } as const;
      const [plain, one] = [cityWith(named, seed), cityWith({ ...named, life: [] }, seed)];
      const styled = (city: typeof one) => city.landings.filter(({ look }) => look && typeof look === 'object' && 'style' in look);
      expect(styled(one).map(({ cell }) => cell)).toEqual(styled(plain).map(({ cell }) => cell));
      const stretch = one.stretchOf[styled(one)[0].cell];
      expect(one.landings.filter(({ cell }) => one.stretchOf[cell] === stretch)).toEqual(styled(one));
      expect(one.plan.crossings).toHaveLength(1);
      expect(new Set(one.over)).toEqual(new Set(plain.over));
      const none = cityWith({ life: [], bridges: 0 }, seed);
      expect(none.over).toEqual([]);
      expect(none.ferries).toHaveLength(1);
      expect(none.plan.crossings).toEqual([]);
    }
  });

  it('leave a building by the river where it is', () => {
    for (const seed of SEEDS) {
      const { plan, laid: { grid }, ferries, shoresOf } = cityWith({ life: [] }, seed);
      for (const shore of ferries.flatMap(shoresOf)) {
        const [building] = cityWith({ life: [], buildings: [{ at: plan.at(grid.centres[shore]), by: 'river' }] }, seed).plan.buildings;
        expect(farFrom(building!.at, grid.centres[shore]), `${seed}`).toBeLessThan(0.1);
      }
    }
  });

  it('are not where the town goes around the end of the river', () => {
    const end = drawn(`
      g g g g r g g g g
      g g g c r c g g g
      g g g c r c c g g
      g g c c r c c g g
      g g g c c c c g g
      g g g c c c g g g
      g g g g g g g g g
      g g g g g g g g g`, LETTERS);
    for (const seed of SEEDS) expect(cityWith({ life: [], bridges: 0, quarters: [{ at: { x: 0.3, y: -0.2 }, kind: 'harbour', by: 'river' }] }, seed, end).landings, `${seed}`).toEqual([]);
  });

  it('are on rivers alone: at the sea and at a lake there are the jetties of the harbour', () => {
    for (const water of ['s', 'l']) {
      const coast = drawn(`
        g g g g g g g g g
        g g g c ${water} c g g g
        g g g c ${water} c c g g
        g g c c ${water} c c g g
        g g g c ${water} c c g g
        g g g c ${water} c g g g
        g g g g ${water} g g g g`, LETTERS);
      for (const seed of SEEDS.slice(0, 2)) expect(cityWith({ life: [], quarters: [{ at: { x: 0.4, y: 0 }, kind: 'harbour', by: water === 's' ? 'sea' : 'lake' }] }, seed, coast).landings).toEqual([]);
    }
  });

  it('are in the style of the city, and the same on every part', () => {
    const eastern = { ...RIVER, looks: RIVER.looks.map(look => (look === 'city' ? { kind: 'city', style: 'eastern' } as const : look)) };
    const { world, landings, land } = cityWith({ life: [] }, 2, eastern);
    expect(new Set(landings.map(({ look }) => JSON.stringify(look)))).toEqual(new Set(['{"kind":"ferry","style":"eastern"}']));
    for (const { at: [col, row], look } of land.landings) {
      const part = partAt(world, centerAt(col, row), 10, 10);
      const job = JSON.parse(JSON.stringify(world.job(part))) as CloserJob;
      expect(closerCells(job).cells[(row - part.north) * part.cols + col - part.west]).toBe(look);
    }
  });
});
