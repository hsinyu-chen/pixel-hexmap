import { farFrom, type GridSize, type MapPoint } from '../hex-layout.js';
import { clamp } from '../tile-values.js';
import type { Climate } from './biomes.js';
import { sharesOf, type Chance } from './chance.js';
import type { Natures } from './countryside.js';
import { cellsWhere, isAtOpen, isOff, nearestTo, stepsFrom, type First, type Grid } from './grid.js';
import { heightsOf, placeOf, warmthOf, wetnessOf } from './land.js';
import { reach } from './reach.js';
import type { Stage } from './stages.js';
import { putCapes } from './world-capes.js';
import { DIRECTIONS, type World, type WorldFrame, type WorldGround, type WorldPlace } from './world.js';

export type Way = readonly [x: number, y: number];
export interface Round {
  readonly at: MapPoint;
  readonly radius: number;
}
/** A value for each cell. */
export type OfCell = (cell: number) => number;
/** From 1 around a point to 0 past `radius` of it, both in cells, with an edge as uneven as `bent`. */
export type Around = (at: MapPoint, radius: number, bent: number) => OfCell;
/** How far it is from a point, in cells, along lines that bend by `far` at most. */
type Off = (at: MapPoint, far: number) => OfCell;

/** How much room there is around the outermost things of a world, and how much more where the sea is, as parts of its shorter side. */
const ROOM = { land: 0.1, sea: 0.22 } as const;
/** The least cells a map has either way. */
const LEAST = 12;
/** Where the sea begins, from 0 in the middle of the map to 1 at its edge, how far on it is deep, and how far its coast is off that. */
const COAST = { from: 0.68, deep: 0.24, uneven: 0.19 } as const;
/** How many bends of the edges of things there are along the shorter side of the map, and how far one goes at most, in lengths of it: with more a thing falls to pieces. */
const BENDS = { across: 5, most: 0.45 } as const;
/** How far from where it is to be a thing of a world can come to be without a word about it, in cells. */
export const NEAR = 3;
/** How far from a place the land is firm, whatever the sea does, in cells. */
const FIRM = 2.5;
/** The water right beside a place that is at it: how far off it begins, how far from there land of other places can not be across it, and its radius, in cells. It leaves the cell of the place dry and takes the next one. */
const BASIN = { off: 1.7, long: 2.5, radius: 1.3 } as const;
/** How much wider a bay gets with each cell toward a side the sea is on; on a slant as much less as it is longer. */
const WIDER = 0.35;
/** How far the sea around a ship goes at least, in cells. */
const DRIFT = 4;
/** What the radius of an island is taken times for its firm land, which so ends at about that radius, and how many radii out the farthest of it can be. */
const ISLAND = { firm: 1.47, most: 1.5 } as const;
/** How much nearer an island is than other land where the sea between them is deep, in cells, and how much more where its own land can begin. */
const STRAIT = 3;
/** How uneven a coast is across the sea from an island, by the shorter side of the map. */
const UNEVEN = 0.08;
/** How far the climate is off the usual at most, either way: so that nothing is a desert that nobody wrote of. */
const MOST_OFF = 0.17;
/** How much a ground decides in its middle, and how uneven it is. */
const SURE = { share: 0.88, uneven: 0.12 } as const;
/** How uneven the edge of a ground is, by how far it goes. */
const EDGE = 0.45;
/** How many radii out from its middle what is {@link Around} a point ends. */
const FADES = 1.45;
/** How far from a place that is not in it a ground ends, in cells. */
const PAST = 2.5;
/** How many cells there are between all of one ground and all of the next, how wide the edge of one is by how far it goes, where that is more, and how much nearer a smaller one counts, by how much less far it goes: one in the middle of a larger one is seen. It bends by a part of how far it is from the one middle to the other, or of how far the smaller one goes where that is the same. */
const BORDER = { wide: 4, smaller: 0.1, fade: 0.25, bent: 0.3 } as const;

/** How large the smaller of two grounds is at least, by the larger one, where neither is one within the other. */
const ALIKE = 0.8;
/** Every way from a point, one after the other around it. */
const AROUND: readonly Way[] = (['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'] as const).map(side => DIRECTIONS[side]);
/** The way to each edge of a map. */
const EDGES: readonly Way[] = (['north', 'east', 'south', 'west'] as const).map(side => DIRECTIONS[side]);

