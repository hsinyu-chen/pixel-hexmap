import type { HexMap } from '../hex-map.js';
import { farFrom, type MapPoint } from '../hex-layout.js';
import type { MapScale, TerrainKind } from '../styles.js';
import { assertWhole } from '../tile-values.js';
import { CLIMATES, DEFAULT_BIOMES, type Biome } from './biomes.js';
import { Chance } from './chance.js';
import { countrysideOf } from './countryside.js';
import { cellsWhere, isOff, nearestTo, offEdge, stepsFrom, type Grid } from './grid.js';
import { grownWaters } from './grown-rivers.js';
import { LAID, LAID_KINDS, levelled, nearIn } from './laid.js';
import { assertBiomes, assertSeed } from './settings.js';
import { frameIn, framesIn, sizesOf, stagesOf, type Stage } from './stages.js';
import { townsOf } from './towns.js';
import { NEAR, aroundIn, dryLand, frameOf, holdsOf, naturesOf, togetherIn, type Holds } from './world-land.js';
import type { MapProblem } from './world-problem.js';
import { lieOf, worldWaters } from './world-rivers.js';
import { spanNear, withBridges, type Span } from './world-bridges.js';
import { worldRoads } from './world-roads.js';
import { assertWorld, type World, type WorldFrame, type WorldGround, type WorldPlace, type WorldPlaceKind } from './world.js';

export interface WorldMapSettings {
  readonly world: World;
  /** How far it is across a cell, in the unit of the world. */
  readonly cellSize: number;
  /** Any text or number, as for a random map: what the world leaves open is another for each. 0 without it. */
  readonly seed?: string | number;
  /**
   * That of an earlier map, for one of the same world with something changed: what is left to chance mostly stays the same but near the change. The `width` and the
   * `height` of the world do not count then, and what is outside of it is in the `problems`: without it the map is as large as the world needs, and another.
   * For a map that grows it is all the frames that it had, the first one before all and the one that it is to have last, which `frameFor` tells: what was on it stays
   * where it is, but for what is beside something new. With another `cellSize` there is nothing to keep, and the frames begin anew.
   */
  readonly frame?: WorldFrame | readonly WorldFrame[];
  /** As for a random map. */
  readonly biomes?: readonly Biome[];
  /** The most villages there are besides those of the world. More on a larger map without it, and none where the world has something else than farmland between its places. */
  readonly villages?: number;
  /** The most rivers there are besides those of the world; more on a larger map without it, and none where people made all of the land. */
  readonly streams?: number;
  /** The `scale` that the map is to be drawn in, `region` without it: where people made all of the land, that is other things for each. */
  readonly scale?: MapScale;
}

/** The map of a world, and where things are on it by the numbers of their cells. */
export interface WorldMap {
  /** What the map shows of the world. A `cell` is at `left` + `centerOf(map, cell).x` × `cellSize` in that, and at `top` + `centerOf(map, cell).y` × `cellSize`. */
  readonly frame: WorldFrame;
  /**
   * The first of its `looks` are the biomes in their order: a cell with a number below how many there are is that biome. After them come
   * `sea`, `lake`, `river`, `road`, `track`, `town`, `city`, `structure`, `wall`, `gate` and `farmland`, where people made all of the land what else they made, a `manor` where the world has one, and last a `bridge` of each size that there is.
   */
  readonly map: HexMap & { readonly cells: readonly number[] };
  /** The cell of each place of the world, in their order. */
  readonly places: readonly number[];
  /** The cell of dry land nearest to the middle of each ground of the world, in their order: a label of it can go there. */
  readonly grounds: readonly number[];
  /** The villages that the world does not name. */
  readonly villages: readonly number[];
  /** Each from its spring to its mouth: those of the world in their order, then the others. */
  readonly rivers: readonly (readonly number[])[];
  /** Each from one place or village to another, both in it, or to the end of another road; one over a bridge from the land on one side to that on the other. In halls also to the cell of a ground, as in `grounds`. On a map that grew one can go from a cell of another road. Places with the sea or a lake all across between them have none. */
  readonly roads: readonly (readonly number[])[];
  /** What is not as the world has it. */
  readonly problems: readonly MapProblem[];
}

const BUILT = ['sea', 'lake', 'river', 'road', 'track', 'town', 'city', 'structure', 'wall', 'gate', 'farmland'] as const satisfies readonly TerrainKind[];
type Put = (kind: typeof BUILT[number] | 'manor', where: Iterable<number>) => void;

