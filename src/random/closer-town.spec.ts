import { describe, expect, it } from 'vitest';
import { cellAt, centerAt, centerOf, farFrom, type MapPoint } from '../hex-layout.js';
import { kindOf, type HexMap } from '../hex-map.js';
import type { TerrainLook } from '../looks.js';
import { CAPITAL, COASTS, LETTERS, SECOND, cellOn, cellsIn, countOf, drawn, kindIn, map, partAt, piecesOf, rowOf, streetsIn } from '../testing/closer-parts.js';
import { Chance } from './chance.js';
import { closerBend } from './closer-bend.js';
import { closerCells, furnished, laidOut, rowsOf } from './closer-cells.js';
import { TAKEN } from './closer-taken.js';
import { spotOf } from './closer-drawn.js';
import { closerTown, type CloserTownJob, type TownPlan, type TownThing } from './closer-town.js';
import { closerWorld, type CloserTown, type CloserWorld } from './closer-world.js';
import { gridOf, piecesOf as piecesIn, stepsFrom } from './grid.js';
import { LANDS } from './land.js';
import { randomMap } from './random-map.js';

const at = (x: number, y: number): MapPoint => ({ x, y });
const worldOf = (one: HexMap, seed: number, ...towns: readonly CloserTown[]) => closerWorld({ map: one, cellSize: 5, seed, towns });
const planOf = (world: CloserWorld, town = 0) => closerTown(JSON.parse(JSON.stringify(world.townJob(town))) as CloserTownJob);
/** The part around one of the towns, as a map. */
const around = (world: CloserWorld, { middle }: TownPlan) => {
  const { part, cells } = cellsIn(world, partAt(world, middle, 90, 80));
  const one = { cols: part.cols, rows: part.rows, cells, looks: world.looks } satisfies HexMap;
  return { one, part, on: (point: MapPoint | null) => cellOn(world, part, point), kindAt: (cell: number) => kindIn(one, cellOn(world, part, centerOf(world, cell))!) };
};
/** A cell with nothing but grass in it and around it. */
const GRASS = [...map.cells.keys()].find(one => kindIn(map, one) === 'grass' && gridOf(map).neighbours[one].length === 6 && gridOf(map).neighbours[one].every(beside => kindIn(map, beside) === 'grass'))!;
/** Rows of a map with a river from north to south, with more of the same to both sides. */
const withRiver = (rows: string) => drawn([...Array<string>(8).fill('g g g g r g g g g'), ...rows.trim().split('\n'), ...Array<string>(8).fill('g g g g r g g g g')].join('\n'), LETTERS);
/** Cities, each with the cell in its middle, that have a river through them, or beside them. */
const RIVERS = {
  one: [withRiver(`
    g g c c r c c g g
    g g c c r c c g g
    g g c c r c c g g
    g g c c r c c g g`), 93],
  // An arm from the east goes into the one from the north.
  forked: [withRiver(`
    g c c c r c c c g
    g c c c r c c c g
    g c c c c r r r r
    g c c c r c c c g
    g c c c r c c c g`), 93],
  road: [withRiver(`
    g g c c r c c g g
    = = = = = = = = =
    g g c c r c c g g`), 75],
  wall: [drawn(`
    g g g g g g g g g
    r r r r r r r r r
    g g # # # # # g g
    g g # c c c c # g
    g g # c c c c # g
    g g # # # # # g g
    g g g g g g g g g`, LETTERS), 31],
  edge: [withRiver(`
    g c c c r g g g g
    g c c c r g g g g
    g c c c r g g g g`), 83],
} as const;
/** Cities, each with the cell in its middle, that have ways inside their walls, and a river in the place of some of the wall: for three cells and more in a row, under a bridge, and on one side. */
const WALLED = {
  river: [drawn(`
    g g g r g g g g g g g
    g g r g g = g g g g g
    g g g r # G # # g g g
    g g g r = c c # g g g
    g g g r c = c c # g g
    g g r c c T c c # g g
    g g g r c c = c # g g
    g g r # c = = # g g g
    g g r g # G # G g g g
    g r g g = g g = = = =
    g r g g = g g g g g g`, { ...LETTERS, T: 'structure' }), 60],
  bridge: [drawn(`
    g g g g g g g g g g g g g
    g g g g # # # # g g g g g
    g g g g # c c c # g g g g
    g g g # c c c c # g g g r
    g g g G - - T - - r r r r
    - - - r r r r r - g g g g
    r r r r # c c c # - g g g
    g g g g # # # # g - g g g
    g g g g g g g g g g - - -
    g g g g g g g g g g g g g`, { ...LETTERS, T: 'structure', '-': 'track' }), 58],
  track: [drawn(`
    g g g g g g - g g g g
    g g g g g g - g g g g
    g g g g g g - g g g g
    g g g g # # G # g g g
    g g g g # c - c # g g
    g g g # c - c c # g g
    g - - G - - T c c # g
    - g g # c - c c # g g
    g g g g # c c c # g g
    g g g g # # # # g g g
    g g g g g g g g g g g
    g g g g g g g g g g g`, { ...LETTERS, T: 'structure', '-': 'track' }), 72],
  bank: [drawn(`
    g g g g g g g g r g g g g
    g g g g g g g g r g g g g
    g g g g # # # # r g g g g
    g g g # c c c r g g g g g
    g g g # c c c c r g g g g
    g g G = = T = = = = = = =
    g g g # c c c c r g g g g
    g g g # c c c r g g g g g
    g g g g # # # # r g g g g
    g g g g g g g g r g g g g
    g g g g g g g g r g g g g`, { ...LETTERS, T: 'structure' }), 70],
} as const;
/** The same with fields between the wall and the houses. */
const FIELDS = {
  // The wall leaves room between itself and the houses, on both sides of the river that goes out through it.
  field: [drawn(`
    g g g g g g g g g g g g g g
    g g g # # # # g g g g g g g
    g g g T c c c # g g g g g g
    g g # = c c c # g g g g g g
    g g # c = T = c # g g g g g
    g g # r r r = # g g g g g g
    g f f r c c r G g g g g g g
    g r r # # # r = g g g g g g
    g g g g g g g r g g g g g g
    g g g g g g g r g g g g g g
    g g g g g g g g r g g g g g
    g g g g g g g g r g g g g g`, { ...LETTERS, f: 'farmland', T: 'structure' }), 61],
  // The same without the gate, where nothing is in its place.
  open: [drawn(`
    g g g g g g g g g g g g g g
    g g g # # # # g g g g g g g
    g g g T c c c # g g g g g g
    g g # = c c c # g g g g g g
    g g # c = T = c # g g g g g
    g g # r r r = # g g g g g g
    g f f r c c r g g g g g g g
    g r r # # # r g g g g g g g
    g g g g g g g r g g g g g g
    g g g g g g g r g g g g g g
    g g g g g g g g r g g g g g
    g g g g g g g g r g g g g g`, { ...LETTERS, f: 'farmland', T: 'structure' }), 61],
} as const;
/** Two points on either side of the middle of a town. */
const ACROSS = [{ at: at(-0.6, 0.2) }, { at: at(0.6, 0.2) }];

