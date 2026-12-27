import type { GridSize, MapPart, MapPoint } from '../hex-layout.js';
import { UNSEEN, assertHexMap, type HexMap } from '../hex-map.js';
import type { TerrainLook } from '../looks.js';
import { assertWhole, clamp, remembered } from '../tile-values.js';
import { MOST_OFF, coarserBy, finerBy } from './closer-bend.js';
import { crossingsIn, type Crossings } from './closer-bridges.js';
import { RAGGED, RIM, bendOf, laidOut } from './closer-cells.js';
import { spotOf, type DrawnCurve, type Spot } from './closer-drawn.js';
import { VERSION, type CloserJob } from './closer-job.js';
import { FirstLand } from './closer-land.js';
import { curvesOf, linesOf, type Curve } from './closer-lines.js';
import { CloserLooks, SLOT, kindOf } from './closer-looks.js';
import { ALONE, RING, gatheringsOf, settlementsOf, type Gathering } from './closer-towns.js';
import type { CloserTownJob } from './closer-town.js';
import { gridOf } from './grid.js';
import { assertSeed } from './settings.js';

/** How many kilometres a cell of a closer map is across, or a little more or less where that goes into a cell of the first map a whole number of times. */
export const CLOSER_CELL = 0.15;
/** How many cells around a settlement are laid out with it, and how many more at most for what `towns` has outside of it. */
const [ROOM, MOST_ROOM] = [8, 100];
/** How far from a part the ends of a line can be that comes to it, in cells of the first map. */
const REACH = 2;
const NO_CROSSINGS: Crossings = { bridges: [], ferries: [] };
/** Points around the middle of a cell that all of it is in between. */
const OUTLINE: readonly MapPoint[] = [[0, -0.75], [0.3, -0.55], [0.55, -0.37], [0.55, 0], [0.55, 0.37], [0.3, 0.55], [0, 0.75], [-0.3, 0.55], [-0.55, 0.37], [-0.55, 0], [-0.55, -0.37], [-0.3, -0.55]].map(([x, y]) => ({ x, y }));

/** What a settlement has where, by how far that is from `cell`: 1 is as far as its outermost houses are from the middle, and east and south are more. One can have several of these, each from a cell of its own. A cell without a settlement can have `spots` alone, and 1 is a kilometre there. */
export interface CloserTown {
  /** A cell of the map in the settlement. */
  readonly cell: number;
  /** Its parts: each house is of the nearest one, and a castle that stands alone has none. */
  readonly quarters?: readonly { readonly at: MapPoint; readonly look: TerrainLook }[];
  /** What is around it, each as far as `size` from its middle. */
  readonly grounds?: readonly { readonly at: MapPoint; readonly size: number; readonly look: TerrainLook }[];
  /** Its large buildings, a large `structure` each unless they have a look of their own. */
  readonly buildings?: readonly { readonly at: MapPoint; readonly look?: TerrainLook }[];
  /** What only has a name there: nothing of the map is another for it. */
  readonly spots?: readonly { readonly at: MapPoint }[];
  /** How many bridges join the parts of it that a river goes between, those of the roads of the map among them, as far as there is room; with 0 every road ends at the water. Without this it goes by how much of a river is in it. Only a `city` goes on across a river: what is a `town` on both sides is two of them. The first that says it for a settlement counts. */
  readonly bridges?: number;
}

export interface CloserWorldSettings {
  /** A map without single houses. */
  readonly map: HexMap;
  /** How many kilometres a cell of `map` is across, from 0.6. */
  readonly cellSize: number;
  /** The same seed makes the same land. */
  readonly seed?: string | number;
  readonly towns?: readonly CloserTown[];
}