const MOST_CELLS = 1_000_000;
/** How far a village that the world does not name is from its places at least, in cells: out of their walls and fields. */
const OUTSKIRTS = 4.5;
/** How far from where it is to be the water is at most that something afloat goes to, in cells. */
const TO_WATER = 10;
/** How far from where it is to be a place at a water goes to touch that at most, in cells, and how much farther than to the nearest cell that is free: where others stand at the same point, one of them is there before it. */
const TO_SHORE = { most: 2, more: 1 } as const;
/** How far from a large town the roads are paved, in steps. */
const PAVED = 5;
/** The shorter side of a map is this many cells for each village and for each stream it has besides those of the world. */
const CELLS_PER = { village: 9, stream: 12 } as const;

const SCALES = { region: true, village: true } as const satisfies Readonly<Record<MapScale, true>>;

/** Makes the map of a `world`. Throws where the settings make no sense; what does not fit on the map is in its `problems`. */
export function worldMap({ world, cellSize, seed = 0, biomes = DEFAULT_BIOMES, villages: mostVillages, streams, scale = 'region', frame }: WorldMapSettings): WorldMap {
  assertWorld(world);
  assertBiomes(biomes);
  assertSeed(seed);
  if (!(cellSize > 0 && cellSize < Infinity)) throw new Error(`\`cellSize\` is ${String(cellSize)}; it takes a number over 0.`);
  assertWhole({ ...(mostVillages !== undefined && { villages: mostVillages }), ...(streams !== undefined && { streams }) }, 0);
  if (!Object.hasOwn(SCALES, scale)) throw new Error(`\`scale\` is ${JSON.stringify(scale)}; it takes one of ${Object.keys(SCALES).join(', ')}.`);
  const frames = frame ? framesIn(frame) : [frameOf(world, cellSize)];
  const sizes = sizesOf(frames, cellSize);
  const { cols, rows } = sizes[sizes.length - 1];
  if (cols * rows > MOST_CELLS) throw new Error(`The world is ${cols} × ${rows} cells of \`cellSize\` ${cellSize}; a map has at most ${MOST_CELLS}. Take a larger one.`);

  const stages = stagesOf(sizes);
  const { grid } = stages[stages.length - 1];
  const box = frameIn(frames[0], sizes, cellSize);
  const chance = new Chance(seed);
  const uneven = aroundIn(grid, chance);
  const { around } = uneven;
  const problems: MapProblem[] = [];
  const report = (problem: MapProblem) => problems.push(problem);
  const scaled = inCells(world, frames[0], cellSize);
  const { places, grounds = [], lakes = [], rivers: named = [], ways = 'tracks', between = 'farmland', climate = CLIMATES.temperate } = scaled;

  const isLand = dryLand(stages, scaled, around, chance);
  const rough = chance.field(grid, 4, 0.5);
  const holds = holdsOf(grid, isLand, grounds, uneven);
  const natures = naturesOf(grid, isLand, rough, grounds, climate, holds, chance);
  const { height } = natures;
  const laid = LAID[between];
  const land = laid && levelled(grid, scaled, natures, holds);
  /** How many of something there are at most in a stage where nobody says it: `first` in the first. */
  const mostIn = (first: number) => (stage: Stage) => Math.round(first * stage.grid.count / stages[0].grid.count);
  const streamsIn = streams !== undefined ? () => streams : mostIn(laid ? 0 : Math.round(grid.span / CELLS_PER.stream));
  const lie = lieOf(grid, isLand, height, rough, lakes, places, around, chance, report);
  const waters = stages.length > 1 ? grownWaters(stages, lie, named, streamsIn, report) : worldWaters(grid, lie, named, streamsIn(stages[0]), report);
  const extra = laid ? LAID_KINDS.filter(kind => !BUILT.some(built => built === kind) && !biomes.some(({ look }) => look === kind)) : [];
  const { groundOf, isShore, isWater, isWild, roadLand, put, map } = countrysideOf(grid, isLand, waters, natures, rough, biomes, [...BUILT, ...extra, ...(places.some(({ kind }) => kind === 'manor') ? ['manor' as const] : [])]);

  const isSea = (cell: number) => isLand[cell] === 0 && waters.isLake[cell] === 0;
  const { sites, spans } = sitesOf(grid, places, isWater, { isSea, isLake: cell => waters.isLake[cell] === 1 }, (at, isFree, isLoose) => spanNear(grid, stages, roadLand, at, isFree, isLoose), cellSize, report);
  /** What each place is on the map: a bridge without a river is a spot. */
  const kinds = places.map(({ kind }, i) => (kind === 'bridge' && !spans.has(sites[i]) ? 'spot' : kind));
  const sitesFor = (...wanted: readonly WorldPlaceKind[]) => sites.filter((_, i) => wanted.includes(kinds[i]));
  places.forEach(({ name, bySea, afloat }, i) => {
    if (bySea && !isSea(sites[i]) && (afloat || !grid.neighbours[sites[i]].some(isSea))) report({ code: 'not-by-sea', of: 'place', name });
  });
  const isAway = (cell: number) => sites.every(site => farFrom(grid.centres[cell], grid.centres[site]) > Math.max(OUTSKIRTS, grid.span / CELLS_PER.stream));
  const villageSites = cellsWhere(grid, cell => !isWater(cell) && height[cell] < 0.7 && isAway(cell));
  const villagesIn = mostVillages !== undefined ? () => mostVillages : mostIn(between !== 'farmland' ? 0 : Math.round(grid.span / CELLS_PER.village));
  const roll = chance.rolls();
  const villages: number[] = [];
  const isInside = ({ grid: part, down, has }: Stage, cell: number) => has(cell) && offEdge(part, down(cell)) > 1;
  stages.forEach((stage, i) => {
    const open = villageSites.filter(cell => isInside(stage, cell) && !(i > 0 && isInside(stages[i - 1], cell)) && villages.every(other => farFrom(grid.centres[cell], grid.centres[other]) > OUTSKIRTS));
    villages.push(...townsOf(grid, open, groundOf, isWater, Math.max(0, villagesIn(stage) - villages.length), roll));
  });
  const spots = new Set(sitesFor('spot'));
  // Where people made all of the land there is no wall.
  const walled = withinWalls(grid, sites, laid ? [] : places, roadLand.isOpen);
  const isWall = new Set(walled.flatMap(within => [...within ?? []].flatMap(cell => grid.neighbours[cell].filter(beside => !within!.has(beside)))));
  const labels = grounds.map(({ at }) => nearestTo(grid, at, cell => !isWater(cell)));
  const over = [...spans.values()];
  const roads = laid?.joinsAll ? worldRoads(stages, [...new Set([...sites, ...labels])].filter(site => !spans.has(site)), [], [], over, roadLand)
    : ways === 'none' ? over.map(({ road }) => [...road]) : worldRoads(stages, sites.filter(site => !spots.has(site) && !spans.has(site)), villages, sitesFor('pass'), over, { ...roadLand, isWall: cell => isWall.has(cell), isOpen: cell => roadLand.isOpen(cell) && !spots.has(cell) });

  const isRoad = new Set(roads.flat().filter(cell => !waters.isLake[cell]));
  const isPaved = new Set(ways === 'paved' ? isRoad : ways === 'paved_near_cities' ? sitesFor('city').flatMap(site => [...stepsFrom(grid, site, PAVED).keys()]) : []);
  const patches = chance.field(grid, grid.span / 14, 0.5);
  const bridges = new Map(sites.flatMap((site, i) => (spans.has(site) ? [[site, places[i].size] as const] : [])));
  const isGood = (cell: number) => isWild(cell) && height[cell] < 0.85 && !isShore(cell);
  const tilled = tilledIn(grid, grounds, holds, patches).filter(isGood);

  if (laid && land) {
    const isBase = new Set(cellsWhere(grid, cell => isWild(cell) && land.isBase(cell)));
    const lay = (kind: TerrainKind, where: Iterable<number>) => {
      const look = map.looks.indexOf(kind);
      for (const cell of where) map.cells[cell] = look;
    };
    lay(laid.base[scale], isBase);
    put('farmland', tilled.filter(cell => !isBase.has(cell)));
    laid.lay({
      grid, scale, chance, ways: isRoad, paved: [...isRoad].filter(cell => isPaved.has(cell)),
      built: land.built.filter(cell => isBase.has(cell)), near: nearIn(grid, sites, places, isWater), isOpen: cell => isBase.has(cell), put: lay,
    });
    lay('manor', sitesFor('manor'));
    return { frame: box, map: withBridges(map, bridges), places: sites, grounds: labels, villages, rivers: waters.rivers, roads, problems };
  }
  put('farmland', tilled);
  put('farmland', [...villages, ...sitesFor('village')].flatMap(site => grid.neighbours[site]).filter(cell => isGood(cell) && patches[cell] > -0.2));
  const mountain = biomes.findIndex(({ look }) => look === 'mountain');
  if (mountain >= 0) for (const site of sitesFor('pass')) for (const cell of stepsFrom(grid, site, 2).keys()) if (isWild(cell)) map.cells[cell] = mountain;

  put('track', isRoad);
  put('road', [...isRoad].filter(cell => isPaved.has(cell)));
  const isTaken = new Set(sites);
  surround(grid, sites, places, walled, put, isRoad, cell => !isWater(cell) && !isTaken.has(cell), cell => patches[cell] > -0.35);
  // After all that is around them: a palace beside a city stands among its houses.
  places.forEach(({ kind }, i) => {
    const { middle } = PLANS[kind];
    if (middle) put(middle, [sites[i]]);
  });
  put('town', villages);
  return { frame: box, map: withBridges(map, bridges), places: sites, grounds: labels, villages, rivers: waters.rivers, roads, problems };
}

