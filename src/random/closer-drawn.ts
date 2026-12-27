import { SIDES, pastSide, type MapPoint } from '../hex-layout.js';
import type { Bend } from './closer-bend.js';
import type { Lines, Net } from './closer-lines.js';
import { farFrom, type Grid } from './grid.js';

export interface DrawnLines {
  /** The cells of rivers, each with the cell of the first map that has its look. */
  readonly rivers: ReadonlyMap<number, number>;
  /** Those of roads in the same way; null for a street that the first map does not have. */
  readonly roads: ReadonlyMap<number, number | null>;
  /** Those of walls in the same way. */
  readonly walls: ReadonlyMap<number, number>;
}

export type Spot = readonly [col: number, row: number];

interface Drawing {
  readonly lines: Lines;
  readonly bend: Bend;
  /** The part of the closer map that is made. */
  readonly grid: Grid;
  /** The column and the row on the closer map of the cell that a point is in, and the cell of the part that it is; null off that. */
  readonly spotOf: (point: MapPoint) => Spot;
  readonly cellAt: (spot: Spot) => number | null;
  readonly finer: number;
}

/** From how many cells of the first map on a river has how many cells beside each of its middle ones: all, or the two to the east and southeast, which make it two wide whichever way it goes. */
const WIDTHS = [{ from: 25, more: 6 }, { from: 11, more: 2 }];
/** How far a road goes straight on where it crosses something, and how far beside a river one runs that goes along it, in cells of the first map. */
const [STRAIGHT, BESIDE] = [0.35, 0.3];

/** The lines of a map on a part of the closer one. */
export function drawnLines({ lines: { rivers, roads, walls, lengths, kinds, centres }, bend, grid, spotOf, cellAt, finer }: Drawing): DrawnLines {
  const between = (one: number, other: number): MapPoint => ({ x: (centres[one].x + centres[other].x) / 2, y: (centres[one].y + centres[other].y) / 2 });
  const [first, last] = [grid.centres[0], grid.centres[grid.count - 1]];
  /** The cells of a line that may come to the part. */
  const near = (net: Net) => [...net].filter(([cell, on]) => {
    const ends = [centres[cell], ...on.map(other => between(cell, other))].map(at => bend.closer(at));
    const room = finer / 2;
    return ends.some(({ x }) => x > first.x - room) && ends.some(({ x }) => x < last.x + room) && ends.some(({ y }) => y > first.y - room) && ends.some(({ y }) => y < last.y + room);
  });
  /** The cells of the part on the curve from `a` to `b` that is drawn towards `over`, each beside the one before it. */
  const cellsAlong = (a: MapPoint, over: MapPoint, b: MapPoint): number[] => {
    const pointAt = (t: number) => {
      const s = 1 - t;
      return bend.closer({ x: s * s * a.x + 2 * s * t * over.x + t * t * b.x, y: s * s * a.y + 2 * s * t * over.y + t * t * b.y });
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
  const through = (cell: number, on: readonly number[], end = centres[cell]): number[] => (on.length === 2
    ? cellsAlong(between(cell, on[0]), centres[cell], between(cell, on[1]))
    : [end, ...on.map(other => between(cell, other))].flatMap(from => cellsAlong(from, end, end)));
  /** Where the river in `cell` is, which cuts the corner where it bends. */
  const inRiver = (cell: number): MapPoint => {
    const on = rivers.get(cell);
    if (on?.length !== 2) return centres[cell];
    const [a, b, over] = [between(cell, on[0]), between(cell, on[1]), centres[cell]];
    return { x: (a.x + b.x) / 4 + over.x / 2, y: (a.y + b.y) / 4 + over.y / 2 };
  };

  const river = new Map<number, number>();
  for (const [cell, on] of near(rivers)) {
    const length = lengths.get(cell)!;
    const more = WIDTHS.find(({ from }) => length >= from)?.more ?? 0;
    const source = [cell, ...on].find(one => kinds[one] === 'river')!;
    for (const at of through(cell, on)) for (const one of [at, ...grid.neighbours[at].slice(0, more)]) river.set(one, source);
  }
  const wall = new Map(near(walls).flatMap(([cell, on]) => through(cell, on, inRiver(cell)).map(at => [at, [cell, ...on].find(one => kinds[one] === 'wall' || kinds[one] === 'fence') ?? cell] as const)));
  makeThin(grid, wall, () => false);

  const road = new Map<number, number | null>();
  const isRoad = (cell: number) => kinds[cell] === 'road' || kinds[cell] === 'track';
  for (const [cell, on] of near(roads)) {
    const here = centres[cell];
    const crossed = [walls, rivers].map(net => net.get(cell)).find(ends => ends?.length === 2);
    const ends = on.map(other => (rivers.get(cell)?.includes(other) ? aside(centres[Math.min(cell, other)], centres[Math.max(cell, other)], between(cell, other)) : between(cell, other)));
    const sourceTo = (other: number) => [cell, other].find(isRoad) ?? null;
    const lay = (source: number | null, way: readonly number[]) => { for (const at of way) if (!road.has(at)) road.set(at, source); };
    if (on.length === 0) lay(isRoad(cell) ? cell : null, cellsAlong(here, here, here));
    if (on.length === 2 && !crossed) lay(sourceTo(on[0]), cellsAlong(ends[0], here, ends[1]));
    else on.forEach((other, i) => lay(sourceTo(other), cellsAlong(ends[i], crossed ? acrossFrom(here, centres[crossed[0]], centres[crossed[1]], ends[i]) : here, here)));
  }
  makeThin(grid, road, cell => wall.has(cell));
  return { rivers: river, roads: road, walls: wall };
}

function areBeside([col, row]: Spot, [otherCol, otherRow]: Spot): boolean {
  return SIDES.some((_, side) => {
    const [besideCol, besideRow] = pastSide(col, row, side);
    return besideCol === otherCol && besideRow === otherRow;
  });
}

/** A point beside `middle`, which is on the way from `one` to `other`. */
function aside(one: MapPoint, other: MapPoint, middle: MapPoint): MapPoint {
  return { x: middle.x - (other.y - one.y) * BESIDE, y: middle.y + (other.x - one.x) * BESIDE };
}

/** A point straight across from `here`, on a line from `one` to `other`, on the side of it that `to` is on. */
function acrossFrom(here: MapPoint, one: MapPoint, other: MapPoint, to: MapPoint): MapPoint {
  const far = farFrom(one, other);
  const [x, y] = [(one.y - other.y) / far, (other.x - one.x) / far];
  const side = (to.x - here.x) * x + (to.y - here.y) * y < 0 ? -STRAIGHT : STRAIGHT;
  return { x: here.x + x * side, y: here.y + y * side };
}

/** Takes from a line the cells that it holds together without, but those that `isKept`. */
function makeThin({ neighbours }: Grid, line: Map<number, unknown>, isKept: (cell: number) => boolean): void {
  for (const cell of [...line.keys()].sort((a, b) => a - b)) {
    const on = neighbours[cell].filter(beside => line.has(beside));
    if (on.length < 2 || isKept(cell)) continue;
    const together = new Set([on[0]]);
    for (const one of together) for (const next of neighbours[one]) if (on.includes(next)) together.add(next);
    if (together.size === on.length) line.delete(cell);
  }
}
