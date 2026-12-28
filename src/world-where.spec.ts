import { describe, expect, it } from 'vitest';
import { farFrom as far } from './random/grid.js';
import { sentenceOf } from './random/world-problem.js';
import { apart, harboured, placed, type Placed, type Relation } from './world-where.js';

const by = (from: string, direction: Relation['direction'], distance = 0): Relation => ({ from, direction, distance });
const thing = (name: string, ...where: Relation[]): Placed => ({ name, of: 'place', where, radius: 0 });
const land = (name: string, radius: number, ...where: Relation[]): Placed => ({ name, of: 'land', where, radius });
/** Where each thing is, rounded, by its name, and what was told of it. */
const put = (...things: Placed[]) => putWith({}, ...things);
/** The same, with the points of `known` given. */
const putWith = (known: Readonly<Record<string, readonly [x: number, y: number]>>, ...things: Placed[]) => {
  const problems: string[] = [];
  const points = placed(things, 240, problem => problems.push(sentenceOf(problem)), new Map(Object.entries(known).map(([name, [x, y]]) => [things.findIndex(one => one.name === name), { x, y }]))).map(({ at }) => at);
  return { problems, points, at: Object.fromEntries(things.map(({ name }, i) => [name, [Math.round(points[i].x), Math.round(points[i].y)]])) };
};

