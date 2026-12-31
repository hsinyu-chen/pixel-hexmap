import { centerAt, farFrom, type MapPoint } from '../hex-layout.js';
import { crossingsIn, type Crossings } from './closer-bridges.js';
import { TAKEN, type Laid } from './closer-cells.js';
import { spotOf, type Spot } from './closer-drawn.js';
import type { JobQuarter } from './closer-job.js';
import { Stands, type Rows } from './closer-stands.js';
import type { Water } from './closer-towns.js';

/** How far around the middle of a quarter there are houses, beside how far the outermost ones of the town are. */
const AROUND_QUARTER = 0.3;
/** How far from the middle of a town the water is that something in it is put at, and how far a quarter there is from those before it where there is room, beside the same. */
const [AT_WATER, APART] = [1.5, 0.3];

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
  readonly quarters: readonly (Place & Pick<JobQuarter, 'look' | 'plain' | 'middle'>)[];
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
  /** Where its middle is on the closer map, and how far its outermost houses are from there, in cells of that. */
  readonly middle: MapPoint;
  readonly radius: number;
  /** The land around with houses in further cells, and the number of the settlement there. */
  readonly layOut: (homes: Rows) => { readonly laid: Laid; readonly town: number };
}

export function workOn({ plans, isByWater, middle, radius, layOut }: Site): Work {
  let { laid, town } = layOut([]);
  const found = new Map<Place, Spot | null>();
  const cellOf = ({ spot }: Place): number | null => {
    const cell = laid.cellAt(spot);
    return cell !== null && laid.isInPart(cell) ? cell : null;
  };
  /** The cells where some of the things are, those that are too far away left out. */
  const settle = <T extends Place>(places: readonly T[], find: (at: number, place: T) => number | null) => places.flatMap(place => {
    const at = cellOf(place);
    if (at === null) return [];
    const cell = find(at, place);
    found.set(place, cell === null ? null : laid.spotAt(cell));
    return cell === null ? [] : [{ place, cell }];
  });

  const { centres } = laid.grid;
  const closeFor = ({ isIn }: Place) => (cell: number) => !isIn || farFrom(centres[cell], middle) < AT_WATER * radius;

  const before = new Stands(laid, town);
  const settledAt: number[] = [];
  const inOrder = plans.flatMap(plan => plan.quarters);
  const wishAt = (at: number, place: Place) => ({ at, inland: at, by: place.by, isIn: false, isClose: closeFor(place) });
  const ashore = new Set<Place>(inOrder.filter(place => {
    const at = cellOf(place);
    return at !== null && before.shore(wishAt(at, place)) !== null;
  }));
  // What is at a shore has all of that to go to, and so leaves the others where they are.
  const inTurn = [...inOrder].sort((a, b) => Number(ashore.has(a)) - Number(ashore.has(b)));
  const quarters = settle(inTurn, (at, place) => {
    const wish = wishAt(at, place);
    const isApart = (cell: number) => settledAt.every(other => farFrom(centres[cell], centres[other]) > APART * radius);
    const cell = before.shore({ ...wish, isClose: one => wish.isClose(one) && isApart(one) }) ?? before.place(wish);
    if (cell !== null) settledAt.push(cell);
    return cell;
  }).sort((a, b) => inOrder.indexOf(a.place) - inOrder.indexOf(b.place));
  /** Where something is that should be at `at` if it goes along with its quarter, the one that was to be the nearest, to the water that this is at. */
  const withQuarter = (at: number, { spot, isIn }: Place): number => {
    if (!isIn || quarters.length === 0) return at;
    const own = centerAt(...spot);
    const said = ({ place }: typeof quarters[number]) => centerAt(...place.spot);
    const nearest = quarters.reduce((best, one) => (farFrom(said(one), own) < farFrom(said(best), own) ? one : best));
    // One outside of the town goes alone.
    if (!nearest.place.isIn || !ashore.has(nearest.place)) return at;
    const [from, to] = [said(nearest), centres[nearest.cell]];
    const cell = laid.cellAt(spotOf({ x: own.x + to.x - from.x, y: own.y + to.y - from.y }));
    return cell !== null && laid.isInPart(cell) ? cell : at;
  };
  const settled = before.hasHouses ? quarters.filter(({ place }) => place.isIn).map(({ cell }) => ({ cell, homes: before.around(cell, AROUND_QUARTER * radius) })) : [];
  const homes = before.rowsOf([...new Set([...settled.flatMap(one => one.homes), ...isByWater ? before.toWater() : []])]);
  if (homes.length > 0) ({ laid, town } = layOut(homes));

  const crossings = town < 0 ? { bridges: [], ferries: [] } : crossingsIn(laid, town, settled.filter(one => one.homes.length > 0).map(({ cell }) => cell), plans.find(({ bridges }) => bridges !== undefined)?.bridges);
  for (const spot of crossings.bridges) laid.taken[laid.cellAt(spot)!] = TAKEN.road;
  const stands = new Stands(laid, town);
  const wishOf = (at: number, place: Place) => ({ at, inland: withQuarter(at, place), by: place.by, isIn: place.isIn, isClose: closeFor(place) });
  settle(plans.flatMap(plan => plan.buildings), (at, place) => stands.building(wishOf(at, place)));
  settle(plans.flatMap(plan => plan.spots), (at, place) => stands.spot(wishOf(at, place)));
  return { ...crossings, homes, found };
}
