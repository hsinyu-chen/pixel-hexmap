import { centerAt, farFrom, type GridSize, type MapPart, type MapPoint } from '../hex-layout.js';
import { UNSEEN, assertHexMap, assertPart, kindOf, type HexMap } from '../hex-map.js';
import type { KindLook, TerrainLook } from '../looks.js';
import { QUARTER_KINDS, QUARTER_ZONES, isQuarterKind, isQuarterZone, type QuarterKind, type QuarterZone } from '../quarter-kinds.js';
import type { TileParamValues } from '../tile-terms.js';
import { assertWhole, clamp, remembered } from '../tile-values.js';
import { MOST_OFF, TOWN_CELL, bendOf, closerBend, coarserBy, finerBy } from './closer-bend.js';
import { RAGGED, RIM, laidOut } from './closer-cells.js';
import { spotOf, type DrawnCurve, type Spot } from './closer-drawn.js';
import { VERSION, type CloserBend, type CloserJob, type JobQuarter, type Lever } from './closer-job.js';
import { FirstLand, terrainUnderBridges, withoutFerries } from './closer-land.js';
import { LIFE } from './closer-life.js';
import { WAY, curvesOf, linesOf, riversOf, type Curve } from './closer-lines.js';
import { CloserLooks, SLOT, buildingSlot, plainHouses, styledAs } from './closer-looks.js';
import { ALONE, RING, gatheringsOf, settlementsOf, type Gathering, type Kind, type Settlement, type Water } from './closer-towns.js';
import { assertPainting, listsOf, paintingsOn, placedPainting, type TownPainting } from './closer-painting.js';
import { shoresOf } from './closer-shore.js';
import { reachOf, type Slide } from './closer-slide.js';
import type { Rows } from './closer-stands.js';
import type { CloserTownJob } from './closer-town.js';
import { BRIDGE_REACH, workOn, type Place, type Plan, type Work } from './closer-work.js';
import { gridOf } from './grid.js';
import { assertSeed } from './settings.js';
import { framesIn, grownIn } from './stages.js';
import type { WorldFrame } from './world.js';

/** How many kilometres a cell of a closer map is across, or a little more or less where that goes into a cell of the first map a whole number of times. */
export const CLOSER_CELL = 0.15;
/** How many cells around a settlement are laid out with it, and how many more at most for what `towns` has outside of it. */
const [ROOM, MOST_ROOM] = [8, 100];
/** How far from the middle of the longest bridge its ends are, in cells. */
const HALF_BRIDGE = 5;
/** How far from a part the ends of a line can be that comes to it, in cells of the first map. */
const REACH = 2;
/** What `crossings` can be. */
const CROSSINGS: readonly Kind[] = ['bridge', 'ferry'];
const NO_WORK: Work = { bridges: [], unbridged: [], landings: [], crossings: [], homes: [], groups: [], lanes: [], grouped: new Set(), found: new Map() };
/** How far from its middle something is still in a town, beside how far its outermost houses are. */
const IN_TOWN = 1.3;
/** How many cells from its middle a group of buildings goes at most. */
const GROUP = 6;
/** Points around the middle of a cell that all of it is in between. */
const OUTLINE: readonly MapPoint[] = [[0, -0.75], [0.3, -0.55], [0.55, -0.37], [0.55, 0], [0.55, 0.37], [0.3, 0.55], [0, 0.75], [-0.3, 0.55], [-0.55, 0.37], [-0.55, 0], [-0.55, -0.37], [-0.3, -0.55]].map(([x, y]) => ({ x, y }));

/** Where something is in a town. */
export interface TownPlace {
  readonly at: MapPoint;
  /**
   * Puts it at the shore of the sea or a lake, or at a river, as near to `at` as there is one: for what is in a town, one that is at most 1.5 from the middle, and without one it is where it would be without this.
   * Buildings and spots in a town go along with the quarter that is nearest to them when that is in the town too and goes to a shore, but for those that find a shore by a `by` of their own.
   */
  readonly by?: Water;
}

/** A way over water that something is known of. */
export type CrossingLook = 'bridge' | 'ferry' | KindLook & { readonly kind: 'bridge' | 'ferry' };

/** What a quarter of a town is: its houses by their `look`, or all that there is by its `kind` or by the `zone` that it is meant for, the whole quarter or as far as `size` from its middle. */
type QuarterOf =
  | { readonly look?: TerrainLook; readonly kind?: undefined; readonly zone?: undefined; readonly size?: undefined }
  | { readonly kind: QuarterKind; readonly size?: number; readonly look?: undefined; readonly zone?: undefined }
  | { readonly zone: QuarterZone; readonly size?: number; readonly look?: undefined; readonly kind?: undefined };

/**
 * How life in a city is another one than it would be by itself: each of the five from -1 to 1, where 0 is as it is and 1 about half of all that it can be. It is so in all of the city, or as far as `size` from `at`, all of it
 * in the inner half of that circle and less and less to its edge.
 */