describe('placed', () => {
  it('counts from the one that is placed by itself, in whatever order they come', () => {
    const { at, problems } = put(thing('Mill', by('Keep', 'south', 30)), thing('Keep', by('Hall', 'northeast', 100)), thing('Hall', by('Hall', 'here')));
    expect(at).toEqual({ Hall: [0, 0], Keep: [71, -71], Mill: [71, -41] });
    expect(problems).toEqual([]);
  });

  it('leaves one where it is known to be, and what is placed by it goes along', () => {
    const things = [thing('A'), thing('B', by('A', 'east', 100)), thing('C', by('B', 'north', 30)), thing('D', by('A', 'west', 40))];
    expect(putWith({ B: [60, 20] }, ...things).at).toEqual({ A: [0, 0], B: [60, 20], C: [60, -10], D: [-40, 0] });
    expect(putWith({ A: [5, 5] }, ...things).at).toEqual({ A: [5, 5], B: [105, 5], C: [105, -25], D: [-35, 5] });
    expect(putWith({ B: [500, 900] }, thing('A'), thing('B')).problems).toEqual([]);
  });

  it('has nothing else move for one that is known to be where it is anyway', () => {
    const things = [thing('A'), thing('B', by('A', null, 50)), thing('C', by('A', null, 50)), thing('D'), thing('E', by('D', null, 20))];
    const { points } = put(...things);
    things.forEach(({ name }, i) => expect(putWith({ [name]: [points[i].x, points[i].y] }, ...things).points, name).toEqual(points));
  });

  it('tells a land from the town of the same name', () => {
    const { at } = put(thing('Harrow'), land('Harrow', 40, by('Harrow', 'here')), thing('Mill', by('Harrow', 'west', 60)));
    expect(at).toEqual({ Harrow: [0, 0], Mill: [-60, 0] });
  });

  it('puts one with two relations where both hold', () => {
    const { points, problems } = put(thing('A'), thing('B', by('A', 'east', 100)), thing('C', by('A', null, 80), by('B', null, 60)), thing('D', by('A', 'south', 100), by('B', 'southwest', 141)));
    expect(problems).toEqual([]);
    expect([far(points[0], points[2]) / 80, far(points[1], points[2]) / 60].every(share => share > 0.79 && share < 1.21)).toBe(true);
    expect(far(points[3], { x: 0, y: 100 })).toBeLessThan(25);
  });

  it('goes by the first of two that cannot both hold, and says so', () => {
    const { at, problems } = put(thing('A'), thing('B', by('A', 'east', 100)), thing('C', by('A', 'west', 50), by('B', null, 20)));
    expect(at['C']).toEqual([-50, 0]);
    expect(problems).toEqual(['C cannot be both where it is said to be from A and from B; it is placed by A.']);
  });

  it('puts one without a direction as far as it is, where there is the most room', () => {
    const { points } = put(thing('A'), thing('B', by('A', 'north', 50)), thing('C', by('A', null, 50)));
    expect(far(points[0], points[2])).toBeCloseTo(50);
    expect(points[2].y).toBeGreaterThan(40);
  });

  it('spreads the places that are in one land over it', () => {
    const { points } = put(thing('A'), land('Downs', 40, by('A', 'south', 120)), ...['P', 'Q', 'R'].map(name => thing(name, by('Downs', 'here'))));
    const inside = points.slice(2);
    for (const [i, point] of inside.entries()) {
      expect(far(point, points[1])).toBeLessThanOrEqual(20.001);
      for (const other of inside.slice(i + 1)) expect(far(point, other)).toBeGreaterThan(10);
    }
  });

  it('puts a lake beside the place it is at, and in the land it is in', () => {
    const { points } = put(thing('A'), land('Downs', 40, by('A', 'south', 120)), { ...land('Mere', 25, by('A', 'here')), of: 'lake' as const }, { ...land('Tarn', 5, by('Downs', 'here')), of: 'lake' as const });
    expect(far(points[2], points[0])).toBeCloseTo(25);
    expect(points[3]).toEqual(points[1]);
  });

  it('puts a place that is at a lake on its shore', () => {
    const { points } = put(thing('A'), { ...land('Mere', 25, by('A', 'south', 120)), of: 'lake' as const }, thing('B', by('Mere', 'here')), thing('C', by('Mere', 'here')));
    expect([far(points[2], points[1]), far(points[3], points[1])]).toEqual([expect.closeTo(25), expect.closeTo(25)]);
    expect(far(points[2], points[3])).toBeGreaterThan(25);
  });

  it('counts how far a lake is, and what is off it, to the shore', () => {
    const lake = (name: string, radius: number, ...where: Relation[]) => ({ ...land(name, radius, ...where), of: 'lake' as const });
    const { at, problems } = put(thing('A'), lake('Mere', 25, by('A', 'east', 2)), thing('Tower', by('Mere', 'north', 1)), thing('Pier', by('Mere', 'south', 0)), lake('Tarn', 10, by('Mere', 'east', 5)), land('Downs', 40, by('Mere', 'south', 60)));
    expect(at).toEqual({ A: [0, 0], Mere: [27, 0], Tower: [27, -26], Pier: [27, 25], Tarn: [67, 0], Downs: [27, 85] });
    expect(problems).toEqual([]);
    const { points } = put(thing('A'), lake('Mere', 25, by('A', null, 2)));
    expect(far(points[0], points[1])).toBeCloseTo(27);
  });

  it('has nothing that is off a lake stand in it, also where that is placed by another too', () => {
    for (const distance of [1, 5, 12]) for (const from of [40, 60, 80]) {
      const { points, problems } = put(thing('A'), { ...land('Mere', 25, by('A', 'south', 40)), of: 'lake' as const }, thing('B', by('Mere', 'north', distance), by('A', null, from)));
      expect(far(points[2], points[1])).toBeGreaterThan(24.999);
      expect(problems.length).toBeLessThanOrEqual(1);
    }
  });

  it('goes by what is said of the lake where the other of two that cannot both hold has it in there', () => {
    const mere = { ...land('Mere', 25, by('A', 'south', 40)), of: 'lake' as const };
    const { at, problems } = put(thing('A'), mere, thing('B', by('A', 'south', 60), by('Mere', 'north', 5)), thing('C', by('A', 'west', 60), by('Mere', 'north', 5)));
    expect(at).toEqual({ A: [0, 0], Mere: [0, 65], B: [0, 35], C: [-60, 0] });
    expect(problems).toEqual(['B cannot be both where it is said to be from Mere and from A; it is placed by Mere.', 'C cannot be both where it is said to be from A and from Mere; it is placed by A.']);
  });

  it('has nothing in a lake that nobody says a place of', () => {
    const { points } = put(thing('A'), { ...land('Mere', 80), of: 'lake' as const });
    expect(far(points[0], points[1])).toBeCloseTo(140);
  });

  it('tells of one that is known to be in the lake that it is said to be off', () => {
    const told = (y: number) => putWith({ B: [0, y] }, thing('A'), { ...land('Mere', 25, by('A', 'south', 40)), of: 'lake' as const }, thing('B', by('Mere', 'north', 5))).problems;
    expect(told(35)).toEqual([]);
    expect(told(45)).toEqual(['B is not where it is said to be from Mere.']);
  });

  it('has a place and the lake that it is at beside each other where one of them is placed by a third too', () => {
    const lake = { ...land('Mere', 25, by('B', 'here'), by('A', 'south', 120)), of: 'lake' as const };
    const [boathouse, inn] = [thing('B', by('A', 'south', 120)), thing('C', by('Mere', 'here'), by('A', null, 120))];
    const { points, problems } = put(thing('A'), boathouse, lake, inn);
    expect(problems).toEqual([]);
    for (const i of [1, 3]) expect(Math.abs(far(points[i], points[2]) - 25)).toBeLessThanOrEqual(5.001);
  });

  it('puts a place on the shore of the lake that is as far off as itself, however large that is', () => {
    for (const radius of [5, 12, 18]) {
      for (const where of [[by('A', 'north', 20), by('Mere', 'here')], [by('Mere', 'here'), by('A', 'north', 20)], [by('A', 'north', 22), by('Mere', 'here')]]) {
        const { points, problems } = put(thing('A'), { ...land('Mere', radius, by('A', 'north', 20)), of: 'lake' as const }, thing('B', ...where));
        expect(problems).toEqual([]);
        expect(Math.abs(far(points[2], points[1]) - radius)).toBeLessThanOrEqual(radius * 0.2 + 0.001);
        if (radius < 10) expect(far(points[2], points[0])).toBeLessThanOrEqual(26.5);
      }
    }
  });

  it('puts one without a direction on a side that it is rather on', () => {
    const harbour = (...where: Relation[]): Placed => ({ ...thing('Harbour', ...where), toward: ['west', 'southwest'] });
    for (const it of [harbour(by('A', null, 50)), harbour()]) {
      const { points } = put(thing('A'), it, thing('C', by('A', 'west', 60)), thing('D', by('A', 'south', 60)));
      expect(points[1].x).toBeLessThan(-20);
      expect(points[1].y).toBeGreaterThan(-45);
    }
  });

  it('keeps on the map what is said to be far off it, and says so', () => {
    const { at, problems } = put(thing('A'), thing('B', by('A', 'east', 20000)), thing('C', by('B', 'east', 700)), thing('D', by('A', 'west', 500)));
    expect(at).toEqual({ A: [0, 0], B: [720, 0], C: [720, 0], D: [-500, 0] });
    expect(problems).toEqual(['B is said to be 83 times as far away as the map goes; it is nearer on it.', 'C is said to be 6 times as far away as the map goes; it is nearer on it.']);
  });

  it('leaves a land and a lake as far off as they are said to be', () => {
    const { at, problems } = put(thing('A'), land('Moor', 30, by('A', 'east', 2000)), { ...land('Mere', 25, by('Moor', 'east', 100)), of: 'lake' as const });
    expect([at, problems]).toEqual([{ A: [0, 0], Moor: [2000, 0], Mere: [2125, 0] }, []]);
  });

  it('puts what hangs together with nothing, or in a circle, near the others, and says so', () => {
    const { problems, points } = put(thing('A'), thing('B', by('A', 'east', 100)), thing('X', by('Y', 'north', 10)), thing('Y', by('X', 'south', 10)), thing('Z', by('Nowhere', 'east', 5)));
    expect(problems).toEqual(['Nothing says where Z is from anything else on the map.', 'Nothing says where X is from anything else on the map.']);
    expect([far(points[0], points[2]), far(points[0], points[4])]).toEqual([expect.closeTo(60), expect.closeTo(60)]);
    expect(far(points[2], points[3])).toBeCloseTo(10);
    expect(placed([], 240, () => undefined)).toEqual([]);
  });
});

