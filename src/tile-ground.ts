import { SIDES, pastSide, type GridSize } from './hex-layout.js';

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
 * `land` has for each cell the one terrain that stands for all with the ground of its own, where several have the same.
 */
export function shownGround(terrain: Int16Array, { cols, rows }: GridSize, terrains: readonly FootedTerrain[], land = terrain): Int16Array {
  const ground = land.slice();
  const footingOf = (at: number) => terrains[terrain[at]]?.footing;
  const isOpen = Array.from(terrain, (_, at) => footingOf(at) === 'around');
  if (!isOpen.includes(true)) return ground;

  const besideOf = (at: number) => SIDES.map((_, side) => pastSide(at % cols, Math.floor(at / cols), side))
    .flatMap(([col, row]) => (col >= 0 && row >= 0 && col < cols && row < rows ? [row * cols + col] : []));
  const isSettled = (at: number) => !isOpen[at] && (footingOf(at) === 'around' || footingOf(at) === 'land');
  const mostAround = (at: number) => {
    const around = besideOf(at).filter(isSettled).map(near => ground[near]);
    const count = (index: number) => around.filter(other => other === index).length;
    return around.reduce((best, index) => (count(index) - count(best) || terrains[best].height - terrains[index].height || best - index) > 0 ? index : best);
  };
  let edge = isOpen.flatMap((open, at) => (open && besideOf(at).some(isSettled) ? [at] : []));
  while (edge.length > 0) {
    const found = edge.map(mostAround);
    edge.forEach((at, i) => {
      ground[at] = found[i];
      isOpen[at] = false;
    });
    edge = [...new Set(edge.flatMap(besideOf))].filter(at => isOpen[at]);
  }
  return ground;
}
