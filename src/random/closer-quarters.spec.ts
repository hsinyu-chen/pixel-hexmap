import { describe, expect, it } from 'vitest';
import { centerOf, farFrom, type MapPoint } from '../hex-layout.js';
import type { TerrainLook } from '../looks.js';
import { QUARTER_KINDS, type QuarterKind } from '../quarter-kinds.js';
import { SECOND, map } from '../testing/closer-parts.js';
import { closerCells, furnished } from './closer-cells.js';
import type { CloserJob } from './closer-job.js';
import { TAKEN } from './closer-taken.js';
import { closerTown } from './closer-town.js';
import { closerWorld, type CloserTown } from './closer-world.js';

/** A city of nine kilometres with what is said of it: all of its cells, each with its look, what takes it, and where it is by the measure of the settings. */
const cityWith = (town: Omit<CloserTown, 'cell'>, seed = 1) => {
  const world = closerWorld({ map, cellSize: 5, seed, towns: [{ cell: SECOND, across: 9, ...town }] });
  const { land } = world.townJob(0);
  const [laid, plan] = [furnished(land), closerTown(world.townJob(0))];
  const { cells: looks, taken, spotAt, builtAt, grid } = laid;
  const pointOf = (cell: number) => { const [col, row] = spotAt(cell); return centerOf(world, row * world.cols + col); };
  const own = builtAt(laid.cellAt([Math.round(plan.middle.x), Math.round(plan.middle.y)])!);
  const cells = [...looks.keys()].filter(cell => laid.isInPart(cell) && builtAt(cell) === own).map(cell => ({ cell, point: pointOf(cell), at: plan.at(pointOf(cell)), taken: taken[cell], look: world.looks[looks[cell]] }));
  return { world, plan, laid, grid, cells };
};
/** One of each: up to four around the middle, more in rows, all of them inside of the city. */
const quarters = (...kinds: readonly QuarterKind[]) => kinds.map((kind, i) => {
  const across = Math.max(4, Math.ceil(Math.sqrt(kinds.length)));
  const [x, y] = kinds.length <= 4 ? [[0.6, 0], [-0.4, 0.5], [-0.4, -0.5], [0.3, 0.6]][i] : [i % across, Math.floor(i / across)].map(at => (at - (across - 1) / 2) * 1.8 / across);
  return { kind, at: { x, y } };
});
const keyOf = (look: TerrainLook) => JSON.stringify(look);
const buildingOf = (look: TerrainLook) => (look && typeof look === 'object' && 'building' in look ? look.building : undefined);
/** Another city of the map, at some way from the second one. */
const OTHER = map.cells.findIndex((look, cell) => map.looks[look] === 'city' && farFrom(centerOf(map, cell), centerOf(map, SECOND)) > 8);
type City = ReturnType<typeof cityWith>;
const near = ({ cells }: City, at: MapPoint, far: number) => cells.filter(one => farFrom(one.at, at) < far);

/** The building that stands in the middle of a quarter of each kind that has one. */
const MAIN: Readonly<Partial<Record<QuarterKind, string>>> = {
  old: 'tower', shops: 'traders', market: 'market', pleasure: 'arena', works: 'factory', harbour: 'warehouse', station: 'station', government: 'palace', temples: 'temple', learning: 'academy', military: 'keep', farms: 'mill',
};

