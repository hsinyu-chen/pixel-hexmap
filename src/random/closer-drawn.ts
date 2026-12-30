import { SIDES, centerAt, farFrom, hexDistance, pastSide, standsEast, type MapPoint } from '../hex-layout.js';
import type { Bend } from './closer-bend.js';
import { stepsFrom, type Grid } from './grid.js';

/** How far from a wall a road goes that comes along it to a gate, in cells. */
const BESIDE_WALL = 2;

/** The column and the row of a cell of the closer map. */
export type Spot = readonly [col: number, row: number];

/** A curve from one point of the first map to another, drawn towards a third; the number of its look, -1 for a street that the first map does not have; how many of the cells beside each of its own are of it too, counted from the east; and for a road the look that it has over a river where it comes to a bridge of the first map. */
export type DrawnCurve = readonly [fromX: number, fromY: number, overX: number, overY: number, toX: number, toY: number, look: number, more: number, bridge?: number];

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

/** The lines of a map on a part of the closer one, and the looks of the bridges that its roads are on over a river. */
export function drawnLines({ rivers, walls, roads, bend, grid, cellAt }: Drawing): Readonly<Record<'rivers' | 'walls' | 'roads' | 'bridges', DrawnLine>> {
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
  const bridges: DrawnLine = new Map();
  for (const curve of roads) {
    const [, , , , , , look, , bridge] = curve;
    for (const at of cellsAlong(curve)) {
      if (!road.has(at)) road.set(at, look);
      if (bridge !== undefined && !bridges.has(at)) bridges.set(at, bridge);
    }
  }
  makeThin(grid, road, cell => wall.has(cell));
  return { rivers: river, walls: wall, roads: road, bridges };
}

/** Takes each road that goes along a wall for some cells through it in one of them, and beside it over cells that are `isOpen` to where it comes from and goes on to. Where that cannot be it stays. */
export function throughOneGate(grid: Grid, roads: DrawnLine, walls: DrawnLine, isOpen: (cell: number) => boolean): void {
  const { neighbours } = grid;
  const known = new Set<number>();
  for (const start of [...roads.keys()].filter(cell => walls.has(cell)).sort((a, b) => a - b)) {
    if (known.has(start)) continue;
    const run = new Set([start]);
    for (const cell of run) for (const beside of neighbours[cell]) if (roads.has(beside) && walls.has(beside)) run.add(beside);
    for (const cell of run) known.add(cell);
    if (run.size < 2) continue;
    const ends = new Set([...run].flatMap(cell => neighbours[cell].filter(beside => roads.has(beside) && !run.has(beside))));
    const near = new Set([...run].flatMap(cell => [...stepsFrom(grid, cell, BESIDE_WALL).keys()]).filter(cell => !walls.has(cell) && isOpen(cell)));
    const ways = [...run].sort((a, b) => a - b).map(gate => ({ gate, cells: wayTo(gate) })).filter(way => way.cells !== null);
    if (ways.length === 0) continue;
    const { gate, cells } = ways.reduce((best, way) => (way.cells!.size < best.cells!.size ? way : best));
    const looks = new Map([...cells!].map(([cell, end]) => [cell, roads.get(end)!]));
    for (const cell of run) if (cell !== gate) roads.delete(cell);
    for (const [cell, look] of looks) if (!roads.has(cell)) roads.set(cell, look);
    makeThin(grid, roads, cell => !cells!.has(cell));

    /** The cells beside the wall from all of the ends to `gate`, each with the end that it leads to; null where there is no way to one of them. */
    function wayTo(gate: number): ReadonlyMap<number, number> | null {
      const before = new Map([[gate, gate]]);
      for (const cell of before.keys()) {
        if (cell !== gate && ends.has(cell)) continue;
        for (const beside of neighbours[cell]) if (!before.has(beside) && (ends.has(beside) || near.has(beside))) before.set(beside, cell);
      }
      const way = new Map<number, number>();
      for (const end of ends) {
        if (!before.has(end)) return null;
        for (let cell = end; cell !== gate && !way.has(cell); cell = before.get(cell)!) way.set(cell, end);
      }
      return way;
    }
  }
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
