import { farFrom, type MapPoint } from '../hex-layout.js';
import { QUARTER_ZONES, type QuarterKind, type QuarterZone } from '../quarter-kinds.js';
import { clamp, recalled } from '../tile-values.js';
import { Chance } from './chance.js';
import type { CloserJob, JobQuarter, Lever } from './closer-job.js';
import type { Slot } from './closer-looks.js';
import { QUARTER_PLANS, summed, type QuarterPlan, type Shares } from './closer-quarters.js';
import { instead, thirdOf, type Makeup, type Ward } from './closer-wards.js';

/** What life is like somewhere in a city, each from 0 to 1: what is there comes of these. */
export const LIFE = ['wealth', 'crowding', 'bustle', 'disorder', 'grime'] as const;
export type Life = Readonly<Record<typeof LIFE[number], number>>;

const life = (wealth: number, crowding: number, bustle: number, disorder: number, grime: number): Life => ({ wealth, crowding, bustle, disorder, grime });
/** What life is like in a quarter of each kind: a ward is of one that it is like, and a quarter that the settings have makes what is around it more like itself. */
const LIFE_OF: Readonly<Record<QuarterKind, Life>> = {
  government: life(0.85, 0.6, 0.6, 0.05, 0.1),
  fine: life(0.85, 0.25, 0.2, 0.15, 0.05),
  gardens: life(0.7, 0.05, 0.35, 0.2, 0),
  learning: life(0.65, 0.4, 0.25, 0.1, 0.05),
  temples: life(0.5, 0.4, 0.4, 0.15, 0.15),
  shops: life(0.65, 0.7, 0.75, 0.35, 0.2),
  market: life(0.45, 0.6, 0.95, 0.5, 0.3),
  pleasure: life(0.5, 0.6, 0.75, 0.75, 0.25),
  ordinary: life(0.45, 0.55, 0.4, 0.35, 0.3),
  old: life(0.25, 0.85, 0.45, 0.45, 0.5),
  poor: life(0.14, 0.65, 0.35, 0.75, 0.55),
  ruined: life(0.02, 0.3, 0.05, 0.95, 0.55),
  works: life(0.3, 0.5, 0.45, 0.45, 0.9),
  harbour: life(0.3, 0.55, 0.75, 0.6, 0.65),
  station: life(0.4, 0.5, 0.75, 0.45, 0.5),
  military: life(0.4, 0.35, 0.3, 0, 0.35),
  farms: life(0.3, 0.03, 0.1, 0.3, 0.15),
};
/** How much each counts in how like a kind somewhere is. */
const WEIGHTS = life(1.1, 0.8, 1.1, 1, 0.9);

/** What there is only here and there: of all wards `apart` kilometres around one alone can be it, by chance, and it is where life is no farther than `most` from that of the kind. */
const SEATS = {
  market: { apart: 1.7, most: 0.5 }, station: { apart: 2.6, most: 0.5 }, pleasure: { apart: 1.9, most: 0.55 }, learning: { apart: 2.1, most: 0.42 },
  temples: { apart: 1.9, most: 0.4 }, military: { apart: 2.4, most: 0.5 }, gardens: { apart: 1.5, most: 0.5 },
} as const satisfies Partial<Record<QuarterKind, { readonly apart: number; readonly most: number }>>;
const SEATED = Object.keys(SEATS) as (keyof typeof SEATS)[];
/** What a ward can be anywhere in a city. */
const ANYWHERE: readonly QuarterKind[] = ['fine', 'shops', 'ordinary', 'old', 'poor', 'ruined', 'works', ...SEATED];
/** From how far out on there is a harbour at the water, how like one that has to be, and from how far out on there are farms. */
const [PORT, MOST_PORT, FIELDS] = [0.3, 0.5, 0.9];