const smooth = (value: number) => {
  const share = clamp(value, 0, 1);
  return share * share * (3 - 2 * share);
};
const most = (of: readonly OfCell[], cell: number) => of.reduce((best, one) => Math.max(best, one(cell)), 0);

/** From 1 to 0 for what is right beside a place in the cell around `from` and on the `way` from there, `far` cells on at most: open from end to end, with straight edges. */
export function channelIn({ centres }: Grid, from: MapPoint, [toX, toY]: Way, far: number): OfCell {
  return cell => {
    const [x, y] = [centres[cell].x - from.x, centres[cell].y - from.y], along = clamp(x * toX + y * toY, BASIN.off, Math.max(BASIN.off, far));
    return smooth(FADES - farFrom({ x, y }, { x: toX * along, y: toY * along }) / BASIN.radius);
  };
}

/** What a map shows of a world: all that is in it, with room around that. */
export function frameOf({ places, grounds = [], lakes = [], rivers = [], sea = [], width = 0, height = 0 }: World, cellSize: number): WorldFrame {
  const points = [...places.map(({ at }) => at), ...rivers.flatMap(({ through }) => through)].map(at => ({ at, radius: 0 }));
  const lands = grounds.map(({ at, radius, island }) => ({ at, radius: island ? radius * ISLAND.most : radius }));
  const box = [...points, ...lands, ...lakes].reduce((all, { at: { x, y }, radius }) => ({
    left: Math.min(all.left, x - radius), top: Math.min(all.top, y - radius), right: Math.max(all.right, x + radius), bottom: Math.max(all.bottom, y + radius),
  }), { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity });
  const [wide, high] = [Math.max(box.right - box.left, width, cellSize * LEAST), Math.max(box.bottom - box.top, height, cellSize * LEAST)];
  const [x, y] = [(box.left + box.right) / 2, (box.top + box.bottom) / 2];
  const room = (is: (way: Way) => boolean) => Math.min(wide, high) * (ROOM.land + (sea.some(side => is(DIRECTIONS[side])) ? ROOM.sea : 0));
  return {
    left: x - wide / 2 - room(([to]) => to < 0), right: x + wide / 2 + room(([to]) => to > 0),
    top: y - high / 2 - room(([, to]) => to < 0), bottom: y + high / 2 + room(([, to]) => to > 0),
  };
}

export function aroundIn(grid: Grid, chance: Chance): { readonly around: Around; readonly off: Off } {
  const { centres, span } = grid;
  const [bendX, bendY] = [chance.field(grid, span / BENDS.across, 0.55), chance.field(grid, span / BENDS.across, 0.55)];
  const off: Off = (at, far) => {
    const most = Math.min(far, span / BENDS.across * BENDS.most);
    return cell => {
      const { x, y } = centres[cell];
      return farFrom({ x: x + bendX[cell] * most, y: y + bendY[cell] * most }, at);
    };
  };
  return {
    off,
    around: (at, radius, bent) => {
      const farFromIt = off(at, radius * bent);
      return cell => smooth(FADES - farFromIt(cell) / radius);
    },
  };
}

/** What each of the grounds of a world has of a cell. */
export interface Holds {
  /** How much each is what the cell is like, from 0 to 1. */
  readonly each: readonly OfCell[];
  /** Whether the land is divided among them, so that all together are no more than 1. */
  readonly areApart: boolean;
}

/** How much there is in a cell of what each ground has as much of as `partOf` at its most. */
export const togetherIn = ({ each, areApart }: Holds, cell: number, partOf: (ground: number) => number) =>
  each.reduce((so, one, i) => (areApart ? so + one(cell) * partOf(i) : Math.max(so, one(cell) * partOf(i))), 0);