export type TownLife = {
  readonly wealth?: number;
  /** How close together people live. */
  readonly crowding?: number;
  /** How much goes on in the streets. */
  readonly bustle?: number;
  readonly disorder?: number;
  /** Smoke and dirt. */
  readonly grime?: number;
} & ({ readonly at: MapPoint; readonly size: number } | { readonly at?: undefined; readonly size?: undefined });

/** What a settlement has where, by how far that is from `cell`: 1 is as far as its outermost houses are from the middle, and east and south are more. One can have several of these, each from a cell of its own. A cell without a settlement can have `spots` alone, and 1 is a kilometre there. */
export interface CloserTown {
  /** A cell of the map in the settlement. */
  readonly cell: number;
  /**
   * How many kilometres its houses are across. Without it that is about one for each cell of `map` that they are, and never more than all of those. The first that says it for a settlement counts,
   * and for others too that are so close that there is no land between them.
   */
  readonly across?: number;
  /**
   * Its parts: each house is of the nearest one, and there are some around the middle of each that is less than 1.3 from that of the town. A castle that stands alone has none.
   * The houses are all as its `look` has them, but where that is a `city` or a `town` without a `density` some stand closer than others. Without a `look` they are as if there were no quarters.
   * One with a `size` has only what is that near to it, before those without one, and past it and where there is no other the town is as if there were no quarters.
   */
  readonly quarters?: readonly (TownPlace & QuarterOf)[];
  /**
   * What life is like in a `city`, which its wards, its houses and the quarters with a `zone` or a `kind` go by: levers that add up, up to 1 and down to -1. With this, if only an empty list, or with a quarter that has a `zone` or a `size`, the whole city goes by it; without any
   * its wards go by how far out they are.
   */
  readonly life?: readonly TownLife[];
  /** What is around it, each as far as `size` from its middle. */
  readonly grounds?: readonly { readonly at: MapPoint; readonly size: number; readonly look: TerrainLook }[];
  /** Its large buildings, a large `structure` each unless they have a look of their own. One in the town stands among its houses. */
  readonly buildings?: readonly (TownPlace & { readonly look?: TerrainLook })[];
  /** What only has a name there: nothing of the map is another for it. None is in water, and one in the town is beside houses. */
  readonly spots?: readonly TownPlace[];
  /**
   * The bridges and ferries that something is known of, for one in a town at most 1.5 from the middle, and for one outside at most some 2.4 kilometres from `at`.
   * A bridge goes over the river where that is nearest and there is room: where a road does so already within some 600 metres that is the one, and else there is a new one, with a street to it.
   * A ferry lands in the nearest water beside dry land, the one that it is `by` if there is some, and in a river wider than a cell on the far bank too, with a street to each. A bridge has no `by`.
   * One without water around is what a spot would be. They are in the style of the town without one of their own.
   */
  readonly crossings?: readonly (TownPlace & { readonly look: CrossingLook })[];
  /**
   * How many other bridges join the parts of it that a river goes between, those of the roads of the map among them, as far as there is room; with 0 every other road ends at the river. Without this it goes by how much of a river is in it, and the `crossings` there count too.
   * Only a `city` goes on across a river: what is a `town` on both sides is two of them. The first that says it for a settlement counts.
   */
  readonly bridges?: number;
  /** How large these others are, but for those that are bridges on the map itself; without it each goes by its road. The first that says it for a settlement counts. */
  readonly bridgeSize?: TileParamValues['size'];
  /**
   * Cells that somebody painted by hand, over all else that is there; where two paintings lie over each other, that of the later one of the `towns` is seen. Nothing else goes by it: `within` and `quarters` of `closerCells` are as without it, and `closerTown`
   * has the things in its `places` where these say, and tells all about them and the town by the land as it would be without it.
   */
  readonly painting?: TownPainting;
}

export interface CloserWorldSettings {
  /** A map without single houses. */
  readonly map: HexMap;
  /** How many kilometres a cell of `map` is across, from 0.6. */
  readonly cellSize: number;
  /** The same seed makes the same land. */
  readonly seed?: string | number;
  readonly towns?: readonly CloserTown[];
  /**
   * For a map that grew, all the frames that it had, as for `worldMap`, the last of them the one that this told with `map`: without them the land that was there
   * looks another way from close up.
   */
  readonly frame?: WorldFrame | readonly WorldFrame[];
}