/** The kinds that each zone is made of. */
const ZONES: Readonly<Record<QuarterZone, readonly QuarterKind[]>> = {
  homes: ['fine', 'ordinary', 'old', 'poor'], mixed: ['ordinary', 'old', 'shops'], trade: ['shops', 'market', 'pleasure'], industry: ['works', 'station'], port: ['harbour'],
  campus: ['learning', 'temples'], civic: ['government'], green: ['gardens'], guard: ['military'], farms: ['farms'],
};
/** What stands among the homes where there is some bustle, and from how much on. */
const [SHOPS, BUSY] = [summed({ shop: 0.07, inn: 0.02, traders: 0.01 }), 0.45];

/** The wealth and the crowding that each sort of houses is for. */
const HOUSES: Partial<Record<Slot, readonly [wealth: number, crowding: number]>> = {
  villas: [0.85, 0.2], estates: [0.95, 0.15], parks: [0.75, 0.15], grand: [0.85, 0.65], avenues: [0.85, 0.7], slated: [0.65, 0.65],
  cottages: [0.5, 0.1], hamlets: [0.45, 0.15], loose: [0.55, 0.35], city: [0.42, 0.55], warm: [0.5, 0.55], gabled: [0.5, 0.75], rows: [0.35, 0.75],
  crofts: [0.2, 0.15], hovels: [0.1, 0.1], older: [0.3, 0.6], alleys: [0.3, 0.85], shacks: [0.12, 0.5], slums: [0.12, 0.8], blocks: [0.4, 0.45],
};
/** What houses there are in quarters of a kind, by the three sorts of wards, of which none is beside another of the same: what is in the list of a ward comes before the rest. Any other kind has those of its plan. */
const HOUSES_IN: Partial<Record<QuarterKind, readonly (readonly Slot[])[]>> = {
  fine: [['villas', 'grand'], ['parks', 'avenues', 'cottages'], ['estates', 'grand']],
  ordinary: [['cottages', 'gabled'], ['hamlets', 'warm', 'rows'], ['crofts', 'loose', 'city', 'grand']],
  poor: [['hovels', 'slums'], ['crofts', 'shacks'], ['hamlets', 'older']],
  old: [['alleys'], ['older'], ['rows']],
  shops: [['grand'], ['warm'], ['slated', 'avenues']],
  market: [['warm'], ['city'], ['rows']],
  harbour: [['rows'], ['slums'], ['older']],
  works: [['works'], ['works', 'slums'], ['works', 'rows']],
  station: [['rows'], ['city'], ['gabled']],
  learning: [['slated'], ['grand'], ['avenues']],
  temples: [['grand'], ['hamlets'], ['older']],
  military: [['blocks'], ['loose'], ['older']],
};
/** What is there in place of some houses of a sort that has room around each, and of what some kinds have in place of houses. Between any others there is what the plan of their kind has. */
const BETWEEN: Partial<Record<Slot, QuarterPlan['between']>> = {
  villas: summed({ forest: 0.06, grass: 0.05 }), estates: summed({ forest: 0.1, grass: 0.04 }), parks: summed({ forest: 0.12, grass: 0.06 }),
  cottages: summed({ forest: 0.05, farmland: 0.05, grass: 0.05 }), hamlets: summed({ forest: 0.1, farmland: 0.08, grass: 0.06 }),
  crofts: summed({ farmland: 0.17, grass: 0.14, barren: 0.07, forest: 0.04 }), hovels: summed({ barren: 0.24, farmland: 0.08, forest: 0.06 }),
  gabled: summed({ warm: 0.24, forest: 0.03, grass: 0.03 }), rows: summed({ city: 0.24, forest: 0.03, grass: 0.03 }), avenues: summed({ grand: 0.24, forest: 0.05, manor: 0.04, grass: 0.03 }),
  blocks: summed({ barren: 0.2, grass: 0.1, forest: 0.05 }), grass: summed({ forest: 0.34, parks: 0.12, manor: 0.04 }), farmland: summed({ hamlets: 0.2, grass: 0.2, forest: 0.08 }),
  ruins: summed({ grass: 0.2, forest: 0.14, hovels: 0.12 }), barren: summed({ grass: 0.2, forest: 0.14, hovels: 0.12 }),
};
/** How much worse than one of the ward's own list any other sort has to suit it, and how much is left to chance in that. */
const [OTHERS, CHANCE] = [0.18, 0.1];
/** How much more or less crowded it is here and there in a ward, and how many cells across the largest of such patches are: of two sorts that suit it about as well each has some of it, the more the better it suits. */
const [SWING, PATCH] = [0.25, 10];