/** The {@link Holds} of `grounds`: where one of them says how far it covers the land, each goes up to the next, around what is not in it, and not across the sea from an island or to one. */
export function holdsOf(grid: Grid, isLand: Uint8Array, grounds: readonly WorldGround[], { around, off }: ReturnType<typeof aroundIn>): Holds {
  if (!grounds.some(({ cover }) => cover)) return { each: grounds.map(({ at, radius }) => around(at, radius, EDGE)), areApart: false };
  const isDry = (cell: number) => isLand[cell] === 1;
  // By cell the island that it is on: 0 for all other land.
  const isleOf = new Uint16Array(grid.count);
  // The land nearest to a middle that is off the map, or under water, can be another.
  const middleOf = ({ at }: WorldGround) => {
    const cell = nearestTo(grid, at, isDry);
    return farFrom(grid.centres[cell], at) <= NEAR ? cell : null;
  };
  grounds.filter(({ island }) => island).forEach((island, i) => {
    const middle = middleOf(island);
    if (middle !== null && isleOf[middle] === 0) for (const cell of reach(grid, [middle], (far, next) => (isDry(next) ? far + 1 : Infinity)).order) isleOf[cell] = i + 1;
  });
  const nearest = new Map<string, number>();
  const cellAt = (point: MapPoint) => {
    const key = `${point.x},${point.y}`;
    if (!nearest.has(key)) nearest.set(key, nearestTo(grid, point, () => true));
    return nearest.get(key)!;
  };
  const shares = grounds.map(ground => {
    const { at, island, cover: { radius, past } = { radius: ground.radius, past: [] } } = ground;
    const [isOn, far] = [around(at, radius, EDGE), off(at, radius * EDGE)];
    const middle = middleOf(ground);
    const own = middle === null ? 0 : isleOf[middle];
    const most = island ? isOn : (cell: number) => inside(far(cell), radius, Math.max(BORDER.wide, radius * BORDER.fade));
    const share = Float32Array.from({ length: grid.count }, (_, cell) => (isleOf[cell] === own ? most(cell) : 0));
    // Nothing that is at its very middle is outside of it.
    for (const point of past.filter(point => farFrom(point, at) > PAST * 2)) {
      const isPast = around(point, PAST, 0);
      for (const cell of stepsFrom(grid, cellAt(point), Math.ceil(PAST * FADES)).keys()) share[cell] *= 1 - isPast(cell);
    }
    return share;
  });
  const sideOf = sidesOf(grounds.map(({ at, radius, cover }) => ({ at, radius: cover?.radius ?? radius })), off);
  for (let cell = 0; cell < grid.count; cell++) {
    const on = shares.flatMap((share, i) => (share[cell] > 0 ? [i] : []));
    if (on.length < 2) continue;
    const parts = on.map(i => on.reduce((so, other) => (other === i ? so : so * (1 - shares[other][cell] * (1 - sideOf(i, other)(cell)))), shares[i][cell]));
    const [all, sum] = [1 - on.reduce((so, i) => so * (1 - shares[i][cell]), 1), parts.reduce((so, part) => so + part, 0)];
    on.forEach((i, n) => (shares[i][cell] = sum > 0 ? parts[n] * all / sum : 0));
  }
  return { each: shares.map(share => cell => share[cell]), areApart: true };
}

/** From 1 to 0 for what is as `far` off as `radius`, over so many cells as `fade`. */
const inside = (far: number, radius: number, fade: number) => smooth(0.5 + (radius - far) / fade);

