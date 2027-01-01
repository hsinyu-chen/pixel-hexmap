import { describe, expect, it } from 'vitest';
import { centerAt, farFrom, type MapPoint } from '../hex-layout.js';
import type { TerrainLook } from '../looks.js';
import { QUARTER_KINDS, QUARTER_ZONES, type QuarterKind, type QuarterZone } from '../quarter-kinds.js';
import { LETTERS, SECOND, drawn, map, partAt } from '../testing/closer-parts.js';
import { furnished, laidOut } from './closer-cells.js';
import type { CloserJob, JobQuarter } from './closer-job.js';
import { TAKEN } from './closer-taken.js';
import { closerTown } from './closer-town.js';
import { closerWorld, type CloserTown, type TownLife } from './closer-world.js';
import { pieceFrom, stepsFrom } from './grid.js';

const SEEDS = [1, 2, 3, 4, 5, 6, 7];

/** A city with what is said of it: the kind that the houses of each ward are, with where the middle of that is by the measure of the settings, and how many they are. */
const wardsOf = (town: Omit<CloserTown, 'cell'>, seed = 1) => {
  const world = closerWorld({ map, cellSize: 5, seed, towns: [{ cell: SECOND, across: 10, ...town }] });
  const { middle, size } = world.towns[0];
  const job = world.job(partAt(world, middle, 2 * Math.ceil(1.2 * size), 2 * Math.ceil(1.2 * size)));
  const laid = laidOut(job);
  const own = laid.builtAt(laid.cellAt([Math.round(middle.x), Math.round(middle.y)])!);
  const { middle: heart, far } = job.towns[own];
  const houses = [...laid.cells.keys()].filter(cell => laid.isInPart(cell) && laid.taken[cell] === TAKEN.houses && laid.builtAt(cell) === own);
  const wards = new Map<string, { readonly kind: QuarterKind | null; readonly at: MapPoint; readonly place: readonly number[]; cells: number }>();
  for (const cell of houses) {
    const { key, middle: at, place } = laid.wardAt(cell);
    const ward = wards.get(key) ?? { kind: laid.quarterKindAt(cell), at: { x: (at.x - heart.x) / far, y: (at.y - heart.y) / far }, place, cells: 0 };
    ward.cells++;
    wards.set(key, ward);
  }
  return { world, job, laid, wards, houses, pointOf: (cell: number) => { const at = laid.flatAt(cell); return { x: (at.x - heart.x) / far, y: (at.y - heart.y) / far }; } };
};
/** The share of the houses of some cities that each kind has. */
const sharesOf = (life: readonly TownLife[], seeds = SEEDS) => {
  const all = seeds.flatMap(seed => [...wardsOf({ life }, seed).wards.values()]);
  const sum = all.reduce((cells, ward) => cells + ward.cells, 0);
  return new Map(QUARTER_KINDS.map(kind => [kind, all.filter(ward => ward.kind === kind).reduce((cells, ward) => cells + ward.cells, 0) / sum]));
};
const kindsIn = ({ wards }: ReturnType<typeof wardsOf>) => [...wards].map(([key, { kind }]) => [key, kind]);