/** How much of the whole range a lever at its end changes. */
const MOST = 0.5;
/** What a lever at its end brings to a quarter, where there is not as much, or as little, of that in one of its kind anyway, by the share of the houses: for wealth and crowding the houses of the quarter of homes that it would be, and for the others what is in place of some and what stands among them. */
const HOMES = 0.52;
const BROUGHT: Partial<Readonly<Record<typeof LIFE[number], Readonly<Record<'more' | 'less', { readonly houses: Shares; readonly among?: Shares }>>>>> = {
  bustle: { more: { houses: { warm: 0.46 }, among: { shop: 0.11, market: 0.06, inn: 0.04 } }, less: { houses: { hamlets: 0.34, grass: 0.1, farmland: 0.1 } } },
  disorder: { more: { houses: { shacks: 0.24, ruins: 0.18, barren: 0.12 } }, less: { houses: { blocks: 0.4, grass: 0.14 } } },
  grime: { more: { houses: { works: 0.42, barren: 0.12 }, among: { factory: 0.02 } }, less: { houses: { loose: 0.26, grass: 0.15, forest: 0.13 } } },
};
/** What has lawns, fields or ruins in place of houses, which none give way to. */
const WITHOUT_HOUSES: readonly QuarterKind[] = ['gardens', 'farms', 'ruined'];
/** How far past what it is in one of the kind a value has to be for all of that, and the most of its houses that give way: it is of its kind still. */
const [ENOUGH, MOST_BROUGHT] = [0.15, 0.65];
/** How many kilometres around a quarter is felt, and how much it counts right there beside what life is like without it. */
const [FELT, PULL] = [2.4, 2.5];
/** How many kilometres it is at most to a ward beside another. */
const BESIDE = 1.4;
/** How many cells the largest stretches of more or less wealth, bustle, disorder and grime are across. */
const MOODS = [30, 22, 26, 30] as const;

/** What levers bring to a ward: `homes` is the share of the houses that are those of homes, then come other `houses`, and what stands `among` them. */
interface Brought {
  readonly homes: number;
  readonly houses: QuarterPlan['between'];
  readonly among: QuarterPlan['among'];
}

/** The wards of cities by what life is like there. That goes by the ward itself and what the first map has beside it, by the levers and by the quarters that the settings have: another ward changes nothing in it. */
export class Lived implements Makeup {
  /** What life is like in a ward. */
  readonly lifeOf = recalled(Infinity, (ward: Ward) => this.lifeIn(ward));
  private readonly moods;
  private readonly seats;
  private readonly patches;
  private readonly sortsOf = recalled(Infinity, (ward: Ward) => recalled(Infinity, (kind: QuarterKind) => sortsIn(ward, kind, this.lifeOf(ward).wealth)));
  private readonly broughtOf = recalled(Infinity, (ward: Ward) => recalled(Infinity, (kind: QuarterKind) => this.broughtTo(ward, kind, false)));
  private readonly broughtHomeOf = recalled(Infinity, (ward: Ward) => recalled(Infinity, (kind: QuarterKind) => this.broughtTo(ward, kind, true)));
  private readonly ownKindOf = recalled(Infinity, (ward: Ward) => this.kindIn(ward));
  private readonly kindsInZones = new Map(QUARTER_ZONES.map(zone => [zone, recalled(Infinity, (ward: Ward) => this.kindAmong(ward, ZONES[zone]))]));

