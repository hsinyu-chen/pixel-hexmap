import type { KindLook, TerrainLook } from '../looks.js';
import { RING, type Kind } from './closer-towns.js';

/** What a closer map makes of a look, by how far after it that is among the looks of the map: the look itself comes first. */
export const SLOT = {
  own: 0, road: 1, large: 2,
  grass: 3, forest: 4, hills: 5, barren: 6, lake: 7, farmland: 8, city: 9, poorer: 10, older: 11, sized: 12, wall: 13, gate: 14,
} as const;
type Slot = keyof typeof SLOT;
const SLOTS = Object.keys(SLOT) as Slot[];
/** How many of these there are of a look that is only said of a town. */
const OF_TOWNS = 3;

/** The looks of a closer map: those of the first one with what is made of each, then those that are said of towns. A look keeps its number when it is drawn another way, and when others come after it. */
export class CloserLooks {
  readonly all: TerrainLook[];
  private readonly ofTowns = new Map<string, number>();

  constructor(looks: readonly TerrainLook[]) {
    this.all = looks.flatMap(look => madeOf(look));
  }

  /** The number of the look in `place` on the first map. */
  numberOf(place: number): number {
    return place * SLOTS.length;
  }

  /** The number of a look that is said of a town, the same for all that say the same. */
  add(look: TerrainLook): number {
    const key = keyOf(look);
    let number = this.ofTowns.get(key);
    if (number === undefined) {
      this.ofTowns.set(key, number = this.all.length);
      this.all.push(...madeOf(look).slice(0, OF_TOWNS));
    }
    return number;
  }
}

/** The kind of a look; null for one that is no kind of terrain. */
export function kindOf(look: TerrainLook): Kind {
  const kind = partsOf(look)?.kind ?? null;
  return kind === 'plain' ? null : kind;
}

/** `look` and what is made of it, in the order of {@link SLOT}. */
function madeOf(look: TerrainLook): readonly TerrainLook[] {
  const parts = partsOf(look);
  const like = (other: KindLook): KindLook => (parts?.style ? { ...other, style: parts.style } : other);
  const city = parts?.kind === 'city' ? parts : like({ kind: 'city' });
  const ringOf = (kind: 'wall' | 'gate') => (parts && RING.includes(kindOf(parts)) ? { ...parts, kind } : like({ kind }));
  const made: Readonly<Record<Exclude<Slot, 'own'>, KindLook>> = {
    road: like({ kind: 'road' }),
    large: like({ kind: 'structure', size: 'large' }),
    grass: like({ kind: 'grass' }),
    forest: like({ kind: 'forest' }),
    hills: like({ kind: 'hills' }),
    barren: like({ kind: 'barren' }),
    lake: like({ kind: 'lake' }),
    farmland: like({ kind: 'farmland' }),
    city,
    poorer: { ...city, kind: 'town', density: 'dense', land: 'own' },
    older: { ...city, density: 'dense' },
    sized: { ...(parts ?? { kind: 'structure' }), size: 'large' },
    wall: ringOf('wall'),
    gate: ringOf('gate'),
  };
  return SLOTS.map(slot => (slot === 'own' ? look : Object.keys(made[slot]).length === 1 ? made[slot].kind : made[slot]));
}

/** A look by its kind; null for a recipe. */
function partsOf(look: TerrainLook): KindLook | null {
  return typeof look === 'string' ? { kind: look } : look && 'kind' in look ? look : null;
}

/** The same for two looks that say the same. */
function keyOf(look: TerrainLook): string {
  const parts = partsOf(look);
  return JSON.stringify(parts ? Object.entries(parts).sort(([a], [b]) => (a < b ? -1 : 1)) : look ?? null);
}