/** All of a map as somebody sees it who is there. Its size is that of the closer map, on which points and cells are those of any map of that size. */
export interface CloserWorld extends GridSize {
  /** How many of its cells a cell of the first map is across. */
  readonly by: number;
  /** The looks that the cells of every part have the places of. */
  readonly looks: readonly TerrainLook[];
  /** For each of the `towns` where its middle is, and how many cells from there its outermost houses are: 1 in what the settings say. */
  readonly towns: readonly { readonly middle: MapPoint; readonly size: number }[];
  /** What `closerBend` has {@link closer}, {@link farther} and {@link straight} from, where the world itself is not, such as beside a worker that has it. */
  readonly bend: CloserBend;
  /** Where a point of the first map is on this one. */
  closer(point: MapPoint): MapPoint;
  /** Where a point of this one is on the first map. */
  farther(point: MapPoint): MapPoint;
  /** Where a point of this one would be on the first map with every settlement there in its real size, and at the shore where it was moved to that. From there to the same of the `middle` of a town is what `at` is in the settings, times its `size` over {@link by}. */
  straight(point: MapPoint): MapPoint;
  /** What `closerCells` makes a part from. Throws for one that is not all on the map. */
  job(part: MapPart): CloserJob;
  /** What `closerTown` tells about one of the `towns` from, by its place among them. */
  townJob(town: number): CloserTownJob;
}

/** A large building of a {@link CloserJob}, by the numbers of the world. */
type Building = CloserJob['buildings'][number];

/** A curve with the rectangle that it is in, as if nothing were bent and in cells of the first map, and on the closer map, which takes long to tell. */
interface PlacedCurve {
  readonly drawn: DrawnCurve;
  readonly flat: Extent;
  extent(): Extent;
}

/** A rectangle, of points or of cells by their columns and rows. */
interface Extent {
  readonly west: number;
  readonly north: number;
  readonly east: number;
  readonly south: number;
}

/**
 * A map of a country as somebody sees it who is there, with cells of {@link CLOSER_CELL} km: the same coasts, rivers and roads, settlements in
 * their real size, about a kilometre for a cell of the first map, with streets, walls, gates and bridges, and the woods, hills and fields that are too small for that. It is made part by part, each when it is asked for. Throws where the map has cells which
 * are as close already, or is a map with single houses.
 */
