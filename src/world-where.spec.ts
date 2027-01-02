import { describe, expect, it } from 'vitest';
import { farFrom as far } from './hex-layout.js';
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

  it('puts a ship that is at a lake in the middle of it, and the next one out on it too, away from the first', () => {
    const ship = (name: string): Placed => ({ ...thing(name, by('Mere', 'here')), onLake: true });
    const { points, problems } = put(thing('A'), { ...land('Mere', 24, by('A', 'south', 120)), of: 'lake' as const }, ship('Punt'), ship('Skiff'));
    expect([far(points[2], points[1]), far(points[3], points[1]), problems]).toEqual([0, 12, []]);
  });

  it('has a lake around the ship that it is placed by, also where that is not in its middle, and a ship on its lake by something else too', () => {
    const mere = (...where: Relation[]): Placed => ({ ...land('Mere', 20, ...where), of: 'lake' as const });
    const around = put(thing('A'), { ...thing('Punt', by('A', 'east', 50)), onLake: true }, mere(by('Punt', 'here'), by('A', 'east', 15)));
    expect(around.problems).toEqual([]);
    expect(far(around.points[2], around.points[1])).toBeLessThanOrEqual(20);
    expect(Math.abs(far(around.points[2], around.points[0]) - 35)).toBeLessThanOrEqual(7);
    const on = put(thing('A'), mere(by('A', 'east', 30)), { ...thing('Punt', by('Mere', 'here'), by('A', 'east', 40)), onLake: true });
    expect([on.problems, far(on.points[2], on.points[1]) <= 20]).toEqual([[], true]);
    expect(putWith({ Punt: [50, 20] }, thing('A'), mere(by('A', 'east', 30)), { ...thing('Punt', by('Mere', 'here')), onLake: true }).problems).toEqual([]);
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

  it('leaves all as far off as it is said to be', () => {
    const { at, problems } = put(thing('A'), thing('B', by('A', 'east', 20000)), thing('C', by('B', 'east', 700)), land('Moor', 30, by('A', 'east', 2000)), { ...land('Mere', 25, by('Moor', 'east', 100)), of: 'lake' as const });
    expect([at, problems]).toEqual([{ A: [0, 0], B: [20000, 0], C: [20700, 0], Moor: [2000, 0], Mere: [2125, 0] }, []]);
  });

  it('puts what nothing is said of near the first, also where that is far from what all is counted from', () => {
    const { points, problems } = put(thing('A', by('Moor', 'south', 900)), thing('B'), land('Moor', 30));
    expect([far(points[0], points[1]), problems]).toEqual([expect.closeTo(60), ['Nothing says where B is from anything else on the map.']]);
  });

  it('puts what hangs together with nothing, or in a circle, near the others, and says so', () => {
    const { problems, points } = put(thing('A'), thing('B', by('A', 'east', 100)), thing('X', by('Y', 'north', 10)), thing('Y', by('X', 'south', 10)), thing('Z', by('Nowhere', 'east', 5)));
    expect(problems).toEqual(['Nothing says where Z is from anything else on the map.', 'Nothing says where X is from anything else on the map.']);
    expect([far(points[0], points[2]), far(points[0], points[4])]).toEqual([expect.closeTo(60), expect.closeTo(60)]);
    expect(far(points[2], points[3])).toBeCloseTo(10);
    expect(placed([], 240, () => undefined)).toEqual([]);
  });
});