  /** @param near The wards whose middles are at most so many cells of the first map from that of one. */
  constructor(
    private readonly job: Pick<CloserJob, 'seed' | 'corner' | 'cellSize' | 'by' | 'towns' | 'quarters'>, private readonly near: (ward: Ward, far: number) => readonly Ward[], private readonly isByRoad: (at: MapPoint) => boolean,
  ) {
    const chance = new Chance(`${job.seed} life`, job.corner);
    this.moods = MOODS.map(size => chance.hills(size, 0));
    this.seats = SEATED.map(kind => ({ kind, ...SEATS[kind], rollOf: chance.rollsAt() }));
    this.patches = chance.hills(PATCH, 0);
  }

  kindOf(ward: Ward, zone?: QuarterZone): QuarterKind {
    return (zone ? this.kindsInZones.get(zone)! : this.ownKindOf)(ward);
  }

  slotOf(ward: Ward, kind: QuarterKind, at: MapPoint, roll: number, zone?: QuarterZone): Slot {
    const crowding = this.lifeOf(ward).crowding + this.patches(at) * SWING;
    const housesOf = (one: QuarterKind) => leastOf(this.sortsOf(ward)(one), sort => sort.off + farFrom({ x: sort.wealth, y: crowding * 0.8 }, { x: 0, y: sort.crowding * 0.8 })).slot;
    const slot = housesOf(kind);
    const { homes, houses } = this.broughtIn(ward, kind, zone);
    const brought = 1 - roll < homes ? housesOf(this.kindOf(ward, 'homes')) : instead(houses, 1 - roll - homes);
    return instead(BETWEEN[slot] ?? QUARTER_PLANS[kind].between, roll) ?? brought ?? slot;
  }

  amongOf(ward: Ward, kind: QuarterKind, zone?: QuarterZone): QuarterPlan['among'] {
    const hasShops = ZONES.homes.includes(kind) && (zone ? zone === 'mixed' : this.lifeOf(ward).bustle > BUSY);
    const own = hasShops ? SHOPS : QUARTER_PLANS[kind].among;
    const { among } = this.broughtIn(ward, kind, zone);
    const from = own.at(-1)?.upTo ?? 0;
    return among.length === 0 ? own : [...own, ...among.map(({ slot, upTo }) => ({ slot, upTo: from + upTo }))];
  }

  /** What the settings have in a town of which it is said what it is. */
  private saidIn(town: number): CloserJob['quarters'] {
    return this.job.quarters.filter(quarter => quarter.town === town && (quarter.kind !== null || quarter.zone !== undefined));
  }

  private kindIn(ward: Ward): QuarterKind {
    const { far, isByWater, place: [town, col, row] } = ward;
    if (col === 0 && row === 0 && !this.saidIn(town).some(({ kind, zone }) => kind === 'government' || zone === 'civic')) return 'government';
    if (isByWater && far > PORT && offFrom(this.lifeOf(ward), LIFE_OF.harbour) < MOST_PORT) return 'harbour';
    return this.kindAmong(ward, far > FIELDS ? [...ANYWHERE, 'farms'] : ANYWHERE);
  }

  /** The one of `kinds` that a ward is the place for, else the one that life there is the most like of those that there are more of. */
  private kindAmong(ward: Ward, kinds: readonly QuarterKind[]): QuarterKind {
    const own = this.lifeOf(ward);
    const seated = this.seats.filter(({ kind }) => kinds.includes(kind)).map(seat => ({ ...seat, over: offFrom(own, LIFE_OF[seat.kind]) - seat.most })).filter(({ over }) => over < 0).sort((a, b) => a.over - b.over)
      .find(({ apart, rollOf }) => this.near(ward, apart / this.job.cellSize).every(other => rollOf(...other.spot) < rollOf(...ward.spot)));
    return seated?.kind ?? likest(own, kinds);
  }

