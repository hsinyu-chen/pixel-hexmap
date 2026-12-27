import { SIDES, centerAt, hexDistance, pastSide, standsEast, type MapPoint } from '../hex-layout.js';
import type { Bend } from './closer-bend.js';
import { farFrom, type Grid } from './grid.js';

/** The column and the row of a cell of the closer map. */
export type Spot = readonly [col: number, row: number];

/** A curve from one point of the first map to another, drawn towards a third; the number of its look, -1 for a street that the first map does not have; and how many of the cells beside each of its own are of it too, counted from the east. */
export type DrawnCurve = readonly [fromX: number, fromY: number, overX: number, overY: number, toX: number, toY: number, look: number, more: number];

/** The cells of lines, each with the number of its look. */
export type DrawnLine = Map<number, number>;

interface Drawing {
  readonly rivers: readonly DrawnCurve[];
  readonly walls: readonly DrawnCurve[];
  readonly roads: readonly DrawnCurve[];
  readonly bend: Bend;
  /** The part of the closer map that is made. */
  readonly grid: Grid;
  /** The cell of it that is in a column and a row of the closer map; null off it. */
  readonly cellAt: (spot: Spot) => number | null;
}

/** The lines of a map on a part of the closer one. */
export function drawnLines({ rivers, walls, roads, bend, grid, cellAt }: Drawing): Readonly<Record<'rivers' | 'walls' | 'roads', DrawnLine>> {
  /** The cells of the part on a curve, each beside the one before it. */
  const cellsAlong = ([fromX, fromY, overX, overY, toX, toY]: DrawnCurve): number[] => {
    const pointAt = (t: number) => {
      const s = 1 - t;
      return bend.closer({ x: s * s * fromX + 2 * s * t * overX + t * t * toX, y: s * s * fromY + 2 * s * t * overY + t * t * toY });
    };
    // On the part or not: what is left out must not depend on where the line comes to the part.
    const way: Spot[] = [];
    const add = (point: MapPoint) => {
      const spot = spotOf(point);
      const [last, before] = [way.at(-1), way.at(-2)];
      if (last?.[0] === spot[0] && last[1] === spot[1]) return;
      if (before && areBeside(before, spot)) way.pop();
      way.push(spot);
    };
    let from = pointAt(0);
    add(from);
    const steps = Math.ceil(farFrom(from, pointAt(1)) / 2) + 4;
    for (let i = 1; i <= steps; i++) {
      const to = pointAt(i / steps);
      const parts = Math.ceil(farFrom(from, to) * 3) + 1;
      for (let part = 1; part <= parts; part++) add({ x: from.x + (to.x - from.x) * part / parts, y: from.y + (to.y - from.y) * part / parts });
      from = to;
    }
    return way.map(cellAt).filter(cell => cell !== null);
  };

  const river: DrawnLine = new Map();
  for (const curve of rivers) {
    const [, , , , , , look, more] = curve;
    for (const at of cellsAlong(curve)) for (const one of [at, ...grid.neighbours[at].slice(0, more)]) river.set(one, look);
  }
  const wall: DrawnLine = new Map(walls.flatMap(curve => cellsAlong(curve).map(at => [at, curve[6]] as const)));
  makeThin(grid, wall, () => false);
  const road: DrawnLine = new Map();
  for (const curve of roads) for (const at of cellsAlong(curve)) if (!road.has(at)) road.set(at, curve[6]);
  makeThin(grid, road, cell => wall.has(cell));
  return { rivers: river, walls: wall, roads: road };
}

/** The column and the row of the cell that a point is in, on a map without edges. */
export function spotOf({ x, y }: MapPoint): Spot {
  let best: Spot = [0, 0];
  let least = Infinity;
  for (let row = Math.floor(y) - 1; row < Math.floor(y) + 2; row++) {
    const col = Math.round(x - 0.75 - (standsEast(row) ? 0.25 : -0.25));
    const centre = centerAt(col, row);
    const far = hexDistance(x - centre.x, y - centre.y);
    if (far < least) [best, least] = [[col, row], far];
  }
  return best;
}

function areBeside([col, row]: Spot, [otherCol, otherRow]: Spot): boolean {
  return SIDES.some((_, side) => {
    const [besideCol, besideRow] = pastSide(col, row, side);
    return besideCol === otherCol && besideRow === otherRow;
  });
}

/** Takes from a line the cells that it holds together without, but those that `isKept`. */
export function makeThin({ neighbours }: Grid, line: Map<number, unknown>, isKept: (cell: number) => boolean): void {
  for (const cell of [...line.keys()].sort((a, b) => a - b)) {
    const on = neighbours[cell].filter(beside => line.has(beside));
    if (on.length < 2 || isKept(cell)) continue;
    const together = new Set([on[0]]);
    for (const one of together) for (const next of neighbours[one]) if (on.includes(next)) together.add(next);
    if (together.size === on.length) line.delete(cell);
  }
}