describe('closerTown', () => {
  it('has the quarters, the grounds and the buildings of a town where they are said to be, and the cells have them there', () => {
    const [west, east]: TerrainLook[] = [{ kind: 'town', density: 'dense' }, 'industry'];
    const world = worldOf(map, 1, { cell: CAPITAL, quarters: [{ at: at(-0.4, -0.4), look: west }, { at: at(0.6, 0.2), look: east }], grounds: [{ at: at(0, 1.4), size: 0.3, look: 'graveyard' }], buildings: [{ at: at(0.5, 0) }, { at: at(-0.5, 0.2), look: 'ruins' }] });
    const plan = planOf(world);
    const { one, on } = around(world, plan);
    const lookAt = (thing: TownThing | null) => one.looks[one.cells[on(thing!.at)!]];
    // A street can begin in the middle of a quarter.
    expect(plan.quarters.map(quarter => [...stepsFrom(gridOf(one), on(quarter!.at)!, 1).keys()].map(cell => one.looks[one.cells[cell]]).find(look => look !== 'road'))).toEqual([west, east]);
    expect(plan.quarters[0]!.at.x).toBeLessThan(plan.quarters[1]!.at.x);
    expect(plan.grounds.map(lookAt)).toEqual(['graveyard']);
    expect(plan.buildings.map(lookAt)).toEqual([{ kind: 'structure', size: 'large' }, 'ruins']);
    expect(world.towns).toEqual([{ middle: plan.middle, size: plan.size }]);
  });

  it('has each building of a long row where every part has it', () => {
    const world = worldOf(map, 2, { cell: SECOND, buildings: rowOf(60).map(building => ({ ...building, look: 'graveyard' })) });
    const stand = planOf(world).buildings.flatMap(thing => (thing ? [thing.at] : []));
    expect(stand.length).toBeGreaterThan(20);
    for (const point of stand.filter((_, i) => i % 4 === 0)) {
      const part = partAt(world, point, 5, 4);
      const { cells } = closerCells(world.job(part));
      expect(world.looks[cells[cellOn(world, part, point)!]]).toBe('graveyard');
    }
  });

  it('puts what is said of two places in one town together', () => {
    const one = RIVERS.edge[0];
    const world = worldOf(one, 1, { cell: 83, quarters: [{ at: at(0.3, 0), look: 'industry' }] }, { cell: 82, quarters: [{ at: at(-0.1, 0), look: 'ruins' }], buildings: [{ at: at(0, 0.9) }] });
    const [first, second] = [planOf(world), planOf(world, 1)];
    const { one: near, on } = around(world, first);
    // A street can begin in the middle of a quarter.
    expect([first, second].map(({ quarters: [quarter] }) => [...stepsFrom(gridOf(near), on(quarter!.at)!, 1).keys()].map(cell => kindIn(near, cell)).find(kind => kind !== 'road'))).toEqual(['industry', 'ruins']);
    expect([first.buildings.length, second.buildings.length]).toEqual([0, 1]);
  });

  it('tells where a spot is and leaves the land there as it is, and where in the town a point is', () => {
    const spots = [at(0, 0), at(-0.4, -0.4), at(0.4, -0.8), at(900, 0)].map(point => ({ at: point }));
    const [world, plain] = [worldOf(map, 3, { cell: CAPITAL, spots }), worldOf(map, 3)];
    const plan = planOf(world);
    const part = partAt(world, plan.middle, 80, 60);
    expect(world.job(part)).toEqual(plain.job(part));
    expect(plan.spots[3]).toBeNull();
    spots.slice(0, 3).forEach((spot, i) => { const { at: point, moved } = plan.spots[i]!; expect(farFrom(plan.at(point), spot.at)).toBeLessThan(0.1 + moved * 33 / 5000 / plan.size); });
    expect(farFrom(plan.at(plan.middle), at(0, 0))).toBeLessThan(0.01);
  });

  it('has a place in a town where `straight` of the bend has it too, near the town and far from it, beside another, moved to the shore, and in kilometres without one', () => {
    const spots = [0.5, 1, 1.6, 2.5, 5].flatMap(far => [at(0.8, 0.6), at(-0.6, 0.8), at(-0.8, -0.6), at(0.6, -0.8)].map(({ x, y }) => ({ at: at(far * x, far * y) })));
    const quarters = [{ at: at(0.5, 0), look: 'city' }, { at: at(-0.6, 0.3), look: 'city' }] as const;
    const [[river, inRiver], [beach, onBeach]] = [RIVERS.edge, COASTS.beach];
    const worlds = [
      worldOf(map, 3, { cell: CAPITAL, spots, quarters }, { cell: SECOND, spots, buildings: [{ at: at(0.2, 0) }] }),
      worldOf(river, 1, { cell: inRiver, spots }), worldOf(beach, 1, { cell: onBeach, spots, quarters }), worldOf(map, 3, { cell: GRASS, spots }),
    ];
    const found = { near: 0, far: 0, wrongByFarther: 0 };
    for (const world of worlds) {
      const { straight, farther } = closerBend(world.bend);
      for (const [town, { middle, size }] of world.towns.entries()) {
        const plan = planOf(world, town);
        const by = (take: typeof straight, point: MapPoint) => {
          const [one, other] = [take(point), take(middle)];
          return at((one.x - other.x) * world.by / size, (one.y - other.y) * world.by / size);
        };
        const things = [...plan.quarters, ...plan.buildings, ...plan.spots].flatMap(thing => thing?.at ?? []);
        for (const point of things) {
          expect(farFrom(by(straight, point), plan.at(point))).toBeLessThan(0.01);
          found[farFrom(plan.at(point), at(0, 0)) > 4 ? 'far' : 'near']++;
          if (farFrom(by(farther, point), plan.at(point)) > 0.2) found.wrongByFarther++;
        }
      }
    }
    expect(found.near).toBeGreaterThan(50);
    expect(found.far).toBeGreaterThan(5);
    expect(found.wrongByFarther).toBeGreaterThan(5);
  });

  it('has spots in kilometres around a cell without a settlement, and a way between them', () => {
    const plan = planOf(worldOf(map, 3, { cell: GRASS, spots: [{ at: at(0, 0) }, { at: at(1, 0) }] }));
    expect(plan.size * 5 / 33).toBeCloseTo(1);
    expect(plan.gates).toEqual([]);
    const way = plan.walk(plan.spots[0]!.at, plan.spots[1]!.at)!;
    expect(way.meters).toBeGreaterThan(600);
    expect(way.meters).toBeLessThan(1700);
  });

  it('goes through walls by their gates alone, along streets where there are any', () => {
    const world = worldOf(map, 4, { cell: SECOND, quarters: [{ at: at(0.2, 0.1), look: 'city' }], spots: [{ at: at(1.9, 0) }, { at: at(-1.9, 0) }, { at: at(0, -1.9) }, { at: at(0, 1.9) }], buildings: [{ at: at(0, 0.3) }] });
    const plan = planOf(world);
    const { kindAt } = around(world, plan);
    expect(plan.gates.length).toBeGreaterThan(0);
    const gates = plan.gates.map(point => cellAt(world, point)!);
    expect(gates.map(kindAt)).toEqual(gates.map(() => 'gate'));
    const ways = plan.spots.map(spot => plan.walk(spot!.at, plan.quarters[0]!.at)).filter(way => way !== null);
    expect(ways.length).toBeGreaterThan(1);
    for (const { meters, cells } of ways) {
      expect(cells.some(cell => gates.includes(cell))).toBe(true);
      expect(cells.map(kindAt).filter(kind => kind === 'wall' || kind === 'river')).toEqual([]);
      const centres = cells.map(cell => centerOf(world, cell));
      expect(meters).toBe(Math.round(centres.slice(1).reduce((sum, centre, i) => sum + farFrom(centre, centres[i]), 0) * 5000 / 33));
      expect(centres.slice(1).every((centre, i) => farFrom(centre, centres[i]) < 1.2)).toBe(true);
    }
    const { cells } = plan.walk(plan.quarters[0]!.at, plan.gates[0])!;
    expect(cells.filter(cell => ['road', 'gate'].includes(kindAt(cell)!)).length).toBeGreaterThan(cells.length / 2);
    // Into a building, but through none.
    expect(plan.walk(plan.gates[0], plan.buildings[0]!.at)!.cells.at(-1)).toBe(cellAt(world, plan.buildings[0]!.at));
    expect(plan.walk(plan.gates[0], at(0, 0))).toBeNull();
  });

  it('has a way over a bridge that goes over the sea', () => {
    const walkOver = (over: string) => {
      const one = drawn(`
        g g g s g g g
        g c c s g g g
        g c c ${over} = = =
        g c c s g g g
        g g g s g g g`, { ...LETTERS, B: 'bridge' });
      const world = worldOf(one, 1, { cell: 16, spots: [{ at: at(2, 0) }] });
      const plan = planOf(world);
      const { kindAt } = around(world, plan);
      return plan.walk(plan.middle, plan.spots[0]!.at)?.cells.map(kindAt) ?? null;
    };
    expect(walkOver('s')).toBeNull();
    expect(walkOver('B')).toContain('bridge');
    expect(walkOver('B')).not.toContain('sea');
  });

  it.each(Object.keys(WALLED) as (keyof typeof WALLED)[])('is one town with houses all over between its walls, whatever ways go through it: %s', name => {
    const [one, cell] = WALLED[name];
    const first = gridOf(one);
    const gates = [...first.neighbours.keys()].filter(gate => kindIn(one, gate) === 'gate');
    for (const seed of [1, 2]) {
      const world = worldOf(one, seed, { cell, buildings: [at(0, 0), at(0.6, 0), at(-0.6, 0), at(0, 0.6), at(0, -0.6)].map(point => ({ at: point })) });
      const plan = planOf(world);
      expect(plan.gates.map(point => cellAt(one, world.farther(point))!).sort((a, b) => a - b)).toEqual(gates);
      for (const building of plan.buildings) expect(building!.moved).toBeLessThan(500);
      const { grid, cells, taken, walls, waterAt } = laidOut(world.townJob(0).land);
      const isShut = (on: number) => walls.has(on) || waterAt(on) !== null;
      const outside = new Set([...grid.neighbours.keys()].filter(on => grid.neighbours[on].length < 6 && !isShut(on)));
      for (const on of outside) for (const beside of grid.neighbours[on]) if (!isShut(beside)) outside.add(beside);
      const land = [...grid.neighbours.keys()].filter(on => !isShut(on) && taken[on] !== TAKEN.road && taken[on] !== TAKEN.building);
      expect(land.filter(on => outside.has(on) === (taken[on] === TAKEN.houses)).map(on => world.looks[cells[on]])).toEqual([]);
    }
  });

  describe('inside', () => {
    /** The cells of the closer map that a town takes up, those of a wide part around it, and what each of the ones there is. */
    const insideOf = (world: CloserWorld, town = 0) => {
      const plan = planOf(world, town);
      const cells = new Set(plan.inside.flatMap(([row, west, east]) => Array.from({ length: east - west + 1 }, (_, i) => row * world.cols + west + i)));
      const { part, cells: looks } = cellsIn(world, partAt(world, plan.middle, 260, 260));
      const one = { cols: part.cols, rows: part.rows, cells: looks, looks: world.looks } satisfies HexMap;
      const numberOf = (on: number) => (part.north + Math.floor(on / part.cols)) * world.cols + part.west + on % part.cols;
      const all = looks.map((_, on) => ({ on, kind: kindIn(one, on), isIn: cells.has(numberOf(on)) }));
      expect(all.filter(({ isIn }) => isIn)).toHaveLength(cells.size);
      return { plan, one, all, grid: gridOf(one) };
    };

    const isWall = ({ kind }: { readonly kind: string | null }) => kind === 'wall' || kind === 'gate';
    const wallsLeftOut = ({ all, grid }: ReturnType<typeof insideOf>) => all.filter(one => isWall(one) && !one.isIn && grid.neighbours[one.on].some(on => all[on].isIn));

    it.each<[string, HexMap, number]>([['a city inland', map, SECOND], ['one with a river in it', ...WALLED.river], ['one with fields inside its walls', ...FIELDS.field]])('is all between the walls with these, and nothing outside: %s', (_case, country, cell) => {
      for (const seed of [1, 2]) {
        const town = insideOf(worldOf(country, seed, { cell })), { all, grid } = town;
        // A river goes through a gap in the wall.
        const isShut = (on: number) => isWall(all[on]) || ['sea', 'lake', 'river', 'ferry'].includes(all[on].kind!);
        const outside = new Set(all.map(({ on }) => on).filter(on => grid.neighbours[on].length < 6 && !isShut(on)));
        for (const on of outside) for (const beside of grid.neighbours[on]) if (!isShut(beside)) outside.add(beside);
        const near = all.filter(({ on }) => !isShut(on));
        expect(near.filter(({ on, isIn }) => isIn === outside.has(on))).toEqual([]);
        expect(near.some(({ isIn }) => isIn)).toBe(true);
        expect(wallsLeftOut(town)).toEqual([]);
        // Away from the walls the river is in it where the land on both sides is.
        const rivers = all.filter(({ kind }) => kind === 'river').flatMap(({ on, isIn }) => {
          const banks = new Set(grid.neighbours[on].filter(one => !isShut(one)).map(one => all[one].isIn));
          return banks.size !== 1 || [...stepsFrom(grid, on, 4).keys()].some(one => isWall(all[one])) ? [] : [[isIn, ...banks]];
        });
        expect(rivers.length).toBeGreaterThan(20);
        expect(rivers.filter(([is, isLand]) => is !== isLand)).toEqual([]);
      }
    });

    // The last piece of a wall on the shore can have nothing of the town beside it but another.
    it.each<[string, HexMap, number, { readonly open: number; readonly least: number; readonly leftOut: number }]>([['without a gate', ...FIELDS.open, { open: 60, least: 4, leftOut: 0 }], ['by the sea, where they end on the shore', map, CAPITAL, { open: 20, least: 0, leftOut: 1 }]])('ends in a short line where the walls are open: %s', (_case, country, cell, { open, least, leftOut }) => {
      const isDry = ({ kind }: { readonly kind: string | null }) => !['wall', 'gate', 'river', 'sea', 'ferry'].includes(kind!);
      for (const seed of [1, 2]) {
        const town = insideOf(worldOf(country, seed, { cell })), { one, all, grid } = town;
        const ashore = wallsLeftOut(town);
        expect(ashore.length).toBeLessThanOrEqual(leftOut);
        expect(ashore.flatMap(({ on }) => grid.neighbours[on]).filter(on => all[on].isIn && !isWall(all[on]))).toEqual([]);
        const isHouse = ({ kind }: { readonly kind: string | null }) => kind === 'city' || kind === 'town';
        expect(all.filter(({ isIn, ...cell }) => isIn && isDry(cell) && !isHouse(cell) && cell.kind !== 'road').length).toBeGreaterThan(open);
        const ends = all.filter(cell => cell.isIn && isDry(cell) && grid.neighbours[cell.on].some(on => !all[on].isIn && isDry(all[on]))).map(({ on }) => centerOf(one, on));
        const long = Math.max(...ends.flatMap(end => ends.map(other => farFrom(end, other))));
        expect(ends.length).toBeGreaterThan(least);
        expect(ends.length).toBeLessThan(1.3 * long + 2);
      }
    });

    it('is all of a town with open land between its walls', () => {
      const world = worldOf(drawn(`
        g g g g g g g g g g g g
        g g # # # # # # # # g g
        g g # c c g g g g # g g
        g g # # # # # # # # g g
        g g g g g g g g g g g g`, LETTERS), 1, { cell: 27 });
      const { grid, cellAt: cellIn, townAt } = laidOut(world.job({ west: 0, north: 0, cols: world.cols, rows: world.rows }));
      const isIn = new Set(planOf(world).inside.flatMap(([row, west, east]) => Array.from({ length: east - west + 1 }, (_, i) => cellIn([west + i, row])!)));
      const own = [...grid.neighbours.keys()].filter(on => townAt(on) === 0);
      expect(own.length).toBeGreaterThan(5000);
      expect(own.filter(on => !isIn.has(on))).toEqual([]);
      expect(isIn.size).toBeGreaterThan(own.length);
      expect(isIn.size).toBeLessThan(own.length * 1.1);
    });

    it('has the fields between the walls of a town by the sea, which has walls on the side of the land alone', () => {
      const bay = drawn(`
        g g g g g g g g g g g g
        g g g # # # # # g g g g
        g g # f c c c f # g g g
        g g # f c c c c f # g g
        g g # c c T c c # g g g
        s s s s s s s s s s s s
        s s s s s s s s s s s s
        s s s s s s s s s s s s`, { ...LETTERS, f: 'farmland', T: 'structure' });
      for (const seed of [1, 2, 5, 6]) {
        const { all, grid } = insideOf(worldOf(bay, seed, { cell: 53 }));
        const isShut = (on: number) => ['wall', 'gate', 'sea'].includes(all[on].kind!);
        const outside = new Set(all.map(({ on }) => on).filter(on => grid.neighbours[on].length < 6 && !isShut(on)));
        for (const on of outside) for (const beside of grid.neighbours[on]) if (!isShut(beside)) outside.add(beside);
        expect(all.filter(({ on, isIn }) => !isShut(on) && !outside.has(on) && !isIn)).toEqual([]);
        expect(all.filter(({ kind, isIn }) => kind === 'farmland' && isIn).length).toBeGreaterThan(40);
      }
    });

    it('is no more than the town, and soon there, for one that goes on over the edge of the map', () => {
      const west = drawn(`
        # # # g g g g g g g g
        c c c # g g g g g g g
        c c c # g g g g g g g
        = T = c # g g g g g g
        r r = # g g g g g g g
        c c r G g g g g g g g
        # # r = g g g g g g g`, { ...LETTERS, T: 'structure' });
      const job = closerWorld({ map: west, cellSize: 12, seed: 1, towns: [{ cell: 34 }] }).townJob(0);
      const { grid, townAt, isInPart } = laidOut(job.land);
      const { inside } = closerTown(job);
      expect(inside.reduce((sum, [, from, to]) => sum + to - from + 1, 0)).toBe([...grid.neighbours.keys()].filter(on => isInPart(on) && townAt(on) === 0).length);
    }, 60_000);

    it('is the houses of one without walls, with the streets and the river between them', () => {
      for (const [country, cell] of [RIVERS.one, RIVERS.road]) {
        // With nothing between its houses that is outside of it too.
        const { all, grid } = insideOf(worldOf(country, 1, { cell, quarters: [{ at: at(0, 0), look: { kind: 'city', density: 'dense' } }] }));
        const isHouse = ({ kind }: { readonly kind: string | null }) => kind === 'city';
        expect(all.filter(one => isHouse(one) && !one.isIn)).toEqual([]);
        expect(all.filter(({ isIn, kind }) => isIn && !['city', 'road', 'bridge', 'river'].includes(kind!)).map(({ kind }) => kind)).toEqual([]);
        const rivers = all.filter(({ kind }) => kind === 'river');
        expect(new Set(rivers.map(({ isIn }) => isIn))).toEqual(new Set([true, false]));
        // None of it is far from the houses.
        const far = all.filter(({ on, isIn }) => isIn && ![...stepsFrom(grid, on, 6).keys()].some(beside => isHouse(all[beside])));
        expect(far).toEqual([]);
      }
    });

    it.each<[string, string, number]>([
      ['with a river between it and the edge of the map', `
        r g g g g g g
        r g g g g g g
        r c c c g g g
        r c c c g g g
        r c c c g g g
        r g g g g g g
        r g g g g g g`, 15],
      ['with walls that end at such a river', `
        r g g g g g g
        r # # # # g g
        r c c c # g g
        r c c c c # g
        r c c c # g g
        r # # # # g g
        r g g g g g g`, 15],
    ])('is all of a town %s', (_case, rows, cell) => {
      const world = worldOf(drawn(rows, LETTERS), 1, { cell });
      const { inside } = planOf(world);
      const whole = laidOut(world.job({ west: 0, north: 0, cols: world.cols, rows: world.rows }));
      const [row, west] = inside[Math.floor(inside.length / 2)];
      const town = whole.townAt(whole.cellAt([west, row])!);
      expect(town).toBeGreaterThanOrEqual(0);
      expect(inside).toEqual(rowsOf(whole, [...whole.within.keys()].filter(on => whole.isInPart(on) && whole.townAt(on) === town)));
    });

    it('ends at the edge of the map, is the same for each place in one settlement, and nothing where there are no houses', () => {
      const corner = drawn(`
        c c c g g g g
        c c c g g g g
        c c g g g g g
        g g g g g T g
        g g g g g g g`, { ...LETTERS, T: 'structure' });
      const world = worldOf(corner, 1, { cell: 0 }, { cell: 8, spots: [{ at: at(0.5, 0.5) }] }, { cell: 34, spots: [{ at: at(0, 0) }] }, { cell: 26 });
      const { plan, all } = insideOf(world);
      expect(all.filter(({ kind, isIn }) => kind === 'city' && !isIn)).toEqual([]);
      expect([Math.min(...plan.inside.map(([row]) => row)), Math.min(...plan.inside.map(([, west]) => west))]).toEqual([0, 0]);
      expect(planOf(world, 1).inside).toEqual(plan.inside);
      expect([2, 3].map(town => planOf(world, town).inside)).toEqual([[], []]);
    });

    describe('by quarters', () => {
      const [one, cell] = RIVERS.one;
      const [middle, east] = [{ at: at(0, 0), look: 'city' }, { at: at(0.35, 0), look: 'town' }] as const;
      /** The plan of a town, its cells each with their quarter, and on which piece of dry land each of these is. */
      const quartered = (town: Partial<CloserTown>, map: HexMap = one, on: number = cell) => {
        const world = worldOf(map, 1, { cell: on, ...town });
        const plan = planOf(world);
        const parts = plan.insideByQuarter.flatMap(([row, from, to, quarter]) => Array.from({ length: to - from + 1 }, (_, i) => ({ row, col: from + i, quarter })));
        const { grid, isDry, cellAt: cellIn } = laidOut(world.townJob(0).land);
        const banks = piecesIn(grid, isDry);
        return { plan, parts: parts.map(part => ({ ...part, bank: banks[cellIn([part.col, part.row])!], at: centerOf(world, part.row * world.cols + part.col) })), bankOf: (quarter: number) => banks[cellIn(spotOf(plan.quarters[quarter]!.at))!] };
      };

      it('has each of its cells once, in rows from the north and the west, and none without quarters', () => {
        const { plan, parts } = quartered({ quarters: [middle, east] });
        expect(plan.insideByQuarter).toEqual([...plan.insideByQuarter].sort(([a, from], [b, other]) => a - b || from - other));
        expect(parts.map(({ row, col }) => `${row} ${col}`)).toEqual(plan.inside.flatMap(([row, from, to]) => Array.from({ length: to - from + 1 }, (_, i) => `${row} ${from + i}`)));
        expect(new Set(parts.map(({ quarter }) => quarter))).toEqual(new Set([0, 1]));
        expect(planOf(worldOf(one, 1, { cell })).insideByQuarter).toEqual([]);
        // The first of two in the same place has all of it.
        expect(new Set(quartered({ quarters: [middle, middle] }).parts.map(({ quarter }) => quarter))).toEqual(new Set([0]));
      });

      /** What is in the middle has a river on both sides. */
      const island = drawn(Array.from({ length: 13 }, (_, row) => (row > 3 && row < 9 ? 'g c r c c c r c g' : 'g g r g g g r g g')).join('\n'), LETTERS);

      it.each([0, 5])('has nothing of a bank that has a quarter of its own in the quarter in the middle, with %i bridges to it', bridges => {
        for (const [map, on, quarters] of [
          [...RIVERS.one, [middle, east]],
          [island, 58, [middle, { at: at(-0.8, 0), look: 'town' }, { at: at(0.8, 0), look: 'town' }]],
        ] as const) {
          const { plan, parts, bankOf } = quartered({ quarters, bridges }, map, on);
          const banks = quarters.map((_, quarter) => bankOf(quarter));
          expect(new Set(banks).size).toBe(quarters.length);
          expect(plan.walk(plan.quarters[0]!.at, plan.quarters[1]!.at) !== null).toBe(bridges > 0);
          expect(parts.filter(({ bank, quarter }) => quarter === 0 && banks.indexOf(bank) > 0)).toEqual([]);
          const farTo = (quarter: number, point: MapPoint) => farFrom(point, plan.quarters[quarter]!.at);
          expect(parts.filter(({ bank, at: point }) => bank === banks[0] && farTo(1, point) < farTo(0, point)).length).toBeGreaterThan(20);
        }
      });

      it('goes by how far a quarter is that is right outside, also where the way to it leaves the town', () => {
        const two = drawn(`
          g g g g g g g g g
          g g g g g g g g g
          g g c c c c g g g
          g g c c c c g g g
          g g c c c c g g g
          g g g g g g g g g
          g g g g g g g g g`, LETTERS);
        const { plan, parts } = quartered({ quarters: [{ at: at(-0.8, 0), look: 'city' }, { at: at(1.15, 0), look: 'town' }] }, two, 31);
        const meters = (quarter: number, point: MapPoint) => plan.walk(plan.quarters[quarter]!.at, point)?.meters ?? Infinity;
        const checked = parts.filter(({ row, col }) => row % 6 === 0 && col % 6 === 0);
        expect(checked.length).toBeGreaterThan(15);
        expect(checked.filter(({ quarter, at: point }) => meters(quarter, point) > 1.5 * meters(1 - quarter, point) + 300)).toEqual([]);
      });
    });
  });

  it('has one gate for each road through its walls, at a slant or along them, and wall beside it', () => {
    // The road from the northeast goes along the wall from one gate to the next.
    const along = drawn(`
      g g g g g g g g g g g
      g g g g g g g g g g g
      g g g g # # G G = = =
      g g g # c = c # g g g
      g g g G = = c c # g g
      g = = # c T c c # g g
      = g g # c c c c # g g
      g g g # c c c # g g g
      g g g g # # # # g g g
      g g g g g g g g g g g
      g g g g g g g g g g g`, { ...LETTERS, T: 'structure' });
    const towns: readonly (readonly [HexMap, number, number?])[] = [[along, 60, 2], [WALLED.river[0], 60, 3], [WALLED.track[0], 72, 2], [map, CAPITAL], [map, SECOND]];
    for (const [one, cell, count] of towns) {
      for (const seed of [1, 2, 3]) {
        const world = worldOf(one, seed, { cell });
        const plan = planOf(world);
        const { one: near, on } = around(world, plan);
        if (count !== undefined) expect(plan.gates.length).toBe(count);
        expect(countOf(near, 'gate')).toBe(plan.gates.length);
        for (const gate of plan.gates) {
          expect(gridOf(near).neighbours[on(gate)!].filter(beside => ['road', 'track'].includes(kindIn(near, beside)!)).length).toBeGreaterThan(1);
          expect(plan.walk(gate, plan.middle)).not.toBeNull();
        }
      }
    }
  });

  it('is two towns on both sides of a track that no wall goes around', () => {
    const one = drawn(`
      g g g g - g g g g
      g g g c - c g g g
      g g c c - c c g g
      g g g c - c g g g
      g g g g - g g g g`, { ...LETTERS, '-': 'track' });
    const [west, east] = closerWorld({ map: one, cellSize: 5, towns: [{ cell: 21 }, { cell: 23 }] }).towns;
    expect(farFrom(west.middle, east.middle)).toBeGreaterThan(5);
  });

  const WAYS = ['road', 'bridge'];
  /** The bridges of a town: the pieces of river that are gone from it beside the same one without any. */
  const bridgesIn = (one: HexMap, cell: number, seed: number, bridges?: number) => {
    const world = worldOf(one, seed, { cell, spots: ACROSS, ...(bridges === undefined ? {} : { bridges }) });
    const plan = planOf(world);
    const { one: near, part } = around(world, plan);
    const without = worldOf(one, seed, { cell, bridges: 0 });
    const bare = around(without, planOf(without)).one;
    const over = [...near.cells.keys()].filter(at => kindIn(bare, at) === 'river' && WAYS.includes(kindIn(near, at)!));
    const pieces = piecesOf({ ...near, looks: ['road', 'grass'], cells: [...near.cells.keys()].map(at => (over.includes(at) ? 0 : 1)) }, ['road']);
    return { plan, near, streets: streetsIn(world, part), bridges: new Set(pieces.values()).size, walk: plan.walk(plan.spots[0]!.at, plan.spots[1]!.at) };
  };

  it('has bridges where a river goes through a town, as many as it is long, and none side by side', () => {
    for (let seed = 0; seed < 4; seed++) {
      for (const [name, least, most] of [['one', 2, 3], ['forked', 4, 6], ['road', 1, 3]] as const) {
        const [one, cell] = RIVERS[name];
        const { bridges, walk, near, streets } = bridgesIn(one, cell, seed);
        expect(bridges, `${name} ${seed}`).toBeGreaterThanOrEqual(least);
        expect(bridges, `${name} ${seed}`).toBeLessThanOrEqual(most);
        expect(walk, `${name} ${seed}`).not.toBeNull();
        // Every street goes on to every other one.
        expect(new Set(piecesOf(near, WAYS, at => streets.has(at)).values()).size, `${name} ${seed}`).toBe(1);
      }
    }
  });

  it('has as many bridges as it is said to, and with none even the roads of the map end at the water', () => {
    for (const name of ['one', 'forked', 'road'] as const) {
      const [one, cell] = RIVERS[name];
      expect(bridgesIn(one, cell, 1, 0).walk, name).toBeNull();
      expect(bridgesIn(one, cell, 1, 2).bridges, name).toBe(2);
    }
    for (let seed = 0; seed < 4; seed++) for (const bridges of [1, 3, 5]) expect(bridgesIn(...RIVERS.forked, seed, bridges).bridges, `${seed} ${bridges}`).toBe(bridges);
    expect(bridgesIn(...RIVERS.one, 1, 4).bridges).toBe(4);
  });

  describe('with bridges that have a name', () => {
    const lookAt = (world: CloserWorld, thing: TownThing | null) => world.looks[thing!.on!];
    /** The looks of the bridges around a town, by how many cells each look has. */
    const looksIn = (world: CloserWorld) => new Set(around(world, planOf(world)).one.cells.filter(cell => kindIn({ cols: 1, rows: 1, looks: world.looks, cells: [cell] }, 0) === 'bridge').map(cell => JSON.stringify(world.looks[cell])));
    const large = { kind: 'bridge', size: 'large' } as const;

    it('has each over the river where it is said to be, as it is said to look, with a way from bank to bank', () => {
      const [one, cell] = RIVERS.one;
      for (let seed = 0; seed < 6; seed++) {
        const [y, size] = [seed / 5 - 0.5, (['small', 'normal', 'large'] as const)[seed % 3]];
        const world = worldOf(one, seed, { cell, bridges: 0, spots: ACROSS, crossings: [{ at: at(0, y), look: { kind: 'bridge', size } }] });
        const plan = planOf(world);
        const [bridge] = plan.crossings;
        expect(bridge!.water, `${seed}`).toBe(0);
        expect(plan.at(bridge!.at).y, `${seed}`).toBeCloseTo(y, 0);
        expect(lookAt(world, bridge)).toEqual({ kind: 'bridge', size });
        const walk = plan.walk(plan.spots[0]!.at, plan.spots[1]!.at);
        expect(walk?.cells, `${seed}`).toContain(cellAt(world, bridge!.at));
      }
    });

    it('takes the road that is there already, once, and with no other bridges leaves that alone', () => {
      const [one, cell] = RIVERS.road;
      for (let seed = 0; seed < 4; seed++) {
        const before = worldOf(one, seed, { cell, bridges: 1, spots: ACROSS });
        const plan = planOf(before);
        const { kindAt } = around(before, plan);
        const there = plan.walk(plan.spots[0]!.at, plan.spots[1]!.at)!.cells;
        const { x, y } = plan.at(centerOf(before, there.find(on => kindAt(on) === 'bridge')!));
        const world = worldOf(one, seed, { cell, bridges: 0, crossings: [{ at: at(x, y), look: large }, { at: at(x, y), look: 'bridge' }] });
        const [first, second] = planOf(world).crossings;
        expect(there, `${seed}`).toContain(cellAt(world, first!.at));
        expect(lookAt(world, first)).toEqual(large);
        expect(farFrom(first!.at, second!.at), `${seed}`).toBeGreaterThanOrEqual(4);
        expect(bridgesIn(one, cell, seed, 0).bridges).toBe(0);
        expect(looksIn(world)).toEqual(new Set([JSON.stringify(large), JSON.stringify({ kind: 'bridge' })]));
      }
    });

    it('counts them where nothing is said of how many there are, and has as many others as are asked for', () => {
      const [one, cell] = RIVERS.one;
      const crossings = [{ at: at(0, 0), look: large }];
      const count = (more: Partial<CloserTown>) => {
        const world = worldOf(one, 2, { cell, ...more });
        const { grid, taken, rivers } = laidOut(world.townJob(0).land);
        return new Set(piecesIn(grid, on => taken[on] === TAKEN.road && rivers.has(on)).filter(piece => piece >= 0)).size;
      };
      expect(count({ crossings })).toBe(count({}));
      for (const bridges of [0, 1, 2]) expect(count({ crossings, bridges })).toBe(bridges + 1);
    });

    it('has every other one as a bridge too, also where streets go along the river', () => {
      const [one, cell] = RIVERS.one;
      for (let seed = 0; seed < 4; seed++) {
        const world = worldOf(one, seed, { cell, bridges: 3, bridgeSize: 'small', crossings: [{ at: at(0.2, 0.4), look: large }, { at: at(0.2, -0.4), look: large }] });
        const { land } = world.townJob(0);
        const { grid, taken, rivers, cells } = laidOut(land);
        const over = [...grid.centres.keys()].filter(on => taken[on] === TAKEN.road && rivers.has(on)).map(on => JSON.stringify(world.looks[cells[on]]));
        expect(new Set(over), `${seed}`).toEqual(new Set([JSON.stringify(large), JSON.stringify({ kind: 'bridge', size: 'small' })]));
        expect(land.crossings.length, `${seed}`).toBe(5);
      }
    });

    it('has one that is said to be outside of the town there, with a street to it, and one far from any river only as a spot', () => {
      const [one, cell] = RIVERS.one;
      const world = worldOf(one, 1, { cell, crossings: [{ at: at(0, -2), look: 'bridge' }] });
      const plan = planOf(world);
      expect(plan.crossings[0]!.water).toBe(0);
      expect(plan.at(plan.crossings[0]!.at).y).toBeLessThan(-1.7);
      expect(plan.walk(plan.middle, plan.crossings[0]!.at)).not.toBeNull();

      const [coast, by] = COASTS.beach;
      const dry = worldOf(coast, 1, { cell: by, crossings: [{ at: at(-0.2, -0.4), look: large }] });
      const [bridge] = planOf(dry).crossings;
      expect(bridge!.water).toBeGreaterThan(0);
      expect(dry.job(partAt(dry, bridge!.at, 40, 40)).crossings).toEqual([]);
    });

    it('has the others as large as they are said to be, all in the style of the town, but those of the map as they are', () => {
      const own = { kind: 'bridge', style: 'modern' } as const;
      const styled = { ...RIVERS.road[0], looks: RIVERS.road[0].looks.map((look): TerrainLook => (look === 'city' ? { kind: 'city', style: 'oasis' } : look)) };
      const cell = RIVERS.road[1];
      for (const bridgeSize of ['small', 'normal', 'large'] as const) {
        expect(looksIn(worldOf(styled, 1, { cell, bridges: 3, bridgeSize }))).toEqual(new Set([JSON.stringify({ kind: 'bridge', size: bridgeSize, style: 'oasis' })]));
      }
      expect(looksIn(worldOf(styled, 1, { cell, bridges: 0, crossings: [{ at: at(0, 0), look: own }] }))).toEqual(new Set([JSON.stringify(own)]));
      const over = Array.from(styled.cells, (look, i) => (i % styled.cols === 4 && kindIn(styled, i) === 'road' ? styled.looks.length : look));
      const bridged = { ...styled, cells: over, looks: [...styled.looks, own] };
      expect(looksIn(worldOf(bridged, 1, { cell, bridges: 1, bridgeSize: 'large' }))).toEqual(new Set([JSON.stringify(own)]));
    });

    it('has the bridge of a town whose neighbour across the river is to have none', () => {
      const one = withRiver(`
        g g t t r t t g g
        = = = = = = = = =
        g g t t r t t g g`);
      const both = { ...one, looks: [...one.looks, 'town' as const], cells: Array.from(one.cells, look => (look < 0 ? one.looks.length : look)) };
      const [west, east] = [75, 77];
      const world = worldOf(both, 1, { cell: west, crossings: [{ at: at(0.8, 0), look: large }] }, { cell: east, bridges: 0 });
      const bridge = planOf(world).crossings[0]!;
      expect(bridge.water).toBe(0);
      expect(lookAt(world, bridge)).toEqual(large);
    });

    it('takes a road only where that is close by or nothing else is nearer, and nothing far from where it is to be outside of the town', () => {
      const [road, on] = RIVERS.road;
      const plan = planOf(worldOf(road, 1, { cell: on, bridges: 0, crossings: [{ at: at(0, 0.6), look: 'bridge' }] }));
      expect(plan.at(plan.crossings[0]!.at).y).toBeCloseTo(0.6, 0);
      const [one, cell] = RIVERS.edge;
      const far = planOf(worldOf(one, 1, { cell, crossings: [{ at: at(-3, 0), look: large }, { at: at(3, 0), look: large }] }));
      expect(far.crossings.map(bridge => bridge!.water === 0)).toEqual([false, false]);
    });

    it('has the new ones in the style of the streets that they join', () => {
      const [one, cell] = RIVERS.one;
      const styled = { kind: 'city', style: 'oasis' } as const;
      for (let seed = 0; seed < 3; seed++) {
        const looks = looksIn(worldOf(one, seed, { cell, quarters: [{ at: at(-0.5, 0), look: styled }, { at: at(0.5, 0), look: styled }] }));
        expect([...looks].map(look => (JSON.parse(look) as { readonly style?: string }).style), `${seed}`).toEqual(['oasis']);
      }
    });

    it('takes a bridge or a ferry alone, and none where no settlement is', () => {
      expect(() => worldOf(map, 1, { cell: CAPITAL, crossings: [{ at: at(0, 0), look: { kind: 'road' } as never }] })).toThrow('it takes a `bridge` or a `ferry`');
      expect(() => worldOf(map, 1, { cell: GRASS, crossings: [{ at: at(0, 0), look: 'bridge' }] })).toThrow('where there is no settlement');
    });
  });

  describe('with ferries', () => {
    const landingsOf = (world: CloserWorld) => {
      const laid = laidOut(world.townJob(0).land);
      return { ...laid, landings: [...laid.cells.keys()].filter(on => kindOf(world.looks[laid.cells[on]] ?? null) === 'ferry') };
    };

    it('has each at both banks of the river where it is said to be, with a street to each and no way over', () => {
      const [one, cell] = RIVERS.one;
      for (let seed = 0; seed < 6; seed++) {
        const y = seed / 5 - 0.5;
        const world = worldOf(one, seed, { cell, bridges: 0, spots: ACROSS, crossings: [{ at: at(0, y), look: 'ferry' }] });
        const plan = planOf(world);
        const [ferry] = plan.crossings;
        expect(ferry!.water, `${seed}`).toBe(0);
        expect(world.looks[ferry!.on!]).toEqual({ kind: 'ferry' });
        expect(plan.at(ferry!.at).y, `${seed}`).toBeCloseTo(y, 0);
        const { grid, taken, waterAt, landings } = landingsOf(world);
        const shores = landings.flatMap(on => grid.neighbours[on]).filter(on => taken[on] === TAKEN.road && waterAt(on) === null).map(on => piecesIn(grid, all => taken[all] === TAKEN.road)[on]);
        expect(new Set(shores).size, `${seed}`).toBe(2);
        expect(landings.length, `${seed}`).toBeGreaterThan(0);
        expect(landings.length, `${seed}`).toBeLessThanOrEqual(2);
        const [west, east] = plan.spots;
        expect(plan.walk(west!.at, east!.at)).toBeNull();
        expect(plan.walk(west!.at, ferry!.at) ?? plan.walk(east!.at, ferry!.at), `${seed}`).not.toBeNull();
      }
    });

    it('has one where a road of the map ends on both banks, for one that is said to be near there', () => {
      const [one, cell] = RIVERS.road;
      for (let seed = 0; seed < 4; seed++) {
        const [road] = worldOf(one, seed, { cell, bridges: 0 }).townJob(0).land.unbridged;
        const world = worldOf(one, seed, { cell, bridges: 0, crossings: [{ at: at(0, 0.3), look: 'ferry' }] });
        expect(farFrom(planOf(world).crossings[0]!.at, centerAt(...road)), `${seed}`).toBeLessThan(3);
        // The streets to it are those of the road, but for a cell where that comes to the bank aslant.
        expect(world.townJob(0).land.bridges.length, `${seed}`).toBeLessThan(2);
      }
    });

    it('has no jetty of a harbour in its place or beside it', () => {
      const [one, cell] = RIVERS.one;
      for (let seed = 0; seed < 4; seed++) {
        const world = worldOf(one, seed, { cell, bridges: 0, quarters: [{ at: at(-0.4, 0), kind: 'harbour' }, { at: at(0.4, 0), kind: 'harbour' }], crossings: [{ at: at(0, 0), look: 'ferry' }] });
        const job = world.townJob(0).land;
        const { grid, cells, cellAt: cellOf } = furnished(job);
        const lookOf = (on: number) => world.looks[cells[on]] ?? null;
        expect(job.landings.length, `${seed}`).toBeGreaterThan(0);
        for (const { at: spot } of job.landings) {
          const on = cellOf(spot)!;
          expect(lookOf(on), `${seed}`).toEqual({ kind: 'ferry' });
          for (const beside of grid.neighbours[on]) expect(lookOf(beside), `${seed}`).not.toEqual({ kind: 'ferry', size: 'small' });
        }
        expect([...cells.keys()].some(on => JSON.stringify(lookOf(on)) === JSON.stringify({ kind: 'ferry', size: 'small' })), `${seed}`).toBe(true);
      }
    });

    it('has them away from each other and from the bridges, of which there are as many as without', () => {
      const [one, cell] = RIVERS.one;
      for (let seed = 0; seed < 4; seed++) {
        const there = at(0, 0.1);
        const world = worldOf(one, seed, { cell, bridges: 2, crossings: [{ at: there, look: 'ferry' }, { at: there, look: 'bridge' }, { at: there, look: 'ferry' }] });
        const { grid, taken, rivers, landings } = landingsOf(world);
        const over = [...rivers.keys()].filter(on => taken[on] === TAKEN.road);
        for (const on of landings) for (const other of over) expect(farFrom(grid.centres[on], grid.centres[other]), `${seed}`).toBeGreaterThanOrEqual(1.9);
        expect(new Set(piecesIn(grid, on => over.includes(on)).filter(piece => piece >= 0)).size, `${seed}`).toBe(3);
        const [first, bridge, second] = planOf(world).crossings;
        expect(farFrom(first!.at, second!.at), `${seed}`).toBeGreaterThanOrEqual(1.9);
        expect(kindOf(world.looks[bridge!.on!])).toBe('bridge');
      }
    });

    it.each(['one', 'road'] as const)('leaves every bridge near them as it is: %s', name => {
      const [one, cell] = RIVERS[name];
      for (let seed = 0; seed < 12; seed++) {
        const there = at(0, seed / 11 - 0.5);
        const roadsIn = (crossings: CloserTown['crossings']) => {
          const world = worldOf(one, seed, { cell, bridges: 3, crossings });
          const { taken, rivers, cells } = laidOut(world.townJob(0).land);
          return [...rivers.keys()].filter(on => taken[on] === TAKEN.road && kindOf(world.looks[cells[on]] ?? null) !== 'bridge').length;
        };
        expect(roadsIn([{ at: there, look: 'ferry' }, { at: there, look: 'ferry' }]), `${seed}`).toBeLessThanOrEqual(roadsIn([]));
      }
    });

    it('has one in the water that it is by, though another is nearer', () => {
      const one = drawn(`
        g g g r g g g
        g g g r g g g
        g g c r c b s
        g g c r c b s
        g g c r c b s
        g g g r g g s
        g g g r g g s`, LETTERS);
      for (const by of ['river', 'sea'] as const) {
        const world = worldOf(one, 1, { cell: 25, crossings: [{ at: at(by === 'sea' ? -0.6 : 0.9, 0), look: 'ferry', by }] });
        const { landings, waterAt } = landingsOf(world);
        expect(new Set(landings.map(waterAt)), by).toEqual(new Set([by]));
        expect(planOf(world).crossings[0]!.water, by).toBe(0);
      }
      // There is no lake, so it lands elsewhere, and says that it does.
      const elsewhere = worldOf(one, 1, { cell: 25, crossings: [{ at: at(0.9, 0), look: 'ferry', by: 'lake' }] });
      expect(landingsOf(elsewhere).landings.length).toBeGreaterThan(0);
      expect(planOf(elsewhere).crossings[0]!.water).toBe(0);
    });

    it('has one at the sea at its one shore, and one far from any water only as a spot', () => {
      const [coast, by] = COASTS.beach;
      const world = worldOf(coast, 1, { cell: by, crossings: [{ at: at(0.5, 0), look: { kind: 'ferry', style: 'modern' } }] });
      const { landings } = landingsOf(world);
      const [ferry] = planOf(world).crossings;
      expect(landings).toHaveLength(1);
      expect(world.looks[ferry!.on!]).toEqual({ kind: 'ferry', style: 'modern' });

      const [one, cell] = RIVERS.edge;
      const far = worldOf(one, 1, { cell, crossings: [{ at: at(-3, 0), look: 'ferry' }, { at: at(3, 0), look: 'ferry' }] });
      expect(planOf(far).crossings.map(one => one!.water === 0)).toContain(false);
    });
  });

  it('puts nothing in the water, and what is in a town beside its houses', () => {
    for (let seed = 0; seed < 20; seed++) {
      const { map: one, towns } = randomMap({ cols: 44, rows: 34, seed, towns: 2, rivers: 4, land: LANDS[seed % LANDS.length] });
      const roll = new Chance(seed).rolls();
      let next = 0;
      const place = () => { const [far, east, south] = [1.2 * roll(next++), roll(next++) - 0.5, roll(next++) - 0.5]; return { at: at(far * east / farFrom(at(0, 0), at(east, south)), far * south / farFrom(at(0, 0), at(east, south))) }; };
      const three = () => [place(), place(), place()];
      const world = worldOf(one, seed, ...towns.map((cell): CloserTown => ({ cell, quarters: three().map(quarter => ({ ...quarter, look: 'industry' })), buildings: three(), spots: three() })));
      towns.forEach((_, town) => {
        const plan = planOf(world, town);
        const things = [...plan.quarters, ...plan.buildings, ...plan.spots];
        expect(things.length).toBe(9);
        for (const thing of things) {
          expect(['sea', 'lake', 'river'], `${seed} ${town}`).not.toContain(world.looks[thing!.on!]);
          expect(thing!.water, `${seed} ${town}`).not.toBe(0);
          // Two cells, the farthest ones of which are a little farther than twice the way to the next.
          expect(thing!.houses, `${seed} ${town}`).toBeLessThan(2.3 * 5000 / 33);
        }
      });
    }
  });

  it('puts what is to be by the water at the shore, and says how far that is from where it was to be', () => {
    const [one, cell] = RIVERS.edge;
    const wish = { at: at(-0.8, 0) };
    const plan = planOf(worldOf(one, 2, { cell, quarters: [{ ...wish, by: 'river', look: 'ruins' }], buildings: [{ ...wish, by: 'river' }], spots: [{ ...wish, by: 'river' }] }));
    for (const thing of [plan.quarters[0]!, plan.buildings[0]!, plan.spots[0]!]) {
      expect(thing.water).toBeLessThan(1.2 * 5000 / 33);
      expect(thing.moved).toBeGreaterThan(500);
    }
    // There is no sea.
    const withSpot = (spot: { by?: 'sea' }) => planOf(worldOf(one, 2, { cell, buildings: [wish], spots: [{ ...wish, ...spot }] }));
    const { buildings, spots } = withSpot({});
    expect(withSpot({ by: 'sea' }).spots).toEqual([{ ...spots[0], water: null }]);
    expect(spots[0]!.water).toBeGreaterThan(500);
    expect(buildings[0]!.moved).toBeLessThan(plan.buildings[0]!.moved);
  });

  it('has what is in a quarter that is put at the water go along, but not what is nearer to another or at a water of its own', () => {
    const [one, cell] = RIVERS.edge;
    const [port, hill] = [{ at: at(-0.4, 0), by: 'river', look: 'ruins' }, { at: at(-0.8, 0.5), look: 'town' }] as const;
    const things = [{ at: at(-0.4, 0.15) }, { at: at(-0.8, 0.4) }];
    const plan = planOf(worldOf(one, 2, { cell, quarters: [port, hill], buildings: things, spots: [...things, { at: at(-0.4, -0.15), by: 'sea' }] }));
    const farFromPort = (thing: TownThing | null) => farFrom(thing!.at, plan.quarters[0]!.at) / plan.size;
    expect(plan.quarters[0]!.moved).toBeGreaterThan(500);
    for (const thing of [plan.buildings[0], plan.spots[0], plan.spots[2]]) expect(farFromPort(thing)).toBeLessThan(0.45);
    for (const thing of [plan.buildings[1], plan.spots[1]]) expect(thing!.moved).toBeLessThan(400);
  });

  it('leaves what is in a town where it is when a quarter outside of it goes to the water', () => {
    const [one, cell] = COASTS.beach;
    const things = [{ at: at(0, -0.9) }, { at: at(0, -1) }];
    const planWith = (more: object) => {
      const { quarters, buildings, spots } = planOf(worldOf(one, 1, { cell, quarters: [{ at: at(0, 0), look: 'town' }, { at: at(0, -1.5), look: 'industry', ...more }], buildings: things, spots: things }));
      return { port: quarters[1]!.at, things: [...buildings, ...spots].map(thing => thing!.at) };
    };
    const [port, inland] = [planWith({ by: 'sea' }), planWith({})];
    expect(farFrom(port.port, inland.port)).toBeGreaterThan(5);
    expect(port.things).toEqual(inland.things);
  });

  it('has a town whose quarter finds no water of its kind as it would be without that', () => {
    const [one, cell] = COASTS.beach;
    const things = [{ at: at(1.1, 0.1) }, { at: at(0.9, -0.3) }];
    const planWith = (more: object) => {
      const world = worldOf(one, 1, { cell, quarters: [{ at: at(1.5, 0), look: 'city', ...more }, { at: at(0, 0), look: 'town' }], buildings: things, spots: things });
      const { quarters, buildings, spots } = planOf(world);
      return { quarters: quarters.map(quarter => quarter!.at), buildings, spots, bridges: world.townJob(0).land.bridges };
    };
    expect(planWith({ by: 'river' })).toEqual(planWith({}));
  });

  it('looks for the water of something in a town no farther than 1.5 from its middle, and for that of something farther out where it is', () => {
    const [row, bare] = ['g g T g r g g g g', 'g g g g r g g g g'];
    const [one, cell] = [drawn([bare, bare, bare, bare, row, bare, bare, bare, bare].join('\n'), { ...LETTERS, T: 'town' }), 4 * 9 + 2];
    const wish = (x: number) => ({ at: at(x, 0), by: 'river' }) as const;
    const spotsOf = (...spots: NonNullable<CloserTown['spots']>) => planOf(worldOf(one, 1, { cell, spots }));
    const { spots, size } = spotsOf(wish(1), wish(20));
    expect(2 * 33 / size).toBeGreaterThan(2);
    expect(spots[0]).toEqual(spotsOf({ at: at(1, 0) }).spots[0]);
    expect(spots[1]!.water).toBeLessThan(1.2 * 5000 / 33);
  });

  it('has no two spots in one cell', () => {
    const [one, cell] = RIVERS.edge;
    const { spots } = planOf(worldOf(one, 2, { cell, spots: Array.from({ length: 6 }, (_, i) => ({ at: at(0.2, 0), ...(i % 2 === 0 && { by: 'river' as const }) })) }));
    expect(new Set(spots.map(spot => `${spot!.at.x} ${spot!.at.y}`)).size).toBe(6);
  });

  it('keeps quarters at one water apart as long as there is shore', () => {
    const [one, cell] = RIVERS.edge;
    const quarter = { at: at(0, 0), by: 'river', look: 'town' } as const;
    const { quarters, size } = planOf(worldOf(one, 2, { cell, quarters: [quarter, quarter, quarter] }));
    const far = (i: number, k: number) => farFrom(quarters[i]!.at, quarters[k]!.at) / size;
    for (const [i, k] of [[0, 1], [0, 2], [1, 2]]) expect(far(i, k)).toBeGreaterThan(0.3);
    for (const { water } of quarters.map(one => one!)) expect(water).toBeLessThan(1.2 * 5000 / 33);
  });

  it('has the quarters apart whichever comes first, also where there is no water of the kind that one is to be at', () => {
    const [one, cell] = COASTS.beach;
    const port = { at: at(1.1, 0), by: 'sea', look: 'city' } as const;
    const mill = { at: at(1.1, 0), look: 'town' } as const;
    const planWith = (...quarters: NonNullable<CloserTown['quarters']>) => {
      const plan = planOf(worldOf(one, 2, { cell, quarters }));
      return { size: plan.size, at: plan.quarters.map(quarter => quarter!.at) };
    };
    const { size, at: [sea, land] } = planWith(port, mill);
    expect(farFrom(sea, land) / size).toBeGreaterThan(0.3);
    for (const other of [mill, { ...mill, by: 'river' }, { ...mill, by: 'lake' }] as const) {
      expect(planWith(port, other).at).toEqual([sea, land]);
      expect(planWith(other, port).at).toEqual([land, sea]);
    }
  });

  it('has a town beside water on the first map at that, and one with a river through it where it was', () => {
    for (let seed = 0; seed < 3; seed++) {
      for (const [name, kinds] of [['beach', ['sea']], ['mouth', ['sea', 'river']], ['lake', ['lake']]] as const) {
        const [one, cell] = COASTS[name];
        const world = worldOf(one, seed, { cell });
        const { one: near } = around(world, planOf(world));
        const { centres } = gridOf(near);
        const of = (...some: readonly string[]) => centres.filter((_, at) => some.includes(kindIn(near, at) ?? ''));
        const houses = of('city', 'town', 'industry', 'ferry');
        const farTo = (water: MapPoint) => houses.reduce((least, house) => Math.min(least, farFrom(house, water)), Infinity);
        for (const kind of kinds) expect(of(kind).reduce((least, water) => Math.min(least, farTo(water)), Infinity), `${name} ${kind} ${seed}`).toBeLessThan(2.3);
      }
      const [one, cell] = RIVERS.one;
      expect(worldOf(one, seed).job(partAt(worldOf(one, seed), worldOf(one, seed).closer(centerOf(one, cell)), 64, 64)).slides).toEqual([]);
    }
  });

  it('has houses around each quarter that is in the town, and a street from there', () => {
    const world = worldOf(map, 1, { cell: SECOND, quarters: [{ at: at(1.25, 0), look: 'industry' }, { at: at(2.5, 0), look: 'ruins' }] });
    const plan = planOf(world);
    const { one } = around(world, plan);
    expect(countOf(one, 'industry')).toBeGreaterThan(20);
    expect(countOf(one, 'ruins')).toBe(0);
    expect(plan.walk(plan.quarters[0]!.at, plan.middle)).not.toBeNull();
  });

  it('has bridges in a town of any size', () => {
    const [one, cell] = RIVERS.one;
    const world = closerWorld({ map: one, cellSize: 60, seed: 1, towns: [{ cell }] });
    expect(world.townJob(0).land.bridges.length).toBeGreaterThan(3);
  });

  it('has none where a river only goes by a town, and no other gates than without', () => {
    for (let seed = 0; seed < 4; seed++) {
      for (const name of ['wall', 'edge'] as const) expect(worldOf(RIVERS[name][0], seed).job(partAt(worldOf(RIVERS[name][0], seed), planOf(worldOf(RIVERS[name][0], seed, { cell: RIVERS[name][1] })).middle, 64, 64)).bridges, name).toEqual([]);
      const gatesWith = (bridges: number) => planOf(worldOf(map, seed, { cell: CAPITAL, bridges })).gates;
      expect(gatesWith(6)).toEqual(gatesWith(0));
    }
  });
});