describe('a city by what life is like there', () => {
  it('is one with `life`, if only an empty list, and with a quarter that has a zone or a size; any other is as it was', () => {
    const at = { x: 0.3, y: 0 };
    const isLived = (town: Omit<CloserTown, 'cell'>) => wardsOf(town).job.towns.some(({ life }) => life !== undefined);
    for (const town of [{ life: [] }, { quarters: [{ at, zone: 'homes' }] }, { quarters: [{ at, kind: 'poor', size: 0.2 }] }] as const) expect(isLived(town)).toBe(true);
    for (const town of [{}, { quarters: [{ at, kind: 'poor' }] }, { quarters: [{ at, look: 'city' }] }] as const) expect(isLived(town)).toBe(false);
    expect(kindsIn(wardsOf({ life: [] }))).not.toEqual(kindsIn(wardsOf({})));
  });

  it('has every kind of quarter here and there, and none all over', () => {
    const shares = sharesOf([]);
    for (const kind of QUARTER_KINDS) expect(shares.get(kind), kind).toBeGreaterThan(0);
    expect(Math.max(...shares.values())).toBeLessThan(0.45);
  });

  it('has one seat of government, in the middle, however large it is, but for one that is said to be elsewhere', () => {
    for (const across of [3, 10]) {
      for (const seed of SEEDS) {
        const seats = [...wardsOf({ across, life: [] }, seed).wards.values()].filter(({ kind }) => kind === 'government');
        expect(seats.map(({ place: [, col, row] }) => [col, row]), `${across} ${seed}`).toEqual([[0, 0]]);
      }
    }
    for (const what of [{ kind: 'government' }, { zone: 'civic' }] as const) {
      const { laid, houses, pointOf } = wardsOf({ quarters: [{ at: { x: 0.6, y: 0 }, size: 0.15, ...what }] });
      const seat = houses.filter(cell => laid.quarterKindAt(cell) === 'government').map(pointOf);
      expect(seat.length).toBeGreaterThan(20);
      expect(seat.filter(({ x }) => x < 0.3)).toEqual([]);
    }
  });

  it.each<[keyof TownLife, readonly QuarterKind[], readonly QuarterKind[]]>([
    ['wealth', ['fine', 'shops'], ['poor', 'ruined']],
    ['crowding', ['old'], ['farms', 'fine']],
    ['bustle', ['shops', 'market'], ['farms', 'fine']],
    ['disorder', ['poor', 'ruined'], ['fine', 'temples']],
    ['grime', ['works'], ['fine', 'gardens']],
  ])('has more of some kinds with more %s and of others with less, and never one of them nearly all over', (name, more, less) => {
    const [high, low] = [1, -1].map(value => sharesOf([{ [name]: value }]));
    const sum = (shares: typeof high, kinds: readonly QuarterKind[]) => kinds.reduce((all, kind) => all + shares.get(kind)!, 0);
    expect(sum(high, more)).toBeGreaterThan(1.5 * sum(low, more));
    expect(sum(low, less)).toBeGreaterThan(1.5 * sum(high, less));
    for (const shares of [high, low]) expect(Math.max(...shares.values())).toBeLessThan(0.62);
  });

  it('has other houses in most wards than in those of the same kind beside them, and nowhere a wide patch of one sort', () => {
    const shares: number[] = [];
    let [pairs, alike] = [0, 0];
    for (const seed of SEEDS) {
      const { laid, houses, wards } = wardsOf({ life: [] }, seed);
      const { grid, cells } = laid;
      const seen = new Set<number>();
      const own = new Set(houses);
      let largest = 0;
      for (const start of houses) {
        if (seen.has(start)) continue;
        const patch = new Set([start]);
        for (const cell of patch) for (const beside of grid.neighbours[cell]) if (own.has(beside) && cells[beside] === cells[start]) patch.add(beside);
        for (const cell of patch) seen.add(cell);
        largest = Math.max(largest, patch.size);
      }
      shares.push(largest / houses.length);
      const counts = new Map<string, Map<number, number>>();
      for (const cell of houses) { const { key } = laid.wardAt(cell); const looks = counts.get(key) ?? new Map<number, number>(); counts.set(key, looks.set(cells[cell], (looks.get(cells[cell]) ?? 0) + 1)); }
      const mostIn = new Map([...counts].map(([key, looks]) => [key, [...looks].reduce((best, one) => (one[1] > best[1] ? one : best))[0]]));
      const beside = new Set(houses.flatMap(cell => grid.neighbours[cell].filter(other => own.has(other)).map(other => [laid.wardAt(cell).key, laid.wardAt(other).key]).filter(([one, other]) => one < other).map(pair => pair.join('|'))));
      for (const [one, other] of [...beside].map(pair => pair.split('|'))) {
        const { kind } = wards.get(one)!;
        // Farms have one sort of houses.
        if (kind !== wards.get(other)!.kind || kind === 'farms') continue;
        pairs++;
        alike += Number(mostIn.get(one) === mostIn.get(other));
      }
    }
    expect(shares.reduce((sum, share) => sum + share, 0) / shares.length).toBeLessThan(0.05);
    expect(pairs).toBeGreaterThan(100);
    expect(alike / pairs).toBeLessThan(0.2);
  });

  it('adds up what levers say, up to 1 and down to -1', () => {
    const kindsWith = (...life: readonly TownLife[]) => kindsIn(wardsOf({ life }));
    const one = kindsWith({ disorder: 1 });
    expect(one).not.toEqual(kindsWith());
    expect(kindsWith({ disorder: 0.5 }, { disorder: 0.5, wealth: 0 })).toEqual(one);
    expect(kindsWith({ disorder: 1 }, { disorder: 1 })).toEqual(one);
    expect(kindsWith({ disorder: 1 }, { disorder: -1 })).toEqual(kindsWith());
  });

  it('has the lever of a circle in its inner half as if it were for the whole city, and nothing of it in a ward outside', () => {
    const circle = { at: { x: 0.35, y: -0.1 }, size: 0.5 };
    let [changed, regrouped] = [0, 0];
    for (const seed of SEEDS) {
      const [plain, some, all] = [[], [{ ...circle, disorder: 1, wealth: -1 }], [{ disorder: 1, wealth: -1 }]].map(life => wardsOf({ life }, seed));
      for (const [key, { kind, at }] of some.wards) {
        const off = farFrom(at, circle.at) / circle.size;
        if (off <= 0.5) expect(kind, `${seed} ${key}`).toBe(all.wards.get(key)!.kind);
        if (off >= 1) expect(kind, `${seed} ${key}`).toBe(plain.wards.get(key)!.kind);
        if (off < 1 && kind !== plain.wards.get(key)!.kind) changed++;
      }
      // A ward that is changed can go on past the circle, and its square a little past that: 1 is 5 kilometres.
      const [before, after] = [plain, some].map(({ job }) => furnished(job));
      const beyond = [...after.cells.keys()].filter(cell => after.isInPart(cell) && farFrom(some.pointOf(cell), circle.at) > circle.size + 0.3);
      expect(beyond.length).toBeGreaterThan(1000);
      // The street to the door of a group of buildings can go on farther.
      const streetsOf = ({ job }: typeof plain) => new Set(job.bridges.map(spot => after.cellAt(spot)));
      const [old, now] = [streetsOf(plain), streetsOf(some)];
      const streets = new Set([...old, ...now].filter(cell => !old.has(cell) || !now.has(cell)));
      // So can a lane that goes on from one that is changed.
      const lanesOf = ({ job }: typeof plain) => (job.lanes ?? []).map(spot => after.cellAt(spot)!);
      const lanes = new Set([...lanesOf(plain), ...lanesOf(some)]);
      const within = [...after.cells.keys()].filter(cell => lanes.has(cell) && after.cells[cell] !== before.cells[cell] && farFrom(some.pointOf(cell), circle.at) <= circle.size + 0.3);
      const onward = new Set(within.flatMap(cell => [...pieceFrom(after.grid, cell, one => lanes.has(one))]));
      expect(beyond.filter(cell => after.cells[cell] !== before.cells[cell] && !onward.has(cell) && !after.grid.neighbours[cell].concat(cell).some(one => streets.has(one)))).toEqual([]);
      for (const [one, other] of [[plain, some], [some, plain]]) {
        const others = (other.job.groups ?? []).map(group => JSON.stringify(group));
        for (const group of (one.job.groups ?? []).filter(own => !others.includes(JSON.stringify(own)))) {
          const around = [...stepsFrom(after.grid, after.cellAt(group.at)!, 6).keys()];
          expect(around.some(cell => plain.laid.quarterKindAt(cell) !== some.laid.quarterKindAt(cell)), `${seed} ${JSON.stringify(group)}`).toBe(true);
          regrouped++;
        }
      }
    }
    expect(changed).toBeGreaterThan(30);
    expect(regrouped).toBeGreaterThan(10);
  });

  it('is changed by what is said of it, and no other town is', () => {
    const other = map.cells.findIndex((look, cell) => map.looks[look] === 'city' && farFrom(centerAt(cell % map.cols, Math.floor(cell / map.cols)), centerAt(SECOND % map.cols, Math.floor(SECOND / map.cols))) > 8);
    const jobs = (life: readonly TownLife[]) => {
      const world = closerWorld({ map, cellSize: 5, seed: 1, towns: [{ cell: SECOND, across: 6, life }, { cell: other, life: [] }] });
      return world.towns.map(({ middle }) => world.job(partAt(world, middle, 64, 64)));
    };
    const [plain, one] = [jobs([]), jobs([{ wealth: 1 }])];
    expect(one[0]).not.toEqual(plain[0]);
    expect(one[1]).toEqual(plain[1]);
  });

  it('has only the circles in a job that are felt there', () => {
    const world = closerWorld({ map, cellSize: 5, seed: 1, towns: [{ cell: SECOND, across: 14, life: [{ grime: 0.5 }, { at: { x: -0.9, y: 0 }, size: 0.1, wealth: 1 }, { at: { x: 0.9, y: 0 }, size: 0.1, bustle: 1 }] }] });
    const { middle, size } = world.towns[0];
    const leversOf = (x: number) => world.job(partAt(world, { x: middle.x + x * size, y: middle.y }, 8, 8)).towns.flatMap(({ life = [] }) => life.map(({ by }) => Object.keys(by)[0]));
    expect([-0.9, 0.9].map(leversOf)).toEqual([['grime', 'wealth'], ['grime', 'bustle']]);
  });

  it('has shops among the homes where there is some bustle, in a mixed zone everywhere and in one for homes nowhere', () => {
    const shopsIn = (zone: QuarterZone) => {
      const { world, job, laid, pointOf } = wardsOf({ quarters: [{ at: { x: 0, y: -0.3 }, size: 0.4, zone }] });
      const { cells, taken } = furnished(job);
      const isShop = (look: TerrainLook) => typeof look === 'object' && look !== null && 'building' in look && look.building === 'shop';
      return [...cells.keys()].filter(cell => laid.isInPart(cell) && taken[cell] === TAKEN.building && farFrom(pointOf(cell), { x: 0, y: -0.3 }) < 0.3 && isShop(world.looks[cells[cell]])).length;
    };
    expect(shopsIn('homes')).toBe(0);
    expect(shopsIn('mixed')).toBeGreaterThan(5);
  });
});

