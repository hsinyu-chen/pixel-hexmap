import { describe, expect, it } from 'vitest';
import { cellAt, centerOf, farFrom, type MapPart, type MapPoint } from '../hex-layout.js';
import { UNSEEN, type HexMap } from '../hex-map.js';
import { readLook, type TerrainLook } from '../looks.js';
import { STYLE_IDS } from '../styles.js';
import { CAPITAL, CASTLE, COASTS, LETTERS, SECOND, cellsIn, countOf, cutFrom, drawn, kindIn, map, near, partAt, partOf, piecesOf, places, rowOf, streetsIn, type Part } from '../testing/closer-parts.js';
import { hash } from '../tile-noise.js';
import { closerBend } from './closer-bend.js';
import { closerCells } from './closer-cells.js';
import type { CloserBend, CloserJob } from './closer-job.js';
import { CloserLooks } from './closer-looks.js';
import { closerWorld, type CloserTown, type CloserWorld } from './closer-world.js';
import { gridOf, stepsFrom } from './grid.js';
import { randomMap } from './random-map.js';
import { worldMap, type WorldMap } from './world-map.js';
import type { World, WorldFrame } from './world.js';

/** How many pairs of cells of `of` that are beside each other on the first map have both ends on `part`, and those of them that do not hang together there. */
const apart = (whole: HexMap, { map: part, middles }: Part, of: readonly string[], over: readonly string[]) => {
  const [grid, closer] = [gridOf(whole), gridOf(part)];
  const nearest = (cell: number) => [...stepsFrom(closer, middles.get(cell)!, 14).keys()].find(at => over.includes(kindIn(part, at) ?? ''));
  const pieces = piecesOf(part, over);
  const pairs = [...middles.keys()].filter(cell => of.includes(kindIn(whole, cell) ?? '')).flatMap(cell => grid.neighbours[cell]
    .filter(beside => beside > cell && middles.has(beside) && of.includes(kindIn(whole, beside) ?? '')).map(beside => [cell, beside]));
  return { pairs: pairs.length, broken: pairs.filter(([cell, beside]) => { const [a, b] = [nearest(cell), nearest(beside)]; return a === undefined || b === undefined || pieces.get(a) !== pieces.get(b); }) };
};

/** Checks that parts of a part have the cells that it has, and come from their jobs as text too. */
const expectSame = (world: CloserWorld, whole: MapPart, side: number) => {
  const all = cellsIn(world, whole);
  const quartersOf = ({ quarters }: CloserJob, places: ArrayLike<number>) => Array.from(places, place => (place < 0 ? null : [quarters[place].cell, quarters[place].quarter]));
  for (let north = whole.north; north < whole.north + whole.rows; north += side) {
    for (let west = whole.west; west < whole.west + whole.cols; west += side) {
      const part = { west, north, cols: Math.min(side, whole.west + whole.cols - west), rows: Math.min(side, whole.north + whole.rows - north) };
      const job = JSON.parse(JSON.stringify(world.job(part))) as CloserJob;
      const { cells, within, quarters } = closerCells(job);
      expect([...cells]).toEqual(cutFrom(all.cells, whole, part));
      expect([...within]).toEqual(cutFrom(all.within, whole, part));
      expect(quartersOf(job, quarters)).toEqual(quartersOf(world.job(whole), cutFrom(all.quarters, whole, part)));
    }
  }
};
/** A town that has the sea behind a beach, with things all around. */
const byTheSea = (seed: number) => {
  const [one, cell] = COASTS.beach;
  return { one, world: closerWorld({ map: one, cellSize: 5, seed, towns: [{ cell, quarters: [{ at: { x: -1.2, y: 0 }, look: 'industry' }, { at: { x: 0, y: 0 }, by: 'sea', look: 'city' }], buildings: [{ at: { x: 0.5, y: 0 }, by: 'sea' }, { at: { x: 0, y: -1.2 } }] }] }) };
};

/** All that a city can have said of the life in it and of what its quarters are for. */
const LIVED: Pick<CloserTown, 'life' | 'quarters'> = {
  life: [{ bustle: 0.3 }, { at: { x: 0.4, y: -0.2 }, size: 0.6, disorder: 1, wealth: -0.8 }],
  quarters: [{ at: { x: -0.5, y: -0.3 }, size: 0.35, zone: 'homes' }, { at: { x: -0.2, y: 0.5 }, size: 0.3, kind: 'harbour', by: 'river' }, { at: { x: 0.2, y: 0.1 }, size: 0.25, zone: 'trade' }],
};

