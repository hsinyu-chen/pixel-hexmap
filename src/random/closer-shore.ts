import { farFrom, type MapPoint } from '../hex-layout.js';
import { clamp } from '../tile-values.js';
import type { Bend } from './closer-bend.js';
import { spotOf } from './closer-drawn.js';
import { reachOf, type Slide } from './closer-slide.js';
import { RING, WATER, type Gathering, type Kind, type Settlements } from './closer-towns.js';
import { stepsFrom, type Grid } from './grid.js';

/** How many cells from a settlement on the first map water is still beside it: the sea or a lake, which can have a beach and a road before it, and a river. */
const [BESIDE_SEA, BESIDE_RIVER] = [3, 1];
/** How much land there is at least between a settlement and the water that it is moved to, in cells of the closer map, and from how much on it is. */
const [LEFT, FROM] = [0.5, 2];
/** How far behind and beside a settlement the land is moved with it, as shares of how far that is: as much as there is room for. */
const ROOMS = [1.2, 0.8, 0.5, 0.35];
/** How much land there is at least between another settlement and what is moved, and between the ways of two that both are. */
const [ROOM, APART] = [0.3, 0.8];
/** How much nearer the mouth of a river that a settlement is at has to be than other water, beside how far that is. */
const TO_MOUTH = 1.5;
/** How fine the ways to the water are looked along, in cells. */
const STEP = 0.02;

export interface Shores {
  /** The settlements beside water that no river goes through. */
  readonly towns: readonly number[];
  readonly slides: readonly Slide[];
}

/** The way of some settlements to the water, in cells of the first map with settlements in their real size. */
interface Way {
  readonly gathering: Gathering;
  readonly target: MapPoint;
  readonly slide: Omit<Slide, 'backEnd' | 'sideEnd'>;
}

/**
 * Which settlements are beside water on the first map, which is `finer` times as coarse as the closer one, and what is moved so that they are at it on that. One that a river goes through
 * stays, and so does one that has others in its way. Each has the land that is nearer to its own way than to any other: what is said of one goes by those close to it alone.
 */
