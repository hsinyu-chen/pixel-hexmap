import { centerAt, type GridSize, type MapPoint } from './hex-layout.js';
import type { MapKind, MapShape } from './map-prompts.js';
import { Chance } from './random/chance.js';
import { apart, cellsWhere, gridOf, offEdge, type Grid } from './random/grid.js';
import { reach, wayBack } from './random/reach.js';

type Points = readonly MapPoint[];

/** One thing to put on a map. Its points are columns and rows, counted from 0. A `spot` stands at each of them, but a `structure`, of any shape but a line, is one building in their middle. */
export interface MapStep {
  readonly terrain: MapKind;
  readonly shape: MapShape;
  readonly points: Points;
}

/** Where a line leads that ends near a cell: `to` that one, or to the building that all of the land around it is given to. */
interface Goal {
  readonly near: number;
  readonly to: number;
}

/** The cells of an area, and those of them that go when its corners are cut. */
interface Area {
  readonly cells: ReadonlySet<number>;
  readonly corners: ReadonlySet<number>;
}

/** What each of these lines leads to. */
const GOALS: Partial<Record<MapKind, readonly MapKind[]>> = { road: ['town', 'structure', 'industry', 'ruins'], river: ['sea', 'lake'] };
/** A line goes on to its goal from up to three cells off, which are at most 3.4 apart: models often end one just short of it. */
const MOST_SHORT = 3.5;
/** A gate is moved to a wall up to two cells off, which are at most 2.24 apart. */
const MOST_ASTRAY = 2.3;

/** By cell the one of `steps` that shows there, null for the `base` a map is all of at first: they are put on it each kind of shape after the ones it lies over. */
export function stepsShown<T extends MapStep>(size: GridSize, base: MapKind, steps: readonly T[]): (T | null)[] {
  const land = new BentLand(size);
  const { grid } = land;

  const isBuilding = ({ shape, terrain }: MapStep) => terrain === 'structure' && (shape === 'area' || shape === 'spot');
  const singles = steps.filter(step => step.shape === 'spot' || isBuilding(step)).flatMap(step => {
    const { shape, points } = step;
    if (!isBuilding(step)) return points.map(point => land.middleOf([point])).map(cell => ({ step, cell, goals: [{ near: cell, to: cell }] }));
    const cell = land.middleOf(points);
    return [{ step, cell, goals: (shape === 'area' ? [...land.area(points).cells] : [cell]).map(near => ({ near, to: cell })) }];
  });

  const areas = steps.filter(step => step.shape === 'area' && !isBuilding(step)).map(step => ({ step, ...land.area(step.points) }));
  const tops = laidOver(grid, areas);
  const shown = tops.map(area => area?.step ?? null);
  const kindAt = (cell: number) => shown[cell]?.terrain ?? base;
  // Where two areas leave a row for a wall between them, the land may bend so that it is two cells wide: what the wall does not take of it goes to the area beside it.
  for (const { points } of steps.filter(({ terrain, shape }) => terrain === 'wall' && shape === 'path')) {
    for (const cell of land.bed(points)) shown[cell] = (tops[cell] ?? tops[grid.neighbours[cell].find(beside => tops[beside]) ?? cell])?.step ?? null;
  }
  const put = (step: T, where: readonly number[]) => {
    for (const cell of where) shown[cell] = step;
  };
  const isOpenWater = (cell: number) => kindAt(cell) === 'sea' || kindAt(cell) === 'lake';

  const lines = steps.filter(({ shape }) => shape === 'path' || shape === 'ring');
  const barriers = new Barriers(grid, lines.filter(({ terrain }) => terrain === 'wall').map(({ shape, points }) => {
    if (shape === 'ring') return land.ring(points);
    const way = land.path(points, []);
    return [...way, ...beyond(grid, way)];
  }), isOpenWater);
  const rivers: (readonly number[])[] = [];
  let gaps: ReadonlySet<number> | undefined;
  const walls: number[] = [];
  for (const step of lines.sort((a, b) => layerOf(a) - layerOf(b))) {
    const { terrain, shape, points } = step;
    const kinds = GOALS[terrain] ?? [];
    const goals = [
      ...cellsWhere(grid, cell => kinds.includes(kindAt(cell))).map(cell => ({ near: cell, to: cell })),
      ...singles.filter(single => kinds.includes(single.step.terrain)).flatMap(single => single.goals),
    ];
    const way = shape === 'ring' ? land.ring(points) : land.path(points, goals);
    if (terrain === 'river') {
      // Twice around a ring, so that it is whole wherever it begins.
      const river = barriers.wayRound(shape === 'ring' ? [...way, ...way] : way);
      rivers.push(river);
      put(step, river.filter(cell => !isOpenWater(cell)));
    } else if (terrain === 'wall') {
      const open = gaps ??= barriers.gapsFor(rivers);
      const standing = way.filter(cell => !open.has(cell));
      walls.push(...standing);
      put(step, standing);
    } else put(step, way);
  }

  for (const { step, cell } of singles) {
    // Of two as near the one a road goes through; how near they are differs by a quarter or more.
    const wall = step.terrain === 'gate' ? leastOf(walls, other => apart(grid, cell, other) - (kindAt(other) === 'road' ? 0.1 : 0)) : undefined;
    shown[wall !== undefined && Math.sqrt(apart(grid, cell, wall)) <= MOST_ASTRAY ? wall : cell] = step;
  }
  return shown;
}

