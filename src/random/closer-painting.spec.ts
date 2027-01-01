import { describe, expect, it } from 'vitest';
import { centerAt, type MapPart } from '../hex-layout.js';
import type { TerrainLook } from '../looks.js';
import { CAPITAL, CASTLE, SECOND, cellOn, cellsIn, cutFrom, map, partAt } from '../testing/closer-parts.js';
import { closerCells } from './closer-cells.js';
import type { CloserJob } from './closer-job.js';
import type { TownPainting } from './closer-painting.js';
import { closerTown, type CloserTownJob } from './closer-town.js';
import { closerWorld, type CloserTown, type CloserWorld } from './closer-world.js';

const vine: TerrainLook = { height: 1, liquid: false, ground: { base: '#6b8f3a', layers: [] }, props: [] };
const PAINTING: TownPainting = { west: -3, north: -2, looks: { a: 'lake', b: vine }, rows: ['.aab', '', 'b..a'] };
/** A city with something of all that a town can have. */
const TOWN: CloserTown = {
  cell: SECOND, life: [{ wealth: 0.4 }],
  quarters: [{ at: { x: -0.4, y: 0 }, kind: 'market' }, { at: { x: 0.4, y: 0.2 }, zone: 'homes', size: 0.4 }],
  grounds: [{ at: { x: 1.6, y: 0 }, size: 0.3, look: 'graveyard' }], buildings: [{ at: { x: 0, y: -0.3 } }],
  spots: [{ at: { x: 0.1, y: 0.1 } }, { at: { x: 0.2, y: 0.3 } }, { at: { x: 1000, y: 0 } }], crossings: [{ at: { x: 0, y: 0 }, look: 'bridge' }],
};
const worldOf = (...towns: readonly CloserTown[]) => closerWorld({ map, cellSize: 5, seed: 'painted', towns });
const planOf = (world: CloserWorld) => closerTown(JSON.parse(JSON.stringify(world.townJob(0))) as CloserTownJob);
const zeroOf = ({ towns: [{ middle }] }: CloserWorld) => [Math.round(middle.x), 2 * Math.round(middle.y / 2)] as const;
/** A part by where its corner is from where a painting of the first town counts from. */
const partFrom = (world: CloserWorld, west: number, north: number, cols: number, rows: number): MapPart => ({ west: zeroOf(world)[0] + west, north: zeroOf(world)[1] + north, cols, rows });
const looksOn = (world: CloserWorld, part: MapPart) => cellsIn(world, part).cells.map(look => world.looks[look]);