describe('closerWorld', () => {
  it('has the same land on every part, from a job that went to a worker and back', () => {
    const world = closerWorld({ map, cellSize: 5, seed: 'near', towns: [{ cell: CAPITAL, quarters: [{ at: { x: -0.5, y: 0 }, look: 'city' }, { at: { x: 0.5, y: 0 }, look: 'industry' }], buildings: rowOf(60) }, { cell: SECOND, buildings: rowOf(40) }] });
    for (const cell of [CAPITAL, SECOND, CASTLE]) expectSame(world, partAt(world, world.closer(centerOf(map, cell)), 120, 100), 40);
    expectSame(world, { west: 0, north: 1, cols: 60, rows: 41 }, 23);
    // A town that is moved to the shore, with houses, streets and buildings where the first map has none.
    const { world: coast } = byTheSea(3);
    expectSame(coast, partAt(coast, coast.towns[0].middle, 120, 100), 40);
    // One whose quarters go to a river, with what is beside them.
    const [one, cell] = COASTS.mouth;
    const river = { by: 'river', look: 'city' } as const;
    const ports = closerWorld({ map: one, cellSize: 5, seed: 3, towns: [{ cell, quarters: [{ at: { x: -0.5, y: 0 }, ...river }, { at: { x: 0.4, y: 0 }, ...river }, { at: { x: 0, y: -0.7 }, look: 'town' }], buildings: rowOf(12) }] });
    expectSame(ports, partAt(ports, ports.towns[0].middle, 120, 100), 30);
  });

  it('has the same land where a map was before it grew, with all of its frames', () => {
    const [cellSize, seed] = [5, 4];
    const world: World = { width: 300, height: 250, ways: 'tracks', sea: ['east'], places: [{ name: 'A', at: { x: 0, y: 0 }, kind: 'city' }, { name: 'B', at: { x: -60, y: 40 }, kind: 'village' }] };
    const first = worldMap({ world, cellSize, seed });
    const grown = worldMap({ world, cellSize, seed, frame: [first.frame, { ...first.frame, left: first.frame.left - 15, top: first.frame.top - 20 }] });
    const frame = [first.frame, grown.frame];
    const looksOn = (one: CloserWorld, part: MapPart) => Array.from(cellsIn(one, part).cells, look => (look < 0 ? null : one.looks[look]));
    for (const more of [{}, LIVED]) {
      const from = ({ map, places }: WorldMap, frames: readonly WorldFrame[]) => closerWorld({ map, cellSize, seed, towns: [{ cell: places[0], buildings: rowOf(3), ...more }], frame: frames });
      const [before, after] = [from(first, frame.slice(0, 1)), from(grown, frame)];
      for (const cell of first.places) {
        const part = partAt(before, before.closer(centerOf(first.map, cell)), 120, 80);
        expect(looksOn(after, { ...part, west: part.west + 3 * after.by, north: part.north + 4 * after.by })).toEqual(looksOn(before, part));
      }
    }
  });

  it('throws for frames whose last is not that of the map', () => {
    const last = { left: 0, top: 0, right: map.cols * 5, bottom: map.rows * 5 };
    const first = { ...last, left: 10, top: 10 };
    expect(() => closerWorld({ map, cellSize: 5, frame: [first, last] })).not.toThrow();
    for (const other of [{ ...last, bottom: last.bottom + 5 }, { ...last, left: 2 }, { ...last, top: 5, bottom: last.bottom + 5 }]) expect(() => closerWorld({ map, cellSize: 5, frame: [first, other] })).toThrow('The last `frame` is ');
    // The map grew, and its last frame was left out.
    for (const frame of [{ ...last, right: last.right - 10 }, [{ ...last, right: last.right - 10 }]]) expect(() => closerWorld({ map, cellSize: 5, frame })).toThrow('The last `frame` is ');
    expect(() => closerWorld({ map, cellSize: 5, frame: [] })).toThrow('`frame` is ');
  });

  it('has the same land on every part of maps of all sizes', () => {
    [0.6, 1.2, 3, 8].forEach((cellSize, i) => {
      const { map: one, towns } = randomMap({ cols: 40, rows: 32, seed: i, land: 'continent', towns: 6, rivers: 6 });
      const world = closerWorld({ map: one, cellSize, seed: i });
      for (const cell of [towns[0], 0, one.cells.length - 1]) expectSame(world, partAt(world, world.closer(centerOf(one, cell)), 90, 60), 45);
    });
  });

  it('has the same wards on every part of a city, however wide the cells of the first map are', () => {
    for (const cellSize of [0.6, 1, 2.4]) {
      const { map: one, places } = worldMap({ cellSize, seed: 2, world: { width: 40 * cellSize, height: 30 * cellSize, ways: 'tracks', places: [{ name: 'A', at: { x: 0, y: 0 }, kind: 'city' }], rivers: [{ name: 'R', through: [{ x: -18 * cellSize, y: 0 }, { x: 18 * cellSize, y: 4 * cellSize }], into: 'edge' }] } });
      const world = closerWorld({ map: one, cellSize, seed: 2 });
      expectSame(world, partAt(world, world.closer(centerOf(one, places[0])), 64, 64), 16);
    }
  });

  it('has the same life on every part of a city, where the cells of the map are small and large, and at the sea', () => {
    // At 0.68 kilometres those of the closer map are nearly as small as they can be, and so a part sees the least of what is around it.
    for (const cellSize of [0.68, 1, 5]) {
      const { map: one, places } = worldMap({ cellSize, seed: 2, world: { width: 60 * cellSize, height: 50 * cellSize, ways: 'paved', places: [{ name: 'A', at: { x: 0, y: 0 }, kind: 'city' }, { name: 'B', at: { x: 20 * cellSize, y: 8 * cellSize }, kind: 'town' }], rivers: [{ name: 'R', through: [{ x: -28 * cellSize, y: 0 }, { x: 28 * cellSize, y: 4 * cellSize }], into: 'edge' }] } });
      for (const more of [{ life: [] }, LIVED]) {
        const world = closerWorld({ map: one, cellSize, seed: 2, towns: [{ cell: places[0], ...more }] });
        expectSame(world, partAt(world, world.towns[0].middle, 72, 72), 12);
      }
    }
    const [one, cell] = COASTS.beach;
    const coast = closerWorld({ map: one, cellSize: 5, seed: 3, towns: [{ cell, life: [{ grime: 0.4 }] }] });
    expectSame(coast, partAt(coast, coast.towns[0].middle, 72, 72), 12);
  });

  describe('makes the same cells as before, unless `VERSION` goes up,', () => {
    const numberOf = (world: CloserWorld, middles: readonly MapPoint[]) => middles.map(middle => cellsIn(world, partAt(world, middle, 80, 60))).flatMap(({ cells, within, quarters }) => [...cells, ...within, ...quarters])
      .reduce((sum, number) => hash(number, 1, sum) * 4294967296, 0).toString(16);

    it('of towns that nothing is said to be at a water in, also with things in the water and on each other', () => {
      const world = closerWorld({ map, cellSize: 5, seed: 'fixed', towns: [{ cell: SECOND, quarters: [{ at: { x: 0, y: 0 }, look: 'city' }], buildings: rowOf(3) }] });
      expect(numberOf(world, [CAPITAL, SECOND, CASTLE].map(cell => world.closer(centerOf(map, cell))))).toBe('418a0d1d');
      expect(world.job(partAt(world, world.closer(centerOf(map, SECOND)), 80, 60)).bridges.length).toBeGreaterThan(5);
      const [one, cell] = COASTS.beach;
      const inWater = { x: 1.25, y: 0 };
      const odd = closerWorld({ map: one, cellSize: 5, seed: 1, towns: [{ cell, quarters: [{ at: inWater, look: 'city' }, { at: { x: -0.4, y: 0 }, look: 'town' }, { at: { x: -0.4, y: 0 }, look: 'industry' }], buildings: [{ at: inWater }, { at: { x: 1.1, y: 0.2 } }] }] });
      expect(numberOf(odd, [odd.towns[0].middle])).toBe('3471ff87');
    });

    it('of a town by the sea', () => {
      const { world } = byTheSea(1);
      expect(numberOf(world, [world.towns[0].middle])).toBe('b53f8f53');
    });
  });

  it('has nothing in a job of what is far away', () => {
    const { x, y } = centerOf(map, SECOND);
    const jobs = (one: HexMap, towns: readonly CloserTown[] = [{ cell: SECOND, buildings: rowOf(3) }]) => {
      const world = closerWorld({ map: one, cellSize: 5, seed: 1, towns });
      return [SECOND, CASTLE].map(cell => world.job(partAt(world, world.closer(centerOf(one, cell)), 64, 64)));
    };
    const plain = jobs(map);
    const farOff = [...map.cells.keys()].filter(cell => { const at = centerOf(map, cell); return kindIn(map, cell) === 'grass' && farFrom(at, { x, y }) > 14 && farFrom(at, centerOf(map, CASTLE)) > 14; });
    const withLook = (cells: readonly number[], look: TerrainLook): HexMap => ({ ...map, cells: map.cells.map((own, cell) => (cells.includes(cell) ? map.looks.length : own)), looks: [...map.looks, look] });
    expect(jobs(withLook(farOff.slice(0, 1), 'town'), [])).toEqual(jobs(map, []));
    expect(jobs(withLook(farOff.slice(0, 12), 'river'), [])).toEqual(jobs(map, []));
    expect(jobs(map, [{ cell: CAPITAL, quarters: [{ at: { x: 0, y: 0 }, look: 'ruins' }], buildings: rowOf(4) }, { cell: SECOND, buildings: rowOf(3) }])).toEqual(plain);
    const quarters = (look: TerrainLook) => [{ at: { x: 0, y: 0 }, look }];
    const second = { cell: SECOND, quarters: quarters('ruins') };
    for (const further of [[{ cell: CAPITAL, quarters: quarters('ruins') }, second], [second, { cell: CAPITAL, quarters: quarters('industry') }]]) expect(jobs(map, further)).toEqual(jobs(map, [second]));
    // Another way to draw a look is none to the cells, and the road next to this one is.
    expect(jobs({ ...map, looks: map.looks.map(look => (look === 'forest' ? { kind: 'forest', season: 'autumn' } : look)) })).toEqual(plain);
    expect(jobs(withLook([map.cells.findIndex((_, cell) => gridOf(map).neighbours[SECOND].includes(cell))], 'ruins'))[0]).not.toEqual(plain[0]);
  });

  it('has every town of a long coast at the sea, and none another way for one that is far along it', () => {
    const rows = [8, 11, 14, 17, 20, 23, 26];
    const coast = (...towns: readonly number[]): HexMap => ({ cols: 20, rows: 32, looks: ['grass', 'town', 'sea'], cells: Array.from({ length: 20 * 32 }, (_, cell) => (cell % 20 < 5 ? 2 : cell % 20 === 7 && towns.includes(Math.floor(cell / 20)) ? 1 : 0)) });
    const jobs = (one: HexMap) => {
      const world = closerWorld({ map: one, cellSize: 5, seed: 1 });
      return rows.map(row => world.job(partAt(world, world.closer(centerOf(one, row * 20 + 7)), 40, 40)));
    };
    const alone = jobs(coast(...rows));
    for (const job of alone) {
      const cells = [...closerCells(job).cells].map(cell => Math.floor(cell / new CloserLooks([]).numberOf(1)));
      const [grid, houses] = [gridOf(job), [...cells.keys()].filter(cell => cells[cell] === 1)];
      expect(houses.some(house => [...stepsFrom(grid, house, 2).keys()].some(cell => cells[cell] === 2))).toBe(true);
    }
    expect(jobs(coast(2, ...rows)).slice(2)).toEqual(alone.slice(2));
  });

  it('has a building that is far outside of its town on the part where it is', () => {
    const world = closerWorld({ map, cellSize: 5, seed: 1, towns: [{ cell: CASTLE, buildings: [{ at: { x: 45, y: 0 }, look: 'graveyard' }] }] });
    const [{ middle, size }] = world.towns;
    const { cells } = cellsIn(world, partAt(world, { x: middle.x + 45 * size, y: middle.y }, 40, 40));
    expect(size * 45).toBeGreaterThan(100);
    expect(cells.filter(cell => world.looks[cell] === 'graveyard').length).toBe(1);
  });

  it('takes points there and back', () => {
    const world = closerWorld({ map, cellSize: 5, seed: 2 });
    expect([world.cols, world.rows, world.by]).toEqual([Math.ceil((map.cols + 0.5) * 33), Math.ceil((map.rows + 0.5) * 33), 33]);
    for (let cell = 0; cell < map.cells.length; cell += 7) {
      const at = centerOf(map, cell);
      const there = world.closer(at);
      expect(farFrom(world.farther(there), at)).toBeLessThan(0.08);
      expect(cellAt(map, world.farther(there))).toBe(cell);
    }
    const { one, world: coast } = byTheSea(2);
    expect(coast.job(partAt(coast, coast.towns[0].middle, 10, 10)).slides.length).toBe(1);
    for (let cell = 0; cell < one.cells.length; cell++) expect(cellAt(one, coast.farther(coast.closer(centerOf(one, cell))))).toBe(cell);
  });

  it('takes them so from its `bend` alone, as JSON', () => {
    const [river] = COASTS.mouth;
    for (const [first, world] of [[map, closerWorld({ map, cellSize: 5, seed: 2 })], [byTheSea(2).one, byTheSea(2).world], [river, closerWorld({ map: river, cellSize: 5, seed: 'a' })]] as const) {
      const { closer, farther, straight } = closerBend(JSON.parse(JSON.stringify(world.bend)) as CloserBend);
      expect(world.bend.gatherings.length).toBeGreaterThan(0);
      for (let cell = 0; cell < first.cells.length; cell++) {
        const at = centerOf(first, cell);
        const there = world.closer(at);
        expect([closer(at), farther(there), straight(there)]).toEqual([there, world.farther(there), world.straight(there)]);
      }
    }
    expect(closerWorld({ map: river, cellSize: 5, seed: 'a' }).bend.slides.length).toBe(1);
  });

  it('has land where the map has land in the middle of a cell, and the same water', () => {
    const water = ['sea', 'lake'];
    let count = 0;
    for (let cell = 0; cell < map.cells.length; cell += 197) {
      const part = near(cell, { cols: 110, rows: 90 });
      for (const [of, at] of part.middles) {
        count++;
        const [is, was] = [kindIn(part.map, at), kindIn(map, of)];
        expect(water.includes(is!) ? is : 'land', String(was)).toBe(water.includes(was!) ? was : 'land');
        expect(part.within[at]).toBe(of);
      }
    }
    expect(count).toBeGreaterThan(200);
  });

  it('keeps rivers and roads whole', () => {
    const found = { rivers: 0, roads: 0 };
    for (const cell of [...places, ...Array.from({ length: 16 }, (_, i) => Math.round(map.cells.length * (i + 0.5) / 16))]) {
      const part = near(cell, { cols: 150, rows: 120 });
      const [rivers, roads] = [apart(map, part, ['river'], ['river', 'sea', 'lake', 'road', 'track', 'bridge']), apart(map, part, ['road', 'track', 'gate'], ['road', 'track', 'gate', 'bridge'])];
      expect(rivers.broken).toEqual([]);
      expect(roads.broken).toEqual([]);
      found.rivers += rivers.pairs;
      found.roads += roads.pairs;
    }
    expect(Math.min(found.rivers, found.roads)).toBeGreaterThan(15);
  });

  it('has a city in its real size: walls around it, a gate for each road, and streets to its middle', () => {
    const { map: city, middles } = near(CAPITAL);
    expect(countOf(city, 'wall')).toBeGreaterThan(40);
    expect(countOf(city, 'gate')).toBeGreaterThan(0);
    expect(countOf(city, 'gate')).toBeLessThan(10);
    expect(countOf(city, 'city', 'town')).toBeGreaterThan(300);
    expect(countOf(city, 'city', 'town')).toBeLessThan(1600);
    expect([...stepsFrom(gridOf(city), middles.get(CAPITAL)!, 2).keys()].some(cell => kindIn(city, cell) === 'structure')).toBe(true);
  });

  /** A walled city, with what `more` has in rows of it instead. */
  const walled = (more: Readonly<Record<number, string>> = {}) => drawn(`
      g g g g g g g g g g g g
      g g g # # # # g g g g g
      g g g # c c c # g g g g
      g g # c c c c # g g g g
      g g # c c S c c # g g g
      g g # c c c c # g g g g
      g g g # c c c # g g g g
      g g g # # # # g g g g g
      g g g g g g g g g g g g`.trim().split('\n').map((row, i) => more[i] ?? row).join('\n'), { g: 'grass', '#': 'wall', c: 'city', S: 'structure', t: 'town', s: 'sea' });
  const city = (one: HexMap, seed: number, towns?: readonly CloserTown[]) => partOf({ map: one, cellSize: 5, at: centerOf(one, 53), cols: 72, rows: 60, seed, towns }).map;

  it('keeps a city in its size whatever stands beside its walls', () => {
    const alone = city(walled(), 1);
    expect(countOf(alone, 'city', 'town')).toBeGreaterThan(600);
    for (const beside of ['g g # c c S c c # S g g', 'g g # c c S c c # t g g', 'g g # c c S c c # g S g']) {
      const one = city(walled({ 4: beside }), 1);
      expect(countOf(one, 'wall') / countOf(alone, 'wall')).toBeCloseTo(1, 0);
      expect(countOf(one, 'city', 'town') / countOf(alone, 'city', 'town')).toBeCloseTo(1, 0);
    }
  });

  it('has walls all around, by the sea too, and no houses on their other side', () => {
    const coast = { 2: 'g g g # c c c # s s s s', 3: 'g g # c c c c # s s s s', 4: 'g g # c c S c c # s s s', 5: 'g g # c c c c # s s s s', 6: 'g g g # c c c # s s s s' };
    for (let seed = 0; seed < 6; seed++) {
      // With nothing between the houses that is outside of the walls too.
      const towns = [{ cell: 53, quarters: [{ at: { x: 0, y: 0 }, look: { kind: 'city', density: 'dense' } }] }] as const;
      for (const one of [city(walled(), seed, towns), city(walled(coast), seed, towns)]) {
        expect(new Set(piecesOf(one, ['wall']).values()).size).toBe(1);
        const { neighbours } = gridOf(one);
        const beside = [...piecesOf(one, ['city', 'town', 'structure']).keys()].flatMap(cell => neighbours[cell].map(other => kindIn(one, other)));
        expect([...new Set(beside)].filter(kind => !['city', 'town', 'structure', 'wall'].includes(kind!))).toEqual([]);
      }
    }
  });

  it('leaves a village as small as it is where roads are all around it', () => {
    const one = drawn(`
      f f f f f f f f f
      f f f f = f f f f
      f f f f = = f f f
      f f f = t = = = =
      f f f = = = f f f
      f f f f f f f f f
      f f f f f f f f f`, { f: 'forest', '=': 'road', t: 'town' });
    for (let seed = 0; seed < 6; seed++) {
      expect(countOf(partOf({ map: one, cellSize: 5, at: centerOf(one, 31), cols: 100, rows: 80, seed }).map, 'town')).toBeLessThan(90);
    }
  });

  it('has villas as large as a town of as many cells, and no larger', () => {
    const quarter = (homes: 'town' | 'villas') => drawn(`
      g g g g g g g
      g g g h h g g
      g g g h h h g
      g g g h h g g
      g g g g g g g`, { g: 'grass', h: homes });
    const [town, villas] = (['town', 'villas'] as const).map(homes => partOf({ map: quarter(homes), cellSize: 5, at: centerOf(quarter(homes), 18), cols: 100, rows: 100 }));
    expect(villas.world.towns).toEqual(town.world.towns);
    expect(villas.world.bend).toEqual(town.world.bend);
    const count = countOf(villas.map, 'villas');
    expect(count).toBeGreaterThan(200);
    expect(count).toBeLessThan(600);
  });

  it('has ponds in a swamp, but none that a road breaks off at', () => {
    const one = drawn(Array.from({ length: 9 }, (_, row) => Array(16).fill(row === 4 ? '=' : 'w').join(' ')).join('\n'), { w: 'swamp', '=': 'road' });
    for (let seed = 0; seed < 4; seed++) {
      const { map: part, middles } = partOf({ map: one, cellSize: 5, at: { x: 8, y: 4.75 }, cols: 300, rows: 60, seed });
      expect(countOf(part, 'lake')).toBeGreaterThan(0);
      expect([...middles.values()].filter(cell => kindIn(part, cell) === 'lake')).toEqual([]);
      const roads = piecesOf(part, ['road']);
      expect(new Set(roads.values()).size).toBe(1);
      const { neighbours } = gridOf(part);
      expect([...roads.keys()].filter(cell => neighbours[cell].some(one => roads.has(one) && neighbours[one].some(other => roads.has(other) && neighbours[cell].includes(other))))).toEqual([]);
    }
  });

  it('goes on with a line of a single cell on every side that has water, and has one that nothing goes on from', () => {
    const between = drawn(`
      g g g g g
      l l r l l
      g g g g g`, { g: 'grass', l: 'lake', r: 'river' });
    for (let seed = 0; seed < 6; seed++) {
      const part = partOf({ map: between, cellSize: 3, at: centerOf(between, 7), cols: 90, rows: 50, seed }).map;
      expect(new Set(piecesOf(part, ['river', 'lake']).values()).size).toBe(1);
    }
    for (const kind of ['road', 'track', 'river', 'wall', 'fence', 'gate', 'structure', 'manor'] as const) {
      const one: HexMap = { cols: 5, rows: 5, looks: ['grass', kind], cells: Array.from({ length: 25 }, (_, cell) => (cell === 12 ? 1 : 0)) };
      expect(countOf(partOf({ map: one, cellSize: 3, at: centerOf(one, 12), cols: 40, rows: 40 }).map, kind), kind).toBe(1);
    }
  });

  it('has a look for every cell, also where three rows of road are over a river', () => {
    const one = drawn(`
      g g g r g g g
      g g g r g g g
      = = = = = = =
      = = = = = = =
      = = = = = = =
      g g g r g g g
      g g g r g g g`, { g: 'grass', r: 'river', '=': 'road' });
    for (let seed = 0; seed < 3; seed++) {
      const { map: { cells, looks } } = partOf({ map: one, cellSize: 5, at: centerOf(one, 24), cols: 247, rows: 247, seed });
      expect(cells.filter(cell => !(cell >= 0 && cell < looks.length))).toEqual([]);
      expect([...new Set(cells.map(cell => looks[cell]))].filter(look => look === 'river' || look === 'road')).toHaveLength(2);
    }
  });

  it('has a river of one cell, of two or of three, by how long it is, whichever way it goes', () => {
    const east = drawn(`${Array(40).fill('g').join(' ')}\n${Array(40).fill('r').join(' ')}\n${Array(40).fill('g').join(' ')}`, { g: 'grass', r: 'river' });
    const south: HexMap = { cols: 3, rows: 40, looks: ['grass', 'river'], cells: Array.from({ length: 120 }, (_, cell) => (cell % 3 === 1 ? 1 : 0)) };
    for (const [one, cellOf] of [[east, (i: number) => 40 + i], [south, (i: number) => i * 3 + 1]] as const) {
      const lengthAt = (i: number) => countOf(partOf({ map: one, cellSize: 6, at: centerOf(one, cellOf(i)), cols: 40, rows: 40 }).map, 'river') / 40;
      const [ends, more, most] = [Math.min(lengthAt(3), lengthAt(36)), lengthAt(18), Math.max(lengthAt(3), lengthAt(36))];
      expect(ends).toBeLessThan(1.6);
      expect(more).toBeGreaterThan(1.7);
      expect(more).toBeLessThan(2.7);
      expect(most).toBeGreaterThan(2.8);
    }
  });

  it('has a coast that bends, and fields around its towns but none inside of walls', () => {
    const coast: HexMap = { cols: 16, rows: 9, looks: ['sea', 'grass'], cells: Array.from({ length: 144 }, (_, cell) => (Math.floor(cell / 16) < 4 ? 0 : 1)) };
    const { map: bent } = partOf({ map: coast, cellSize: 5, at: { x: 8, y: 4.25 }, cols: 200, rows: 60 });
    const depths = Array.from({ length: 200 }, (_, col) => Array.from({ length: 60 }, (_row, row) => row).filter(row => kindIn(bent, row * 200 + col) === 'sea').length);
    // From each cell of the first map to the next the coast is not the same again, 33 cells on.
    expect(depths.slice(33).filter((depth, col) => Math.abs(depth - depths[col]) > 3).length).toBeGreaterThan(40);

    const yard = walled({ 2: 'g g g # g g g # g g g g', 6: 'g g g # g g g # g g g g' });
    for (let seed = 0; seed < 4; seed++) {
      const { map: one, within } = partOf({ map: yard, cellSize: 5, at: centerOf(yard, 53), cols: 90, rows: 80, seed });
      const fields = [...one.cells.keys()].filter(cell => kindIn(one, cell) === 'farmland').map(cell => within[cell]);
      expect(fields.length).toBeGreaterThan(200);
      expect(fields.filter(cell => [28, 29, 30, 76, 77, 78].includes(cell))).toEqual([]);
    }
  });

  it('has everything in the style and the material that the map has it in', () => {
    const style = 'cyberpunk';
    const styled = { ...walled({ 4: 'g g # c c S c c = = = g' }), looks: ['grass', 'wall', 'city', 'structure', 'town', 'sea'].map(kind => ({ kind, style }) as TerrainLook) };
    const road = { kind: 'road', style } as const;
    const one: HexMap = { ...styled, looks: [...styled.looks, road], cells: Array.from(styled.cells, (look, cell) => (cell >= 56 && cell < 59 ? 6 : look)) };
    const used = ({ cells, looks }: HexMap) => [...new Set(Array.from(cells))].map(place => looks[place]);
    expect(used(city(one, 1)).filter(look => typeof look !== 'object' || !look || !('kind' in look) || look.style !== style)).toEqual([]);

    const wooden: HexMap = { ...one, looks: [...one.looks.slice(0, 1), { kind: 'wall', material: 'wood' }, 'city', { kind: 'structure', tone: 'dark', size: 'small' }, ...one.looks.slice(4, 6), { kind: 'road', width: 'narrow' }] };
    const looks = used(city(wooden, 1));
    for (const look of [{ kind: 'gate', material: 'wood' }, { kind: 'structure', tone: 'dark', size: 'large' }, { kind: 'road', width: 'narrow' }]) expect(looks).toContainEqual(look);

    const crossed = drawn(`
      g g c c c c g g
      g g c c c c g g
      = = = = = = = =
      g g c c c c g g
      g g c c c c g g`, { g: 'grass', c: 'city', '=': { kind: 'road', width: 'narrow' } });
    const { map: part, within, world, part: at } = partOf({ map: crossed, cellSize: 5, at: centerOf(crossed, 19), cols: 72, rows: 40 });
    const streets = [...streetsIn(world, at)].filter(cell => kindIn(part, cell) === 'road' && kindIn(crossed, within[cell]) === 'road');
    expect(streets.length).toBeGreaterThan(50);
    expect(streets.filter(cell => part.looks[part.cells[cell]] === 'road')).toEqual([]);
  });

  it('has the water where a ferry is that the map would have there without it, a lake where it has none', () => {
    const river = map.looks.indexOf('river');
    expect(river).toBeGreaterThanOrEqual(0);
    // At its mouth a river has more of the sea beside it, which a ferry goes by.
    const rivers = [...map.cells.keys()].filter(cell => map.cells[cell] === river && gridOf(map).neighbours[cell].every(beside => !['sea', 'lake'].includes(kindIn(map, beside) ?? '')));
    const isFerry = new Set(rivers.filter((_, i) => i % 5 === 2));
    expect(isFerry.size).toBeGreaterThan(3);
    const withSome = { ...map, looks: [...map.looks, 'ferry' as const], cells: Array.from(map.cells, (look, cell) => (isFerry.has(cell) ? map.looks.length : look)) };
    const looksOn = (one: HexMap, cell: number) => {
      const world = closerWorld({ map: one, cellSize: 5, seed: 2 });
      return Array.from(cellsIn(world, partAt(world, world.closer(centerOf(one, cell)), 60, 50)).cells, look => (look < 0 ? null : world.looks[look]));
    };
    for (const cell of [...isFerry].slice(0, 4)) expect(looksOn(withSome, cell)).toEqual(looksOn(map, cell));

    const pond = (letter: string) => drawn(['', 'g g g g g', 'g g o g g', 'g g g g g'].join('\n').replace('o', letter), { g: 'grass', l: 'lake', F: 'ferry' });
    expect(looksOn(pond('F'), 7)).toEqual(looksOn(pond('l'), 7));
  });

  it('has a town in the style that the map has it in', () => {
    const style = 'cyberpunk';
    const one = { ...walled(), looks: ['grass', { kind: 'wall', style }, { kind: 'city', style }, 'structure', 'town', 'sea'] as TerrainLook[] };
    const { cells, looks } = city(one, 1);
    const seen = [...new Set(cells)].map(place => looks[place]);
    expect(seen).toContainEqual({ kind: 'town', density: 'dense', land: 'own', style });
    expect(seen).toContainEqual({ kind: 'wall', style });
    expect(seen.flatMap(look => readLook(look).problems)).toEqual([]);
  });

  it('leaves what was never seen unseen, and looks of their own as they are', () => {
    const own: TerrainLook = { size: 32, colors: { a: '#123456' }, draw: [{ op: 'fill', color: 'a' }] } as unknown as TerrainLook;
    const one = drawn(`
      g g g g g g
      g o o ? ? ?
      g o o ? ? ?
      g g g g g g`, { g: 'grass', o: own });
    const { map: part, within } = partOf({ map: one, cellSize: 1, at: { x: 3, y: 2 }, cols: 40, rows: 26 });
    const [seen, looks] = [part.cells.map(cell => cell !== UNSEEN), part.cells.map(cell => part.looks[cell])];
    expect(seen).toEqual(within.map(cell => one.cells[cell] !== UNSEEN));
    expect(looks.map(look => look === own)).toEqual(within.map(cell => one.cells[cell] === 1));
    expect(new Set(seen).size).toBe(2);
  });

  it('has the road that was seen where nothing beside it was', () => {
    const one = drawn(`
      ? ? ? ? ? ? ? ?
      = = = = = = = =
      ? ? ? ? ? ? ? ?`, { '=': 'road' });
    const { map: part, within } = partOf({ map: one, cellSize: 1, at: { x: 4, y: 2 }, cols: 50, rows: 20 });
    expect(countOf(part, 'road')).toBeGreaterThan(45);
    expect(part.cells.map(cell => cell !== UNSEEN)).toEqual(within.map(cell => one.cells[cell] !== UNSEEN));
  });

  it.each<[string, string, Readonly<Record<string, TerrainLook>>, TerrainLook]>([
    ['small for a track', `
      g g g r g g g
      t t t t t t t
      g g g r g g g`, { t: 'track' }, { kind: 'bridge', size: 'small' }],
    ['in the style of a road', `
      g g g r g g g
      t t t t t t t
      g g g r g g g`, { t: { kind: 'road', style: 'eastern' } }, { kind: 'bridge', style: 'eastern' }],
    ['in the style of a city where one of its streets goes on as a track', `
      g g g g r g g g
      g c c c r g g g
      g c c c t t t t
      g c c c r g g g
      g g g g r g g g`, { t: 'track', c: { kind: 'city', style: 'oasis' } }, { kind: 'bridge', style: 'oasis' }],
  ])('has the bridge of a road over a river %s, on each part the same', (_, rows, looks, bridge) => {
    const one = drawn(rows, { g: 'grass', r: 'river', ...looks });
    const middle = Math.floor(one.cells.length / 2);
    const { map: part, world } = partOf({ map: one, cellSize: 5, at: centerOf(one, middle), cols: 60, rows: 40, seed: 1, towns: Object.hasOwn(looks, 'c') ? [{ cell: middle - 2 }] : [] });
    const bridges = [...part.cells.keys()].filter(cell => kindIn(part, cell) === 'bridge').map(cell => part.looks[part.cells[cell]]);
    expect(new Set(bridges.map(look => JSON.stringify(readLook(look).look)))).toEqual(new Set([JSON.stringify(bridge)]));
    expectSame(world, partAt(world, world.closer(centerOf(one, middle)), 24, 16), 3);
  });

  describe('has a bridge over the river alone, and all else as with the road that goes to it,', () => {
    const large: TerrainLook = { kind: 'bridge', size: 'large' };
    const other: TerrainLook = { kind: 'bridge', style: 'cyberpunk' };
    const narrow: TerrainLook = { kind: 'road', width: 'narrow' };
    const LOOKS = { g: 'grass', r: 'river', c: 'city', t: 'track', n: narrow, '=': 'road', '#': 'wall', G: 'gate' } as const;
    const lookIn = ({ map }: Part, cell: number) => JSON.stringify(readLook(map.looks[map.cells[cell]]).look);

    it.each<[string, string, TerrainLook, readonly TerrainLook[]]>([
      ['as large as it is there and in its style, beside a city and in it', `
        g g g r g g g g g
        = = = B = = = g g
        g g g r g g = g g
        g c c r c c = g g
        g c c B c c = g g
        g c c r c c = g g
        = = = L = = = g g
        g g g r g g g g g`, 'road', [large, other, { kind: 'bridge' }]],
      ['between two cells of a bridge', `
        g g g g r g g g
        g g g g r g g g
        t t t B B t t t
        g g g r g g g g
        g g g r g g g g`, 'track', [large]],
      ['with a road of a width of its own', `
        g g g g r g g g
        g g g g r g g g
        n n n B B n n n
        g g g r g g g g
        g g g r g g g g`, narrow, [large]],
      ['between a bridge and a gate', `
        g # # r g g g
        # c # r g g g
        # c G B G t t
        # c # r g g g
        g # # r g g g`, 'track', [large]],
    ])('%s', (_, rows, way, looks) => {
      const [bridges, ways] = [[large, other], [way, way]].map(([B, L]) => {
        const one = drawn(rows, { ...LOOKS, B, L });
        return { one, part: partOf({ map: one, cellSize: 5, at: centerOf(one, Math.floor(one.cells.length / 2)), cols: one.cols * 33, rows: 230, seed: 1 }) };
      });
      const cells = [...bridges.part.map.cells.keys()];
      const over = cells.filter(cell => kindIn(bridges.part.map, cell) === 'bridge');
      expect(new Set(over.map(cell => lookIn(bridges.part, cell)))).toEqual(new Set(looks.map(look => JSON.stringify(look))));
      expect(over.filter(cell => !['road', 'track', 'bridge'].includes(kindIn(ways.part.map, cell) ?? ''))).toEqual([]);
      expect(cells.filter(cell => kindIn(bridges.part.map, cell) !== 'bridge' && lookIn(bridges.part, cell) !== lookIn(ways.part, cell))).toEqual([]);
      const all = ['road', 'track', 'bridge', 'gate'];
      expect(apart(bridges.one, bridges.part, all, all).broken).toEqual([]);
      const { world } = bridges.part;
      expectSame(world, partAt(world, world.closer(centerOf(bridges.one, Array.from(bridges.one.cells).indexOf(Object.keys(LOOKS).length))), 60, 50), 30);
    });
  });

  it.each<[string, string]>([
    ['a strait', `
      g g g s g g g
      g g g s g g g
      = = = B = = =
      g g g s g g g
      g g g s g g g`],
    ['a strait that goes aslant', `
      s s g g g g g
      g s g g g g g
      g g s g g g g
      = = B = = = =
      g g g s g g g
      g g g s g g g
      g g g g s g g`],
    ['a strait that it goes along for a cell', `
      g g g s g g g
      g g g s g g g
      g g g B = = =
      = = = B g g g
      g g g s g g g
      g g g s g g g`],
    ['a strait of five cells', `
      g s s s s s g
      g s s s s s g
      = B B B B B =
      g s s s s s g
      g s s s s s g`],
    ['a strait from north to south', `
      g g g = g g g
      g g g = g g g
      s s s B s s s
      s s s B s s s
      g g g = g g g
      g g g = g g g`],
    ['a lake', `
      g g g g g g g
      g g l l l g g
      = = B B B = =
      g g l l l g g
      g g g g g g g`],
    ['the mouth of a river', `
      g g g r g g g
      g g g r g g g
      = = = B = = =
      s s s s s s s
      s s s s s s s`],
  ])('has a bridge over %s, with the water whole under it', (_, rows) => {
    const looks = { g: 'grass', r: 'river', s: 'sea', l: 'lake', '=': 'road', B: { kind: 'bridge', size: 'large' } } as const;
    const one = drawn(rows, looks);
    const bridge = Array.from(one.cells).indexOf(Object.keys(looks).indexOf('B'));
    for (const [cellSize, seeds] of [[5, 2], [1, 8]]) {
      const by = Math.round(cellSize / 0.15);
      for (let seed = 0; seed < seeds; seed++) {
        const { map: part, middles, world } = partOf({ map: one, cellSize, at: centerOf(one, 24), cols: one.cols * by, rows: one.rows * by, seed });
        const water = piecesOf(part, ['sea', 'lake', 'river', 'bridge']);
        const wet = [...middles].flatMap(([cell, at]) => (['sea', 'lake'].includes(kindIn(one, cell) ?? '') ? [water.get(at)] : []));
        const flowing = [...water.keys()].filter(cell => kindIn(part, cell) === 'river').map(cell => water.get(cell));
        expect(new Set([...wet, ...flowing]).size, `${cellSize} ${seed}`).toBe(1);
        expect(new Set(piecesOf(part, ['road', 'bridge']).values()).size, `${cellSize} ${seed}`).toBe(1);
        expect(countOf(part, 'bridge'), `${cellSize} ${seed}`).toBeGreaterThan(by / 2);
        if (seed === 0) expectSame(world, partAt(world, world.closer(centerOf(one, bridge)), 60, 50), 30);
      }
    }
  });

  it('takes a map of any style, a river below a bridge, and one that runs along a wall', () => {
    const one = drawn(`
      g g g r g g g
      g # G r # g g
      g = = = c # g
      g # c r c # g
      g g # r # g g
      t t t t t t t
      g g g r g g g
      s s s s s s s`, { g: 'grass', r: 'river', '#': 'wall', G: 'gate', '=': 'road', c: 'city', t: 'track', s: 'sea' });
    for (const id of STYLE_IDS) {
      const part = partOf({ map: { ...one, style: id }, cellSize: 1, at: { x: 3.5, y: 4 }, cols: 53, rows: 57 });
      expect(part.map.style).toBe(id);
      const river = [...part.middles].filter(([cell]) => kindIn(one, cell) === 'river').map(([, at]) => at);
      expect(river.length).toBeGreaterThan(4);
      const over = ['river', 'sea', 'road', 'track', 'gate', 'bridge'];
      const start = [...stepsFrom(gridOf(part.map), river[0], 4).keys()].find(cell => kindIn(part.map, cell) === 'river')!;
      const pieces = piecesOf(part.map, over);
      expect(river.every(cell => [...stepsFrom(gridOf(part.map), cell, 4).keys()].some(at => pieces.get(at) === pieces.get(start)))).toBe(true);
    }
  });

  it('has the bridges and ferries that are said of a town on each part the same', () => {
    const one = drawn(`
      g g g g r g g g
      g c c c r c c g
      g c c c r c c g
      g c c c r c c g
      g g g g r g g g`, LETTERS);
    const crossings = [{ at: { x: 0.2, y: 0.4 }, look: { kind: 'bridge', size: 'large' } }, { at: { x: 0.5, y: -0.6 }, look: 'bridge' }, { at: { x: 0.4, y: 0 }, look: 'ferry' }] as const;
    const { map: part, world } = partOf({ map: one, cellSize: 5, at: centerOf(one, 19), cols: 90, rows: 70, seed: 1, towns: [{ cell: 19, crossings, bridges: 1, bridgeSize: 'small' }] });
    const looks = new Set([...part.cells.keys()].filter(cell => kindIn(part, cell) === 'bridge').map(cell => JSON.stringify(part.looks[part.cells[cell]])));
    expect(looks).toEqual(new Set([{ kind: 'bridge', size: 'large' }, { kind: 'bridge' }, { kind: 'bridge', size: 'small' }].map(look => JSON.stringify(look))));
    expect([...part.cells.keys()].some(cell => kindIn(part, cell) === 'ferry')).toBe(true);
    expectSame(world, partAt(world, world.closer(centerOf(one, 20)), 40, 60), 9);
  });

  it('says what cannot be', () => {
    expect(() => near(CAPITAL, { cellSize: 0.3 })).toThrow('`cellSize` is 0.3; there is a closer map from 0.6 km a cell.');
    expect(() => near(CAPITAL, { cellSize: 0.59 })).toThrow('from 0.6 km');
    expect(() => near(CAPITAL, { cellSize: NaN })).toThrow('`cellSize` is NaN');
    expect(() => near(CAPITAL, { seed: NaN })).toThrow('`seed` is NaN');
    expect(() => near(CAPITAL, { towns: [{ cell: CAPITAL, buildings: [{ at: { x: 0, y: Infinity } }] }] })).toThrow('it takes two numbers');
    expect(() => near(CAPITAL, { towns: [{ cell: CAPITAL, grounds: [{ at: { x: 0, y: 2 }, size: NaN, look: 'barren' }] }] })).toThrow('`size` is NaN');
    expect(() => near(CAPITAL, { towns: [{ cell: CAPITAL, bridges: 1.5 }] })).toThrow('`bridges` is 1.5');
    expect(() => near(CAPITAL, { map: { ...map, scale: 'village' } })).toThrow('single houses');
    expect(() => near(CAPITAL, { towns: [{ cell: 0, buildings: rowOf(2) }] })).toThrow('`towns` has the cell 0, where there is no settlement');
    expect(() => near(CAPITAL, { towns: [{ cell: map.cells.length }] })).toThrow(`\`towns\` has the cell ${map.cells.length}`);
    const world = closerWorld({ map, cellSize: 5 });
    expect(() => world.job({ west: 0, north: 0, cols: 0, rows: 1 })).toThrow('`cols` is 0');
    expect(() => world.job({ west: -1, north: 0, cols: 5, rows: 5 })).toThrow('`west` is -1');
    expect(() => world.job({ west: 0, north: world.rows - 4, cols: 5, rows: 5 })).toThrow(`The part goes to column 5 and row ${world.rows + 1}; the map has ${world.cols} and ${world.rows}.`);
    expect(() => world.townJob(0)).toThrow('The town is 0; `towns` has 0');
  });
});
