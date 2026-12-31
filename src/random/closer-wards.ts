import { farFrom, type MapPoint } from '../hex-layout.js';
import type { Chance } from './chance.js';
import type { Spot } from './closer-drawn.js';
import type { JobTown } from './closer-job.js';
import type { Houses, SLOT } from './closer-looks.js';

/** Some of a city that looks alike: the houses that are nearer to its middle than to that of any other. */
interface Ward {
  readonly middle: MapPoint;
  /** How far that is from the middle of the settlement: 1 is for one that the outermost houses are at the edge of. */
  readonly far: number;
  /** An even value from 0 to 1. */
  readonly roll: number;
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

type Slot = keyof typeof SLOT;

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
    this.rolls = { east: chance.rollsAt(), south: chance.rollsAt(), ward: chance.rollsAt(), house: chance.rollsAt() };
  }

  /** What a house of a city or a town is. One that `isPlain` is in a quarter of which only that is said: it is of no rich, poor or old one, and of no other kind. */
  slotOf(house: House, houses: Houses, isPlain: boolean): Slot {
    const { town, at, spot, off } = house;
    if (houses === 'city') return isPlain ? inPlainWard(this.wardAt(town, at)) : inWard(this.wardAt(town, at), this.rolls.house(...spot));
    const { middle, far: most } = this.towns[town];
    const far = farFrom(middle, at) / most + off;
    return isPlain ? inPlainTown(far) : inTown(far, this.rolls.house(...spot));
  }

  private wardAt(town: number, at: MapPoint): Ward {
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
      this.wards.set(key, ward = { middle: here, far: farFrom(middle, here) / Math.max(far - TO_EDGE * across, TO_EDGE * across), roll: rolls.ward(...at), isByWater: this.isByWater(here) });
    }
    return ward;
  }
}

/** Old and close in the middle, with workshops by the water, farther out grand houses among trees, and at the edge the poor and fields. `roll` is that of a house. */
function inWard({ far, roll: kind, isByWater }: Ward, roll: number): Slot {
  if (far < 0.28) return 'older';
  if (isByWater && kind < 0.35) return roll < 0.55 ? 'works' : 'poorer';
  if (kind < (far < 0.62 ? 0.3 : far < 0.85 ? 0.2 : 0)) return roll < 0.62 ? 'manor' : roll < 0.85 ? 'grass' : 'forest';
  if (far < 0.85) return kind < 0.6 ? 'city' : far < 0.62 ? 'older' : 'loose';
  if (kind < 0.4) return roll < 0.8 ? 'poorer' : 'barren';
  if (kind < 0.75) return roll < 0.12 ? 'grass' : 'homes';
  return roll < 0.35 ? 'homes' : roll < 0.6 ? 'grass' : 'farmland';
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