/** The cells that are farmland by what `grounds` say, `patches` being how uneven that is. */
function tilledIn(grid: Grid, grounds: readonly WorldGround[], holds: Holds, patches: Float64Array): number[] {
  if (!grounds.some(({ fields = 0 }) => fields > 0)) return [];
  return cellsWhere(grid, cell => togetherIn(holds, cell, i => grounds[i].fields ?? 0) + patches[cell] * 0.35 > 0.42);
}

/** `world` with its points and lengths in cells, from the corner of the frame on. */
function inCells(world: World, { left, top }: WorldFrame, cellSize: number): World {
  const at = ({ x, y }: MapPoint): MapPoint => ({ x: (x - left) / cellSize, y: (y - top) / cellSize });
  const round = <T extends { readonly at: MapPoint; readonly radius: number }>(thing: T): T => ({ ...thing, at: at(thing.at), radius: thing.radius / cellSize });
  return {
    ...world,
    places: world.places.map(place => ({ ...place, at: at(place.at) })),
    grounds: world.grounds?.map(({ cover, ...ground }) => ({ ...round(ground), ...(cover && { cover: { radius: cover.radius / cellSize, past: cover.past.map(at) } }) })),
    lakes: world.lakes?.map(round),
    rivers: world.rivers?.map(river => ({ ...river, through: river.through.map(at) })),
  };
}

