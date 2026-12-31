import { kindOf } from '../hex-map.js';
import type { KindLook, TerrainLook } from '../looks.js';
import { RING } from './closer-towns.js';

/** What a closer map makes of a look, by how far after it that is among the looks of the map: the look itself comes first. */
export const SLOT = {
  own: 0, road: 1, bridge: 2, large: 3,
  grass: 4, forest: 5, hills: 6, barren: 7, lake: 8, farmland: 9, city: 10, poorer: 11, older: 12, sized: 13, wall: 14, gate: 15,
  loose: 16, homes: 17, close: 18, town: 19, outlying: 20, manor: 21, works: 22,
} as const;
type Slot = keyof typeof SLOT;
const SLOTS = Object.keys(SLOT) as Slot[];
/** What the houses of a settlement are. */
export type Houses = 'city' | 'town';
/** How many of these there are of a look that is said of a town, but for {@link plainHouses}. */
const OF_TOWNS = 4;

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
      this.all.push(...madeOf(look).slice(0, plainHouses(look) ? SLOTS.length : OF_TOWNS));
    }
    return number;
  }
}

/** `look` and what is made of it, in the order of {@link SLOT}. */
function madeOf(look: TerrainLook): readonly TerrainLook[] {
  const parts = partsOf(look);
  const like = (other: KindLook): KindLook => (parts?.style ? { ...other, style: parts.style } : other);
  const city: KindLook = parts?.kind === 'city' || parts?.kind === 'town' ? { ...parts, kind: 'city' } : like({ kind: 'city' });
  const ringOf = (kind: 'wall' | 'gate') => (parts && RING.includes(kindOf(parts)) ? { ...parts, kind } : like({ kind }));
  const made: Readonly<Record<Exclude<Slot, 'own'>, KindLook>> = {
    road: like({ kind: 'road' }),
    bridge: like({ kind: 'bridge', ...(parts?.kind === 'track' && { size: 'small' }) }),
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
    loose: { ...city, density: 'sparse' },
    homes: { ...city, kind: 'town', land: 'own' },
    close: { ...city, kind: 'town', density: 'dense' },
    town: { ...city, kind: 'town' },
    outlying: { ...city, kind: 'town', density: 'sparse' },
    manor: like({ kind: 'manor' }),
    works: like({ kind: 'industry' }),
    sized: { ...(parts ?? { kind: 'structure' }), size: 'large' },
    wall: ringOf('wall'),
    gate: ringOf('gate'),
  };
  return SLOTS.map(slot => (slot === 'own' ? look : Object.keys(made[slot]).length === 1 ? made[slot].kind : made[slot]));
}

/** The look of a bridge in the style of `beside`, but for one with a style of its own. */
export function bridgeBeside(beside: TerrainLook, look: 'bridge' | KindLook): KindLook {
  const [own, style] = [typeof look === 'string' ? { kind: look } : look, partsOf(beside)?.style];
  return style && !own.style ? { ...own, style } : own;
}

/** What houses a look has that does not say how close they stand; null for any other. */
export function plainHouses(look: TerrainLook): Houses | null {
  const parts = partsOf(look);
  return parts && parts.density === undefined && (parts.kind === 'city' || parts.kind === 'town') ? parts.kind : null;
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
