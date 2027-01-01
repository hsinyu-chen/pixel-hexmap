import { centerAt, farFrom, type MapPoint } from '../hex-layout.js';
import { crossingsIn, middleOf, streetFor } from './closer-bridges.js';
import type { Laid } from './closer-cells.js';
import { TAKEN } from './closer-taken.js';
import { spotOf, type Spot } from './closer-drawn.js';
import { Ferries, type Ferry } from './closer-ferries.js';
import { groupsIn, putGroup } from './closer-groups.js';
import type { CloserJob, JobGroup, JobQuarter, Lever } from './closer-job.js';
import { lanesIn } from './closer-lanes.js';
import type { Slot } from './closer-looks.js';
import { bridgesFor, type BridgeWish } from './closer-named.js';
import { Stands, type Rows } from './closer-stands.js';
import type { Water } from './closer-towns.js';

/** How far around the middle of a quarter there are houses, beside how far the outermost ones of the town are. */
const AROUND_QUARTER = 0.3;
/** How far from the middle of a town the water is that something in it is put at, and how far a quarter there is from those before it where there is room, beside the same. */
const [AT_WATER, APART] = [1.5, 0.3];
/** How many cells from where it is to be a bridge outside of a town is at most. */
export const BRIDGE_REACH = 16;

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
  /** The look that is said of its bridges but the `crossings`; -1 for none. */
  readonly bridgeLook: number;
  readonly crossings: readonly (Place & { readonly look: number; readonly isFerry: boolean })[];
  readonly quarters: readonly (Place & Omit<JobQuarter, 'cell' | 'quarter' | 'town'>)[];
  /** What is said of life there; none where the wards go by how far out they are. */
  readonly life: readonly Lever[] | undefined;
  readonly grounds: readonly (Place & { readonly look: number; readonly middle: MapPoint; readonly far: number })[];
  /** Each with what is the same building in a group; null for none. */
  readonly buildings: readonly (Place & { readonly look: number; readonly slot: Slot | null })[];
  readonly spots: readonly Place[];
}

/** What a settlement has for what the settings say of it. */
export interface Work extends Pick<CloserJob, 'bridges' | 'unbridged' | 'landings' | 'crossings'> {
  /** Where houses are that the first map does not have. */
  readonly homes: Rows;
  readonly groups: readonly JobGroup[];
  readonly lanes: readonly Spot[];
  /** The quarters that have one in their middle. */
  readonly grouped: ReadonlySet<Place>;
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
  /** In a city that goes by what life is like there, which has groups of buildings and ferries that come of themselves, the look of these; null in any other settlement. */
  readonly ferryLook: number | null;
  /** How many metres a cell is across. */
  readonly meters: number;
  /** The land around with houses in further cells, and with the quarters where they are if that is known, and the number of the settlement there. */
  readonly layOut: (homes: Rows, found?: Work['found']) => { readonly laid: Laid; readonly town: number; readonly quarters: readonly JobQuarter[] };
}