/** All of a map as somebody sees it who is there. Its size is that of the closer map, on which points and cells are those of any map of that size. */
export interface CloserWorld extends GridSize {
  /** How many of its cells a cell of the first map is across. */
  readonly by: number;
  /** The looks that the cells of every part have the places of. */
  readonly looks: readonly TerrainLook[];
  /** For each of the `towns` where its middle is, and how many cells from there its outermost houses are: 1 in what the settings say. */
  readonly towns: readonly { readonly middle: MapPoint; readonly size: number }[];
  /** Where a point of the first map is on this one. */
  closer(point: MapPoint): MapPoint;
  /** Where a point of this one is on the first map. */
  farther(point: MapPoint): MapPoint;
  /** What `closerCells` makes a part from. Throws for one that is not all on the map. */
  job(part: MapPart): CloserJob;
  /** What `closerTown` tells about one of the `towns` from, by its place among them. */
  townJob(town: number): CloserTownJob;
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
export function closerWorld({ map, cellSize, seed = 0, towns = [] }: CloserWorldSettings): CloserWorld {
  assertHexMap(map);
  if (!(cellSize >= 4 * CLOSER_CELL && cellSize < Infinity)) throw new Error(`\`cellSize\` is ${String(cellSize)}; there is a closer map from 0.6 km a cell.`);
  if (map.scale === 'village') throw new Error('A map with single houses has no closer one.');
  assertSeed(seed);
  assertTowns(towns, map);
  const by = Math.round(cellSize / CLOSER_CELL);
  const size: GridSize = { cols: Math.ceil((map.cols + 0.5) * by), rows: Math.ceil((map.rows + 0.5) * by) };
  const first = gridOf(map);
  const looks = new CloserLooks(map.looks);
  const lookOf = (cell: number) => (map.cells[cell] === UNSEEN ? UNSEEN : looks.numberOf(map.cells[cell]));
  const kinds = Array.from({ length: first.count }, (_, cell) => (map.cells[cell] === UNSEEN ? null : kindOf(map.looks[map.cells[cell]])));
  const settlements = settlementsOf(first, kinds);
  const lines = linesOf(first, kinds, settlements);
  const land = new FirstLand(first, kinds, settlements, lines.walls, cell => map.cells[cell] !== UNSEEN);
  const gatherings = [...gatheringsOf(settlements.all)].sort((a, b) => a.middle.y - b.middle.y || a.middle.x - b.middle.x);
  const { bend } = bendOf({ cellSize, by, seed }, gatherings);
  const curves = curvesOf(lines, first, kinds);
  const placed = { rivers: placedOf(curves.rivers), walls: placedOf(curves.walls), roads: placedOf(curves.roads) };
  const extents = first.centres.map((_, cell) => extentIn(cell));

  const plans = towns.map(({ cell, quarters = [], grounds = [], buildings = [], spots = [], bridges }) => {
    const town = settlements.of[cell];
    if (town < 0 && (quarters.length > 0 || grounds.length > 0 || buildings.length > 0 || bridges !== undefined)) throw new Error(`\`towns\` has the cell ${cell}, where there is no settlement: it can have \`spots\` alone.`);
    const middle = bend.gathered(first.centres[cell]);
    const unit = town < 0 ? 1 / cellSize : settlements.all[town].houses * bend.scale;
    const straightAt = ({ x, y }: MapPoint): MapPoint => ({ x: middle.x + x * unit, y: middle.y + y * unit });
    const spotFor = ({ at }: { readonly at: MapPoint }) => spotOf(bend.crooked(straightAt(at)));
    return {
      town, middle, unit, bridges,
      quarters: quarters.map(({ at, look }, quarter) => ({ cell, quarter, town, look: looks.add(look), middle: straightAt(at) })),
      grounds: grounds.map(({ at, look, size: far }) => ({ middle: straightAt(at), far: far * unit, look: looks.add(look) })),
      buildings: buildings.map(one => ({ at: spotFor(one), town, look: one.look === undefined ? -1 : looks.add(one.look) })),
      at: { quarters: quarters.map(spotFor), grounds: grounds.map(spotFor), spots: spots.map(spotFor) },
    };
  });
  const isBuiltOn = new Set(plans.filter(({ buildings }) => buildings.length > 0).map(({ town }) => town));
  const alone = [...kinds.keys()].filter(cell => ALONE.includes(kinds[cell]) && !isBuiltOn.has(settlements.of[cell]))
    .map(cell => ({ at: spotOf(bend.closer(first.centres[cell])), town: -1, look: lookOf(cell) + SLOT.sized }));
  const buildings = [...plans.flatMap(plan => plan.buildings), ...alone];

  /** The curves with the rectangle that each is in on the closer map. */
  function placedOf(list: readonly Curve[]) {
    return list.map(({ from, over, to, source, more }) => {
      const extent = around([from, over, to].map(point => bend.closer(point)));
      const drawn: DrawnCurve = [from.x, from.y, over.x, over.y, to.x, to.y, source === null ? -1 : lookOf(source), more];
      return { drawn, extent };
    });
  }

  /** Where a cell of the first map is with settlements in their real size, if nothing else were bent, in cells of that. */
  function gatheredExtent(cell: number): Extent {
    const { x, y } = first.centres[cell];
    return around(OUTLINE.map(off => bend.gathered({ x: x + off.x, y: y + off.y })));
  }

  function extentIn(cell: number): Extent {
    const { x, y } = first.centres[cell];
    const [col, row] = [cell % first.cols, Math.floor(cell / first.cols)];
    if (col > 0 && row > 0 && col < first.cols - 1 && row < first.rows - 1) return gatheredExtent(cell);
    // What is off the map counts to the cell at its edge, however a settlement there moves it.
    const strip = { west: col === 0 ? -Infinity : x - 1, north: row === 0 ? -Infinity : y - 1, east: col === first.cols - 1 ? Infinity : x + 1, south: row === first.rows - 1 ? Infinity : y + 1 };
    return around([strip, ...gatherings.map(gatheringExtent).filter(extent => areTouching(extent, strip))].flatMap(cornersOf));
  }

  /** The part around a settlement that all of it is on. */
  const roomOf = remembered((town: number): MapPart => {
    const { cells } = settlements.all[town];
    const { west, north, east, south } = around([...cells, ...cells.flatMap(cell => first.neighbours[cell]).filter(cell => RING.includes(kinds[cell]))].map(gatheredExtent).flatMap(cornersOf));
    return partIn({ west: finerBy(by, west - MOST_OFF), north: finerBy(by, north - MOST_OFF), east: finerBy(by, east + MOST_OFF), south: finerBy(by, south + MOST_OFF) }, size);
  });

  const crossingsOf = remembered((town: number): Crossings => {
    const asked = plans.find(plan => plan.town === town && plan.bridges !== undefined)?.bridges;
    // No river goes through the middle of a single cell of houses.
    if (asked === undefined && settlements.all[town].cells.length === 1) return NO_CROSSINGS;
    const { job, numberOf } = jobOf(roomOf(town), []);
    return job.rivers.length === 0 ? NO_CROSSINGS : crossingsIn(laidOut({ ...job, buildings: [] }), numberOf(town), asked);
  });

  /** The job for a part with `crossings` on it, the number that a settlement has in it, and the buildings that it has. */
  function jobOf(part: MapPart, crossings?: readonly Crossings[]): { readonly job: CloserJob; readonly numberOf: (town: number) => number; readonly here: typeof buildings } {
    const whole: Extent = { west: part.west - RIM, north: part.north - RIM - part.north % 2, east: part.west + part.cols + RIM, south: part.north + part.rows + RIM };
    /** The same in cells of the first map, with all that can be bent to there. */
    const flat = wider({ west: coarserBy(by, whole.west), north: coarserBy(by, whole.north), east: coarserBy(by, whole.east + 1), south: coarserBy(by, whole.south + 1) }, MOST_OFF);
    const isOn = ([col, row]: Spot) => col >= whole.west && row >= whole.north && col < whole.east && row < whole.south;
    const asked = [...extents.keys()].filter(cell => areTouching(extents[cell], flat)).map(land.askedFor);
    const cells = inOrder(asked.flatMap(one => one.cells));
    const here = buildings.filter(({ at }) => isOn(at));
    const ids = inOrder([...cells.flatMap(cell => [settlements.of[cell], settlements.walledIn[cell]]), ...here.map(({ town }) => town)]).filter(id => id >= 0);
    const numberOf = (town: number) => ids.indexOf(town);
    const lands = new Map(asked.flatMap(one => one.lands).map(one => [`${one[0]} ${one[1]}`, one]));
    const near = (list: typeof placed.rivers) => list.filter(({ extent }) => areTouching(extent, wider(whole, by / 2))).map(({ drawn }) => drawn);
    const [rivers, walls, roads] = [near(placed.rivers), near(placed.walls), near(placed.roads)];
    const seen = inOrder([...cells.map(lookOf), ...[...rivers, ...walls, ...roads].map(([, , , , , , look]) => look)]).filter(look => look >= 0);
    const over = crossings ?? [...settlements.all.keys()].filter(town => areTouching(extentOf(roomOf(town)), whole)).map(crossingsOf);
    const job: CloserJob = {
      version: VERSION, west: part.west, north: part.north, cols: part.cols, rows: part.rows, seed, cellSize, by, first: { cols: map.cols, rows: map.rows },
      cells: cells.map(cell => [cell, lookOf(cell), numberOf(settlements.of[cell]), numberOf(settlements.walledIn[cell]), land.traitsOf(cell)]),
      lands: [...lands.values()].map(([cell, inside, ...from]) => [cell, numberOf(inside), ...from]),
      kinds: seen.map(look => [look, kindOf(looks.all[look])]),
      gatherings: gatherings.filter(gathering => areTouching(gatheringExtent(gathering), wider(flat, REACH))),
      rivers, walls, roads,
      bridges: over.flatMap(({ bridges }) => bridges).filter(isOn),
      ferries: over.flatMap(({ ferries }) => ferries).filter(isOn),
      quarters: plans.flatMap(({ quarters }) => quarters).filter(({ town }) => ids.includes(town)).map(quarter => ({ ...quarter, town: numberOf(quarter.town) })),
      grounds: plans.flatMap(({ grounds }) => grounds).filter(({ middle, far }) => areTouching(wider(around([middle]), far * (1 + 2 * RAGGED)), flat)),
      buildings: here.map(({ at, town, look }) => ({ at, town: numberOf(town), look })),
    };
    return { job, numberOf, here };
  }

  return {
    ...size, by, looks: looks.all,
    towns: plans.map(({ middle, unit }) => ({ middle: bend.crooked(middle), size: unit * by })),
    closer: point => bend.closer(point),
    farther: point => bend.spread(bend.straightened(point)),
    job: part => {
      assertPart(part, size);
      return jobOf(part).job;
    },
    townJob: place => {
      const plan = plans[place] as typeof plans[number] | undefined;
      if (!plan) throw new Error(`The town is ${place}; \`towns\` has ${plans.length}, counted from 0.`);
      const { town, middle, unit, at } = plan;
      const [col, row] = spotOf(bend.crooked(middle));
      const own = town < 0 ? { west: col, north: row, east: col, south: row } : extentOf(roomOf(town));
      const most = wider(own, MOST_ROOM);
      const spots = [...at.quarters, ...at.grounds, ...at.spots, ...plan.buildings.map(building => building.at)];
      const all = around([...cornersOf(own), ...spots.map(([x, y]) => ({ x: clamp(x, most.west, most.east), y: clamp(y, most.north, most.south) }))]);
      const { job, numberOf, here } = jobOf(partIn(all, size));
      const onMap = (list: readonly Spot[]) => list.map(spot => (spot[0] >= 0 && spot[1] >= 0 && spot[0] < size.cols && spot[1] < size.rows ? spot : null));
      return {
        land: job, map: size, town: numberOf(town), middle, unit,
        quarters: onMap(at.quarters), grounds: onMap(at.grounds), spots: onMap(at.spots),
        buildings: plan.buildings.map(building => (here.includes(building) ? here.indexOf(building) : null)),
      };
    },
  };
}

function gatheringExtent({ middle, outer }: Gathering): Extent {
  return wider(around([middle]), outer);
}

function assertTowns(towns: readonly CloserTown[], map: GridSize): void {
  for (const { cell, quarters = [], grounds = [], buildings = [], spots = [], bridges = 0 } of towns) {
    if (!Number.isInteger(cell) || cell < 0 || cell >= map.cols * map.rows) throw new Error(`\`towns\` has the cell ${cell}; the cells of the map go from 0 to ${map.cols * map.rows - 1}.`);
    for (const { at } of [...quarters, ...grounds, ...buildings, ...spots]) if (!Number.isFinite(at.x + at.y)) throw new Error(`\`at\` is ${JSON.stringify(at)}; it takes two numbers, \`x\` and \`y\`.`);
    for (const { size } of grounds) if (!(size > 0 && size < Infinity)) throw new Error(`\`size\` is ${String(size)}; it takes a number above 0.`);
    assertWhole({ bridges }, 0);
  }
}

function assertPart({ west, north, cols, rows }: MapPart, map: GridSize): void {
  assertWhole({ west, north }, 0);
  assertWhole({ cols, rows }, 1);
  if (west + cols > map.cols || north + rows > map.rows) throw new Error(`The part goes to column ${west + cols} and row ${north + rows}; the map has ${map.cols} and ${map.rows}.`);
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