export function closerWorld({ map: given, cellSize, seed = 0, towns = [], frame }: CloserWorldSettings): CloserWorld {
  assertHexMap(given);
  const map = withoutFerries(given);
  if (!(cellSize >= 4 * CLOSER_CELL && cellSize < Infinity)) throw new Error(`\`cellSize\` is ${String(cellSize)}; there is a closer map from 0.6 km a cell.`);
  if (map.scale === 'village') throw new Error('A map with single houses has no closer one.');
  assertSeed(seed);
  assertTowns(towns, map);
  const by = Math.round(cellSize / CLOSER_CELL);
  const { x, y } = frame ? grownIn(framesIn(frame), map) : { x: 0, y: 0 };
  const grown = x > 0 || y > 0 ? { corner: { x: x * by, y: y * by } } : {};
  const size: GridSize = { cols: Math.ceil((map.cols + 0.5) * by), rows: Math.ceil((map.rows + 0.5) * by) };
  const first = gridOf(map);
  const looks = new CloserLooks(map.looks);
  const under = terrainUnderBridges(map);
  /** For each cell the number of the look that is there, of what is under a bridge. */
  const numbers = Array.from(under, look => (look === UNSEEN ? UNSEEN : looks.numberOf(look)));
  const lookOf = (cell: number) => numbers[cell];
  const [kinds, kindsUnder] = [map.cells, under].map(terrains => Array.from({ length: first.count }, (_, cell) => (terrains[cell] === UNSEEN ? null : kindOf(map.looks[terrains[cell]]))));
  const rivers = riversOf(first, kinds, kindsUnder);
  const settlements = settlementsOf(first, kinds, cell => rivers.has(cell));
  const lines = linesOf(first, kinds, kindsUnder, settlements, rivers);
  const land = new FirstLand(first, kindsUnder, settlements, lines.walls, cell => map.cells[cell] !== UNSEEN);
  /** How large settlements are beside what the map has them as, by their places, where that is said. */
  const sizes = new Map<number, number>();
  for (const { cell, across } of towns) {
    const town = settlements.of[cell];
    if (across !== undefined && town >= 0 && !sizes.has(town)) sizes.set(town, Math.min(1, across / (2 * settlements.all[town].houses * cellSize)));
  }
  const gatherings = gatheringsOf(settlements.all, Math.min(1, TOWN_CELL / cellSize), sizes).sort((a, b) => a.middle.y - b.middle.y || a.middle.x - b.middle.x);
  const curves = curvesOf(lines, first, kinds, settlements);
  const { towns: atWater, slides } = shoresOf(first, kindsUnder, settlements, gatherings, bendOf({ cellSize, by, seed, gatherings, slides: [], ...grown }).bend, curves.rivers.map(pointsOn), by);
  const bending: CloserBend = { cellSize, by, seed, gatherings, slides, ...grown };
  const { bend } = bendOf(bending);
  const placed = { rivers: placedOf(curves.rivers), walls: placedOf(curves.walls), roads: placedOf(curves.roads) };
  const moving = [...gatherings.map(gatheringExtent), ...slides.map(slideExtent)];
  const extents = first.centres.map((_, cell) => extentIn(cell));

  /** How far the houses of a settlement go in its real size, in cells of the first map. */
  const sizeOf = ({ houses, middle }: Pick<Settlement, 'houses' | 'middle'>) => houses * bend.scaleAt(middle);

  const plans = towns.map(({ cell, quarters = [], grounds = [], buildings = [], spots = [], crossings = [], bridges, bridgeSize, across, life, painting }): Plan => {
    const town = settlements.of[cell];
    if (town < 0 && (quarters.length > 0 || grounds.length > 0 || buildings.length > 0 || crossings.length > 0 || [bridges, bridgeSize, across, life, painting].some(said => said !== undefined))) throw new Error(`\`towns\` has the cell ${cell}, where there is no settlement: it can have \`spots\` alone.`);
    const isLived = life !== undefined || quarters.some(({ zone, size }) => zone !== undefined || size !== undefined);
    if (isLived) for (const one of settlements.all[town].cells) numbers[one] = looks.lived(map.looks[under[one]]);
    const middle = bend.gathered(first.centres[cell]);
    const unit = town < 0 ? 1 / cellSize : sizeOf(settlements.all[town]);
    const straightAt = ({ x, y }: MapPoint): MapPoint => ({ x: middle.x + x * unit, y: middle.y + y * unit });
    const placeFor = ({ at, by: water }: TownPlace): Place => ({ spot: spotOf(bend.crooked(straightAt(at))), by: water, isIn: town >= 0 && farFrom(at, { x: 0, y: 0 }) < IN_TOWN });
    const crossingOf = (look: CrossingLook) => looks.add(styledAs(map.looks[map.cells[cell]], look));
    return {
      cell, town, middle, unit, bridges,
      quarters: quarters.map(one => ({ ...placeFor(one), look: one.look === undefined ? -1 : looks.add(one.look), kind: one.kind ?? null, plain: one.look === undefined ? null : plainHouses(one.look), middle: straightAt(one.at), ...(one.zone !== undefined && { zone: one.zone }), ...(one.size !== undefined && { far: one.size * unit }) })),
      life: isLived ? (life ?? []).map(({ at, size, ...by }): Lever => ({ by, ...(at && { around: { middle: straightAt(at), far: size * unit } }) })) : undefined,
      grounds: grounds.map(({ at, look, size: far }) => ({ ...placeFor({ at }), middle: straightAt(at), far: far * unit, look: looks.add(look) })),
      buildings: buildings.map(one => ({ ...placeFor(one), look: one.look === undefined ? -1 : looks.add(one.look), slot: buildingSlot(one.look) })),
      spots: spots.map(placeFor),
      crossings: crossings.map(one => ({ ...placeFor(one), look: crossingOf(one.look), isFerry: kindOf(one.look) === 'ferry' })),
      bridgeLook: bridgeSize === undefined ? -1 : crossingOf({ kind: 'bridge', size: bridgeSize }),
    };
  });
  const middles = plans.map(({ middle }) => bend.crooked(middle));
  /** What is painted over each of the `towns`. */
  const paintings = towns.map(({ painting }, place) => painting && placedPainting(painting, middles[place], look => looks.painted(look)));
  const isBuiltOn = new Set(plans.filter(({ buildings }) => buildings.length > 0).map(({ town }) => town));
  const alone: readonly { readonly of: number; readonly building: Building }[] = [...kinds.keys()].filter(cell => ALONE.includes(kinds[cell]) && !isBuiltOn.has(settlements.of[cell]))
    .map(cell => ({ of: settlements.of[cell], building: { at: spotOf(bend.closer(first.centres[cell])), town: -1, look: lookOf(cell) + SLOT.sized } }));

  function placedOf(list: readonly Curve[]): readonly PlacedCurve[] {
    const gathered = list.map(({ from, over, to }) => [from, over, to].map(point => bend.gathered(point)));
    const extentAt = remembered((curve: number) => around(gathered[curve].map(point => bend.crooked(point))));
    const drawnOf = ({ from, over, to, source, more, bridge }: Curve): DrawnCurve => {
      const drawn = [from.x, from.y, over.x, over.y, to.x, to.y, source === null ? -1 : lookOf(source), more] as const;
      return bridge === undefined ? drawn : [...drawn, looks.numberOf(map.cells[bridge])];
    };
    return list.map((curve, i) => ({ drawn: drawnOf(curve), flat: around(gathered[i]), extent: () => extentAt(i) }));
  }

  /** Where a cell of the first map is with settlements in their real size, if nothing else were bent, in cells of that. */
  function gatheredExtent(cell: number): Extent {
    const { x, y } = first.centres[cell];
    const outline = OUTLINE.map(off => ({ x: x + off.x, y: y + off.y }));
    const extent = around(outline);
    return moving.some(other => areTouching(other, extent)) ? around(outline.map(point => bend.gathered(point))) : extent;
  }

  function extentIn(cell: number): Extent {
    const { x, y } = first.centres[cell];
    const [col, row] = [cell % first.cols, Math.floor(cell / first.cols)];
    if (col > 0 && row > 0 && col < first.cols - 1 && row < first.rows - 1) return gatheredExtent(cell);
    // What is off the map counts to the cell at its edge, however a settlement there moves it.
    const strip = { west: col === 0 ? -Infinity : x - 1, north: row === 0 ? -Infinity : y - 1, east: col === first.cols - 1 ? Infinity : x + 1, south: row === first.rows - 1 ? Infinity : y + 1 };
    return around([strip, ...moving.filter(extent => areTouching(extent, strip))].flatMap(cornersOf));
  }

  /** The part around cells of the first map, with the ones of some `kinds` beside them, where each goes as far as `extentOn` says. */
  function roomWith(cells: readonly number[], beside: readonly Kind[], extentOn: (cell: number) => Extent): MapPart {
    const { west, north, east, south } = around([...cells, ...cells.flatMap(cell => first.neighbours[cell]).filter(cell => beside.includes(kinds[cell]))].map(extentOn).flatMap(cornersOf));
    return partIn({ west: finerBy(by, west - MOST_OFF), north: finerBy(by, north - MOST_OFF), east: finerBy(by, east + MOST_OFF), south: finerBy(by, south + MOST_OFF) }, size);
  }
  /** The part around the houses of a settlement and the walls beside them, as if the map went on past its edge: how a part looks goes by this. */
  const roomOf = remembered((town: number): MapPart => roomWith(settlements.all[town].cells, RING, gatheredExtent));

  /** The part around a settlement, -1 for none, with what some of the settings say of it, but what is too far away. */
  function areaOf(town: number, own: readonly Plan[]): MapPart {
    if (own.length === 0) return roomOf(town);
    const [col, row] = spotOf(bend.crooked(own[0].middle));
    const room = town < 0 ? { west: col, north: row, east: col, south: row } : extentOf(roomOf(town));
    const most = wider(room, MOST_ROOM);
    const spots = own.flatMap(plan => [...plan.quarters, ...plan.grounds, ...plan.spots, ...plan.buildings, ...plan.crossings].map(({ spot }) => spot).concat(plan.crossings.filter(({ isIn }) => !isIn).flatMap(aroundBridge))).map(([x, y]) => ({ x: clamp(x, most.west, most.east), y: clamp(y, most.north, most.south) }));
    return partIn(around([...cornersOf(room), ...spots]), size);
  }
  /** The corners of where a bridge outside of a town can be; the rest of the way there is in the {@link ROOM} around. */
  function aroundBridge({ spot: [col, row] }: Place): readonly Spot[] {
    const far = BRIDGE_REACH - ROOM + HALF_BRIDGE;
    return [[col - far, row - far], [col + far, row + far]];
  }
  const plansOf = (town: number) => plans.filter(plan => plan.town === town);
  const areaAround = remembered((town: number): MapPart => areaOf(town, plansOf(town)));
  /** The same with all that the settlement takes up: the land inside its walls, and what counts to it past the edge of the map, also through a river or a road there. */
  const areaOfAll = (town: number): MapPart => {
    const own = [...kinds.keys()].filter(cell => settlements.of[cell] === town || settlements.walledIn[cell] === town);
    const { west, north, east, south } = around([areaAround(town), roomWith(own, [...RING, ...WAY, 'river'], cell => extents[cell])].map(extentOf).flatMap(cornersOf));
    return { west, north, cols: east - west, rows: south - north };
  };

  /** What is said of life in a settlement; undefined where its wards do not go by that. */
  function lifeOf(town: number): readonly Lever[] | undefined {
    const own = plansOf(town).flatMap(({ life }) => (life ? [life] : []));
    return own.length === 0 ? undefined : own.flat();
  }
  const isFelt = ({ around: circle }: Lever, flat: Extent) => !circle || areTouching(wider(around([circle.middle]), circle.far), flat);

  const meters = cellSize / by * 1000;
  /** What each settlement has for what the settings say. */
  const workOf = remembered((town: number): Work => {
    const own = plansOf(town);
    const { cells, houses, middle } = settlements.all[town];
    const isByWater = atWater.includes(town);
    // No river goes through the middle of a single cell of houses.
    const canHaveRiver = cells.length > 1 || own.some(({ bridges, bridgeLook }) => bridges !== undefined || bridgeLook >= 0);
    const { job, numberOf } = jobOf(areaAround(town), true);
    const number = numberOf(town);
    const life = lifeOf(town);
    const isLived = life !== undefined && job.towns[number].houses === 'city';
    if (!isByWater && !own.some(hasPlaces) && !(canHaveRiver && job.rivers.length > 0) && !isLived) return NO_WORK;
    const buildings = isLived ? alone.flatMap(one => (one.of === town ? [one.building] : [])) : [];
    return workOn({
      plans: own, isByWater, ferryLook: isLived ? homeLookOf(town) + SLOT.ferry : null, meters, middle: bend.closer(middle), radius: sizeOf({ houses, middle }) * by,
      layOut: (homes, found) => {
        const quarters = found ? quartersOf(own, numberOf, found) : [];
        const towns = found ? job.towns.map((one, i) => (i === number ? { ...one, life } : one)) : job.towns;
        return { laid: laidOut({ ...job, quarters, towns, buildings, homes: homes.length > 0 ? [homesOf(town, number, homes)] : [] }), town: number, quarters };
      },
    });
  });
  /** The same for one of the `towns` where no settlement is. */
  const workAt = remembered((place: number): Work => (hasPlaces(plans[place])
    ? workOn({ plans: [plans[place]], isByWater: false, ferryLook: null, meters, middle: bend.closer(first.centres[plans[place].cell]), radius: 0, layOut: () => ({ laid: laidOut(jobOf(areaOf(-1, [plans[place]]), true).job), town: -1, quarters: [] }) }) : NO_WORK));

  function homesOf(town: number, number: number, rows: Rows): CloserJob['homes'][number] {
    return { town: number, look: homeLookOf(town), rows };
  }

  /** The number of the look that the houses of a settlement are made from. */
  function homeLookOf(town: number): number {
    const { cells } = settlements.all[town];
    return lookOf(cells.find(cell => !ALONE.includes(kinds[cell])) ?? cells[0]);
  }

  /** Where the middle of a quarter is as if nothing were bent. */
  function middleOf(place: Plan['quarters'][number], found: Work['found']): MapPoint {
    const spot = found.get(place);
    return !spot || spot[0] === place.spot[0] && spot[1] === place.spot[1] ? place.middle : bend.straightened(centerAt(...spot));
  }

  /** The quarters of some of the settings for a job, in which the settlements have the numbers of `numberOf`. */
  function quartersOf(own: readonly Plan[], numberOf: (town: number) => number, found: Work['found'], grouped: Work['grouped'] = new Set()): readonly JobQuarter[] {
    return own.flatMap(({ cell, town, quarters }) => quarters.map((place, quarter) => {
      const { look, kind, plain, zone, far } = place;
      return { cell, quarter, town: numberOf(town), look, kind, plain, middle: middleOf(place, found), ...(zone && { zone }), ...(far !== undefined && { far }), ...(grouped.has(place) && { hasGroup: true }) };
    }));
  }

  /** The job for a part, bare of what the settlements have for what the settings say if it `isBare`, and the number that a settlement has in it. */
  function jobOf(part: MapPart, isBare = false): { readonly job: CloserJob; readonly numberOf: (town: number) => number } {
    const whole: Extent = { west: part.west - RIM, north: part.north - RIM - part.north % 2, east: part.west + part.cols + RIM, south: part.north + part.rows + RIM };
    /** The same in cells of the first map, with all that can be bent to there. */
    const flat = wider({ west: coarserBy(by, whole.west), north: coarserBy(by, whole.north), east: coarserBy(by, whole.east + 1), south: coarserBy(by, whole.south + 1) }, MOST_OFF);
    const isOn = ([col, row]: Spot) => col >= whole.west && row >= whole.north && col < whole.east && row < whole.south;
    const works = isBare ? [] : [...settlements.all.keys()].filter(town => areTouching(extentOf(areaAround(town)), whole)).map(town => ({ town, work: workOf(town) }));
    const buildings = isBare ? [] : [...plans.flatMap(({ town, buildings: own }) => own.flatMap((place): Building[] => {
      const at = works.find(one => one.town === town)?.work.found.get(place);
      return at === null ? [] : [{ at: at ?? place.spot, town: at ? null : town, look: place.look }];
    })), ...alone.map(({ building }) => building)].filter(({ at }) => isOn(at));
    const asked = [...extents.keys()].filter(cell => areTouching(extents[cell], flat)).map(land.askedFor);
    const cells = inOrder(asked.flatMap(one => one.cells));
    const ids = inOrder([...cells.flatMap(cell => [settlements.of[cell], settlements.walledIn[cell]]), ...buildings.map(({ town }) => town ?? -1), ...works.filter(({ work }) => work.homes.length > 0).map(({ town }) => town)]).filter(id => id >= 0);
    const numberOf = (town: number) => ids.indexOf(town);
    const lands = new Map(asked.flatMap(one => one.lands).map(one => [`${one[0]} ${one[1]}`, one]));
    const near = (list: readonly PlacedCurve[]) => list.filter(curve => areTouching(curve.flat, wider(flat, 1)) && areTouching(curve.extent(), wider(whole, by / 2))).map(({ drawn }) => drawn);
    const [rivers, walls, roads] = [near(placed.rivers), near(placed.walls), near(placed.roads)];
    const groups = works.flatMap(({ work }) => work.groups).filter(({ at: [col, row] }) => col >= whole.west - GROUP && row >= whole.north - GROUP && col < whole.east + GROUP && row < whole.south + GROUP);
    const lanes = works.flatMap(({ work }) => work.lanes).filter(isOn);
    const homes = works.map(({ town, work }) => homesOf(town, numberOf(town), work.homes.filter(([row, west, east]) => row >= whole.north && row < whole.south && east >= whole.west && west < whole.east))).filter(({ rows }) => rows.length > 0);
    const seen = inOrder([...cells.map(lookOf), ...[...rivers, ...walls, ...roads].map(([, , , , , , look]) => look), ...homes.map(({ look }) => look)]).filter(look => look >= 0);
    const job: CloserJob = {
      version: VERSION, west: part.west, north: part.north, cols: part.cols, rows: part.rows, seed, cellSize, by, ...grown, first: { cols: map.cols, rows: map.rows },
      cells: cells.map(cell => [cell, lookOf(cell), numberOf(settlements.of[cell]), numberOf(settlements.walledIn[cell]), land.traitsOf(cell)]),
      lands: [...lands.values()].map(([cell, inside, ...from]) => [cell, numberOf(inside), ...from]),
      kinds: seen.map(look => [look, kindOf(looks.all[look])]),
      towns: ids.map(id => ({ id, ...settlements.all[id] })).map(({ id, cells: all, middle, houses, heart }) => ({
        middle: bend.gathered(middle), far: sizeOf({ houses, middle }), heart: [heart % first.cols, Math.floor(heart / first.cols)],
        houses: all.some(cell => kinds[cell] === 'town') && !all.some(cell => kinds[cell] === 'city') ? 'town' : 'city',
        ...(!isBare && lifeOf(id) && { life: lifeOf(id)!.filter(lever => isFelt(lever, flat)) }),
      })),
      gatherings: gatherings.filter(gathering => areTouching(gatheringExtent(gathering), wider(flat, REACH))),
      slides: slides.filter(slide => areTouching(slideExtent(slide), wider(flat, REACH))),
      rivers, walls, roads, homes,
      bridges: works.flatMap(({ work }) => work.bridges).filter(isOn),
      unbridged: works.flatMap(({ work }) => work.unbridged).filter(isOn),
      landings: works.flatMap(({ work }) => work.landings).filter(({ at }) => isOn(at)),
      crossings: works.flatMap(({ work }) => work.crossings).map(({ cells: over, look }) => ({ cells: over.filter(isOn), look })).filter(one => one.cells.length > 0),
      quarters: isBare ? [] : plans.filter(({ town }) => ids.includes(town)).flatMap(plan => quartersOf([plan], numberOf, workOf(plan.town).found, workOf(plan.town).grouped)),
      grounds: plans.flatMap(({ grounds }) => grounds).filter(({ middle, far }) => areTouching(wider(around([middle]), far * (1 + 2 * RAGGED)), flat)).map(({ middle, far, look }) => ({ middle, far, look })),
      ...(groups.length > 0 && { groups }),
      ...(lanes.length > 0 && { lanes }),
      buildings: buildings.map(({ at, town, look }) => ({ at, town: town === null ? null : numberOf(town), look })),
    };
    return { job, numberOf };
  }

  return {
    ...size, by, looks: looks.all,
    towns: plans.map(({ unit }, place) => ({ middle: middles[place], size: unit * by })),
    bend: bending,
    ...closerBend(bending),
    job: part => {
      assertPart(part, size);
      const painted = paintingsOn(part, paintings.filter(painting => painting !== undefined));
      return { ...jobOf(part).job, ...(painted.length > 0 && { paintings: painted }) };
    },
    townJob: place => {
      const plan = plans[place] as Plan | undefined;
      if (!plan) throw new Error(`The town is ${place}; \`towns\` has ${plans.length}, counted from 0.`);
      const { cell, town, middle, unit } = plan;
      const { found } = town < 0 ? workAt(place) : workOf(town);
      const { job, numberOf } = jobOf(town < 0 ? areaOf(town, [plan]) : areaOfAll(town));
      const settledAt = ({ spot, by: water }: Place, at: Spot) => ({ asked: spot, at, ...(water && { by: water }) });
      const placesOf = (list: readonly Place[]) => list.map(one => {
        const at = found.get(one);
        return at === null || !isOnMap(one.spot) ? null : settledAt(one, at ?? one.spot);
      });
      const painting = paintings[place];
      const painted = painting && listsOf(painting.places, (spots, kind) => spots.map((at, i) => (at && isOnMap(at) ? settledAt(plan[kind][i], at) : null)));
      return { land: job, map: size, cell, town: numberOf(town), middle, unit, quarters: placesOf(plan.quarters), grounds: placesOf(plan.grounds), spots: placesOf(plan.spots), buildings: placesOf(plan.buildings), crossings: placesOf(plan.crossings), ...(painted && { painted }) };
    },
  };

  function isOnMap([col, row]: Spot): boolean {
    return col >= 0 && row >= 0 && col < size.cols && row < size.rows;
  }
}