export function workOn({ plans, isByWater, middle, radius, ferryLook, meters, layOut }: Site): Work {
  const isLived = ferryLook !== null;
  const found = new Map<Place, Spot | null>();
  const inOrder = plans.flatMap(plan => plan.quarters);
  /** Whether groups of buildings have to wait until it is known where the quarters are. */
  const isWaiting = isLived && inOrder.length > 0;
  let { laid, town, quarters: inJob } = layOut([], isLived && !isWaiting ? found : undefined);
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
  const settled = before.hasHouses ? quarters.filter(({ place }) => place.isIn).map(({ place, cell }) => ({ place, cell, homes: before.around(cell, AROUND_QUARTER * radius) })) : [];
  const homes = before.rowsOf([...new Set([...settled.flatMap(one => one.homes), ...isByWater ? before.toWater() : []])]);
  if (homes.length > 0 || isWaiting) ({ laid, town, quarters: inJob } = layOut(homes, isLived ? found : undefined));

  const wishOf = (at: number, place: Place) => ({ at, inland: withQuarter(at, place), by: place.by, isIn: place.isIn, isClose: closeFor(place) });
  const settleNamed = (stands: Stands, isThere: (place: Place) => boolean) => ({
    buildings: settle(plans.flatMap(plan => plan.buildings).filter(place => !isThere(place)), (at, place) => stands.building(wishOf(at, place))),
    spots: settle(plans.flatMap(plan => plan.spots), (at, place) => stands.spot(wishOf(at, place))),
  });
  // Where they are without any group is where a group makes room for them.
  const named = isLived ? settleNamed(new Stands({ ...laid, taken: laid.taken.slice() }, town), () => false) : null;
  const built = [...named?.buildings.map(({ place: { slot }, cell }) => ({ slot, cell })) ?? [], ...laid.buildings.flatMap(one => (one ? [{ slot: null, cell: one.cell }] : []))];
  const groups = named ? groupsIn(
    laid, town, inJob.map((quarter, i) => ({ ...quarter, heart: quarters.find(({ place }) => place === inOrder[i])?.cell ?? null })), built, named.spots.map(({ cell }) => cell),
  ) : [];
  const grouped = new Set<Place>(groups.flatMap(({ quarter }) => (quarter < 0 ? [] : [inOrder[quarter]])));
  const leaders = new Map(groups.flatMap(({ leader }) => (leader < 0 ? [] : [[named!.buildings[leader].place as Place, named!.buildings[leader].cell] as const])));
  const shut = new Set([...groups.flatMap(({ cells }) => cells), ...built.map(({ cell }) => cell)]);

  const isStreet = (cell: number) => laid.isInPart(cell) && laid.taken[cell] === TAKEN.road;
  const isBuilt = (cell: number) => laid.builtAt(cell) === town;
  const wayIn = { isStreet, isBuilt, isDry: (cell: number) => laid.isInPart(cell) && laid.isDry(cell) && !laid.walls.has(cell) && !shut.has(cell), isHome: (cell: number) => laid.taken[cell] === TAKEN.houses && isBuilt(cell) };
  const wanted = plans.flatMap(plan => plan.crossings).flatMap(place => {
    const at = cellOf(place);
    return at === null ? [] : [{ place, at }];
  });
  const wishFor = ({ place, at }: typeof wanted[number]): BridgeWish => ({ at, isClose: place.isIn ? closeFor(place) : (cell: number) => farFrom(centres[cell], centres[at]) <= BRIDGE_REACH });
  const isFirm = wanted.length > 0 || isLived ? new Stands(laid, town).isFirm : () => false;
  const byBridge = wanted.filter(({ place }) => !place.isFerry);
  const over = bridgesFor(laid, byBridge.map(wishFor), isFirm);
  const asked = byBridge.flatMap(({ place }, i) => (over[i] ? [{ place, bridge: over[i] }] : []));
  for (const { bridge } of asked) for (const cell of bridge.over) laid.taken[cell] = TAKEN.road;
  const { bridges, unbridged, ways, roads, bankAt } = town < 0 ? { bridges: [], unbridged: [], ways: [], roads: new Set<number>(), bankAt: () => null } : crossingsIn(
    laid, town, [...settled.filter(one => one.homes.length > 0 && !grouped.has(one.place)).map(({ cell }) => cell), ...groups.map(({ door }) => door)], asked.map(({ bridge }) => bridge), shut, plans.find(one => one.bridges !== undefined)?.bridges,
  );
  for (const spot of bridges) laid.taken[laid.cellAt(spot)!] = TAKEN.road;
  for (const spot of unbridged) laid.taken[laid.cellAt(spot)!] = TAKEN.river;
  for (const { group } of groups) putGroup(laid, group);
  for (const cell of leaders.values()) laid.taken[cell] = TAKEN.building;
  const known = laid.crossings();
  const said = plans.find(one => one.bridgeLook >= 0)?.bridgeLook;
  const sized = known.filter(one => one.over.some(cell => roads.has(cell)) && !one.over.some(cell => laid.bridges.has(cell)));
  // Streets along the river can keep a new one from being known by its roads.
  const unknown = ways.filter(way => !known.some(one => one.over.some(cell => way.over.includes(cell))));
  const others = said === undefined ? unknown : [...ways, ...sized];
  const crossings = [...asked.map(({ place, bridge }) => ({ bridge, look: place.look })), ...others.map(bridge => ({ bridge, look: said ?? -1 }))].map(({ bridge, look }) => ({ cells: bridge.over.map(laid.spotAt), look }));
  for (const { place, bridge } of asked) found.set(place, laid.spotAt(middleOf(bridge.over)));

  const byFerry = wanted.filter(({ place }) => place.isFerry);
  const landings: { readonly at: Spot; readonly look: number }[] = [];
  const streets: Spot[] = [];
  const besideBridge = new Set(byFerry.length === 0 && !isLived ? [] : [...laid.taken.keys()].filter(cell => laid.taken[cell] === TAKEN.road && laid.waterAt(cell) !== null).flatMap(cell => laid.grid.neighbours[cell]));
  /** Another street beside a bridge would make a fork of it, which is none. */
  const isClear = (cell: number) => isStreet(cell) || !besideBridge.has(cell);
  const land = ({ over, ends }: Ferry, look: number) => {
    landings.push(...over.map(cell => ({ at: laid.spotAt(cell), look })));
    for (const end of ends) {
      for (const cell of [end, ...streetFor(laid.grid, end, { ...wayIn, isDry: one => wayIn.isDry(one) && isClear(one) })]) {
        if (laid.taken[cell] === TAKEN.road) continue;
        laid.taken[cell] = TAKEN.road;
        streets.push(laid.spotAt(cell));
      }
    }
  };
  if (byFerry.length > 0 || isLived) {
    const ferries = new Ferries(laid, cell => isFirm(cell) && isClear(cell), new Set(unbridged.map(spot => laid.cellAt(spot)!)));
    byFerry.map(({ place, at }) => ({ place, ferry: ferries.near({ ...wishFor({ place, at }), by: place.by }) })).forEach(({ place, ferry }) => {
      if (!ferry) return;
      found.set(place, laid.spotAt(ferry.over[0]));
      land(ferry, place.look);
    });
    if (isLived) for (const ferry of ferries.further(cell => (shut.has(cell) ? null : bankAt(cell)), meters)) land(ferry, ferryLook);
  }
  const stands = new Stands(laid, town);
  settleNamed(stands, place => leaders.has(place));
  // One without water is a name on the land.
  settle(wanted.map(({ place }) => place).filter(place => !found.has(place)), (at, place) => stands.spot(wishOf(at, place)));
  const thingsAt = [...found.values()].map(spot => spot && laid.cellAt(spot)).filter(cell => cell !== null);
  // A bridge and a ferry go on to the street beside them, not to a lane.
  const kept = new Set([...thingsAt, ...besideBridge, ...landings.flatMap(({ at }) => laid.grid.neighbours[laid.cellAt(at)!])]);
  const lanes = isLived ? lanesIn(laid, town, middle, kept, meters) : [];
  return { bridges: [...bridges, ...streets], unbridged, landings, crossings, homes, groups: groups.map(({ group }) => group), lanes: lanes.map(laid.spotAt), grouped, found };
}
