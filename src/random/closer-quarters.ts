import type { QuarterKind } from '../quarter-kinds.js';
import { shared } from '../tile-values.js';
import type { Slot } from './closer-looks.js';

type Counts<T extends string> = readonly { readonly one: T; readonly upTo: number }[];

/** What stands out in a ward: a large building or none, in the middle of a `ground` that goes `far` kilometres from there, or of a pond in it. */
export interface Landmark {
  readonly building?: Slot;
  readonly ground: Slot;
  readonly far: number;
  readonly hasPond?: boolean;
}

/** What a kind of quarter is made of. */
export interface QuarterPlan {
  /** What its houses are, one for each ward: so many of so many wards. */
  readonly houses: Counts<Slot>;
  /** What is there in place of some houses, by the share of them. */
  readonly between: readonly { readonly slot: Slot; readonly upTo: number }[];
  /** The buildings that stand among them one by one, by the share of the houses that is one. */
  readonly among: readonly { readonly slot: Slot; readonly upTo: number }[];
  /** The landmarks of its wards, the first one that of the middle of the quarter: so many of so many wards, those left over without any. */
  readonly landmarks: readonly (Landmark & { readonly upTo: number })[];
}

/** So many of so many, as `chosen` takes them. */
export function counted<T extends string>(counts: Readonly<Partial<Record<T, number>>>): Counts<T> {
  return shared((Object.keys(counts) as T[]).map(one => ({ one })), Object.values<number>(counts as Record<T, number>));
}

/** The kilometres that a square, a lawn or a yard goes from its middle: a small one, one as usual, a wide one. */
const [SMALL, USUAL, WIDE] = [0.21, 0.28, 0.4];

export type Shares = Readonly<Partial<Record<Slot, number>>>;
/** The same for shares of all that there is. */
export function summed(shares: Shares): QuarterPlan['between'] {
  let sum = 0;
  return (Object.keys(shares) as Slot[]).map(slot => ({ slot, upTo: (sum += shares[slot]!) }));
}

function planOf(houses: Shares, { between = {}, among = {}, landmarks = [] }: { readonly between?: Shares; readonly among?: Shares; readonly landmarks?: readonly (Landmark & { readonly share: number })[] } = {}): QuarterPlan {
  let part = 0;
  return { houses: counted(houses), between: summed(between), among: summed(among), landmarks: landmarks.map(({ share, ...landmark }) => ({ ...landmark, upTo: (part += share) })) };
}

export const QUARTER_PLANS: Readonly<Record<QuarterKind, QuarterPlan>> = {
  fine: planOf({ gardens: 4, grand: 3 }, { between: { manor: 0.14, forest: 0.1, grass: 0.06 }, landmarks: [{ ground: 'grass', far: WIDE, hasPond: true, share: 0.5 }] }),
  ordinary: planOf({ city: 5, warm: 3, rows: 3, homes: 3, terraces: 2, slated: 2 }, { between: { grass: 0.03 }, landmarks: [{ ground: 'road', far: SMALL, share: 0.25 }] }),
  poor: planOf({ poorer: 3, dark: 4 }, { between: { barren: 0.07 } }),
  old: planOf({ lanes: 4, older: 1 }, { among: { tower: 0.015 }, landmarks: [{ building: 'tower', ground: 'road', far: SMALL, share: 0.4 }] }),
  shops: planOf({ grand: 3, terraces: 2 }, { among: { shop: 0.05, traders: 0.03 }, landmarks: [{ building: 'traders', ground: 'road', far: USUAL, share: 0.4 }, { building: 'monument', ground: 'road', far: USUAL, share: 0.3 }] }),
  market: planOf({ warm: 3, city: 2 }, { among: { market: 0.06, shop: 0.01 }, landmarks: [{ building: 'market', ground: 'road', far: USUAL, share: 0.8 }] }),
  pleasure: planOf({ warm: 2, slated: 1, grand: 1 }, { between: { grass: 0.05 }, among: { inn: 0.06, pavilion: 0.01 }, landmarks: [{ building: 'arena', ground: 'road', far: USUAL, share: 0.4 }, { building: 'pavilion', ground: 'grass', far: USUAL, share: 0.4 }] }),
  works: planOf({ works: 4, dark: 1 }, { between: { barren: 0.08 }, among: { factory: 0.02 }, landmarks: [{ building: 'factory', ground: 'barren', far: USUAL, share: 0.6 }] }),
  harbour: planOf({ rows: 2, dark: 2, older: 1 }, { among: { warehouse: 0.07, inn: 0.01 }, landmarks: [{ building: 'warehouse', ground: 'road', far: USUAL, share: 0.7 }] }),
  station: planOf({ rows: 3, city: 2 }, { among: { inn: 0.02, warehouse: 0.02, stable: 0.02 }, landmarks: [{ building: 'station', ground: 'road', far: WIDE, share: 0.6 }, { building: 'stable', ground: 'barren', far: USUAL, share: 0.4 }] }),
  government: planOf({ grand: 3, slated: 1 }, { between: { grass: 0.08 }, among: { townhall: 0.015 }, landmarks: [{ building: 'palace', ground: 'road', far: WIDE, share: 0.4 }, { building: 'townhall', ground: 'road', far: USUAL, share: 0.4 }] }),
  temples: planOf({ grand: 2, homes: 1, older: 1 }, { between: { grass: 0.1, forest: 0.06 }, landmarks: [{ building: 'temple', ground: 'grass', far: WIDE, share: 0.5 }, { building: 'cathedral', ground: 'grass', far: USUAL, share: 0.4 }] }),
  learning: planOf({ slated: 3, grand: 1 }, { between: { grass: 0.18, forest: 0.12 }, among: { library: 0.01 }, landmarks: [{ building: 'academy', ground: 'grass', far: WIDE, share: 0.6 }, { building: 'library', ground: 'road', far: USUAL, share: 0.4 }] }),
  military: planOf({ huts: 1 }, { between: { barren: 0.12 }, landmarks: [{ building: 'keep', ground: 'barren', far: WIDE, share: 0.3 }, { building: 'barracks', ground: 'barren', far: USUAL, share: 0.7 }] }),
  gardens: planOf({ grass: 1 }, { between: { forest: 0.34, gardens: 0.1, manor: 0.06 }, landmarks: [{ ground: 'grass', far: WIDE, hasPond: true, share: 0.6 }, { building: 'pavilion', ground: 'grass', far: USUAL, share: 0.4 }] }),
  farms: planOf({ farmland: 1 }, { between: { gardens: 0.22, grass: 0.2, forest: 0.08 }, landmarks: [{ building: 'mill', ground: 'grass', far: SMALL, share: 0.4 }] }),
  ruined: planOf({ ruins: 2, barren: 1 }, { between: { grass: 0.2, forest: 0.14, poorer: 0.12 } }),
};