describe('the `painting` of a town', () => {
  const [plain, painted] = [worldOf(TOWN), worldOf({ ...TOWN, painting: PAINTING })];

  it('lies over all else, and leaves all other cells, and what each cell is in, as they are', () => {
    const part = partFrom(plain, -5, -4, 10, 8);
    const lay = new Map<number, TerrainLook>([[2 * 10 + 3, 'lake'], [2 * 10 + 4, 'lake'], [2 * 10 + 5, vine], [4 * 10 + 2, vine], [4 * 10 + 5, 'lake']]);
    expect(looksOn(painted, part)).toEqual(looksOn(plain, part).map((look, cell) => lay.get(cell) ?? look));
    const [{ within, quarters }, before] = [cellsIn(painted, part), cellsIn(plain, part)];
    expect([within, quarters]).toEqual([before.within, before.quarters]);
    // All of the town under one look: its walls, its water and what is outside of it too.
    const whole = partAt(plain, plain.towns[0].middle, 90, 80);
    const over = worldOf({ ...TOWN, painting: { west: -50, north: -50, looks: { s: 'snow' }, rows: Array<string>(100).fill('s'.repeat(100)) } });
    expect(new Set(looksOn(over, whole))).toEqual(new Set(['snow']));
  });

  it('has the same cells on parts that begin or end in the middle of it, from a job that went to a worker and back', () => {
    const whole = partFrom(painted, -5, -4, 10, 8);
    const { cells } = cellsIn(painted, whole);
    for (const [left, top, cols, rows] of [[4, 2, 6, 6], [0, 0, 5, 4], [4, 3, 1, 3], [0, 3, 10, 1]]) {
      const part = partFrom(painted, left - 5, top - 4, cols, rows);
      expect([...closerCells(JSON.parse(JSON.stringify(painted.job(part))) as CloserJob).cells]).toEqual(cutFrom(cells, whole, part));
    }
  });

  it('is in the job of a part as far as it is on that, and not at all where nothing of it is', () => {
    const [col, row] = zeroOf(painted);
    const numberOf = (look: TerrainLook) => painted.looks.findIndex(one => JSON.stringify(one) === JSON.stringify(look));
    const [a, b] = [numberOf('lake'), numberOf(vine)];
    expect(painted.job(partFrom(painted, -5, -4, 10, 8)).paintings).toEqual([{ looks: { a, b }, rows: [[row - 2, col - 2, 'aab'], [row, col - 3, 'b..a']] }]);
    expect(painted.job(partFrom(painted, -1, -2, 6, 6)).paintings).toEqual([{ looks: { a, b }, rows: [[row - 2, col - 1, 'ab'], [row, col, 'a']] }]);
    expect(painted.job(partFrom(painted, -2, -2, 2, 6)).paintings).toEqual([{ looks: { a }, rows: [[row - 2, col - 2, 'aa']] }]);
    // Between its letters, beside it, and far away.
    for (const part of [partFrom(painted, -2, 0, 2, 1), partFrom(painted, 1, -2, 5, 5), partFrom(painted, -9, -2, 6, 2), ...[CAPITAL, CASTLE].map(cell => partAt(painted, painted.closer(centerAt(cell % map.cols, Math.floor(cell / map.cols))), 30, 20))]) {
      expect(JSON.stringify(painted.job(part))).toBe(JSON.stringify(plain.job(part)));
    }
  });

  it('adds only looks that are not there yet, after all others', () => {
    expect(painted.looks).toEqual([...plain.looks, vine]);
    const other = { cell: CAPITAL, quarters: [{ at: { x: 0, y: 0 }, look: 'ruins' }], painting: { ...PAINTING, looks: { a: { kind: 'lake' }, b: vine } } } as const;
    expect(worldOf({ ...TOWN, painting: PAINTING }, other).looks).toEqual([...worldOf(TOWN, { ...other, painting: undefined }).looks, vine]);
  });

  it('of a later one of the `towns` lies over that of an earlier one, and ends where the map does', () => {
    const second: TownPainting = { west: -2, north: -2, looks: { a: 'snow' }, rows: ['a.a'] };
    const both = worldOf({ ...TOWN, painting: PAINTING }, { cell: SECOND, painting: second });
    expect(looksOn(both, partFrom(both, -2, -2, 3, 1))).toEqual(['snow', 'lake', 'snow']);
    const [col, row] = zeroOf(plain);
    const wide = worldOf({ ...TOWN, painting: { west: -col - 2, north: -row - 2, looks: { a: 'snow', b: 'desert' }, rows: ['bbbb', 'bbbb', 'bbab', 'bb.a'] } });
    const corner = { west: 0, north: 0, cols: 3, rows: 2 };
    const before = looksOn(plain, corner);
    expect(looksOn(wide, corner)).toEqual(['snow', 'desert', before[2], before[3], 'snow', before[5]]);
  });

  it('says where things are that have a place on it, and `closerTown` has all else as without it', () => {
    const places = { quarters: [[2, 1]], grounds: [null], spots: [[-3, 0], null, [4, 5]] } as const;
    const world = worldOf({ ...TOWN, painting: { ...PAINTING, places } });
    const [now, before] = [planOf(world), planOf(plain)];
    const [col, row] = zeroOf(world);
    const atOf = (things: typeof now.spots) => things.map(thing => thing && thing.at);
    expect(before.spots[2]).toBeNull();
    expect(atOf(now.quarters)).toEqual([centerAt(col + 2, row + 1), before.quarters[1]!.at]);
    expect(atOf(now.spots)).toEqual([centerAt(col - 3, row), null, centerAt(col + 4, row + 5)]);
    expect(now.grounds).toEqual([null]);
    const rest = ({ inside, insideByQuarter, gates, middle, size, buildings, crossings }: typeof now) => ({ inside, insideByQuarter, gates, middle, size, buildings, crossings });
    expect(rest(now)).toEqual(rest(before));
    expect(now.quarters[1]).toEqual(before.quarters[1]);
    // The vineyard is painted there.
    const part = partFrom(world, -5, -4, 10, 8);
    expect(now.spots[0]!.on).toBe(cellsIn(plain, part).cells[cellOn(world, part, now.spots[0]!.at)!]);
    expect(now.spots[0]!.moved).toBeGreaterThan(0);
  });

  it('has no place for what it puts off the map', () => {
    const world = worldOf({ ...TOWN, painting: { ...PAINTING, places: { buildings: [[-plain.cols, 0]] } } });
    expect(planOf(world).buildings).toEqual([null]);
  });

  it('says what cannot be', () => {
    const made = (more: Partial<TownPainting>, town = TOWN) => () => worldOf({ ...town, painting: { ...PAINTING, ...more } });
    expect(made({ north: 3 })).toThrow('`north` is 3; it takes an even number.');
    expect(made({ north: -1 })).toThrow('`north` is -1');
    expect(made({ west: 0.5 })).toThrow('`west` is 0.5; it takes a whole number.');
    expect(made({ rows: ['ab', 'ac'] })).toThrow('`rows` has the letter "c", which `looks` does not have.');
    for (const key of ['ab', '', '.']) expect(made({ looks: { a: 'lake', b: vine, [key]: 'snow' } })).toThrow(`\`looks\` has the key "${key}"; it takes a single letter, and no dot.`);
    expect(made({ places: { quarters: [null, null, [0, 0]] } })).toThrow('`places` has 3 `quarters`; the town has 2.');
    expect(made({ places: { spots: [[0.5, 0]] } })).toThrow('`places` has [0.5,0]; it takes a column and a row, both whole numbers, or null.');
    expect(made({}, { cell: 0 })).toThrow('`towns` has the cell 0, where there is no settlement');
  });
});
