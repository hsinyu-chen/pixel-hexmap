import { farFrom, type MapPoint } from '../hex-layout.js';
import type { QuarterKind } from '../quarter-kinds.js';
import { chosen } from '../tile-values.js';
import type { Chance } from './chance.js';
import type { Spot } from './closer-drawn.js';
import type { JobTown } from './closer-job.js';
import type { Houses, Slot } from './closer-looks.js';
import { QUARTER_PLANS, counted, type Landmark } from './closer-quarters.js';

/** Some of a city that looks alike: the houses that are nearer to its middle than to that of any other. */
export interface Ward {
  /** The same for one ward of one settlement. */
  readonly key: string;
  readonly middle: MapPoint;
  /** How far that is from the middle of the settlement: 1 is for one that the outermost houses are at the edge of. */
  readonly far: number;
  /** Even values from 0 to 1: for the kind of the ward, for its houses, and for its landmark. */
  readonly roll: number;
  readonly look: number;
  readonly mark: number;
  readonly isByWater: boolean;
}

/** Where a house is: the settlement by its number in the job, the point as if nothing were bent, and the column and the row on the closer map. */
export interface House {
  readonly town: number;
  readonly at: MapPoint;
  readonly spot: Spot;
  /** How far the rings of a town are off there, as a share of its size. */
  readonly off: number;
}

/** How many kilometres it is from the middle of a ward to the next in a row, how far apart the rows are beside that, and how far off each is at most. */
const [ACROSS, ROW, OFF] = [1, 0.86, 0.35];
/** How far it is from the middle of a ward to its edge, about, beside that. */
const TO_EDGE = 0.35;
/** How many cells of the closer map the chance goes on by from one ward to the next: those of two settlements are not the same. */
const STEP = 8;

/** How close the houses of settlements stand and what is between them, where nobody says so: by how far they are from the middle, and in a city by the ward that they are in. The same on every part of a map. */
export class Wards {
  private readonly wards = new Map<string, Ward>();
  private readonly across: number;
  private readonly rolls;

  /** @param cellSize How many kilometres a cell of the first map is across, and `by` how many cells of the closer one that is. */
  constructor(private readonly towns: readonly JobTown[], cellSize: number, private readonly by: number, chance: Chance, private readonly isByWater: (at: MapPoint) => boolean) {
    this.across = ACROSS / cellSize;
    this.rolls = { east: chance.rollsAt(), south: chance.rollsAt(), ward: chance.rollsAt(), house: chance.rollsAt(), look: chance.rollsAt(), mark: chance.rollsAt() };
  }

  /** What a house of a city or a town is that nothing is said of: by its ward, or in a town by how far out it is. */
  slotOf(house: House, houses: Houses): Slot {
    if (houses === 'city') return this.slotIn(kindOf(this.wardAt(house)), house);
    return inTown(this.farOf(house), this.rolls.house(...house.spot));
  }

  /** A value from 0 to 1 for a cell by its column and its row. */
  rollAt(spot: Spot): number {
    return this.rolls.house(...spot);
  }

  /** What it is in a quarter of a kind. */
  slotIn(kind: QuarterKind, house: House): Slot {
    const { houses, between } = QUARTER_PLANS[kind];
    const roll = this.rollAt(house.spot);
    return between.find(({ upTo }) => roll < upTo)?.slot ?? chosen(houses, this.wardAt(house).look).one;
  }

  /** What it is in a quarter of which only that is said: of no rich, poor or old one, and of no other kind. */
  plainSlotOf(house: House, houses: Houses): Slot {
    return houses === 'city' ? inPlainWard(this.wardAt(house)) : inPlainTown(this.farOf(house));
  }

  private farOf({ town, at, off }: House): number {
    const { middle, far } = this.towns[town];
    return farFrom(middle, at) / far + off;
  }

