import type { MapPoint } from '../hex-layout.js';
import { crossingsIn, type Crossings } from './closer-bridges.js';
import { TAKEN, type Laid } from './closer-cells.js';
import type { Spot } from './closer-drawn.js';
import { Stands, type Rows } from './closer-stands.js';
import type { Water } from './closer-towns.js';

/** How far around the middle of a quarter there are houses, beside how far the outermost ones of the town are. */
const AROUND_QUARTER = 0.3;

/** Where the settings have something. */
export interface Place {
  readonly spot: Spot;
  readonly by: Water | undefined;
  /** Whether that is in a town, and not only near it. */
  readonly isIn: boolean;
}

/** One of the `towns` of the settings, on the closer map: `middle`, `unit` and `far` as if nothing were bent, in cells of the first one. */
export interface Plan {
  readonly cell: number;
  /** The settlement that it is about; -1 for none. */
  readonly town: number;
  readonly middle: MapPoint;
  /** How far its outermost houses are from there. */
  readonly unit: number;
  readonly bridges: number | undefined;
  readonly quarters: readonly (Place & { readonly look: number; readonly middle: MapPoint })[];
  readonly grounds: readonly (Place & { readonly look: number; readonly middle: MapPoint; readonly far: number })[];
  readonly buildings: readonly (Place & { readonly look: number })[];
  readonly spots: readonly Place[];
}

/** What a settlement has for what the settings say of it. */
export interface Work extends Crossings {
  /** Where houses are that the first map does not have. */
  readonly homes: Rows;
  /** Where each thing is; null for one that has no room, and none for one that is too far away to tell. */
  readonly found: ReadonlyMap<Place, Spot | null>;
}

interface Site {
  readonly plans: readonly Plan[];
  /** Whether the settlement is beside water. */
  readonly isByWater: boolean;
  /** How far its outermost houses are from its middle, in cells of the closer map. */
  readonly radius: number;
  /** The land around with houses in further cells, and the number of the settlement there. */
  readonly layOut: (homes: Rows) => { readonly laid: Laid; readonly town: number };
}

export function workOn({ plans, isByWater, radius, layOut }: Site): Work {
  let { laid, town } = layOut([]);
  const found = new Map<Place, Spot | null>();
  /** The cells where some of the things are, those that are too far away left out. */
  const settle = <T extends Place>(places: readonly T[], find: (at: number, place: T) => number | null) => places.flatMap(place => {
    const at = laid.cellAt(place.spot);
    if (at === null || !laid.isInPart(at)) return [];
    const cell = find(at, place);
    found.set(place, cell === null ? null : laid.spotAt(cell));
    return cell === null ? [] : [{ place, cell }];
  });

  const before = new Stands(laid, town);
  const quarters = settle(plans.flatMap(plan => plan.quarters), (at, { by }) => before.spot({ at, by, isIn: false }));
  const settled = before.hasHouses ? quarters.filter(({ place }) => place.isIn).map(({ cell }) => ({ cell, homes: before.around(cell, AROUND_QUARTER * radius) })) : [];
  const homes = before.rowsOf([...new Set([...settled.flatMap(one => one.homes), ...isByWater ? before.toWater() : []])]);
  if (homes.length > 0) ({ laid, town } = layOut(homes));

  const crossings = town < 0 ? { bridges: [], ferries: [] } : crossingsIn(laid, town, settled.filter(one => one.homes.length > 0).map(({ cell }) => cell), plans.find(({ bridges }) => bridges !== undefined)?.bridges);
  for (const spot of crossings.bridges) laid.taken[laid.cellAt(spot)!] = TAKEN.road;
  const stands = new Stands(laid, town);
  settle(plans.flatMap(plan => plan.buildings), (at, { by, isIn }) => stands.building({ at, by, isIn }));
  settle(plans.flatMap(plan => plan.spots), (at, { by, isIn }) => stands.spot({ at, by, isIn }));
  return { ...crossings, homes, found };
}