/** Which lines lie over which: roads over walls, where a gate or a gap is, walls and what else runs around something over rivers, and these over the rest. */
function layerOf({ terrain, shape }: MapStep): number {
  if (terrain === 'road') return 3;
  if (terrain === 'river' || terrain === 'sea' || terrain === 'lake') return 1;
  return terrain === 'wall' || shape === 'ring' ? 2 : 0;
}

/**
 * By cell the area that shows there: the smallest, of two alike the later one. A corner of it is cut, and shows what lies under it, but not where another
 * area lies beside it: between areas that meet there would be a hole.
 */
function laidOver<T extends Area>({ neighbours, centres }: Grid, areas: readonly T[]): (T | undefined)[] {
  const upper = [...areas].sort((a, b) => b.cells.size - a.cells.size).reverse();
  const tops = centres.map((_, cell) => upper.find(({ cells }) => cells.has(cell)));
  return tops.map((top, cell) => {
    const others = neighbours[cell].map(beside => tops[beside]).filter(other => other !== top);
    // Where the land bends together at a corner, one cell of it may have only its own area around it.
    const isOpen = top?.corners.has(cell) && others.length > 0 && others.every(other => !other || other.cells.has(cell));
    return isOpen ? upper.find(area => area !== top && area.cells.has(cell)) : top;
  });
}

/** A part of a river, from one place in it to another, that lies in a wall. */
interface Stretch {
  readonly from: number;
  readonly to: number;
  /** The free cells before and after it, on one side of the wall: the river only runs along it. */
  readonly along: readonly [start: number, goal: number] | undefined;
  /** Whether the river comes from a free cell and goes on to one, on whichever side: it does not begin or end in the wall. */
  readonly isPassing: boolean;
}

/** To pass through another wall on the way round one costs as much as this many cells: rather that than all the way round that one too. */
const THROUGH_COST = 9;

/** The walls of a map where rivers come to them: a river goes through a wall, which has a gap there, or round it, and both stay whole. */
class Barriers {
  private readonly walls: readonly ReadonlySet<number>[];
  private readonly all: ReadonlySet<number>;

  constructor(private readonly grid: Grid, walls: readonly (readonly number[])[], private readonly isOpenWater: (cell: number) => boolean) {
    this.walls = walls.map(cells => new Set(cells));
    this.all = new Set(walls.flat());
  }

  /** `river`, but round the walls it runs along, on the side it is on. It stays in one where it has nowhere to go round to. */
  wayRound(river: readonly number[]): readonly number[] {
    return this.walls.reduce((way, bars) => this.roundOne(way, bars), river);
  }

  /**
   * The cells of the walls that `rivers`, which have gone round what they can, still pass: from one side to the other, or where walls stand too close for
   * them. A gap is one in all walls that lie there, or one would close what the other opens.
   */
  gapsFor(rivers: readonly (readonly number[])[]): ReadonlySet<number> {
    return new Set(rivers.flatMap(river => this.stretchesOf(river, this.all)
      .filter(({ isPassing }) => isPassing)
      .flatMap(({ from, to }) => river.slice(from, to + 1))));
  }