describe('the levers in a quarter with a `kind`', () => {
  const NAMES = ['wealth', 'crowding', 'bustle', 'disorder', 'grime'] as const;
  const at = { x: 0, y: -0.3 };
  /** What is in each cell of the inner part of a quarter of one kind. */
  const quarterOf = (what: { readonly kind: QuarterKind } | { readonly zone: QuarterZone }, life: readonly TownLife[] = []) => {
    const world = closerWorld({ map, cellSize: 5, seed: 1, towns: [{ cell: SECOND, across: 10, life, quarters: [{ at, size: 0.4, ...what }] }] });
    const { middle, size } = world.towns[0];
    const job = world.job(partAt(world, { x: middle.x + at.x * size, y: middle.y + at.y * size }, Math.ceil(0.7 * size), Math.ceil(0.7 * size)));
    const laid = furnished(job);
    const { cells, taken } = laid;
    const { middle: heart, far } = job.towns.reduce((largest, town) => (town.far > largest.far ? town : largest));
    const within = [...cells.keys()].filter(cell => { const spot = laid.flatAt(cell); return laid.isInPart(cell) && farFrom({ x: (spot.x - heart.x) / far, y: (spot.y - heart.y) / far }, at) < 0.3; });
    return { laid, cells, taken, within, own: within.filter(cell => taken[cell] === TAKEN.houses), lookOf: (cell: number) => world.looks[cells[cell]] };
  };
  type Quarter = ReturnType<typeof quarterOf>;
  const changedIn = (one: Quarter, other: Quarter) => one.own.filter(cell => one.cells[cell] !== other.cells[cell]).length / one.own.length;
  const shareOf = ({ own, lookOf }: Quarter, is: (look: TerrainLook) => boolean) => own.filter(cell => is(lookOf(cell))).length / own.length;
  const isOf = (kind: string, more: object = {}) => (look: TerrainLook) => {
    const parts: Readonly<Record<string, unknown>> = typeof look === 'string' ? { kind: look } : { ...look };
    return Object.entries({ kind, ...more }).every(([key, value]) => parts[key] === value);
  };

  const shopsIn = ({ within, lookOf }: Quarter) => within.filter(cell => ['shop', 'market', 'inn'].some(building => isOf('structure', { building })(lookOf(cell)))).length;
  /** Where the buildings are that such a quarter goes around. */
  const marksIn = ({ within, lookOf }: Quarter) => within.filter(cell => ['warehouse', 'academy', 'library'].some(building => isOf('structure', { building })(lookOf(cell))));

  it.each(['harbour', 'learning'] as const)('change many of its houses either way, and nothing of its squares, its green and its large buildings: %s', kind => {
    const plain = quarterOf({ kind });
    expect(marksIn(plain).length).toBeGreaterThan(0);
    for (const name of NAMES) {
      for (const value of [-1, 1]) {
        const now = quarterOf({ kind }, [{ [name]: value }]);
        expect(plain.within.filter(cell => plain.taken[cell] === TAKEN.ground && now.cells[cell] !== plain.cells[cell] && now.taken[cell] !== TAKEN.road)).toEqual([]);
        expect(marksIn(now), `${name} ${value}`).toEqual(marksIn(plain));
        // A school is clean as it is, and where it is calm.
        const isSoAnyway = kind === 'learning' && value < 0 && (name === 'grime' || name === 'disorder');
        expect(changedIn(plain, now), `${name} ${value}`).toBeGreaterThan(isSoAnyway ? 0.1 : 0.4);
        expect(changedIn(plain, now), `${name} ${value}`).toBeLessThan(0.75);
      }
    }
  });

  it('change the more the farther they are moved', () => {
    const plain = quarterOf({ kind: 'learning' });
    for (const name of ['disorder', 'grime', 'bustle'] as const) {
      const shares = [0.25, 0.5, 1].map(value => changedIn(plain, quarterOf({ kind: 'learning' }, [{ [name]: value }])));
      expect(shares[0], name).toBeGreaterThan(0.05);
      expect(shares[1], name).toBeGreaterThan(shares[0] + 0.05);
      expect(shares[2], name).toBeGreaterThan(shares[1] + 0.2);
    }
  });

  it('bring what they stand for', () => {
    const [plain, wild, dirty, rich] = [[], [{ disorder: 1 }], [{ grime: 1 }], [{ wealth: 1 }]].map(life => quarterOf({ kind: 'harbour' }, life));
    const isShack = isOf('city', { tone: 'dark', size: 'small' });
    expect(shareOf(wild, isShack)).toBeGreaterThan(shareOf(plain, isShack) + 0.1);
    const isPoor = isOf('city', { tone: 'dark' });
    expect(shareOf(rich, isPoor)).toBeLessThan(shareOf(plain, isPoor) - 0.03);
    const isWork = isOf('industry');
    expect(shareOf(dirty, isWork)).toBeGreaterThan(shareOf(plain, isWork) + 0.1);
    expect(shopsIn(quarterOf({ kind: 'harbour' }, [{ bustle: 1 }]))).toBeGreaterThan(2 * shopsIn(plain));
  });

  it('bring nothing that a kind has as much of anyway, and hardly anything to lawns, fields and ruins', () => {
    expect(changedIn(quarterOf({ kind: 'market' }), quarterOf({ kind: 'market' }, [{ bustle: 1 }]))).toBeLessThan(0.2);
    expect(changedIn(quarterOf({ kind: 'works' }), quarterOf({ kind: 'works' }, [{ grime: 1 }]))).toBeLessThan(0.3);
    for (const kind of ['gardens', 'farms', 'ruined'] as const) {
      const plain = quarterOf({ kind });
      for (const value of [-1, 1]) expect(changedIn(plain, quarterOf({ kind }, [{ bustle: value, disorder: value, grime: value }])), `${kind} ${value}`).toBeLessThan(0.15);
    }
  });

  it('bring no workshops and no shops to a zone for homes, but ruins', () => {
    const plain = quarterOf({ zone: 'homes' });
    const isRuin = isOf('ruins');
    expect(shareOf(quarterOf({ zone: 'homes' }, [{ grime: 1 }]), isOf('industry'))).toBe(0);
    expect(shopsIn(quarterOf({ zone: 'homes' }, [{ bustle: 1 }]))).toBe(0);
    expect(shareOf(quarterOf({ zone: 'homes' }, [{ disorder: 1 }]), isRuin)).toBeGreaterThan(shareOf(plain, isRuin) + 0.05);
  });

  it('bring as much disorder to the poor where there is less wealth too', () => {
    const isRuin = isOf('ruins');
    const [wild, both] = [[{ disorder: 1 }], [{ disorder: 1, wealth: -1 }]].map(life => shareOf(quarterOf({ kind: 'poor' }, life), isRuin));
    expect(wild).toBeGreaterThan(0.05);
    expect(both).toBeGreaterThan(0.8 * wild);
  });
});