  wardAt({ town, at }: Pick<House, 'town' | 'at'>): Ward {
    const { middle } = this.towns[town];
    const row = Math.round((at.y - middle.y) / this.across / ROW);
    let [best, least] = [this.ward(town, 0, 0), Infinity];
    for (let j = row - 2; j <= row + 2; j++) {
      const col = Math.round((at.x - middle.x) / this.across - shift(j));
      for (let i = col - 2; i <= col + 2; i++) {
        const ward = this.ward(town, i, j);
        const far = farFrom(ward.middle, at);
        if (far < least) [best, least] = [ward, far];
      }
    }
    return best;
  }

  private ward(town: number, i: number, j: number): Ward {
    const key = `${town} ${i} ${j}`;
    let ward = this.wards.get(key);
    if (!ward) {
      const { middle, far, heart: [col, row] } = this.towns[town];
      const { by, across, rolls } = this;
      const at: Spot = [col * by + i * STEP, row * by + j * STEP];
      // The first is right in the middle.
      const off = (roll: number) => (i === 0 && j === 0 ? 0 : (roll - 0.5) * 2 * OFF);
      const here = { x: middle.x + (i + shift(j) + off(rolls.east(...at))) * across, y: middle.y + (j * ROW + off(rolls.south(...at))) * across };
      this.wards.set(key, ward = { key, middle: here, far: farFrom(middle, here) / Math.max(far - TO_EDGE * across, TO_EDGE * across), roll: rolls.ward(...at), look: rolls.look(...at), mark: rolls.mark(...at), isByWater: this.isByWater(here) });
    }
    return ward;
  }
}

/** The wards of a city that nothing is said of from its middle outward, those up to `to` of the way to its outermost houses, where 1 is: so many of so many are of a kind. */
const RINGS: readonly { readonly to: number; readonly kinds: ReturnType<typeof counted<QuarterKind>> }[] = [
  { to: 0.12, kinds: counted({ market: 1, shops: 1, government: 1 }) },
  { to: 0.5, kinds: counted({ old: 4, shops: 4, ordinary: 4, fine: 3, gardens: 2, temples: 2, market: 2, pleasure: 2, learning: 1, government: 1 }) },
  { to: 0.82, kinds: counted({ ordinary: 9, old: 3, poor: 3, fine: 2, gardens: 2, temples: 2, market: 2, pleasure: 2, shops: 1, learning: 1, military: 1 }) },
  { to: Infinity, kinds: counted({ ordinary: 6, poor: 5, farms: 5, gardens: 2, fine: 2, military: 1 }) },
];
/** From how far out on there is a harbour or a yard at the water, by the same, and the share of the wards there that are one. */
const [PORT, HARBOUR, WORKS] = [0.42, 0.25, 0.4];

/** What a ward is that nothing is said of. */
export function kindOf({ far, roll, isByWater }: Ward): QuarterKind {
  const isPort = isByWater && far > PORT;
  if (isPort && roll < WORKS) return roll < HARBOUR ? 'harbour' : 'works';
  return chosen(RINGS.find(({ to }) => far < to)!.kinds, isPort ? (roll - WORKS) / (1 - WORKS) : roll).one;
}

/** What stands out in a ward of a kind; null for nothing. */
export function landmarkOf(kind: QuarterKind, { mark }: Ward): Landmark | null {
  return QUARTER_PLANS[kind].landmarks.find(({ upTo }) => mark < upTo) ?? null;
}

function inPlainWard({ far, roll }: Ward): Slot {
  if (far > 0.85 && roll > 0.5) return 'homes';
  return roll < (far < 0.5 ? 0.7 : 0.4) ? 'city' : 'loose';
}

function inTown(far: number, roll: number): Slot {
  if (far < 0.4) return 'loose';
  return far > 0.68 && roll < 0.15 ? 'farmland' : inPlainTown(far);
}

function inPlainTown(far: number): Slot {
  return far < 0.68 ? 'close' : far < 0.95 ? 'town' : 'outlying';
}

/** Every other row of wards stands between those of the rows beside it. */
function shift(row: number): number {
  return row % 2 === 0 ? 0 : 0.5;
}