describe('a quarter of a kind', () => {
  it.each(QUARTER_KINDS)('is another one than any other: %s', kind => {
    const ofKind = (one: QuarterKind) => near(cityWith({ quarters: [{ kind: one, at: { x: 0, y: 0 } }] }), { x: 0, y: 0 }, 0.6).filter(({ taken }) => taken !== TAKEN.road && taken !== TAKEN.river).map(({ look }) => keyOf(look));
    const own = ofKind(kind);
    expect(own.length).toBeGreaterThan(300);
    const shares = (list: readonly string[]) => new Map([...new Set(list)].map(look => [look, list.filter(one => one === look).length / list.length]));
    const mine = shares(own);
    for (const other of QUARTER_KINDS) {
      if (other === kind) continue;
      const theirs = shares(ofKind(other));
      const inBoth = [...mine].reduce((sum, [look, share]) => sum + Math.min(share, theirs.get(look) ?? 0), 0);
      expect(inBoth, other).toBeLessThan(0.75);
    }
  });

  it('has its building right at its middle, on ground of its own', () => {
    const onIt: string[] = [];
    for (const [kind, building] of Object.entries(MAIN) as [QuarterKind, string][]) {
      const one = cityWith({ quarters: quarters(kind, 'ordinary', 'poor') });
      const { on } = one.plan.quarters[0]!;
      if (on !== null && buildingOf(one.world.looks[on]) === building) onIt.push(kind);
      const at = one.plan.at(one.plan.quarters[0]!.at);
      const beside = near(one, at, 0.1).filter(({ look }) => buildingOf(look) === building);
      expect(beside.length, kind).toBeGreaterThan(0);
      for (const { cell } of beside) {
        expect(one.laid.taken[cell], kind).toBe(TAKEN.building);
        expect(one.grid.neighbours[cell].some(next => one.laid.taken[next] === TAKEN.ground || one.laid.taken[next] === TAKEN.road), kind).toBe(true);
      }
    }
    // Of some the middle is in a street.
    expect(onIt.length).toBeGreaterThan(6);
  });

  it('mixes with the one beside it, and a cell is always of the one that it looks like', () => {
    const { world, plan, cells } = cityWith({ quarters: [{ kind: 'gardens', at: { x: -0.5, y: 0 } }, { kind: 'poor', at: { x: 0.5, y: 0 } }] });
    const part = { west: Math.round(plan.middle.x) - 40, north: 2 * Math.round(plan.middle.y / 2) - 40, cols: 80, rows: 80 };
    const job = world.job(part);
    const { quarters: places } = closerCells(job);
    const isPoor = (look: TerrainLook) => typeof look === 'object' && look !== null && 'kind' in look && (look.kind === 'city' || look.kind === 'town' && look.density === 'dense');
    const houses = cells.filter(({ taken }) => taken === TAKEN.houses);
    expect(houses.length).toBeGreaterThan(1000);
    for (const { point, look } of houses) {
      const [col, row] = [Math.floor(point.x) - part.west, Math.round(point.y - 0.5) - part.north];
      const place = places[row * part.cols + col];
      if (place === undefined || place < 0) continue;
      if (isPoor(look)) expect(job.quarters[place].quarter).toBe(1);
    }
    // Some cells of each are past the line in the middle between the two.
    const over = houses.filter(({ at, look }) => (isPoor(look) ? at.x < -0.02 : keyOf(look) === '"grass"' && at.x > 0.02));
    expect(over.length).toBeGreaterThan(4);
    expect(over.length / houses.length).toBeLessThan(0.1);
  });

  it('leaves the buildings that have a name where they are, with none beside them', () => {
    const said = { buildings: [{ at: { x: 0.6, y: 0 }, look: 'manor' }] } as const;
    const [plain, one] = [cityWith(said), cityWith({ ...said, quarters: quarters('market', 'temples', 'learning') })];
    expect(one.plan.buildings).toEqual(plain.plan.buildings.map(thing => thing && { ...thing, on: expect.any(Number) as number, houses: expect.any(Number) as number }));
    const buildings = one.cells.filter(({ taken }) => taken === TAKEN.building);
    expect(buildings.length).toBeGreaterThan(4);
    for (const { cell } of buildings) expect(one.grid.neighbours[cell].filter(next => one.laid.taken[next] === TAKEN.building)).toEqual([]);
  });

  it('goes no farther than the cells that are said to be of it, with its ground and its buildings', () => {
    for (let seed = 0; seed < 4; seed++) {
      const { world, plan } = cityWith({ across: 2, quarters: [{ kind: 'temples', at: { x: -0.25, y: 0 } }, { kind: 'poor', at: { x: 0.25, y: 0 } }] }, seed);
      const part = { west: Math.round(plan.middle.x) - 12, north: 2 * Math.round(plan.middle.y / 2) - 12, cols: 24, rows: 24 };
      const job = world.job(part);
      const { cells, quarters: places } = closerCells(job);
      const looks = [...cells].map((look, i) => [places[i] < 0 ? -1 : job.quarters[places[i]].quarter, world.looks[look]] as const);
      expect(looks.filter(([, look]) => buildingOf(look) === 'temple').length).toBeGreaterThan(0);
      expect(looks.filter(([quarter, look]) => quarter === 1 && (look === 'grass' || buildingOf(look) === 'temple' || buildingOf(look) === 'cathedral'))).toEqual([]);
    }
  });

  it('has jetties in the water of a harbour, some cells apart, and no quarter of another kind has any', () => {
    const isJetty = (look: TerrainLook) => keyOf(look) === '{"kind":"ferry","size":"small"}';
    const harbour = cityWith({ quarters: [{ kind: 'harbour', at: { x: 0, y: 0 }, by: 'river' }] });
    const jetties = [...harbour.laid.cells.keys()].filter(cell => isJetty(harbour.world.looks[harbour.laid.cells[cell]]));
    expect(jetties.length).toBeGreaterThan(2);
    for (const cell of jetties) {
      expect(harbour.laid.waterAt(cell)).not.toBeNull();
      expect(harbour.grid.neighbours[cell].some(beside => [TAKEN.ground, TAKEN.building].some(one => one === harbour.laid.taken[beside]))).toBe(true);
      expect(jetties.filter(other => other !== cell && farFrom(harbour.grid.centres[other], harbour.grid.centres[cell]) < 4)).toEqual([]);
    }
    const other = cityWith({ quarters: [{ kind: 'works', at: { x: 0, y: 0 }, by: 'river' }] });
    expect([...other.laid.cells].filter(look => isJetty(other.world.looks[look]))).toEqual([]);
  });

  it('has nothing with a name on a building that nothing is said of', () => {
    for (let seed = 0; seed < 4; seed++) {
      const spots = Array.from({ length: 30 }, (_, i) => ({ at: { x: 0.5 + 0.06 * (i % 6) - 0.15, y: 0.06 * Math.floor(i / 6) - 0.12 } }));
      const { laid, plan } = cityWith({ quarters: quarters('market', 'pleasure'), spots }, seed);
      expect(laid.taken.filter(one => one === TAKEN.building).length).toBeGreaterThan(10);
      for (const thing of plan.spots) expect(laid.taken[laid.grid.centres.findIndex(({ x, y }) => x === thing!.at.x && y === thing!.at.y)]).not.toBe(TAKEN.building);
      expect(new Set(plan.spots.map(thing => `${thing!.at.x} ${thing!.at.y}`)).size).toBe(spots.length);
    }
  });

  it('leaves the quarters of another town as they are', () => {
    const towns = (kind: Partial<CloserTown>['quarters']) => [{ cell: SECOND, across: 6, quarters: [{ look: 'city' as const, at: { x: -0.5, y: 0 } }, { look: 'industry' as const, at: { x: 0.5, y: 0 } }] }, { cell: OTHER, quarters: kind }];
    const cellsOf = (world: ReturnType<typeof closerWorld>) => { const { x, y } = world.towns[0].middle; const { cells } = closerCells(world.job({ west: Math.round(x) - 45, north: 2 * Math.round(y / 2) - 45, cols: 90, rows: 90 })); return [...cells].map(look => keyOf(world.looks[look])); };
    const [plain, one] = [towns([{ look: 'town', at: { x: 0, y: 0 } }]), towns([{ kind: 'market', at: { x: 0, y: 0 } }])].map(list => cellsOf(closerWorld({ map, cellSize: 5, seed: 1, towns: list })));
    expect(one).toEqual(plain);
  });

  it('has nothing with a name in a pond', () => {
    for (let seed = 0; seed < 4; seed++) {
      const spots = Array.from({ length: 40 }, (_, i) => ({ at: { x: 0.5 + 0.02 * (i % 8) - 0.07, y: 0.02 * Math.floor(i / 8) - 0.04 } }));
      const { world, plan, cells } = cityWith({ quarters: quarters('gardens', 'fine'), spots }, seed);
      const ponds = new Set(cells.filter(({ look }) => look === 'lake').map(({ point }) => `${point.x} ${point.y}`));
      expect(ponds.size).toBeGreaterThan(1);
      const places = [...plan.quarters, ...plan.spots].map(thing => `${thing!.at.x} ${thing!.at.y}`);
      expect(places.filter(place => ponds.has(place))).toEqual([]);
      expect(new Set(plan.spots.map(thing => `${thing!.at.x} ${thing!.at.y}`)).size).toBe(spots.length);
      expect(world.looks).toContain('lake');
    }
  });

  it('is there in a town too, and in the style of the town', () => {
    const styled = { ...map, looks: map.looks.map(look => (look === 'city' ? { kind: 'city', style: 'eastern' } as const : look)) };
    const world = closerWorld({ map: styled, cellSize: 5, seed: 1, towns: [{ cell: SECOND, quarters: [{ kind: 'temples', at: { x: 0, y: 0 } }] }] });
    const { middle } = world.towns[0];
    const { cells } = closerCells(world.job({ west: Math.round(middle.x) - 10, north: 2 * Math.round(middle.y / 2) - 10, cols: 20, rows: 20 }));
    expect([...cells].map(look => world.looks[look])).toContainEqual({ kind: 'structure', building: 'temple', style: 'eastern' });
  });

  it('is said to be one that there is, or by a look, not both', () => {
    const wrong = (quarter: object) => () => closerWorld({ map, cellSize: 5, towns: [{ cell: SECOND, quarters: [{ at: { x: 0, y: 0 }, ...quarter }] as never }] });
    expect(wrong({ kind: 'slum' })).toThrow('`kind` is "slum"; a quarter is one of fine, ordinary, poor,');
    expect(wrong({ kind: 'poor', look: 'town' })).toThrow('it takes one of them');
  });
});

