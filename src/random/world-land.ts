import type { MapPoint } from '../hex-layout.js';
import type { Box } from '../tile-box.js';
import { clamp } from '../tile-values.js';
import type { Climate } from './biomes.js';
import { sharesOf, type Chance } from './chance.js';
import type { Natures } from './countryside.js';
import { cellsWhere, farFrom, offEdge, type Grid } from './grid.js';
import { heightsOf, placeOf, warmthOf, wetnessOf } from './land.js';
import { DIRECTIONS, type World, type WorldGround } from './world.js';

type Way = readonly [x: number, y: number];
/** A value for each cell. */
export type OfCell = (cell: number) => number;
/** From 1 around a point to 0 past `radius` of it, both in cells, with an edge as uneven as `bent`. */
export type Around = (at: MapPoint, radius: number, bent: number) => OfCell;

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
/** How far the climate is off the usual at most, either way: so that nothing is a desert that nobody wrote of. */
const MOST_OFF = 0.17;
/** How much a ground decides in its middle, and how uneven it is. */
const SURE = { share: 0.88, uneven: 0.12 } as const;

const smooth = (value: number) => {
  const share = clamp(value, 0, 1);
  return share * share * (3 - 2 * share);
};
const most = (of: readonly OfCell[], cell: number) => of.reduce((best, one) => Math.max(best, one(cell)), 0);

/** What a map shows of a world: all that is in it, with room around that. */
export function frameOf({ places, grounds = [], lakes = [], rivers = [], sea = [], width = 0, height = 0 }: World, cellSize: number): Box {
  const points = [...places.map(({ at }) => at), ...rivers.flatMap(({ through }) => through)].map(at => ({ at, radius: 0 }));
  const box = [...points, ...grounds, ...lakes].reduce((all, { at: { x, y }, radius }) => ({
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

export function aroundIn(grid: Grid, chance: Chance): Around {
  const { centres, span } = grid;
  const [bendX, bendY] = [chance.field(grid, span / BENDS.across, 0.55), chance.field(grid, span / BENDS.across, 0.55)];
  return (at, radius, bent) => {
    const far = Math.min(radius * bent, span / BENDS.across * BENDS.most);
    return cell => {
      const { x, y } = centres[cell];
      return smooth(1.45 - farFrom({ x: x + bendX[cell] * far, y: y + bendY[cell] * far }, at) / radius);
    };
  };
}

/** By cell, whether it is land: all but what lies toward the sides the sea is on, where the grounds, the lakes and the places are on land too. All in cells. */
export function dryLand(grid: Grid, { sea = [], places, grounds = [], lakes = [] }: World, around: Around, chance: Chance): Uint8Array {
  if (sea.length === 0) return new Uint8Array(grid.count).fill(1);
  const sides = sea.map(side => DIRECTIONS[side]);
  const shore = shoreOf(grid, sides, chance.field(grid, grid.span / 2.2, 0.55));
  const bays = places.filter(({ bySea }) => bySea).flatMap(({ at }) => bayOf(grid, at, sides)).map(({ at, radius }) => around(at, radius, 0.5));
  const firm = [...grounds.map(({ at, radius }) => around(at, radius * 0.8, 0.3)), ...lakes.map(({ at, radius }) => around(at, radius * 1.5, 0.3)), ...places.map(({ at }) => around(at, FIRM, 0))];
  const isDry = (cell: number) => 0.55 - 1.5 * Math.max(shore(cell), most(bays, cell)) + 1.1 * most(firm, cell) > 0;
  // A bay that land lies across is none.
  const open = cellsWhere(grid, cell => !isDry(cell) && offEdge(grid, cell) === 0);
  const isLand = new Uint8Array(grid.count).fill(1);
  for (const cell of open) isLand[cell] = 0;
  for (const cell of open) {
    for (const next of grid.neighbours[cell]) {
      if (isLand[next] === 0 || isDry(next)) continue;
      isLand[next] = 0;
      open.push(next);
    }
  }
  return isLand;
}

/** How much a cell is in the sea on `sides`: from 0 well inland to 1 at the edge, along a coast as uneven as `lie`. */
function shoreOf(grid: Grid, sides: readonly Way[], lie: Float64Array): OfCell {
  return cell => {
    const [x, y] = placeOf(grid, cell);
    const far = sides.map(([toX, toY]) => Math.max(0, (x * toX + y * toY) / (Math.abs(toX) + Math.abs(toY))));
    // Rounded where the sides meet.
    return smooth((Math.sqrt(far.reduce((sum, one) => sum + one * one, 0)) + Math.max(-1, lie[cell]) * COAST.uneven - COAST.from) / COAST.deep);
  };
}

/** A bay from beside `from` to the nearest of the sides the sea is on, wider toward it. */
function bayOf({ cols, rows }: Grid, from: MapPoint, sides: readonly Way[]): { readonly at: MapPoint; readonly radius: number }[] {
  const farTo = ([x, y]: Way) => Math.min(x === 0 ? Infinity : x > 0 ? cols - from.x : from.x, y === 0 ? Infinity : y > 0 ? rows - from.y : from.y);
  const [toX, toY] = sides.reduce((best, side) => (farTo(side) < farTo(best) ? side : best));
  const bay: { at: MapPoint; radius: number }[] = [];
  for (let far = 4, radius = 2; far < farTo([toX, toY]) + radius; far += radius, radius *= 1.35) bay.push({ at: { x: from.x + toX * far, y: from.y + toY * far }, radius });
  return bay;
}

/** What the land is like, `rough` as it is: by `climate`, and in the grounds the more as they say the nearer to their middle. */
export function naturesOf(grid: Grid, isLand: Uint8Array, rough: Float64Array, grounds: readonly WorldGround[], climate: Climate, around: Around, chance: Chance): Natures {
  const dry = cellsWhere(grid, cell => isLand[cell] === 1);
  const uneven = chance.field(grid, grid.span / 12, 0.6);
  const holds = grounds.map(({ at, radius }) => around(at, radius, 0.45));
  const settled = (natural: Float64Array, of: keyof Natures) => natural.map((value, cell) => clamp(grounds.reduce((so, { [of]: wanted }, i) => {
    if (wanted === undefined) return so;
    const share = holds[i](cell) * SURE.share;
    return so * (1 - share) + (wanted + uneven[cell] * SURE.uneven) * share;
  }, value), 0, 1));
  const mild = (values: Float64Array, middle: number) => sharesOf(grid, dry, values, 0.5).map(share => middle + (share * 2 - 1) * MOST_OFF);
  return {
    height: settled(sharesOf(grid, dry, heightsOf(grid, isLand, rough, chance), climate.mountains), 'height'),
    temperature: settled(mild(warmthOf(grid, chance), climate.temperature), 'temperature'),
    moisture: settled(mild(wetnessOf(grid, chance), climate.moisture), 'moisture'),
  };
}