describe('the homes of a city that goes by life', () => {
  interface Parts { readonly kind: string; readonly density?: string; readonly size?: string; readonly layout?: string; readonly tone?: string }
  const partsOf = (look: TerrainLook): Parts => (typeof look === 'string' ? { kind: look } : look as Parts);
  /** What stands in each cell of houses in the north east of some cities, where there is no river, or of a quarter for homes there. */
  const homesIn = (life: readonly TownLife[], zone?: 'homes', seeds: readonly number[] = [1, 2, 3]) => seeds.flatMap(seed => {
    const at = { x: 0.35, y: -0.35 };
    const { world, laid, houses, pointOf } = wardsOf({ life, ...(zone && { quarters: [{ at, size: 0.5, zone }] }) }, seed);
    return houses.filter(cell => farFrom(pointOf(cell), at) < 0.45).map(cell => partsOf(world.looks[laid.cells[cell]]));
  });
  const shareOf = (homes: readonly Parts[], is: (look: Parts) => boolean) => homes.filter(is).length / homes.length;
  const isVilla = ({ kind, size }: Parts) => kind === 'villas' && size !== 'small';
  /** Houses that stand alone, with the fields and the trees between them. */
  const isAlone = ({ kind, density, size }: Parts) => kind === 'town' || kind === 'villas' && size === 'small' || kind === 'city' && density === 'sparse' && size === undefined || ['farmland', 'grass', 'forest', 'barren'].includes(kind);
  const isGrand = ({ kind, tone }: Parts) => kind === 'city' && tone === 'pale';
  const isCrowded = (look: Parts) => look.kind === 'city' && !isAlone(look);
  const isNarrow = ({ kind, density }: Parts) => kind === 'city' && density === 'dense';
  const isSlum = ({ kind, tone }: Parts) => kind === 'city' && tone === 'dark';

  it.each([undefined, 'homes'] as const)('go by wealth and by crowding, in a quarter for them as by themselves: %s', zone => {
    const at = (wealth: number, crowding: number, more: TownLife = {}) => homesIn([{ wealth, crowding }, more], zone);
    expect(shareOf(at(1, -1), isVilla)).toBeGreaterThan(0.5);
    expect(shareOf(at(1, 1), isVilla)).toBeLessThan(0.05);
    expect(shareOf(at(1, 1), isGrand)).toBeGreaterThan(0.4);
    expect(shareOf(at(0, -1), isAlone)).toBeGreaterThan(0.35);
    expect(shareOf(at(0, 1), isCrowded)).toBeGreaterThan(0.8);
    expect(shareOf(at(-1, -1), look => isAlone(look) || isSlum(look))).toBeGreaterThan(0.7);
    expect(shareOf(at(-1, -1), isVilla)).toBeLessThan(0.05);
    expect(shareOf(at(-1, 1), isNarrow)).toBeGreaterThan(0.3);
    expect(shareOf(at(-1, 1, { disorder: 1 }), isSlum)).toBeGreaterThan(2 * shareOf(at(-1, 1), isSlum));
  });

  it('go over from one sort to the other little by little', () => {
    const shares = [-1, -0.5, 0, 0.5, 1].map(crowding => shareOf(homesIn([{ wealth: 1, crowding }], 'homes', SEEDS), isVilla));
    for (const [i, share] of shares.slice(1).entries()) expect(share).toBeLessThan(shares[i] + 0.02);
    expect(shares[2]).toBeGreaterThan(shares[4] + 0.1);
    expect(shares[2]).toBeLessThan(shares[0] - 0.1);
  });

  it('are nowhere small houses in even rows', () => {
    for (const kind of QUARTER_KINDS) {
      const { world, job } = wardsOf({ quarters: [{ at: { x: 0, y: 0 }, size: 0.5, kind }] });
      const small = [...new Set(furnished(job).cells)].map(look => partsOf(world.looks[look])).filter(look => look.kind === 'town');
      expect(small.filter(({ layout }) => layout !== 'scattered'), kind).toEqual([]);
    }
  });

  it('are villas in no city that does not go by life', () => {
    const { world, job } = wardsOf({ quarters: [{ at: { x: 0, y: 0 }, kind: 'fine' }] });
    expect([...furnished(job).cells].filter(look => partsOf(world.looks[look]).kind === 'villas')).toEqual([]);
  });
});