/** For two of `rounds` how much a cell is on the side of the first, from 0 to 1. It goes by these two alone, so that a border stays when there is another one elsewhere. */
function sidesOf(rounds: readonly Round[], off: Off): (one: number, other: number) => OfCell {
  const areOneMiddle = (i: number, k: number) => farFrom(rounds[i].at, rounds[k].at) < BORDER.wide / 2;
  const areAlike = (i: number, k: number) => Math.min(rounds[i].radius, rounds[k].radius) > Math.max(rounds[i].radius, rounds[k].radius) * ALIKE;
  // Of those in one place and of about one size each has the side that it is put to.
  const middles = rounds.map(({ at }, i) => {
    const twins = rounds.flatMap((_, k) => (k === i || (areOneMiddle(i, k) && areAlike(i, k)) ? [k] : []));
    const [toX, toY] = twins.length > 1 ? AROUND[Math.floor(twins.indexOf(i) / twins.length * AROUND.length)] : [0, 0];
    return { x: at.x + toX * BORDER.wide, y: at.y + toY * BORDER.wide };
  });
  const sides = rounds.map(({ at, radius }, i) => rounds.map((other, k): OfCell => {
    const isOneMiddle = areOneMiddle(i, k);
    // A border that bends farther than this can have the middle of a ground on the other side.
    const bend = (isOneMiddle ? Math.min(radius, other.radius) : farFrom(at, other.at)) * BORDER.bent;
    const [toOne, toOther] = [off(middles[i], bend), off(middles[k], bend)];
    const ahead = (other.radius - radius) * BORDER.smaller;
    const lead = isOneMiddle && !areAlike(i, k) ? Math.sign(ahead) * Math.max(Math.abs(ahead), BORDER.wide / 2) : ahead;
    return cell => smooth(0.5 + (toOther(cell) - toOne(cell) + lead) / BORDER.wide);
  }));
  return (one, other) => sides[one][other];
}

/** By cell, whether it is land: all but what lies toward the sides the sea is on and around the islands, where the grounds, the lakes and the places are on land too, that of the mainland for all that are on no island. All in cells. */
export function dryLand(stages: readonly Stage[], { sea = [], places, grounds = [], lakes = [] }: World, around: Around, chance: Chance): Uint8Array {
  const { grid } = stages[stages.length - 1];
  const islands = grounds.filter(({ island }) => island);
  // Drawn where there is no sea too: what is left to chance after it stays the same when a world gets its first island.
  const lie = chance.field(grid, grid.span / 2.2, 0.55);
  const ships = places.filter(({ afloat, bySea }) => afloat && bySea).map(({ at }) => ({ at, radius: DRIFT }));
  if (sea.length === 0 && islands.length === 0 && ships.length === 0) return new Uint8Array(grid.count).fill(1);
  const ways = sea.map(side => DIRECTIONS[side]);
  // A bay goes straight out where that is no farther than aslant.
  const sides = [...ways.filter(way => !isSlanting(way)), ...ways.filter(isSlanting)];
  const shore = shoreOf(grid, sides, lie);
  // Where no side has the sea, that of a ship comes in over the nearest edge.
  const out = sides.length === 0 && ships.length > 0 ? EDGES : sides;
  const [mainland, sites] = [grounds.filter(({ island }) => !island), places.filter(({ afloat }) => !afloat).map(place => ({ ...place, radius: FIRM }))], own = new Set(sites.filter(({ at }) => !isOff(grid, at)).map(({ at }) => nearestTo(grid, at, () => true)));
  const beside = ({ at }: Pick<WorldPlace, 'at'>) => grid.centres[nearestTo(grid, at, () => true)];
  const onNone = ({ at }: Round, margin: number) => islands.every(island => farFrom(island.at, at) > island.radius + margin);
  // A rock in the sea is a spot too: no other land is around it for that.
  const others = [...[...mainland, ...lakes].filter(land => onNone(land, 0)), ...sites.filter(({ kind, ...site }) => kind !== 'spot' && onNone(site, FIRM))];
  const nearer = nearerTo(grid, islands, others, lie);
  const waters = (all: readonly Round[]) => all.map(({ at, radius }) => around(at, radius, 0.5));
  const harbours = sites.filter(({ bySea, ...site }) => bySea && onNone(site, FIRM)).flatMap(site => [...bayFrom(grid, site.at, sides, ships), ...bayFrom(grid, site.at, out, [])].slice(0, 1).map(bay => ({ at: beside(site), ...bay })));
  const routes = ships.flatMap(ship => bayFrom(grid, ship.at, out, []).map(bay => ({ at: beside(ship), ...bay })));
  const onIsles = islands.flatMap(island => sites.filter(({ at, bySea }) => bySea && farFrom(island.at, at) <= island.radius + FIRM).map(site => ({ at: beside(site), way: wayOff(island.at, site.at), from: site.at, island })));
  const [ofHarbours, ofShips] = [harbours, routes].map(all => all.map(({ at, way, most }) => channelIn(grid, at, way, most)));
  const basins = [...[...harbours, ...onIsles].map(({ at, way }) => channelIn(grid, at, way, BASIN.off + BASIN.long)), ...ofShips];
  const channels = [...ofHarbours, ...ofShips, ...waters(ships)];
  const bays = [...basins, ...channels, ...waters([...harbours, ...routes].flatMap(({ rounds }) => rounds))];
  const isles = islands.map(island => ({
    land: around(island.at, island.radius * ISLAND.firm, 0.3),
    inlets: onIsles.filter(one => one.island === island).flatMap(({ at, from, way }) => [channelIn(grid, at, way, island.radius * ISLAND.most - farFrom(island.at, from)), ...waters(inletOf(island, from, way))]),
  }));
  const wide = mainland.map(({ at, radius }) => around(at, radius * 0.8, 0.3));
  const firm = [...lakes.map(({ at, radius }) => around(at, radius * 1.5, 0.3)), ...sites.map(({ at }) => around(at, FIRM, 0))], middles = mainland.map(({ at }) => around(at, FIRM, 0));
  const isDry = (cell: number) => {
    if (own.has(cell)) return true;
    const straits = nearer(cell) / STRAIT;
    const island = isles.reduce((best, { land, inlets }) => Math.max(best, land(cell) * (1 - most(inlets, cell))), 0) * smooth(straits - 1);
    // A bay goes into a ground, short of its middle.
    const bay = most(bays, cell);
    return 0.55 - 1.5 * Math.max(shore(cell), smooth(straits), bay) + 1.1 * Math.max(island, most(wide, cell) * (1 - bay), most(middles, cell) * (1 - most(channels, cell)), most(firm, cell) * (1 - most(basins, cell))) > 0;
  };
  // A bay that land lies across is none.
  const open = cellsWhere(grid, cell => !isDry(cell) && isAtOpen(grid, cell));
  const isLand = new Uint8Array(grid.count).fill(1);
  for (const cell of open) isLand[cell] = 0;
  for (const cell of open) {
    for (const next of grid.neighbours[cell]) {
      if (isLand[next] === 0 || isDry(next)) continue;
      isLand[next] = 0;
      open.push(next);
    }
  }
  // A world of islands has no mainland, but at most rocks.
  if (islands.length > 0 && others.length === 0) return isLand;
  const things = [...mainland, ...lakes, ...sites].filter(land => onNone(land, FIRM)).map(({ at }) => at);
  const isStrait = (cell: number) => nearer(cell) > 0 && islands.some(({ at, radius }) => farFrom(at, grid.centres[cell]) < radius * ISLAND.most + STRAIT);
  putCapes(stages, isLand, things, { depth: shore, bay: cell => most(bays, cell), isStrait }, around);
  return isLand;
}