describe('`across`', () => {
  const kilometres = (size: number) => 2 * size * 5 / Math.round(5 / 0.15);
  const worldOf = (across?: number, more: Omit<CloserTown, 'cell'> = {}) => closerWorld({ map, cellSize: 5, seed: 1, towns: [{ cell: SECOND, ...(across !== undefined && { across }), ...more }, { cell: OTHER }] });

  it('makes one town as large as it is said to be, and leaves the others', () => {
    const plain = worldOf();
    for (const across of [2, 6, 11]) {
      const { towns } = worldOf(across);
      expect(kilometres(towns[0].size)).toBeCloseTo(across, 0);
      expect(towns[1]).toEqual(plain.towns[1]);
    }
  });

  it('goes no farther than the houses that the map has', () => {
    const [large, largest] = [worldOf(1000), worldOf(1e6)];
    expect(large.towns[0].size).toBe(largest.towns[0].size);
    expect(kilometres(large.towns[0].size)).toBeLessThan(40);
  });

  it('gives the same land on every part, with quarters of all kinds', () => {
    const world = worldOf(9, { quarters: quarters(...QUARTER_KINDS) });
    const { middle } = world.towns[0];
    const [west, north] = [Math.round(middle.x) - 36, 2 * Math.round(middle.y / 2) - 36];
    const whole = closerCells(world.job({ west, north, cols: 72, rows: 72 }));
    for (const [left, top] of [[0, 0], [24, 0], [48, 24], [24, 24], [0, 48]]) {
      const { cells } = closerCells(JSON.parse(JSON.stringify(world.job({ west: west + left, north: north + top, cols: 24, rows: 24 }))) as CloserJob);
      expect([...cells]).toEqual(Array.from({ length: 24 * 24 }, (_, i) => whole.cells[(top + Math.floor(i / 24)) * 72 + left + i % 24]));
    }
  });

  it('is a number of kilometres above 0, of a settlement', () => {
    for (const across of [0, -1, NaN, Infinity]) expect(() => worldOf(across)).toThrow('it takes a number of kilometres above 0');
    const grass = map.cells.findIndex(look => map.looks[look] === 'grass');
    expect(() => closerWorld({ map, cellSize: 5, towns: [{ cell: grass, across: 5 }] })).toThrow('where there is no settlement');
  });
});