/** The cell of each of `places`: the nearest to it that is dry and not taken, and for a bridge that of the river it goes over. `spans` has what each bridge joins, by its cell. */
function sitesOf(grid: Grid, places: readonly WorldPlace[], isWater: (cell: number) => boolean, { isSea, isLake }: Readonly<Record<'isSea' | 'isLake', (cell: number) => boolean>>, spanAt: (at: MapPoint, isFree: (cell: number) => boolean, isLoose: (cell: number) => boolean) => Span | null, cellSize: number, report: (problem: MapProblem) => void): { readonly sites: readonly number[]; readonly spans: ReadonlyMap<number, Span> } {
  const taken = new Set<number>();
  const spans = new Map<number, Span>();
  /** What no road but its own goes to. */
  const shut = new Set<number>();
  const placeAt = ({ at, bySea, byLake }: WorldPlace) => {
    const isFree = (cell: number) => !isWater(cell) && !taken.has(cell), isIn = bySea ? isSea : isLake;
    const isOnShore = (cell: number) => isFree(cell) && grid.neighbours[cell].some(isIn);
    const free = nearestTo(grid, at, isFree), ashore = bySea || byLake ? nearestTo(grid, at, isOnShore) : free;
    const farTo = (cell: number) => farFrom(grid.centres[cell], at);
    return ashore !== free && isOnShore(ashore) && farTo(ashore) <= Math.max(TO_SHORE.most, farTo(free) + TO_SHORE.more) ? ashore : free;
  };
  const sites = places.map(place => {
    const { name, at, kind, afloat, bySea, byLake } = place;
    const span = kind === 'bridge' ? spanAt(at, cell => !taken.has(cell), cell => !shut.has(cell)) : null;
    if (span) {
      // Two that are side by side would be drawn as one.
      for (const cell of [...span.road, ...grid.neighbours[span.river].filter(isWater)]) taken.add(cell);
      for (const cell of span.road) shut.add(cell);
      spans.set(span.river, span);
      if (isOff(grid, at)) report({ code: 'off-map', of: 'place', name });
      return span.river;
    }
    if (kind === 'bridge') report({ code: 'no-river', of: 'place', name });
    const water = afloat ? nearestTo(grid, at, cell => isWater(cell) && (bySea ? isSea(cell) : !byLake || isLake(cell)) && !taken.has(cell)) : null;
    const site = water !== null && isWater(water) && farFrom(grid.centres[water], at) <= TO_WATER ? water : placeAt(place);
    taken.add(site);
    if (kind === 'bridge' || kind === 'spot') shut.add(site);
    const off = farFrom(grid.centres[site], at);
    if (isOff(grid, at)) report({ code: 'off-map', of: 'place', name });
    else if (off > NEAR) report({ code: 'moved', of: 'place', name, units: off * cellSize });
    return site;
  });
  return { sites, spans };
}