describe('islands', () => {
  const at = (x: number, y: number) => ({ x, y });
  const [town, port, rock] = [{ kind: 'town' }, { kind: 'town', bySea: true }, { kind: 'spot', bySea: true }] as const;

  it('do not go as far as the next one', () => {
    expect(apart([{ index: 0, radius: 120 }, { index: 1, radius: 20 }, { index: 2, radius: 90 }], [at(0, 0), at(-60, 0), at(0, 100)]).map(({ radius }) => radius)).toEqual([24, 20, 40]);
    expect(apart([{ index: 0, radius: 9 }], [at(0, 0)])).toEqual([{ index: 0, radius: 9 }]);
  });

  it('go to the harbour that all is counted from, on the side away from what is inland', () => {
    const [harbour, volcano, needle, island] = harboured([at(0, 0), at(0, -15), at(0, 20), at(0, 0)], [port, town, rock], [{ index: 3, radius: 20 }]);
    expect([harbour, volcano, needle, island]).toEqual([at(0, 0), at(0, -15), at(0, 20), at(0, -17)]);
  });

  it('have their other harbours on the shore, and those that are near it as they are', () => {
    const points = harboured([at(0, 0), at(100, 0), at(108, 0), at(83, 0), at(100, 0)], [town, port, port, port], [{ index: 4, radius: 20 }]);
    expect(points.slice(1).map(({ x, y }) => [Math.round(x), Math.round(y)])).toEqual([[100, 17], [117, 0], [83, 0], [100, 0]]);
  });
});