describe('a place that is in a land', () => {
  /** What the setting has words for, `way` and `far` being those that it has. */
  const said = (from: string, direction: Relation['direction'], distance: number, way = true, far = true): Relation => ({ ...by(from, direction, distance), words: { direction: way ? 'so' : '', distance: far ? 'so' : '' } });
  const inRealm = (...where: Relation[]): Placed => ({ ...thing('B', ...where), in: 'Realm' });
  const realm = (radius: number, far: number) => land('Realm', radius, by('A', 'east', far));
  const offRealm = (...things: Placed[]) => {
    const { points, problems } = put(...things), [middle, place] = ['Realm', 'B'].map(name => points[things.findIndex(one => one.name === name)]);
    return { off: far(middle, place), problems, place, points };
  };

  it('is where the setting has it, up to as far past the land as that goes', () => {
    for (const radius of [150, 60, 51]) expect(put(thing('A'), realm(radius, 0), inRealm(said('A', 'east', 100)))).toMatchObject({ at: { B: [100, 0] }, problems: [] });
    expect(put(thing('A'), realm(49, 0), inRealm(said('A', 'east', 100)))).toMatchObject({ at: { B: [100, 0] }, problems: ['B cannot be both where it is said to be from A and from Realm; it is placed by A.'] });
  });

  it('has the way that the setting says and not the distance that it does not, and the other way round', () => {
    const along = offRealm(thing('A'), realm(30, 200), inRealm(said('A', 'east', 60, true, false)));
    expect([along.off, along.place.y, along.problems]).toEqual([expect.closeTo(0), 0, []]);
    const around = offRealm(thing('A'), realm(40, 100), inRealm(said('A', 'north', 110, false)));
    expect([around.off <= 20.001, far(around.points[0], around.place) > 87, around.problems]).toEqual([true, true, []]);
    // Nothing to the west of it is anywhere near that land.
    expect(offRealm(thing('A'), realm(30, 200), inRealm(said('A', 'west', 60, true, false)))).toMatchObject({ place: { x: -60, y: 0 }, problems: [expect.stringContaining('from A and from Realm')] });
  });

  it('is anywhere in it where the setting says no more', () => {
    for (const where of [[], [said('A', 'north', 60, false, false)]]) {
      const things = [thing('A'), inRealm(...where), { ...inRealm(...where), name: 'C' }, realm(40, 200)];
      const { off, points, problems } = offRealm(...things);
      expect([off <= 20.001, far(points[2], points[3]) <= 20.001, far(points[1], points[2]) > 10, problems]).toEqual([true, true, true, []]);
    }
  });

  it('is in the town that it is said to be in, as long as that is near the land', () => {
    const inn = inRealm(said('Town', 'here', 0, false, false)), town = (distance: number) => thing('Town', said('A', 'east', distance));
    expect(put(thing('A'), realm(40, 0), town(70), inn).at['B']).toEqual([70, 0]);
    expect(offRealm(thing('A'), realm(40, 0), town(100), inn).off).toBeLessThan(40);
  });

  it('is what its land is counted from where the setting has it so, and as without the land where there is none of that name', () => {
    expect(put(thing('A'), inRealm(said('A', 'east', 100)), land('Realm', 40, by('B', 'here'))).at).toEqual({ A: [0, 0], B: [100, 0], Realm: [100, 0] });
    expect(put(thing('A'), inRealm(said('A', 'east', 60, false, false))).points).toEqual(put(thing('A'), thing('B', said('A', 'east', 60, false, false))).points);
  });

  it('is told of where its land is counted from it, or from what is, and is far off', () => {
    const offs = [100, 50].map(far => put(thing('A'), inRealm(said('A', 'east', 100)), land('Realm', 30, said('B', 'east', far))));
    expect(offs.map(({ at, problems }) => [at['B'], problems])).toEqual([[[100, 0], ['B is not where it is said to be from Realm.']], [[100, 0], []]]);
    // Also where the setting has it right there.
    expect(put(thing('A'), inRealm(said('A', 'east', 100), said('Realm', 'here', 0)), land('Realm', 30, said('B', 'east', 100))).problems).toEqual(['B is not where it is said to be from Realm.']);
  });

  it('is told of where it is known to be far out of it', () => {
    const problemsAt = (x: number) => putWith({ B: [x, 0] }, thing('A'), realm(40, 0), inRealm(said('A', 'east', 60, false, false))).problems;
    expect([problemsAt(79), problemsAt(81)]).toEqual([[], ['B is not where it is said to be from Realm.']]);
  });

  it('is told of once where its land is known to be far from there', () => {
    const things = [thing('A'), realm(30, 100), inRealm(said('A', 'east', 100))], usual = placed(things, 240, () => undefined).map(({ at }) => at), problems: string[] = [];
    placed(things, 240, problem => problems.push(sentenceOf(problem)), new Map([[1, { x: 0, y: 200 }], [2, usual[2]]]), usual);
    expect(problems.filter(one => one.startsWith('B '))).toHaveLength(1);
  });
});

describe('islands', () => {
  const at = (x: number, y: number) => ({ x, y });
  const isle = (index: number, radius: number, ...holds: number[]) => ({ index, radius, holds });
  const [town, port, rock] = [{ kind: 'town' }, { kind: 'town', bySea: true }, { kind: 'spot', bySea: true }] as const;

  it('do not go as far as the next one', () => {
    expect(apart([isle(0, 120), isle(1, 20), isle(2, 90)], [at(0, 0), at(-60, 0), at(0, 100)]).map(({ radius }) => radius)).toEqual([24, 20, 40]);
    expect(apart([isle(0, 9)], [at(0, 0)])).toEqual([isle(0, 9)]);
  });

  it('go as far as a place that they hold, where the next one leaves the room', () => {
    const radii = (size: number, next: number, ...holds: number[]) => apart([isle(0, size, ...holds), isle(1, next)], [at(0, 0), at(0, -90), at(50, 0)]).map(({ radius }) => Math.round(radius));
    expect([radii(70, 15), radii(70, 15, 2), radii(55, 15, 2), radii(70, 40, 2)]).toEqual([[36, 15], [57, 15], [55, 15], [36, 36]]);
  });

  it('go to the harbour that all is counted from, on the side away from what is inland', () => {
    const [harbour, volcano, needle, island] = harboured([at(0, 0), at(0, -15), at(0, 20), at(0, 0)], [port, town, rock], [isle(3, 20)]);
    expect([harbour, volcano, needle, island]).toEqual([at(0, 0), at(0, -15), at(0, 20), at(0, -17)]);
  });

  it('have all that they hold on them, and water before the next one, with that harbour on the shore', () => {
    const middle = (...islands: ReturnType<typeof isle>[]) => harboured([at(0, 0), at(30, 0), at(0, 0), at(0, -45)], [port, rock], islands)[2];
    expect(middle(isle(2, 20))).toEqual(at(0, -17));
    expect(far(middle(isle(2, 20, 1)), at(30, 0))).toBeLessThanOrEqual(20);
    const beside = middle(isle(2, 20, 1), isle(3, 20));
    expect([far(beside, at(30, 0)) <= 20, far(beside, at(0, -45)) >= 50]).toEqual([true, true]);
  });

  it('have their other harbours on the shore, and those that are near it as they are', () => {
    const points = harboured([at(0, 0), at(100, 0), at(108, 0), at(83, 0), at(100, 0)], [town, port, port, port], [isle(4, 20)]);
    expect(points.slice(1).map(({ x, y }) => [Math.round(x), Math.round(y)])).toEqual([[100, 17], [117, 0], [83, 0], [100, 0]]);
  });
});