  private roundOne(river: readonly number[], bars: ReadonlySet<number>): number[] {
    const { neighbours } = this.grid;
    const way: number[] = [];
    let done = 0;
    let isRound = false;
    const goOn = (cell: number) => {
      // Where it would turn back on the way round it has gone, or run beside it, it goes straight on.
      while (isRound && way.length > 1 && [cell, ...neighbours[cell]].includes(way[way.length - 2])) way.pop();
      way.push(cell);
    };
    for (const { from, to, along } of this.stretchesOf(river, bars)) {
      river.slice(done, from).forEach(goOn);
      const round = along && this.wayBetween(...along, bars);
      isRound = round !== undefined;
      (round ?? river.slice(from, to + 1)).forEach(goOn);
      done = to + 1;
    }
    river.slice(done).forEach(goOn);
    return way;
  }

  /** The cells between `start` and `goal` on the shortest way that is not in the wall `bars`. */
  private wayBetween(start: number, goal: number, bars: ReadonlySet<number>): number[] | undefined {
    let isThere = false;
    const reached = reach(this.grid, [goal], (far, next, cell) => {
      isThere ||= cell === start;
      return isThere || bars.has(next) ? Infinity : far + (this.all.has(next) ? THROUGH_COST : 1);
    });
    return reached.far[start] < Infinity ? wayBack(reached, start).slice(1, -1) : undefined;
  }

  /** The parts of `river` that lie in the wall `bars`. */
  private stretchesOf(river: readonly number[], bars: ReadonlySet<number>): Stretch[] {
    const { grid: { neighbours }, isOpenWater } = this;
    // Beside a bend of the wall the river may leave it for a single cell. It runs along it there too, so the cell of the wall next to it counts in its place.
    const line = river.map((cell, i) => (bars.has(cell) || !bars.has(river[i - 1]) || !bars.has(river[i + 1]) ? cell
      : neighbours[cell].find(beside => bars.has(beside) && [river[i - 1], river[i + 1]].every(end => neighbours[beside].includes(end))) ?? cell));
    const stretches: Stretch[] = [];
    for (let from = 0; from < line.length; from++) {
      if (!bars.has(line[from])) continue;
      let to = from;
      while (bars.has(line[to + 1])) to++;
      // The wall goes on at both ends of the stretch, so that the cells around it fall into those on one side and those on the other.
      const around = new Set(line.slice(from, to + 1).flatMap(cell => neighbours[cell]).filter(cell => !bars.has(cell)));
      // One that begins or ends on the wall goes on into the sea or the lake beside it.
      const next = (cell: number | undefined, end: number) => (cell === undefined ? neighbours[end].filter(isOpenWater) : [cell]).filter(beside => around.has(beside));
      const [starts, goals] = [next(line[from - 1], line[from]), next(line[to + 1], line[to])];
      const [along] = starts.flatMap(start => {
        const side = pieceOf(neighbours, around, start);
        return goals.filter(goal => side.has(goal)).map(goal => [start, goal] as const);
      });
      stretches.push({ from, to, along, isPassing: starts.length > 0 && goals.length > 0 });
      from = to;
    }
    return stretches;
  }
}

/** Those of `cells` that can be got to from `start` by way of others of them. */
function pieceOf(neighbours: Grid['neighbours'], cells: ReadonlySet<number>, start: number): ReadonlySet<number> {
  const piece = new Set([start]);
  for (const cell of piece) for (const beside of neighbours[cell]) if (cells.has(beside)) piece.add(beside);
  return piece;
}

/** The cells straight on from both ends of a line that ends inside the map: they part one side of it from the other. */
function beyond(grid: Grid, way: readonly number[]): number[] {
  if (way.length < 2) return [];
  return [[way[0], way[1]], [way[way.length - 1], way[way.length - 2]]]
    .flatMap(([end, before]) => (offEdge(grid, end) === 0 ? [] : [leastOf(grid.neighbours[end], cell => -apart(grid, cell, before))!]));
}

/** How far the land bends off its place at most, about, and how far one bend is from the next, as shares of the shorter side of the map; and how much finer bends count. */
const BEND = { off: 0.06, apart: 0.5, rough: 0.35 } as const;
/** Towards the edge of the map the land bends less and less, from this many times `BEND.off` away: what lies along the edge stays there, and no two cells change places. */
const CALM = 2.5;
/** Corners are cut this far to both sides, which takes the one cell in a right corner. */
const CUT = 1;
/** An area that touches the edge of the map is drawn on this far past it, more than corners are cut there: it fills the map to its edge. */
const PAST = 3;
/** An area of a single point has its corners this far around it: that is three cells across, the least the prompt lets a town be. */
const PATCH = 1;
/** An area takes in the columns and rows this close to its outline, for the outline to be without a gap where it runs at a slant. */
const RIM = 0.6;