/** Whether the settings have something in or around a town that needs a place there. */
function hasPlaces({ quarters, buildings, spots, crossings }: Plan): boolean {
  return quarters.length + buildings.length + spots.length + crossings.length > 0;
}

function gatheringExtent({ middle, outer }: Gathering): Extent {
  return wider(around([middle]), outer);
}

function slideExtent(slide: Slide): Extent {
  return wider(around([slide.middle]), reachOf(slide));
}

/** Some points of a curve, from one end to the other. */
function pointsOn({ from, over, to }: Curve): readonly MapPoint[] {
  return [0, 0.25, 0.5, 0.75, 1].map(t => {
    const [a, b, c] = [(1 - t) * (1 - t), 2 * t * (1 - t), t * t];
    return { x: a * from.x + b * over.x + c * to.x, y: a * from.y + b * over.y + c * to.y };
  });
}

function assertTowns(towns: readonly CloserTown[], map: GridSize): void {
  const assertSize = (size: number) => { if (!(size > 0 && size < Infinity)) throw new Error(`\`size\` is ${String(size)}; it takes a number above 0.`); };
  for (const { cell, quarters = [], grounds = [], buildings = [], spots = [], crossings = [], bridges = 0, across = 1, life = [], painting } of towns) {
    if (!Number.isInteger(cell) || cell < 0 || cell >= map.cols * map.rows) throw new Error(`\`towns\` has the cell ${cell}; the cells of the map go from 0 to ${map.cols * map.rows - 1}.`);
    for (const { at } of [...quarters, ...grounds, ...buildings, ...spots, ...crossings, ...life]) if (at && !Number.isFinite(at.x + at.y)) throw new Error(`\`at\` is ${JSON.stringify(at)}; it takes two numbers, \`x\` and \`y\`.`);
    for (const { kind, zone, look, size } of quarters) {
      if (kind !== undefined && !isQuarterKind(kind)) throw new Error(`\`kind\` is ${JSON.stringify(kind)}; a quarter is one of ${QUARTER_KINDS.join(', ')}.`);
      if (zone !== undefined && !isQuarterZone(zone)) throw new Error(`\`zone\` is ${JSON.stringify(zone)}; a quarter is for one of ${QUARTER_ZONES.join(', ')}.`);
      const said = [...kind === undefined ? [] : [`the \`kind\` ${String(kind)}`], ...zone === undefined ? [] : [`the \`zone\` ${String(zone)}`], ...look === undefined ? [] : ['a `look`']];
      if (said.length > 1) throw new Error(`A quarter has ${said.join(' and ')}; it takes one of them.`);
      if (size === undefined) continue;
      if (kind === undefined && zone === undefined) throw new Error('A quarter has a `size`, but no `kind` and no `zone`; only one of these goes so far and no farther.');
      assertSize(size);
    }
    for (const { at, size, ...by } of life) {
      if (!at !== (size === undefined)) throw new Error(`One of \`life\` has ${!at ? 'a `size` but no `at`' : 'an `at` but no `size`'}; it takes both, or neither for the whole town.`);
      if (size !== undefined) assertSize(size);
      for (const name of LIFE) if (by[name] !== undefined && !(by[name] >= -1 && by[name] <= 1)) throw new Error(`\`${name}\` is ${String(by[name])}; it takes a number from -1 to 1.`);
    }
    for (const { size } of grounds) assertSize(size);
    for (const { look } of crossings) if (!CROSSINGS.includes(kindOf(look))) throw new Error(`\`crossings\` has the look ${JSON.stringify(look)}; it takes a \`bridge\` or a \`ferry\`.`);
    assertWhole({ bridges }, 0);
    if (!(across > 0 && across < Infinity)) throw new Error(`\`across\` is ${String(across)}; it takes a number of kilometres above 0.`);
    if (painting) assertPainting(painting, { quarters, grounds, buildings, spots, crossings });
  }
}