const isSlanting = ([x, y]: Way) => x !== 0 && y !== 0;

/** How much a cell is in the sea on `sides`: from 0 well inland to 1 at the edge, along a coast as uneven as `lie`. */
function shoreOf(grid: Grid, sides: readonly Way[], lie: Float64Array): OfCell {
  // The sea in the north and in the east is in the northeast too, and no farther in where all three are said.
  const [straight, slanting] = [sides.filter(side => !isSlanting(side)), sides.filter(isSlanting)];
  return cell => {
    const [x, y] = placeOf(grid, cell);
    /** Rounded where the sides meet. */
    const farTo = (all: readonly Way[]) => Math.sqrt(all.reduce((sum, [toX, toY]) => {
      const one = Math.max(0, (x * toX + y * toY) / (Math.abs(toX) + Math.abs(toY)));
      return sum + one * one;
    }, 0));
    return smooth((Math.max(farTo(straight), farTo(slanting)) + Math.max(-1, lie[cell]) * COAST.uneven - COAST.from) / COAST.deep);
  };
}

/** How much nearer a cell is to the nearest of `islands` than to any of the `others`, along a line as uneven as `lie`. */
function nearerTo({ centres, span }: Grid, islands: readonly Round[], others: readonly Round[], lie: Float64Array): OfCell {
  if (islands.length === 0) return () => 0;
  const offOf = (things: readonly Round[], cell: number) => things.reduce((least, { at, radius }) => Math.min(least, farFrom(centres[cell], at) - radius), Infinity);
  return cell => offOf(others, cell) - offOf(islands, cell) + Math.max(0, lie[cell]) * span * UNEVEN;
}