/**
 * The grid of a map with each cell moved a little off its place. All things are drawn on it as they were given, straight, and come out uneven; and since
 * they are drawn on the same one, two areas side by side have no gap between them, and a road still leads to its town.
 */
class BentLand {
  readonly grid: Grid;
  /** Where each cell is, and the column and the row it lies in there. */
  private readonly places: Points;
  private readonly squares: Points;

  constructor(size: GridSize) {
    const grid = this.grid = gridOf(size);
    const chance = new Chance('bent');
    const [east, south] = [0, 1].map(() => chance.field(grid, grid.span * BEND.apart, BEND.rough));
    const off = grid.span * BEND.off;
    const calm = (place: number, count: number) => Math.min(1, Math.min(place, count - 1 - place) / (off * CALM));
    this.places = grid.centres.map(({ x, y }, cell) => ({
      x: x + east[cell] * off * calm(cell % grid.cols, grid.cols),
      y: y + south[cell] * off * calm(Math.floor(cell / grid.cols), grid.rows),
    }));
    const first = placeOf({ x: 0, y: 0 });
    this.squares = this.places.map(({ x, y }) => ({ x: Math.round(x - first.x), y: Math.round(y - first.y) }));
  }

  /** The cell in the middle of `points`. */
  middleOf(points: Points): number {
    const { left, right, top, bottom } = boxOf(points);
    return this.cellAt(placeOf({ x: (left + right) / 2, y: (top + bottom) / 2 }));
  }

  /** An area: a strip one cell wide where its corners are all in one row or one column. */
  area(points: Points): Area {
    const { cols, rows } = this.grid;
    const corners = cornersOf(points);
    const { left, right, top, bottom } = boxOf(corners);
    if (left === right || top === bottom) return { cells: new Set(this.along(corners.map(placeOf))), corners: new Set() };
    const past = (place: number, count: number) => (place <= 0 ? -PAST : place >= count - 1 ? count - 1 + PAST : place);
    const outline = corners.map(({ x, y }) => ({ x: past(x, cols), y: past(y, rows) }));
    // By the whole column and row that a cell comes to lie in, each of which is in one of two areas side by side: that leaves no gap, however the land bends.
    const within = (some: Points) => cellsWhere(this.grid, cell => isWithin(this.squares[cell], some));
    const cells = within(outline);
    const cut = new Set(within(withCutCorners(outline)));
    return { cells: new Set(cells), corners: new Set(cells.filter(cell => !cut.has(cell))) };
  }

  /** The cells of a closed line around the corners `points`. */
  ring(points: Points): number[] {
    const outline = withCutCorners(cornersOf(points)).map(placeOf);
    const [first, ...rest] = this.along([...outline, outline[0]]);
    // It comes back to the cell it began in, which is one too many where those before and after it touch.
    return rest.length > 2 && this.grid.neighbours[rest[0]].includes(rest[rest.length - 2]) ? rest.slice(0, -1) : [first, ...rest.slice(0, -1)];
  }

  /** The cells of a line through `points`, and at both ends on to the nearest of `goals` where it stops short of that. */
  path(points: Points, goals: readonly Goal[]): number[] {
    const places = points.map(placeOf);
    return this.along([...this.onFrom(places[0], goals), ...places, ...this.onFrom(places[places.length - 1], goals)]);
  }

  /** The cells that come to lie in the columns and rows a line through `points` runs in. */
  bed(points: Points): number[] {
    return cellsWhere(this.grid, cell => points.some((point, i) => i > 0 && offSide(this.squares[cell], points[i - 1], point) <= RIM * RIM));
  }

  /** The place that a line which ends at `end` goes on to; none where it leaves the map there, is there already or has too far to go. */
  private onFrom(end: MapPoint, goals: readonly Goal[]): Points {
    const cell = this.cellAt(end);
    const goal = leastOf(goals, ({ near }) => apart(this.grid, cell, near));
    if (!goal || offEdge(this.grid, cell) === 0 || this.grid.neighbours[cell].includes(goal.to) || Math.sqrt(apart(this.grid, cell, goal.near)) > MOST_SHORT) return [];
    return [this.places[goal.to]];
  }