/** What stands in the middle of a place, and how far its houses go around that; those of a walled city are within its wall. */
const PLANS: Readonly<Record<WorldPlaceKind, { readonly middle?: 'structure' | 'manor' | 'town'; readonly houses?: 'city' | 'town'; readonly far?: number }>> = {
  city: { middle: 'structure', houses: 'city', far: 1 },
  town: { middle: 'town', houses: 'town', far: 1 },
  village: { middle: 'town' },
  castle: { middle: 'structure' },
  manor: { middle: 'manor' },
  pass: {},
  bridge: {},
  spot: {},
};

const isWalledCity = ({ kind, walled }: WorldPlace) => walled === true && PLANS[kind].houses === 'city';

/** How far the houses around the middle of `place` go, in steps. A walled city has more of them. */
function reachOf(place: WorldPlace): number {
  const { far = 0 } = PLANS[place.kind];
  return isWalledCity(place) ? far + 1 : far;
}

/**
 * The cells within the wall of the city at `site`, by the {@link reachOf} of each site. All that stands cell by cell from its middle on is in it with its houses,
 * such as a palace, a suburb and what is beside that, since there is no cell for a wall between them; another walled city among them has the same wall. All the
 * others are outside, with a cell for the wall between: the houses go less far on that side. So is what is beyond the sea or a lake, the shore of which has no wall; a lake that is all
 * near enough is within.
 */
function withinWall(grid: Grid, site: number, reaches: ReadonlyMap<number, number>, isLand: (cell: number) => boolean): ReadonlySet<number> {
  const { neighbours } = grid;
  // A set goes on to what is added to it meanwhile.
  const own = new Set([site]);
  for (const cell of own) for (const next of neighbours[cell]) if (reaches.has(next)) own.add(next);
  const near = new Set([...own].flatMap(cell => [...stepsFrom(grid, cell, reaches.get(cell)!).keys()]));
  const barred = new Set([...reaches.keys()].filter(other => !own.has(other)).flatMap(other => [other, ...neighbours[other]]));
  const within = new Set(own);
  const isIn = (cell: number) => near.has(cell) && !barred.has(cell);
  /** Whether a cell is dry, in a river or in a lake that is all within. */
  const isKept = (cell: number): boolean => {
    if (isLand(cell)) return true;
    const lake = new Set([cell]);
    for (const one of lake) {
      if (!isIn(one)) return false;
      for (const next of neighbours[one]) if (!isLand(next)) lake.add(next);
    }
    return true;
  };
  for (const cell of within) for (const next of neighbours[cell]) if (isIn(next) && isKept(next)) within.add(next);
  return within;
}

/** What is within the wall of each of `places`; null for one without. */
function withinWalls(grid: Grid, sites: readonly number[], places: readonly WorldPlace[], isLand: (cell: number) => boolean): readonly (ReadonlySet<number> | null)[] {
  const reaches = new Map(places.map((place, i) => [sites[i], reachOf(place)]));
  return places.map((place, i) => (isWalledCity(place) ? withinWall(grid, sites[i], reaches, isLand) : null));
}

/** Puts what stands around `sites` on the map, in the cells that `isFree` holds for: the houses of all, then the walls, which so have no gaps. */
function surround(grid: Grid, sites: readonly number[], places: readonly WorldPlace[], walled: readonly (ReadonlySet<number> | null)[], put: Put, isRoad: ReadonlySet<number>, isFree: (cell: number) => boolean, isChosen: (cell: number) => boolean): void {
  const walls: number[] = [];
  for (const [i, place] of places.entries()) {
    const { houses } = PLANS[place.kind];
    if (!houses) continue;
    const within = walled[i];
    const around = [...stepsFrom(grid, sites[i], reachOf(place)).keys()].filter(cell => isFree(cell) && !isRoad.has(cell));
    put(houses, around.filter(cell => within?.has(cell) ?? (houses === 'city' || isChosen(cell))));
    if (within) walls.push(...[...within].flatMap(cell => grid.neighbours[cell]).filter(cell => !within.has(cell) && isFree(cell)));
  }
  put('gate', walls.filter(cell => isRoad.has(cell)));
  put('wall', walls.filter(cell => !isRoad.has(cell)));
}