  private lifeIn(ward: Ward): Life {
    const usual = this.usualIn(ward);
    return lifeFrom(name => usual[name] + this.leversAt(ward, name) * MOST);
  }

  /** What the levers say of a value there, from -1 to 1. */
  private leversAt({ middle, place: [town] }: Ward, name: typeof LIFE[number]): number {
    return clamp((this.job.towns[town].life ?? []).reduce((sum, lever) => sum + (lever.by[name] ?? 0) * shareAt(lever, middle), 0), -1, 1);
  }

  /** What life is like with the quarters that the settings have. */
  private usualIn(ward: Ward): Life {
    const { middle, place: [town] } = ward;
    const own = this.untouched(ward);
    const pulls = this.saidIn(town).map(({ kind, zone, middle: at }) => {
      const near = Math.max(0, 1 - farFrom(at, middle) * this.job.cellSize / FELT);
      const kinds = kind ? [kind] : ZONES[zone!];
      // A zone changes nothing that one of its kinds has as it is.
      const to = lifeFrom(name => { const all = kinds.map(one => LIFE_OF[one][name]); return clamp(own[name], Math.min(...all), Math.max(...all)); });
      return { to, share: near * Math.sqrt(near) * PULL };
    });
    const all = pulls.reduce((sum, { share }) => sum + share, 1);
    return lifeFrom(name => pulls.reduce((sum, { to, share }) => sum + to[name] * share, own[name]) / all);
  }

  private broughtIn(ward: Ward, kind: QuarterKind, zone?: QuarterZone): Brought {
    return (zone === 'homes' ? this.broughtHomeOf : this.broughtOf)(ward)(kind);
  }

  /** What the levers bring to a ward in a quarter of a kind: to one that is meant for homes alone, `isForHomes`, neither works nor shops. */
  private broughtTo(ward: Ward, kind: QuarterKind, isForHomes: boolean): Brought {
    const levers = LIFE.map(name => {
      const lever = this.leversAt(ward, name);
      const past = Math.sign(lever) * (this.lifeOf(ward)[name] - LIFE_OF[kind][name]);
      return { name, side: lever > 0 ? 'more' : 'less', much: WITHOUT_HOUSES.includes(kind) ? 0 : Math.abs(lever) * clamp(past / ENOUGH, 0, 1) } as const;
    }).filter(({ much }) => much > 0);
    const sharesOf = (part: 'houses' | 'among') => {
      const shares: Partial<Record<Slot, number>> = {};
      for (const { name, side, much } of levers) {
        for (const [slot, share] of Object.entries(BROUGHT[name]?.[side][part] ?? {}) as [Slot, number][]) if (!isForHomes || slot !== 'works') shares[slot] = (shares[slot] ?? 0) + share * much;
      }
      return shares;
    };
    const houses = sharesOf('houses');
    // Homes of its own kind are nothing that would take the place of what the other levers bring.
    const homes = this.kindOf(ward, 'homes') === kind ? 0 : HOMES * Math.max(0, ...levers.filter(({ name }) => !BROUGHT[name]).map(({ much }) => much));
    const less = Math.min(1, MOST_BROUGHT / Object.values(houses).reduce((sum, share) => sum + share, homes));
    return {
      homes: homes * less, houses: summed(Object.fromEntries(Object.entries(houses).map(([slot, share]) => [slot, share * less]))), among: isForHomes ? [] : summed(sharesOf('among')),
    };
  }

