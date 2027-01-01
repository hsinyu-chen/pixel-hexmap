import { kindOf } from '../hex-map.js';
import type { KindLook, TerrainLook } from '../looks.js';
import type { BuildingKind } from '../place-kinds.js';
import { RING } from './closer-towns.js';

/** What a closer map makes of a look, by how far after it that is among the looks of the map: the look itself comes first. */
export const SLOT = {
  own: 0, road: 1, bridge: 2, large: 3,
  grass: 4, forest: 5, hills: 6, barren: 7, lake: 8, farmland: 9, city: 10, poorer: 11, older: 12, sized: 13, wall: 14, gate: 15,
  loose: 16, homes: 17, close: 18, town: 19, outlying: 20, manor: 21, works: 22,
  slated: 23, grand: 24, warm: 25, dark: 26, rows: 27, terraces: 28, gardens: 29, huts: 30, ruins: 31,
  market: 32, traders: 33, monument: 34, tower: 35, inn: 36, arena: 37, pavilion: 38, factory: 39, warehouse: 40, palace: 41, townhall: 42, temple: 43, academy: 44, library: 45, keep: 46, barracks: 47, mill: 48,
  lanes: 49, jetty: 50, station: 51, stable: 52, shop: 53, cathedral: 54,
  ferry: 55, villas: 56, estates: 57, parks: 58, avenues: 59, gabled: 60, blocks: 61, cottages: 62, hamlets: 63, crofts: 64, hovels: 65, shacks: 66, slums: 67, alleys: 68, lane: 69,
} as const;
export type Slot = keyof typeof SLOT;
const SLOTS = Object.keys(SLOT) as Slot[];
/** How many of these there are of every look of the map: those after them are only of the looks of a city that goes by what life is like there. */
const OF_ALL = SLOT.ferry;
/** What the houses of a settlement are. */
export type Houses = 'city' | 'town';
/** The buildings among them. */
const BUILDINGS = [
  'market', 'traders', 'monument', 'tower', 'inn', 'arena', 'pavilion', 'factory', 'warehouse', 'palace', 'townhall', 'temple', 'academy', 'library', 'keep', 'barracks', 'mill', 'station', 'stable', 'shop', 'cathedral',
] as const satisfies readonly (Slot & BuildingKind)[];
/** Whether a slot is a large building. */
export function isBuilding(slot: Slot): boolean {
  return BUILDINGS.some(one => one === slot);
}
/** How many of these there are of a look that is said of a town, and of one of {@link plainHouses}. */
const [OF_TOWNS, OF_PLAIN] = [SLOT.grass, SLOT.manor];

/** The looks of a closer map: those of the first one with what is made of each, then those that are said of towns, then those that are only painted. A look keeps its number when it is drawn another way, and when others come after it. */
export class CloserLooks {
  readonly all: TerrainLook[] = [];
  /** By what it says, the first number that each look has. */
  private readonly numbers = new Map<string, number>();
  private readonly ofTowns = new Map<string, number>();
  private readonly ofLived = new Map<string, number>();

  constructor(looks: readonly TerrainLook[]) {
    for (const look of looks) this.push(madeOf(look).slice(0, OF_ALL));
  }

  /** The number of the look in `place` on the first map. */
  numberOf(place: number): number {
    return place * OF_ALL;
  }

  /** The number of a look that is said of a town, the same for all that say the same. */
  add(look: TerrainLook): number {
    return this.once(this.ofTowns, look, plainHouses(look) ? OF_PLAIN : OF_TOWNS);
  }

  /** The number of a look of the map in a city that goes by what life is like there, the same for all of these, with everything that is made of it. */
  lived(look: TerrainLook): number {
    return this.once(this.ofLived, look, SLOTS.length);
  }

  /** The number of a look that is painted over all else, with nothing made of it: that of the first one that says the same, or a new one. To be asked for after all that towns say, so that it moves no other. */
  painted(look: TerrainLook): number {
    const key = keyOf(look);
    if (!this.numbers.has(key)) this.push([look]);
    return this.numbers.get(key)!;
  }