export function shoresOf(grid: Grid, kinds: readonly Kind[], { all, of }: Settlements, gatherings: readonly Gathering[], bend: Bend, rivers: readonly (readonly MapPoint[])[], finer: number): Shores {
  const { centres, neighbours } = grid;
  const towns: number[] = [];
  const ways = gatherings.flatMap((gathering): Way[] => {
    const { middle, inner, scale } = gathering;
    const own = [...all.keys()].filter(town => farFrom(all[town].middle, middle) < inner);
    const cells = [...new Set(own.flatMap(town => [...all[town].cells, ...all[town].cells.flatMap(cell => neighbours[cell]).filter(cell => RING.includes(kinds[cell]))]))];
    const around = [...new Set(cells.flatMap(cell => [...stepsFrom(grid, cell, BESIDE_SEA).keys()]))];
    const riverside = [...new Set(cells.flatMap(cell => [...stepsFrom(grid, cell, BESIDE_RIVER).keys()]))].filter(cell => kinds[cell] === 'river');
    /** Whether it has houses on two sides of a cell. */
    const isThrough = (cell: number) => neighbours[cell].filter((beside, i, ring) => own.includes(of[beside]) && !own.includes(of[ring.at(i - 1)!])).length > 1;
    if (riverside.some(isThrough)) return [];
    const mouths = around.filter(cell => riverside.length > 0 && kinds[cell] === 'river' && neighbours[cell].some(beside => WATER.includes(kinds[beside])));
    const shores = [...new Set([...around, ...mouths.flatMap(cell => neighbours[cell])])].filter(cell => WATER.includes(kinds[cell])).flatMap(cell => shoreAt(middle, centres[cell]));
    const banks = riverside.length === 0 ? [] : rivers.flat().filter(point => riverside.includes(cellIn(point)));
    const target = nearest(shores, point => farFrom(point, middle) + TO_MOUTH * mouths.reduce((least, cell) => Math.min(least, farFrom(point, bend.gathered(centres[cell]))), mouths.length > 0 ? Infinity : 0))
      ?? nearest(banks.map(point => bend.gathered(point)), point => farFrom(point, middle));
    if (!target) return [];
    towns.push(...own);

    const far = farFrom(target, middle);
    const toward = { x: (target.x - middle.x) / far, y: (target.y - middle.y) / far };
    const places = cells.map(cell => bend.gathered(centres[cell])).map(({ x, y }) => ({ along: (x - middle.x) * toward.x + (y - middle.y) * toward.y, off: Math.abs((x - middle.x) * toward.y - (y - middle.y) * toward.x) }));
    const half = 0.55 * scale;
    const [front, back, side] = [Math.max(...places.map(({ along }) => along)), Math.max(...places.map(({ along }) => -along)), Math.max(...places.map(({ off }) => off))].map(most => most + half);
    return (far - front) * finer < FROM ? [] : [{ gathering, target, slide: { middle, toward, by: far - front - LEFT / finer, front, back, side, frontEnd: far } }];
  });
  return { towns, slides: ways.flatMap(way => roomFor(way) ?? []) };

  /** What a way moves, as wide as there is room; nothing where the shorter one of another settlement is too close to it. */
  function roomFor(way: Way): Slide | undefined {
    const { slide, gathering, target } = way;
    const others = ways.filter(other => other !== way).map(other => ({ other, far: farFromWay(other, slide.middle) })).filter(({ other, far }) => far < reachOf({ ...slide, backEnd: slide.back + slide.by * ROOMS[0], sideEnd: slide.side + slide.by * ROOMS[0] }) * 2 + other.slide.side).map(({ other }) => other);
    const isBefore = (other: Way) => (other.slide.frontEnd - slide.frontEnd || other.slide.middle.y - slide.middle.y || other.slide.middle.x - slide.middle.x) < 0;
    const isClose = (other: Way) => [other.slide.middle, other.target].some(point => farFromWay(way, point) < slide.side + other.slide.side + APART) || [slide.middle, target].some(point => farFromWay(other, point) < slide.side + other.slide.side + APART);
    if (others.some(other => isClose(other) && isBefore(other))) return undefined;
    return ROOMS.map((room): Slide => ({ ...slide, backEnd: slide.back + slide.by * room, sideEnd: slide.side + slide.by * room }))
      .find(one => gatherings.every(other => other === gathering || offFrom(one, other.middle) >= other.inner * other.scale + ROOM) && edgeOf(one).every(point => others.every(other => isClose(other) || farFromWay(way, point) <= farFromWay(other, point))));
  }

  function cellIn(point: MapPoint): number {
    const [col, row] = spotOf(point);
    return col < 0 || row < 0 || col >= grid.cols || row >= grid.rows ? -1 : row * grid.cols + col;
  }

  /** Where the way from a point to the middle of a cell of water comes to water, in cells of the first map with settlements in their real size. */
  function shoreAt(from: MapPoint, to: MapPoint): readonly MapPoint[] {
    const steps = Math.ceil(farFrom(from, to) / STEP);
    for (let i = 1; i <= steps; i++) {
      const point = { x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps };
      if (WATER.includes(kinds[cellIn(point)])) return [bend.gathered(point)];
    }
    return [];
  }
}

/** How far a point is from the way of a settlement to the water. */
function farFromWay({ slide: { middle, toward, frontEnd } }: Way, { x, y }: MapPoint): number {
  const along = clamp((x - middle.x) * toward.x + (y - middle.y) * toward.y, 0, frontEnd);
  return farFrom({ x: middle.x + toward.x * along, y: middle.y + toward.y * along }, { x, y });
}

/** Points all around the land that a slide moves. */
function edgeOf({ middle, toward, frontEnd, backEnd, sideEnd }: Slide): readonly MapPoint[] {
  const at = (along: number, off: number): MapPoint => ({ x: middle.x + toward.x * along + toward.y * off, y: middle.y + toward.y * along - toward.x * off });
  return [0, 0.25, 0.5, 0.75, 1].flatMap(share => {
    const [along, off] = [share * (frontEnd + backEnd) - backEnd, (2 * share - 1) * sideEnd];
    return [at(along, sideEnd), at(along, -sideEnd), at(frontEnd, off), at(-backEnd, off)];
  });
}

/** How far a point is from the land that a slide moves. */
function offFrom({ middle, toward, frontEnd, backEnd, sideEnd }: Slide, { x, y }: MapPoint): number {
  const [dx, dy] = [x - middle.x, y - middle.y];
  const [along, off] = [dx * toward.x + dy * toward.y, Math.abs(dx * toward.y - dy * toward.x)];
  return farFrom({ x: Math.max(0, along - frontEnd, -backEnd - along), y: Math.max(0, off - sideEnd) }, { x: 0, y: 0 });
}

/** The one of `points` with the least `cost`. */
function nearest(points: readonly MapPoint[], cost: (point: MapPoint) => number): MapPoint | undefined {
  let [best, least]: [MapPoint | undefined, number] = [undefined, Infinity];
  for (const point of points) {
    const at = cost(point);
    if (at < least) [best, least] = [point, at];
  }
  return best;
}