const farIn = ({ cols, rows }: GridSize, before: Pick<First, 'left' | 'top'>, from: MapPoint, [x, y]: Way) =>
  Math.min(x === 0 ? Infinity : x > 0 ? cols - before.left - from.x : before.left + from.x, y === 0 ? Infinity : y > 0 ? rows - before.top - from.y : before.top + from.y);

/** The way from `from` to the nearest of the sides the sea is on and of the `ships`, how far it is at most, and the bay that goes there from beside it, wider toward the end; none where there is neither. */
function bayFrom({ cols, rows, first }: Grid, from: MapPoint, sides: readonly Way[], ships: readonly Round[]): { readonly way: Way; readonly most: number; readonly rounds: readonly Round[] }[] {
  const toSides = sides.map(side => {
    const [x, y] = side, length = Math.sqrt(x * x + y * y);
    return { way: [x / length, y / length] as const, far: farIn(first, { left: 0, top: 0 }, from, side), most: farIn({ cols, rows }, first, from, side) * length, wider: WIDER / length };
  });
  const toShips = ships.map(({ at }) => ({ at, far: farFrom(from, at) })).filter(({ far }) => far > 0).map(({ at, far }) => ({ way: [(at.x - from.x) / far, (at.y - from.y) / far] as const, far, most: far, wider: WIDER }));
  const [nearest] = [...toSides, ...toShips].sort((a, b) => a.far - b.far);
  if (!nearest) return [];
  const { way, most, wider } = nearest, [toX, toY] = way, rounds: Round[] = [];
  for (let far = 4, radius = 2; far < most + radius; far += radius, radius *= 1 + wider) rounds.push({ at: { x: from.x + toX * far, y: from.y + toY * far }, radius });
  return [{ way, most, rounds }];
}

/** The way straight on from `behind` at `from`, of length 1; southward where both are one point. */
export function wayOff(behind: MapPoint, from: MapPoint): Way {
  const out = farFrom(behind, from);
  return out > 0 ? [(from.x - behind.x) / out, (from.y - behind.y) / out] : [0, 1];
}

/** An inlet from beside `from`, on `island`, out to the sea around that. */
function inletOf(island: Round, from: MapPoint, [toX, toY]: Way): Round[] {
  const out = farFrom(island.at, from);
  const inlet: Round[] = [];
  for (let far = 4; out + far < island.radius * ISLAND.most; far += 2) inlet.push({ at: { x: from.x + toX * far, y: from.y + toY * far }, radius: 2 });
  return inlet;
}

/** What the land is like, `rough` as it is: by `climate`, and in the grounds the more as they say the more each has of it. */
export function naturesOf(grid: Grid, isLand: Uint8Array, rough: Float64Array, grounds: readonly WorldGround[], climate: Climate, { each, areApart }: Holds, chance: Chance): Natures {
  const dry = cellsWhere(grid, cell => isLand[cell] === 1);
  const uneven = chance.field(grid, grid.span / 12, 0.6);
  const settled = (natural: Float64Array, of: keyof Natures) => natural.map((value, cell) => clamp(grounds.reduce((so, { [of]: wanted }, i) => {
    if (wanted === undefined) return so;
    const [share, own] = [each[i](cell) * SURE.share, wanted + uneven[cell] * SURE.uneven];
    return areApart ? so + (own - value) * share : so * (1 - share) + own * share;
  }, value), 0, 1));
  const mild = (values: Float64Array, middle: number) => sharesOf(grid, dry, values, 0.5).map(share => middle + (share * 2 - 1) * MOST_OFF);
  return {
    height: settled(sharesOf(grid, dry, heightsOf(grid, isLand, rough, chance), climate.mountains), 'height'),
    temperature: settled(mild(warmthOf(grid, chance), climate.temperature), 'temperature'),
    moisture: settled(mild(wetnessOf(grid, chance), climate.moisture), 'moisture'),
  };
}
