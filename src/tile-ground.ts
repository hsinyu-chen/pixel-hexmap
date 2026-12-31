import { besideIn, type MapPart } from './hex-layout.js';

/** What a terrain has under it: ground of its own, on which one that stands on the land around it can stand or, on `built` ground and water, not; or that land. */
export type Footing = 'land' | 'built' | 'around';

/** What of a terrain decides which ground shows. */
export interface FootedTerrain {
  readonly footing: Footing;
  readonly height: number;
}

/**
 * By a cell's row-major index: the index of the terrain whose ground shows there, given that of its own in `terrain`, negative for a cell
 * never seen, which counts for nothing. Those that stand on the land around them take it from their edge inwards, a ring at a time, each
 * cell what most of the cells beside it show, of two as many the lower one and then the one with the lower index; with none around they show their own.
 * `land` has for each cell the one terrain that stands for all with the ground of its own, where several have the same. Those more than `most` rings in stay on their own.
 */
export function shownGround(terrain: Int16Array, part: MapPart, terrains: readonly FootedTerrain[], land = terrain, most = Infinity): Int16Array {
  return groundOn(cellsOf(terrain, terrains.map(({ footing }) => footing === 'around')), terrain, part, terrains, land, most);
}

/** The cells whose terrain in `terrain`, by its index in `which`, is one of those. */
export function cellsOf(terrain: Int16Array, which: readonly boolean[]): readonly number[] {
  const cells: number[] = [];
  for (let at = 0; at < terrain.length; at++) if (terrain[at] >= 0 && which[terrain[at]]) cells.push(at);
  return cells;
}

/** The {@link shownGround} of a map whose cells of terrains that stand on the land around them are `open`. */
export function groundOn(open: readonly number[], terrain: Int16Array, part: MapPart, terrains: readonly FootedTerrain[], land: Int16Array, most: number): Int16Array {
  const ground = land.slice();
  if (open.length === 0) return ground;

  const footings = terrains.map(({ footing }) => footing);
  const isOpen = new Uint8Array(terrain.length);
  for (const at of open) isOpen[at] = 1;
  const near = (at: number) => besideIn(part, at).filter(cell => cell >= 0);
  const isSettled = (at: number) => !isOpen[at] && (footings[terrain[at]] === 'around' || footings[terrain[at]] === 'land');
  const mostAround = (at: number) => {
    const around = near(at).filter(isSettled).map(cell => ground[cell]);
    const count = (index: number) => around.filter(other => other === index).length;
    return around.reduce((best, index) => (count(index) - count(best) || terrains[best].height - terrains[index].height || best - index) > 0 ? index : best);
  };
  let edge = open.filter(at => near(at).some(isSettled));
  for (let ring = 0; ring < most && edge.length > 0; ring++) {
    const found = edge.map(mostAround);
    edge.forEach((at, i) => {
      ground[at] = found[i];
      isOpen[at] = 0;
    });
    edge = [...new Set(edge.flatMap(at => near(at)))].filter(at => isOpen[at]);
  }
  return ground;
}
