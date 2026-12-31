import type { Beside } from './bridge-cells.js';
import { ALL_SIDES, SIDES, besideIn, runsOf, type MapPart } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { cellsOf, groundOn, type FootedTerrain } from './tile-ground.js';
import { remembered } from './tile-values.js';

/** How many cells into bridges, or ferries, beside each other what is around them goes on. */
const RINGS = 8;

/** What a terrain is to a ferry. */
export interface FerryTerrain {
  readonly height: number;
  readonly isWater: boolean;
  readonly isFerry: boolean;
}

/** All that can be beside a bridge, water below land. */
const BESIDES: readonly Beside[] = ['water', 'land', 'way', 'wall', 'bridge'];

/** What is past each side of a cell; null where nobody sees it. */
type Sides = readonly (Beside | null)[];

/** The `terrain` of a part of a map with the water that more of is beside them in the cells of its ferries; one without any keeps its own. `terrains` go by the indexes in it. */
export function waterUnderFerries(terrain: Int16Array, part: MapPart, terrains: readonly FerryTerrain[]): Int16Array {
  const cells = cellsOf(terrain, terrains.map(({ isFerry }) => isFerry));
  if (cells.length === 0) return terrain;
  return groundOn(cells, terrain, part, terrains.map(({ height, isWater, isFerry }) => ({ height, footing: isFerry ? 'around' : isWater ? 'land' : 'built' })), terrain, RINGS);
}

/**
 * `ground` with what goes on under the bridges in their cells; one with nothing around it lies on its own. `besides` and `terrains` go by the indexes in `ground`.
 * Whether that is water or land follows from `besides` alone, so that two maps with the same there have the same shores.
 */
export function groundUnderBridges(ground: Int16Array, part: MapPart, terrains: readonly FootedTerrain[], besides: readonly Beside[]): Int16Array {
  const cells = cellsOf(ground, besides.map(beside => beside === 'bridge'));
  if (cells.length === 0) return ground;
  // Water does not come to a cell through one that has the shore.
  const dry = dryOf(cells, ground, part, besides);
  const [shut, shutOff] = [terrains.length, ground.slice()];
  for (const cell of dry) shutOff[cell] = shut;
  const kinds = besides.map(beside => BESIDES.indexOf(beside));
  /** A terrain at `height` where nothing goes on under a bridge but `these`. */
  const footed = (beside: Beside, height: number, these: readonly Beside[]): FootedTerrain => ({ height, footing: beside === 'bridge' ? 'around' : these.includes(beside) ? 'land' : 'built' });
  const shownOf = (these: readonly Beside[], from = ground, open = cells) => groundOn(open, from, part, [...besides.map((beside, of) => footed(beside, terrains[of].height, these)), { height: 0, footing: 'built' }], ground, RINGS);
  const over = shownOf(['water'], shutOff, cells.filter(cell => shutOff[cell] !== shut));
  const around = ground.map(of => (of === UNSEEN ? UNSEEN : kinds[of]));
  const most = groundOn(cells, around, part, BESIDES.map((beside, height) => footed(beside, height, ['water', 'land'])), around, RINGS);
  const [water, land, strips] = [shownOf(['water']), shownOf(['land']), shownOf(['way', 'wall'])];
  const under = ground.slice();
  // Water in the cells that lie over it, then what more of is beside them, water or land, and what runs through its cells as a strip only without either.
  for (const cell of cells) {
    const beside = BESIDES[most[cell]];
    under[cell] = over[cell] !== ground[cell] ? over[cell] : beside === 'water' ? water[cell] : beside === 'land' ? land[cell] : strips[cell];
  }
  return under;
}

/** Those of the bridges in `cells` that lie on the shore or on land, and not over water. */
function dryOf(cells: readonly number[], ground: Int16Array, part: MapPart, besides: readonly Beside[]): readonly number[] {
  const sidesOf = remembered((cell): Sides => besideIn(part, cell).map(at => (at < 0 || ground[at] === UNSEEN ? null : besides[ground[at]])));
  const dry = new Set(cells.filter(cell => !isWet(sidesOf(cell))));
  const dryFrom = (cell: number, side: number) => {
    const line: number[] = [];
    for (let at = besideIn(part, cell)[side]; line.length < RINGS && dry.has(at); at = besideIn(part, at)[side]) line.push(at);
    return line;
  };
  return [...dry].filter(cell => ![0, 1, 2].some(side => isCrossed([...dryFrom(cell, side + 3).reverse(), cell, ...dryFrom(cell, side)].map(sidesOf), side)));
}

/** Whether there can be water under a bridge with these beside it: with some between two shores or on most sides of it, beside one of a single cell, or with nothing but more bridge around it. */
function isWet(near: Sides): boolean {
  const waters = ALL_SIDES.filter(side => near[side] === 'water');
  return runsOf(waters).length > 1 || waters.length > 2 || (waters.length > 0 && !near.includes('bridge')) || near.every(beside => beside === null || beside === 'bridge');
}

/** Whether water goes through under a line of cells beside each other by `side`, none of which has it on more than one of its own: it comes to both ends, where no more bridge follows, and not along one shore. */
function isCrossed(line: readonly Sides[], side: number): boolean {
  const isWater = (near: Sides, by: number) => near[by % SIDES.length] === 'water';
  const comesTo = (near: Sides, by: number) => near[by] !== 'bridge' && [by - 1, by, by + 1].some(one => isWater(near, one + SIDES.length));
  return comesTo(line[0], side + 3) && comesTo(line[line.length - 1], side) && [side + 1, side + 4].every(bank => line.some(near => !isWater(near, bank) || !isWater(near, bank + 1)));
}