  /** What life is like where nothing is said of it. */
  private untouched(ward: Ward): Life {
    const { far, middle } = ward;
    const { by, cellSize } = this.job;
    const [rich, busy, wild, dirty] = this.moods.map(at => at({ x: middle.x * by, y: middle.y * by }));
    const isPort = (one: Ward) => one.isByWater && one.far > PORT;
    const beside = this.near(ward, BESIDE / cellSize);
    const port = isPort(ward) ? 1 : 0.9 * beside.filter(isPort).length / Math.max(1, beside.length);
    const [inner, outer, road] = [1 - Math.min(1, far), Math.min(1, far), this.isByRoad(middle) ? 1 : 0];
    const grime = clamp(0.14 + 0.45 * port + (far > 0.5 ? 0.1 * road : 0) + 0.34 * dirty * (far > 0.3 ? 1 : 0.3) + 0.1 * outer, 0, 1);
    const wealth = clamp(0.44 + 0.2 * inner + 0.46 * rich - 0.45 * (grime - 0.2), 0, 1);
    const bustle = clamp(0.14 + 0.55 * inner + 0.24 * road + 0.15 * port + 0.3 * busy, 0, 1);
    return {
      wealth, bustle, grime,
      crowding: clamp(0.33 + 0.47 * inner - 0.34 * clamp((far - 0.85) / 0.55, 0, 1) + 0.25 * (bustle - 0.4) - 0.45 * (wealth - 0.5) * (1 - 0.6 * inner), 0, 1),
      disorder: clamp(0.42 + 0.34 * wild - 0.5 * (wealth - 0.5) + 0.2 * (bustle - 0.4) + 0.2 * (grime - 0.2) - 0.25 * inner * inner, 0, 1),
    };
  }
}

/** Whether there is only one ward of a kind here and there. */
export function isSeldom(kind: QuarterKind): boolean {
  return kind in SEATS;
}

/** The kinds that a quarter of the settings can have in it, whatever life is like there. */
export function mayBe({ kind, zone }: Pick<JobQuarter, 'kind' | 'zone'>): readonly QuarterKind[] {
  return kind ? [kind] : zone ? ZONES[zone] : [];
}

function lifeFrom(of: (name: typeof LIFE[number]) => number): Life {
  return Object.fromEntries(LIFE.map(name => [name, clamp(of(name), 0, 1)])) as Record<typeof LIFE[number], number>;
}

interface Sort {
  readonly slot: Slot;
  /** How much poorer or richer than a ward it is for, how crowded it is for, and what else speaks against it there. */
  readonly wealth: number;
  readonly crowding: number;
  readonly off: number;
}

/** What houses a ward of a kind can have, those on top that the wards beside it do not have there. */
function sortsIn(ward: Ward, kind: QuarterKind, wealth: number): readonly Sort[] {
  const lists = HOUSES_IN[kind] ?? QUARTER_PLANS[kind].houses.map(({ one }) => [one]);
  const own = lists[thirdOf(ward) % lists.length];
  return [...new Set(lists.flat())].map((slot, i) => {
    const [rich, crowding] = HOUSES[slot] ?? [0.5, 0.5];
    return { slot, wealth: wealth - rich, crowding, off: (own.includes(slot) ? 0 : OTHERS) + (ward.look * (i + 3) * 7.3) % 1 * CHANCE };
  });
}

/** How much of a lever is felt at a point: all of it in the inner half of its circle, less and less to the edge, none outside. */
function shareAt({ around }: Lever, at: MapPoint): number {
  if (!around) return 1;
  const near = clamp((1 - farFrom(around.middle, at) / around.far) * 2, 0, 1);
  return near * near * (3 - 2 * near);
}

function offFrom(one: Life, other: Life): number {
  return Math.sqrt(LIFE.reduce((sum, name) => { const off = (one[name] - other[name]) * WEIGHTS[name]; return sum + off * off; }, 0));
}

/** The one of `kinds` that life somewhere is the most like, but none that there is only here and there where they have another. */
function likest(own: Life, kinds: readonly QuarterKind[]): QuarterKind {
  const usual = kinds.filter(kind => !(kind in SEATS));
  return leastOf(usual.length > 0 ? usual : kinds, kind => offFrom(own, LIFE_OF[kind]));
}

export function leastOf<T>(items: readonly T[], of: (item: T) => number): T {
  return items.map(item => ({ item, value: of(item) })).reduce((best, one) => (one.value < best.value ? one : best)).item;
}
