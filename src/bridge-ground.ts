import type { Beside } from './bridge-cells.js';
import { ALL_SIDES, SIDES, besideIn, type MapPart } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { runsOf } from './tile-bands.js';
import { shownGround, type FootedTerrain } from './tile-ground.js';
import { remembered } from './tile-values.js';

/** How many cells into bridges beside each other what is around them goes on. */
const RINGS = 8;

/** What can go on under a bridge, that which does so first: water in the cells that lie over it, then what more of is beside them, water or land, and what runs through its cells as a strip only without either. */
const UNDER: readonly ((beside: Beside) => boolean)[] = [beside => beside === 'water', beside => beside === 'water' || beside === 'land', beside => beside !== 'bridge'];

/** What is past each side of a cell; null where nobody sees it. */
type Sides = readonly (Beside | null)[];

/** `ground` with what goes on under the bridges in their cells; one with nothing around it lies on its own. `besides` and `terrains` go by the indexes in `ground`. */
export function groundUnderBridges(ground: Int16Array, part: MapPart, terrains: readonly FootedTerrain[], besides: readonly Beside[]): Int16Array {
  const cells = Array.from(ground.keys()).filter(cell => ground[cell] !== UNSEEN && besides[ground[cell]] === 'bridge');
  if (cells.length === 0) return ground;
  // Water does not come to a cell through one that has the shore.
  const [shut, shutOff] = [terrains.length, ground.slice()];
  for (const cell of dryOf(cells, ground, part, besides)) shutOff[cell] = shut;
  const under = ground.slice();
  UNDER.forEach((goesOn, i) => {
    const from = i === 0 ? shutOff : ground;
    const footed = [...besides.map((beside, of): FootedTerrain => ({ height: terrains[of].height, footing: beside === 'bridge' ? 'around' : goesOn(beside) ? 'land' : 'built' })), { height: 0, footing: 'built' } as const];
    const shown = shownGround(from, part, footed, ground, RINGS);
    for (const cell of cells) if (under[cell] === ground[cell]) under[cell] = shown[cell];
  });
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
