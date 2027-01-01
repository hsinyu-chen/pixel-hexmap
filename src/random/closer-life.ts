import { farFrom, type MapPoint } from '../hex-layout.js';
import { QUARTER_ZONES, type QuarterKind, type QuarterZone } from '../quarter-kinds.js';
import { clamp, recalled } from '../tile-values.js';
import { Chance } from './chance.js';
import type { CloserJob, JobQuarter, Lever } from './closer-job.js';
import type { Slot } from './closer-looks.js';
import { QUARTER_PLANS, summed, type QuarterPlan } from './closer-quarters.js';
import { thirdOf, type Makeup, type Ward } from './closer-wards.js';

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
  old: life(0.35, 0.85, 0.45, 0.5, 0.5),
  poor: life(0.14, 0.7, 0.35, 0.7, 0.55),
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

/** The wealth and the crowding that the houses of a quarter are for. */
const HOUSES: Partial<Record<Slot, readonly [wealth: number, crowding: number]>> = {
  gardens: [0.85, 0.15], outlying: [0.8, 0.05], grand: [0.8, 0.55], slated: [0.65, 0.6], homes: [0.55, 0.3], loose: [0.6, 0.35], close: [0.4, 0.35], warm: [0.5, 0.5], terraces: [0.5, 0.7], city: [0.42, 0.55], rows: [0.35, 0.75], older: [0.3, 0.6], lanes: [0.35, 0.85], dark: [0.22, 0.7], poorer: [0.12, 0.45],
};
/** What houses there are in quarters of a kind, by the three sorts of wards, of which none is beside another of the same: small ones stand in one of them, so that they are never all there is far around. Any other kind has those of its plan. */
const HOUSES_IN: Partial<Record<QuarterKind, readonly (readonly Slot[])[]>> = {
  fine: [['gardens'], ['grand'], ['outlying', 'loose']],
  ordinary: [['homes', 'terraces'], ['warm', 'rows', 'close'], ['city', 'slated', 'loose']],
  poor: [['dark'], ['poorer'], ['older']],
  old: [['lanes'], ['older'], ['rows']],
  shops: [['grand'], ['warm'], ['slated']],
  market: [['warm'], ['city'], ['rows']],
  works: [['works'], ['works', 'dark'], ['works', 'rows']],
  station: [['rows'], ['city'], ['terraces']],
  learning: [['slated'], ['grand'], ['terraces']],
};
/** How much worse than the best the houses of a ward can suit it, so that it has others than those beside it, and how much is left to chance in that. */
const [WORSE, CHANCE] = [0.3, 0.2];
/** There is a second sort of houses where hills and hollows of so many cells across are over this. */
const [PATCH, OVER] = [10, 0.3];

/** How much of the whole range a lever at its end changes. */
const MOST = 0.5;
/** How many kilometres around a quarter is felt, and how much it counts right there beside what life is like without it. */
const [FELT, PULL] = [2.4, 2.5];
/** How many kilometres it is at most to a ward beside another. */
const BESIDE = 1.4;
/** How many cells the largest stretches of more or less wealth, bustle, disorder and grime are across. */
const MOODS = [30, 22, 26, 30] as const;

/** The wards of cities by what life is like there. That goes by the ward itself and what the first map has beside it, by the levers and by the quarters that the settings have: another ward changes nothing in it. */
export class Lived implements Makeup {
  /** What life is like in a ward. */
  readonly lifeOf = recalled(Infinity, (ward: Ward) => this.lifeIn(ward));
  private readonly moods;
  private readonly seats;
  private readonly patches;
  private readonly sortsOf = recalled(Infinity, (ward: Ward) => recalled(Infinity, (kind: QuarterKind) => this.sortsIn(ward, kind)));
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

  housesOf(ward: Ward, kind: QuarterKind, at: MapPoint): Slot {
    const [first, second] = this.sortsOf(ward)(kind);
    return first !== second && this.patches(at) > OVER ? second : first;
  }

  amongOf(ward: Ward, kind: QuarterKind, zone?: QuarterZone): QuarterPlan['among'] {
    const hasShops = ZONES.homes.includes(kind) && (zone ? zone === 'mixed' : this.lifeOf(ward).bustle > BUSY);
    return hasShops ? SHOPS : QUARTER_PLANS[kind].among;
  }

  /** The sort that most houses of a kind are of in a ward, another one than in the wards beside it where more than one suits it, and the one that the others are of. */
  private sortsIn(ward: Ward, kind: QuarterKind): readonly [first: Slot, second: Slot] {
    const { wealth, crowding } = this.lifeOf(ward);
    const sorts = HOUSES_IN[kind] ?? QUARTER_PLANS[kind].houses.map(({ one }) => [one]);
    const all = [...new Set(sorts.flat())];
    const offs = new Map(all.map(slot => {
      const [rich, close] = HOUSES[slot] ?? [0.5, 0.5];
      return [slot, farFrom({ x: wealth, y: crowding * 0.8 }, { x: rich, y: close * 0.8 })];
    }));
    const least = Math.min(...offs.values());
    const fit = all.filter(slot => offs.get(slot)! <= least + WORSE);
    const suiting = (slots: readonly Slot[]) => leastOf(slots, slot => offs.get(slot)! + (ward.look * (all.indexOf(slot) + 3) * 7.3) % 1 * CHANCE);
    const own = sorts[thirdOf(ward) % sorts.length].filter(slot => fit.includes(slot));
    const first = suiting(own.length > 0 ? own : fit);
    const others = fit.filter(slot => slot !== first);
    return [first, others.length > 0 ? suiting(others) : first];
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
    const { middle, place: [town] } = ward;
    const { towns, cellSize } = this.job;
    const levers = towns[town].life ?? [];
    const own = this.untouched(ward);
    const changed = lifeFrom(name => own[name] + clamp(levers.reduce((sum, lever) => sum + (lever.by[name] ?? 0) * shareAt(lever, middle), 0), -1, 1) * MOST);
    const pulls = this.saidIn(town).map(({ kind, zone, middle: at }) => {
      const near = Math.max(0, 1 - farFrom(at, middle) * cellSize / FELT);
      return { to: LIFE_OF[kind ?? likest(changed, ZONES[zone!])], share: near * Math.sqrt(near) * PULL };
    });
    const all = pulls.reduce((sum, { share }) => sum + share, 1);
    return lifeFrom(name => pulls.reduce((sum, { to, share }) => sum + to[name] * share, changed[name]) / all);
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