describe('a quarter with a `zone` or a `size`', () => {
  const KINDS: Readonly<Record<QuarterZone, readonly QuarterKind[]>> = {
    homes: ['fine', 'ordinary', 'old', 'poor'], mixed: ['ordinary', 'old', 'shops'], trade: ['shops', 'market', 'pleasure'], industry: ['works', 'station'], port: ['harbour'],
    campus: ['learning', 'temples'], civic: ['government'], green: ['gardens'], guard: ['military'], farms: ['farms'],
  };

  it('has the kinds of its zone, by what life is like there', () => {
    const found = (zone: QuarterZone, life: readonly TownLife[] = []) => {
      const { laid, houses } = wardsOf({ life, quarters: [{ at: { x: 0, y: 0 }, zone }] });
      return new Set(houses.map(cell => laid.quarterKindAt(cell)!));
    };
    for (const zone of QUARTER_ZONES) expect([...found(zone)].filter(kind => !KINDS[zone].includes(kind)), zone).toEqual([]);
    expect(found('homes', [{ wealth: 1, disorder: -1 }])).toContain('fine');
    expect(found('homes', [{ wealth: 1, disorder: -1 }])).not.toContain('poor');
    expect(found('homes', [{ wealth: -1, disorder: 1 }])).toContain('poor');
    expect(found('homes', [{ wealth: -1, disorder: 1 }])).not.toContain('fine');
  });

  it('goes as far as its size, before one without, and where there is none the town is as by itself', () => {
    const sized = [{ at: { x: 0.4, y: 0 }, size: 0.3, zone: 'campus' }, { at: { x: -0.3, y: 0 }, size: 0.25, kind: 'works' }, { at: { x: -0.1, y: 0 }, size: 0.25, kind: 'gardens' }] as const;
    const partsOf = (quarters: CloserTown['quarters']) => {
      const { laid, job, houses, pointOf } = wardsOf({ quarters });
      return houses.map(cell => { const place = laid.quarterAt(cell, laid.builtAt(cell)); return { at: pointOf(cell), kind: laid.quarterKindAt(cell), quarter: place < 0 ? -1 : job.quarters[place].quarter }; });
    };
    const [alone, withRest] = [partsOf(sized), partsOf([...sized, { at: { x: 0.9, y: 0.9 }, look: 'town' }])];
    for (const houses of [alone, withRest]) {
      const rest = houses === alone ? -1 : 3;
      let clear = 0;
      for (const { at, quarter } of houses) {
        const offs = sized.map(one => farFrom(one.at, at));
        // Borders go in and out, and the two in the west are 0.2 apart.
        if (sized.some(({ size }, i) => Math.abs(offs[i] - size) < 0.1) || Math.abs(offs[1] - offs[2]) < 0.1) continue;
        const inside = sized.flatMap(({ size }, i) => (offs[i] < size ? [i] : [])).sort((a, b) => offs[a] - offs[b]);
        expect(quarter).toBe(inside[0] ?? rest);
        clear++;
      }
      expect(clear).toBeGreaterThan(1000);
      for (const quarter of [0, 1, 2, rest]) expect(houses.filter(one => one.quarter === quarter).length).toBeGreaterThan(30);
      expect(houses.filter(({ kind, quarter }) => quarter === 1 && kind !== 'works' || quarter === 2 && kind !== 'gardens' || quarter === 3 && kind !== null || quarter === -1 && kind === null)).toEqual([]);
    }
  });

  it('makes what is around it more like itself, and nothing that is farther away', () => {
    const count = { changed: 0, clean: 0, cleanBefore: 0 };
    const isClean = (kind: QuarterKind | null) => kind !== null && ['fine', 'gardens', 'learning', 'temples'].includes(kind);
    for (const seed of SEEDS) {
      const at = { x: 0.5, y: 0 };
      const [plain, one] = [wardsOf({ life: [] }, seed), wardsOf({ quarters: [{ at, size: 0.1, kind: 'works' }] }, seed)];
      for (const [key, ward] of one.wards) {
        const before = plain.wards.get(key)!;
        const off = farFrom(ward.at, at);
        // Felt for 2.4 kilometres, and 1 is 5 of these.
        if (off > 0.5) expect(ward.kind, `${seed} ${key}`).toBe(before.kind);
        else if (off > 0.15) {
          count.changed += Number(ward.kind !== before.kind);
          count.clean += Number(isClean(ward.kind));
          count.cleanBefore += Number(isClean(before.kind));
        }
      }
    }
    expect(count.changed).toBeGreaterThan(10);
    expect(count.clean).toBeLessThan(count.cleanBefore);
  });

  it('has the same cells in `closerTown` as in the cells of a part', () => {
    for (const rest of [[], [{ at: { x: -0.6, y: -0.3 }, kind: 'old' }]] as const) {
      const world = closerWorld({ map, cellSize: 5, seed: 3, towns: [{ cell: SECOND, across: 8, quarters: [{ at: { x: 0.4, y: 0 }, size: 0.3, zone: 'trade' }, ...rest, { at: { x: 0.1, y: 0.3 }, size: 0.3, kind: 'harbour', by: 'river' }] }] });
      const town = world.townJob(0);
      const plan = closerTown(JSON.parse(JSON.stringify(town)) as typeof town);
      const laid = furnished(town.land);
      const told = new Map<string, number>(plan.insideByQuarter.flatMap(([row, west, east, quarter]) => Array.from({ length: east - west + 1 }, (_, i) => [`${west + i} ${row}`, quarter] as const)));
      const inside = plan.inside.flatMap(([row, west, east]) => Array.from({ length: east - west + 1 }, (_, i) => [west + i, row] as const));
      const counts = new Map<number, number>();
      for (const spot of inside) {
        const cell = laid.cellAt(spot)!;
        const one = town.land.quarters[laid.quarterAt(cell, laid.townAt(cell))] as JobQuarter | undefined;
        const quarter = told.get(spot.join(' ')) ?? -1;
        // Of those without a size the nearest is another one across water and walls, and it has the fields too that only walls are around.
        if (one?.far !== undefined || rest.length === 0) expect(quarter, spot.join(' ')).toBe(one?.quarter ?? -1);
        else expect(quarter, spot.join(' ')).toBe(1);
        counts.set(quarter, (counts.get(quarter) ?? 0) + 1);
      }
      expect([...counts.keys()].sort()).toEqual(rest.length > 0 ? [0, 1, 2] : [-1, 0, 1]);
      expect(Math.min(...counts.values())).toBeGreaterThan(50);
    }
  });

  it('takes nothing of a wall from the quarters of a town beside it', () => {
    const one = drawn(`
      g g g g g g g g g g g g g
      g # # # # # # # # # # # g
      g # c c c c # c c c c # g
      g # c c c c # c c c c # g
      g # c c c c # c c c c # g
      g # c c c c # c c c c # g
      g # # # # # # # # # # # g
      g g g g g g g g g g g g g`, LETTERS);
    const planWith = (size?: number) => closerTown(closerWorld({ map: one, cellSize: 5, seed: 1, towns: [
      { cell: 42, quarters: [{ at: { x: -0.5, y: 0 }, kind: 'old' }, { at: { x: 0.5, y: 0 }, kind: 'fine' }] }, { cell: 47, quarters: [{ at: { x: -0.9, y: 0 }, kind: 'works', size }] },
    ] }).townJob(0));
    expect(planWith(0.8).insideByQuarter).toEqual(planWith().insideByQuarter);
  });

  it('has the building of the kind that is in its middle', () => {
    const { world } = wardsOf({ quarters: [{ at: { x: -0.5, y: 0 }, size: 0.15, zone: 'guard' }] });
    const { quarters: [guard] } = closerTown(world.townJob(0));
    const laid = furnished(world.townJob(0).land);
    const around = [...laid.cells.keys()].filter(cell => farFrom(laid.grid.centres[cell], guard!.at) < 4).map(cell => world.looks[laid.cells[cell]]);
    expect(around).toContainEqual({ kind: 'structure', building: 'keep' });
  });

  it('has at its middle the building of the kind that its houses are there', () => {
    let count = 0;
    for (const seed of SEEDS) {
      const { laid, job } = wardsOf({ quarters: [[-0.5, -0.4], [0.5, -0.4], [0, 0.5]].map(([x, y]) => ({ at: { x, y }, zone: 'campus' as const })) }, seed);
      for (const quarter of job.quarters) {
        const cell = laid.cellAt(laid.crookedSpot(quarter.middle));
        if (cell === null || laid.builtAt(cell) !== quarter.town || job.quarters[laid.quarterAt(cell, quarter.town)] !== quarter) continue;
        expect(laid.mainKindOf(quarter)).toBe(laid.quarterKindAt(cell));
        count++;
      }
    }
    expect(count).toBeGreaterThan(12);
  });

  it('is there in a town too, where the rest stays as it is', () => {
    const place = map.cells.findIndex(look => map.looks[look] === 'town');
    const cellsWith = (town: Partial<CloserTown>) => {
      const world = closerWorld({ map, cellSize: 5, seed: 1, towns: [{ cell: place, ...town }] });
      const job: CloserJob = world.job(partAt(world, world.towns[0].middle, 30, 30));
      const laid = furnished(job);
      return [...laid.cells.keys()].map(cell => ({ look: JSON.stringify(world.looks[laid.cells[cell]]), isIn: laid.quarterAt(cell, laid.townAt(cell)) >= 0 }));
    };
    const plain = cellsWith({});
    expect(cellsWith({ life: [{ wealth: 1 }] })).toEqual(plain);
    const green = cellsWith({ quarters: [{ at: { x: 0.4, y: 0 }, size: 0.8, zone: 'green' }] });
    expect(green.filter(({ isIn }, cell) => isIn && green[cell].look !== plain[cell].look).length).toBeGreaterThan(3);
    expect(green.filter(({ look, isIn }, cell) => !isIn && look !== plain[cell].look)).toEqual([]);
  });
});

