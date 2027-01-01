import { describe, expect, it } from 'vitest';
import { centerAt, farFrom } from '../hex-layout.js';
import { LETTERS, SECOND, drawn, map, partAt } from '../testing/closer-parts.js';
import { furnished, laidOut } from './closer-cells.js';
import { putGroup } from './closer-groups.js';
import type { JobGroup } from './closer-job.js';
import { SCENES, cellsOf, spotIn } from './closer-scenes.js';
import { TAKEN } from './closer-taken.js';
import { closerTown } from './closer-town.js';
import { closerWorld, type CloserTown } from './closer-world.js';
import { piecesOf } from './grid.js';

const SEEDS = [1, 2, 3, 4, 5];
/** Quarters of six kinds around the middle. */
const around = (size: number) => ([['learning', 0.55, 0], ['temples', 0.28, 0.48], ['military', -0.28, 0.48], ['market', -0.55, 0], ['harbour', -0.28, -0.48], ['works', 0.28, -0.48]] as const).map(([kind, x, y]) => ({ kind, at: { x, y }, size }));

/** A city with what is said of it, its groups with the cells of each, and what there is without them. */
const cityWith = (town: Omit<CloserTown, 'cell'>, seed = 1) => {
  const world = closerWorld({ map, cellSize: 5, seed, towns: [{ cell: SECOND, across: 10, ...town }] });
  const townJob = world.townJob(0);
  const { land } = townJob;
  const laid = furnished(land);
  const bare = laidOut({ ...land, groups: [], buildings: [] });
  const groups = (land.groups ?? []).filter(({ at }) => { const cell = laid.cellAt(at); return cell !== null && laid.isInPart(cell); }).map(group => {
    const { cellAt, cells, own, taken } = bare;
    const scene = cellsOf(SCENES[group.kind]![group.size][group.scene], group.turn);
    const spotOf = (is: 'isMain' | 'isDoor') => cellAt(spotIn(group.at, scene.find(one => one[is])!))!;
    return { ...group, cells: putGroup({ cellAt, cells: cells.slice(), own, taken: taken.slice() }, group), main: spotOf('isMain'), door: spotOf('isDoor') };
  });
  return { world, land, laid, bare, groups, plan: closerTown(townJob) };
};
const farBetween = (one: JobGroup, other: JobGroup) => farFrom(centerAt(...one.at), centerAt(...other.at));