  /** The number that `look` has among `numbers`, with so `many` of what is made of it: a new one the first time. */
  private once(numbers: Map<string, number>, look: TerrainLook, many: number): number {
    const key = keyOf(look);
    let number = numbers.get(key);
    if (number === undefined) {
      numbers.set(key, number = this.all.length);
      this.push(madeOf(look).slice(0, many));
    }
    return number;
  }

  private push(looks: readonly TerrainLook[]): void {
    for (const look of looks) {
      const key = keyOf(look);
      if (!this.numbers.has(key)) this.numbers.set(key, this.all.length);
      this.all.push(look);
    }
  }
}

/** `look` and what is made of it, in the order of {@link SLOT}. */
function madeOf(look: TerrainLook): readonly TerrainLook[] {
  const parts = partsOf(look);
  const like = (other: KindLook): KindLook => (parts?.style ? { ...other, style: parts.style } : other);
  const city: KindLook = parts?.kind === 'city' || parts?.kind === 'town' ? { ...parts, kind: 'city' } : like({ kind: 'city' });
  // Those of a large building are small, and so no walls of a town from far away.
  const ringOf = (kind: 'wall' | 'gate') => (parts && RING.includes(kindOf(parts)) ? { ...parts, kind } : like({ kind, size: 'small' }));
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
    slated: { ...city, tone: 'cold' },
    grand: { ...city, size: 'large', tone: 'pale' },
    warm: { ...city, tone: 'warm' },
    dark: { ...city, density: 'dense', size: 'small', tone: 'dark' },
    lanes: { ...city, density: 'dense', size: 'small', tone: 'cold' },
    jetty: like({ kind: 'ferry', size: 'small' }),
    rows: { ...city, size: 'large', layout: 'rows' },
    terraces: { ...city, kind: 'town', layout: 'rows', land: 'own' },
    gardens: { ...city, kind: 'town', size: 'large' },
    huts: { ...city, kind: 'town', layout: 'rows', tone: 'cold', land: 'own' },
    ruins: like({ kind: 'ruins' }),
    ...Object.fromEntries(BUILDINGS.map(building => [building, like({ kind: 'structure', building })])) as Record<typeof BUILDINGS[number], KindLook>,
    sized: { ...(parts ?? { kind: 'structure' }), size: 'large' },
    wall: ringOf('wall'),
    gate: ringOf('gate'),
    ferry: like({ kind: 'ferry' }),
    villas: like({ kind: 'villas' }),
    estates: like({ kind: 'villas', size: 'large' }),
    parks: like({ kind: 'villas', density: 'sparse' }),
    avenues: { ...city, size: 'large', layout: 'rows', tone: 'pale' },
    gabled: { ...city, layout: 'rows', tone: 'warm' },
    blocks: { ...city, layout: 'rows' },
    cottages: like({ kind: 'villas', density: 'sparse', size: 'small' }),
    hamlets: { ...city, kind: 'town', layout: 'scattered' },
    crofts: { ...city, kind: 'town', density: 'sparse', layout: 'scattered' },
    hovels: { ...city, kind: 'town', density: 'sparse', size: 'small', layout: 'scattered' },
    shacks: { ...city, density: 'sparse', size: 'small', layout: 'scattered', tone: 'dark' },
    slums: { ...city, density: 'dense', size: 'small', layout: 'scattered', tone: 'dark' },
    alleys: { ...city, density: 'dense', size: 'small', layout: 'scattered', tone: 'cold' },
    // Small, and so no road from far away.
    lane: like({ kind: 'track', size: 'small', width: 'narrow' }),
  };
  return SLOTS.map(slot => (slot === 'own' ? look : Object.keys(made[slot]).length === 1 ? made[slot].kind : made[slot]));
}

/** `look` in the style of `beside`, but for one with a style of its own. */
export function styledAs(beside: TerrainLook, look: 'bridge' | 'ferry' | KindLook): KindLook {
  const [own, style] = [typeof look === 'string' ? { kind: look } : look, partsOf(beside)?.style];
  return style && !own.style ? { ...own, style } : own;
}

/** The slot that looks the same as a large building does in the style of a town; null for none. */
export function buildingSlot(look: TerrainLook): Slot | null {
  const parts = partsOf(look);
  if (parts?.kind === 'manor') return 'manor';
  return BUILDINGS.find(one => parts?.kind === 'structure' && parts.building === one) ?? null;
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