describe('what is said of life', () => {
  const wrong = (town: object, cell = SECOND) => () => closerWorld({ map, cellSize: 5, towns: [{ cell, ...town }] });
  const at = { x: 0, y: 0 };

  it('throws for what cannot be', () => {
    for (const value of [1.01, -2, NaN]) expect(wrong({ life: [{ grime: value }] })).toThrow(`\`grime\` is ${String(value)}; it takes a number from -1 to 1.`);
    expect(wrong({ life: [{ at, wealth: 1 }] })).toThrow('One of `life` has an `at` but no `size`');
    for (const none of [{}, { at: null }]) expect(wrong({ life: [{ ...none, size: 1, wealth: 1 }] })).toThrow('One of `life` has a `size` but no `at`');
    for (const size of [0, -1, NaN, Infinity]) expect(wrong({ life: [{ at, size, wealth: 1 }] })).toThrow(`\`size\` is ${size}; it takes a number above 0.`);
    expect(wrong({ life: [{ at: { x: NaN, y: 0 }, size: 1 }] })).toThrow('it takes two numbers');
    const grass = map.cells.findIndex(look => map.looks[look] === 'grass');
    for (const life of [[], [{ wealth: 1 }]]) expect(wrong({ life }, grass)).toThrow('where there is no settlement');
  });

  it('throws for a quarter that is more than one thing, for none that there is, or goes so far with no more than a look', () => {
    expect(wrong({ quarters: [{ at, zone: 'slum' }] })).toThrow('`zone` is "slum"; a quarter is for one of homes, mixed,');
    expect(wrong({ quarters: [{ at, zone: 'homes', look: 'town' }] })).toThrow('A quarter has the `zone` homes and a `look`; it takes one of them.');
    expect(wrong({ quarters: [{ at, zone: 'homes', kind: 'poor' }] })).toThrow('A quarter has the `kind` poor and the `zone` homes; it takes one of them.');
    for (const look of ['town', undefined]) expect(wrong({ quarters: [{ at, size: 1, look }] })).toThrow('A quarter has a `size`, but no `kind` and no `zone`');
    for (const size of [0, NaN]) expect(wrong({ quarters: [{ at, size, kind: 'poor' }] })).toThrow(`\`size\` is ${size}; it takes a number above 0.`);
  });
});