describe('the groups of buildings of a city', () => {
  it('are there where a city goes by life, and nowhere else', () => {
    const at = { x: 0.5, y: 0 };
    for (const town of [{}, { quarters: [{ at, kind: 'temples' }] }, { quarters: [{ at, look: 'city' }] }] as const) expect(cityWith(town).land).not.toHaveProperty('groups');
    for (const town of [{ life: [] }, { quarters: [{ at, zone: 'campus' }] }, { quarters: [{ at, kind: 'temples', size: 0.3 }] }] as const) expect(cityWith(town).groups.length).toBeGreaterThan(3);
    const small = map.cells.findIndex(look => map.looks[look] === 'town');
    const town = closerWorld({ map, cellSize: 5, seed: 1, towns: [{ cell: small, quarters: [{ at: { x: 0, y: 0 }, size: 1, kind: 'temples' }] }] });
    expect(town.job(partAt(town, town.towns[0].middle, 40, 40))).not.toHaveProperty('groups');
  });

  it('are as large as it has room for in the middle of a quarter: small ones in a small one, and in one that is smaller still its building alone', () => {
    const count = { large: 0, small: 0, none: 0 };
    for (const [size, seeds] of [[0.28, [1, 2]], [0.13, [1, 2]], [0.05, [1]]] as const) {
      for (const seed of seeds) {
        const { land, groups, plan, laid, world } = cityWith({ quarters: around(size) }, seed);
        for (const [i, { kind, hasGroup }] of land.quarters.entries()) {
          const middle = plan.quarters[i]!.at;
          const [own] = groups.filter(group => group.kind === kind && farFrom(centerAt(...group.at), middle) < 7).sort((a, b) => farFrom(centerAt(...a.at), middle) - farFrom(centerAt(...b.at), middle));
          if (hasGroup) expect(own, `${size} ${seed} ${kind}`).toBeDefined();
          count[hasGroup ? own.size : 'none']++;
          const look = (cell: number) => { const one = world.looks[laid.cells[cell]]; return typeof one === 'object' && one !== null && 'building' in one; };
          if (!hasGroup) expect([...laid.cells.keys()].some(cell => farFrom(laid.grid.centres[cell], middle) < 4 && look(cell)), `${size} ${seed} ${kind}`).toBe(true);
        }
        if (size === 0.28) expect(groups.filter(group => group.size === 'large').length).toBeGreaterThan(4);
      }
    }
    for (const sort of ['large', 'small', 'none'] as const) expect(count[sort], sort).toBeGreaterThan(3);
  });

  it('take houses of one quarter alone: nothing of a street, of water, of a wall or of anything with a name, and no other group is beside them', () => {
    const named = { buildings: [-0.6, -0.2, 0.2, 0.6].map(x => ({ at: { x, y: 0.25 }, look: 'manor' as const })), spots: [-0.5, 0, 0.5].map(x => ({ at: { x, y: -0.3 } })) };
    // Without buildings in the settings the city has the one that the map has in its middle.
    for (const [seed, things] of SEEDS.flatMap(one => [[one, named], [one, { spots: named.spots }]] as const)) {
      const { bare, laid, groups, plan, world } = cityWith({ quarters: around(0.28), ...things }, seed);
      const { grid, taken, walls } = bare;
      const spots = new Set(plan.spots.map(thing => grid.centres.findIndex(({ x, y }) => x === thing!.at.x && y === thing!.at.y)));
      const buildings = laid.buildings.map(one => one!.cell);
      expect(buildings.length).toBeGreaterThan(0);
      for (const cell of buildings) expect(JSON.stringify(world.looks[laid.cells[cell]])).toMatch(/structure|manor/);
      const owner = new Map<number, number>();
      groups.forEach(({ cells, main, door }, i) => {
        expect(cells.length).toBeGreaterThan(25);
        expect(cells).toContain(main);
        expect(new Set(cells.map(cell => bare.quarterAt(cell, bare.builtAt(cell)))).size).toBe(1);
        expect(cells.filter(cell => cell !== door && taken[cell] !== TAKEN.houses || walls.has(cell) || spots.has(cell) || buildings.includes(cell))).toEqual([]);
        for (const cell of cells) owner.set(cell, i);
      });
      expect([...owner].filter(([cell, own]) => grid.neighbours[cell].some(beside => (owner.get(beside) ?? own) !== own))).toEqual([]);
      for (const cell of buildings) expect(grid.neighbours[cell].filter(beside => laid.taken[beside] === TAKEN.building)).toEqual([]);
      const besideAnother = [...laid.taken.keys()].filter(cell => laid.taken[cell] === TAKEN.building && grid.neighbours[cell].some(beside => laid.taken[beside] === TAKEN.building));
      expect(besideAnother.filter(cell => !owner.has(cell))).toEqual([]);
    }
  });

  it('are never the same one twice where no other can be between', () => {
    for (const life of [[], [{ wealth: 1, bustle: -1 }], [{ grime: 1, bustle: 1 }]]) {
      for (const seed of SEEDS) {
        const { groups } = cityWith({ life }, seed);
        groups.forEach((one, i) => { for (const other of groups.slice(i + 1)) if (one.kind === other.kind && one.size === other.size && one.scene === other.scene) expect(farBetween(one, other)).toBeGreaterThanOrEqual(11); });
      }
    }
  });

  it('lie around a building of the settings that is what the main one of them would be, the nearer one of two, and it stays alone and where it is', () => {
    const quarters = [{ at: { x: -0.4, y: -0.2 }, size: 0.35, kind: 'learning' }, { at: { x: 0.45, y: 0.2 }, size: 0.35, kind: 'military' }] as const;
    const academy = { kind: 'structure', building: 'academy' } as const;
    const keep = { kind: 'structure', building: 'keep', material: 'wood' } as const;
    const buildings = [{ at: { x: -0.4, y: -0.45 }, look: academy }, { at: { x: -0.36, y: -0.15 }, look: academy }, { at: { x: 0.5, y: 0.15 }, look: keep }];
    let count = 0;
    for (const seed of SEEDS) {
      const [alone, { land, laid, world, groups, plan }] = [cityWith({ buildings }, seed), cityWith({ quarters, buildings }, seed)];
      // A street can take the cell of one in a city without groups.
      plan.buildings.forEach((thing, place) => expect(thing!.moved).toBeLessThanOrEqual(alone.plan.buildings[place]!.moved));
      for (const [i, place] of [[1, 0], [2, 1]] as const) {
        const cell = laid.cellAt(land.buildings[i].at)!;
        expect(world.looks[laid.cells[cell]]).toEqual(buildings[i].look);
        const own = groups.find(({ main }) => main === cell);
        if (!own) continue;
        count++;
        expect(own.kind).toBe(quarters[place].kind);
        expect(own.cells).not.toContain(cell);
        expect(own.cells.filter(other => JSON.stringify(world.looks[laid.cells[other]]).includes(`"${buildings[i].look.building}"`))).toEqual([]);
      }
      expect(groups.some(({ main }) => main === laid.cellAt(land.buildings[0].at))).toBe(false);
    }
    expect(count).toBeGreaterThan(7);
  });

  it('have a street to the door of each, so that one can walk there, and to all that has a name; the town has no more gates, and as many bridges as are asked for', () => {
    for (const seed of SEEDS) {
      const things = { buildings: [{ at: { x: 0.3, y: -0.5 }, look: 'manor' as const }], spots: [{ at: { x: -0.3, y: 0.4 } }], bridges: 3 };
      const [plain, { laid, land, groups, plan }] = [cityWith({ ...things, quarters: around(0.28).map(({ kind, at }) => ({ kind, at })) }, seed), cityWith({ ...things, quarters: around(0.28) }, seed)];
      expect(plan.gates).toEqual(plain.plan.gates);
      expect(land.bridges.filter(spot => laid.rivers.has(laid.cellAt(spot)!)).length > 0).toBe(plain.land.bridges.some(spot => plain.laid.rivers.has(plain.laid.cellAt(spot)!)));
      const streets = piecesOf(laid.grid, cell => laid.taken[cell] === TAKEN.road);
      for (const { door } of groups) expect(streets.filter(piece => piece === streets[door]).length).toBeGreaterThan(20);
      for (const at of [...groups.map(({ main }) => laid.grid.centres[main]), ...[...plan.buildings, ...plan.spots, ...plan.quarters].map(thing => thing!.at)]) expect(plan.walk(plan.gates[0], at)).not.toBeNull();
    }
  });

  it('are at the houses beside the middle of a quarter that lies outside of them, and not where there are no houses', () => {
    const one = drawn(`
      g g g g g g
       g g g g g g
      g g c g g g
       g g g g g g
      g g g g g g`, LETTERS);
    const jobWith = (y: number) => closerWorld({ map: one, cellSize: 5, seed: 3, towns: [{ cell: 14, across: 4, life: [], quarters: [{ kind: 'market', at: { x: 0, y }, size: 0.6 }] }] }).townJob(0);
    for (const y of [-1.35, 1.35]) {
      const job = jobWith(y);
      const { builtAt, cellAt, grid } = furnished(job.land);
      const [middle, { kind, size, scene, turn, at }] = [closerTown(job).quarters[0]!.at, job.land.groups![0]];
      const main = cellAt(spotIn(at, cellsOf(SCENES[kind]![size][scene], turn).find(({ isMain }) => isMain)!))!;
      expect([job.land.quarters[0].hasGroup, kind, builtAt(grid.centres.findIndex(({ x, y: down }) => x === middle.x && down === middle.y)), builtAt(main)]).toEqual([true, 'market', -1, 0]);
    }
    expect(jobWith(1.8).land.quarters[0].hasGroup).toBeFalsy();
  });

  describe('in a city at the edge of a map without water', () => {
    const edge = drawn(['c', 'c', 'c', 'c', 'g', 'g'].map(letter => ['g', 'g', 'g', ...Array<string>(6).fill(letter), 'g', 'g', 'g'].join(' ')).join('\n'), LETTERS);
    const jobWith = (seed: number, more: Partial<CloserTown> = {}) => closerWorld({ map: edge, cellSize: 5, seed, towns: [{ cell: 5, quarters: [-0.6, 0, 0.6].map(x => ({ at: { x, y: -0.7 }, size: 0.5, kind: 'military' })), ...more }] }).townJob(0);

    it('have a way in', () => {
      let count = 0;
      for (const seed of SEEDS) {
        const job = jobWith(seed);
        const plan = closerTown(job);
        for (const { kind, size, scene, turn, at } of job.land.groups ?? []) {
          const main = centerAt(...spotIn(at, cellsOf(SCENES[kind]![size][scene], turn).find(({ isMain }) => isMain)!));
          expect(plan.walk(plan.middle, main)).not.toBeNull();
          count += Number(main.y < 20);
        }
      }
      expect(count).toBeGreaterThan(3);
    });

    it('have nothing with a name on the wall around them', () => {
      let count = 0;
      for (const seed of SEEDS) {
        const job = jobWith(seed);
        const [laid, plan] = [furnished(job.land), closerTown(job)];
        const walls = [...laid.taken.keys()].filter(cell => laid.isInPart(cell) && laid.taken[cell] === TAKEN.wall && !laid.walls.has(cell));
        const named = jobWith(seed, { crossings: walls.slice(0, 12).map(cell => ({ look: 'bridge', at: plan.at(laid.grid.centres[cell]) })) });
        const { taken, grid } = furnished(named.land);
        for (const thing of closerTown(named).crossings) expect(taken[grid.centres.findIndex(({ x, y }) => x === thing!.at.x && y === thing!.at.y)]).not.toBe(TAKEN.wall);
        count += Math.min(walls.length, 12);
      }
      expect(count).toBeGreaterThan(10);
    });
  });
});