/** The part of a map with all of an extent and some room around it, as far as the map goes. */
function partIn(extent: Extent, { cols, rows }: GridSize): MapPart {
  const { west, north, east, south } = wider(extent, ROOM);
  const [left, top] = [clamp(Math.floor(west), 0, cols - 1), clamp(Math.floor(north), 0, rows - 1)];
  return { west: left, north: top - top % 2, cols: clamp(Math.ceil(east), left + 1, cols) - left, rows: clamp(Math.ceil(south), top + 1, rows) - top + top % 2 };
}

function extentOf({ west, north, cols, rows }: MapPart): Extent {
  return { west, north, east: west + cols, south: north + rows };
}

function around(points: readonly MapPoint[]): Extent {
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  return { west: Math.min(...xs), north: Math.min(...ys), east: Math.max(...xs), south: Math.max(...ys) };
}

function cornersOf({ west, north, east, south }: Extent): readonly MapPoint[] {
  return [{ x: west, y: north }, { x: east, y: south }];
}

function wider({ west, north, east, south }: Extent, by: number): Extent {
  return { west: west - by, north: north - by, east: east + by, south: south + by };
}

function areTouching(one: Extent, other: Extent): boolean {
  return one.west <= other.east && one.east >= other.west && one.north <= other.south && one.south >= other.north;
}

/** Each of `numbers` once, from the least on. */
function inOrder(numbers: readonly number[]): readonly number[] {
  return [...new Set(numbers)].sort((a, b) => a - b);
}