  private cellAt(place: MapPoint): number {
    return leastOf(this.places.keys(), cell => squared(this.places[cell], place))!;
  }

  /** The cells a line runs through from place to place, each beside the one before and no three of them beside each other. */
  private along(places: Points): number[] {
    const { grid } = this;
    const way = [this.cellAt(places[0])];
    for (let i = 1; i < places.length; i++) {
      const end = this.cellAt(places[i]);
      for (let cell = way[way.length - 1]; cell !== end;) {
        const far = apart(grid, cell, end);
        // Only cells that are nearer to the end, or it might never get there.
        const next = leastOf(grid.neighbours[cell].filter(beside => apart(grid, beside, end) < far), beside => offSide(this.places[beside], places[i - 1], places[i]))!;
        while (way.length > 1 && grid.neighbours[way[way.length - 2]].includes(next)) way.pop();
        way.push(cell = next);
      }
    }
    return way;
  }
}

/** Where a column and a row are on the drawn map: halfway between where even and odd rows have the column. */
function placeOf({ x, y }: MapPoint): MapPoint {
  const [even, odd] = [centerAt(0, 0), centerAt(0, 1)];
  return { x: x + (even.x + odd.x) / 2, y: y + even.y };
}

function boxOf(points: Points): { readonly left: number; readonly right: number; readonly top: number; readonly bottom: number } {
  const [xs, ys] = [points.map(({ x }) => x), points.map(({ y }) => y)];
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

/** The corners `points` stand for: two are opposite ones, and one, or the same one again, is the middle of a small patch. The order is the same whichever is the first and whichever way round they go. */
function cornersOf(points: Points): Points {
  const { left, right, top, bottom } = boxOf(points);
  const room = left === right && top === bottom ? PATCH : 0;
  if (room === 0 && points.length > 2) {
    const nameOf = (corners: Points) => corners.map(({ x, y }) => `${x},${y}`).join(' ');
    return points.flatMap((first, i) => {
      const rest = [...points.slice(i + 1), ...points.slice(0, i)];
      return [[first, ...rest], [first, ...rest.reverse()]];
    }).reduce((best, corners) => (nameOf(corners) < nameOf(best) ? corners : best));
  }
  return [{ x: left - room, y: top - room }, { x: right + room, y: top - room }, { x: right + room, y: bottom + room }, { x: left - room, y: bottom + room }];
}

/** `corners` with each cut off, no further than a third of the way to the next. */
function withCutCorners(corners: Points): Points {
  return corners.flatMap((corner, i) => [corners[(i || corners.length) - 1], corners[(i + 1) % corners.length]]
    .map(other => between(corner, other, Math.min(1 / 3, CUT / Math.sqrt(squared(corner, other))))));
}

/** Whether a place is inside an outline or on its rim. */
function isWithin(place: MapPoint, outline: Points): boolean {
  let isInside = false;
  for (let i = 0; i < outline.length; i++) {
    const [a, b] = [outline[i], outline[(i + 1) % outline.length]];
    if (offSide(place, a, b) <= RIM * RIM) return true;
    if (a.y > place.y !== b.y > place.y && place.x < a.x + (b.x - a.x) * (place.y - a.y) / (b.y - a.y)) isInside = !isInside;
  }
  return isInside;
}

/** The square of how far a place is from the line between `a` and `b`, which may be the same. */
function offSide(place: MapPoint, a: MapPoint, b: MapPoint): number {
  const share = ((place.x - a.x) * (b.x - a.x) + (place.y - a.y) * (b.y - a.y)) / (squared(a, b) || 1);
  return squared(place, between(a, b, Math.max(0, Math.min(1, share))));
}

function squared(a: MapPoint, b: MapPoint): number {
  return (a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y);
}

function between(a: MapPoint, b: MapPoint, share: number): MapPoint {
  return { x: a.x + (b.x - a.x) * share, y: a.y + (b.y - a.y) * share };
}

/** The one of `items` with the least value, of several the first. */
function leastOf<T>(items: Iterable<T>, valueOf: (item: T) => number): T | undefined {
  let best: T | undefined;
  let least = Infinity;
  for (const item of items) {
    const value = valueOf(item);
    if (value < least) [best, least] = [item, value];
  }
  return best;
}
