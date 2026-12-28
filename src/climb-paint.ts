import { mountainsOf } from './climb-cells.js';
import { Cover, OPEN, SHADED, stripBox, stripOf } from './climb-strip.js';
import { WAYS_ROOM, boxAlong, type ClimbWays, type Line } from './climb-ways.js';
import { besideIn, centerIn } from './hex-layout.js';
import type { HexScene } from './hex-scene.js';
import { around, meet, type Box, type Reach } from './tile-box.js';
import type { Rise } from './tile-cut.js';
import type { TileLook } from './tile-look.js';
import { hash, noise } from './tile-noise.js';
import { emptyPixels, lightness, mixed, type Pixels, type Rgb } from './tile-pixels.js';
import { CELL_SIDE } from './tile-recipe.js';
import { LIGHT, SHADE } from './tile-summits.js';
import { clamp, recalled, remembered } from './tile-values.js';

/** How many cells around another the pictures of the ways in that go by at most: to which side a mountain rises is told by the turns before and after. */
export const PIECES_ROOM = WAYS_ROOM + 5;
/** How far past a cell that climbs the pictures of its ways are drawn at most, and those of others go by what runs in it, in cells. */
export const PIECES_REACH: Reach = { side: 1.2, up: 1.25, down: 0.7 };

/** How far around the middle of its cell the picture of a way is drawn, in cells. */
const SPREAD: Reach = { side: 1.2, up: 1.6, down: 1.4 };
/** How far before the mountain that a way runs on the rock comes that the way lies in without one, in the order from north to south: across the map and down it, in cells. */
const BED_BEFORE = { across: 0.25, down: 1 } as const;
/** How deep that rock falls off below a way, in cells. */
const BED_DEEP = 0.38;
/** How many strips are kept, which only the pictures of the cells right around go by. */
const MOST_STRIPS = 256;

const SALT = { ragged: 155, foam: 156, stone: 157, rim: 158, tone: 159, verge: 160, grit: 164, pebble: 165, cliff: 166 } as const;

/** How a way is drawn: how dark it is in the shade, and along the side it is cut in; the share of its other side that stones lie over; the share of the rest of that that is not bright, and how bright the rest is, up close and from further away. */
const WAY = { shaded: 0.14, inner: 0.5, stones: 0.22, gaps: 0.28, rim: 0.62, farGaps: 0.12, farRim: 0.75 } as const;
/** The earth that has slid over the lower edge of a way: how much of the width of the way it covers and how far it lies below that, in pixels at {@link CELL_SIDE} a cell, both on the average; how long its waves are, and how much of it there is between two; from how far south an edge looks on it lies there, and there is as much as ever; how warm and how bright it is; how much of it is stones. */
const VERGE = { over: 0.25, below: 1.6, wave: 6, least: 0.35, south: [0.12, 0.45], warm: 0.34, bright: 190, stones: 0.16 } as const;
/** The rock over a way: how high it stands at least and at most, how much higher or lower one part of it is than the next, and how wide each is, in pixels at {@link CELL_SIDE} a cell; how dark its parts are; how much of its bright top is missing; and how many of the edges between its parts are cracks, and as many bright. */
const CLIFF = { least: 6, most: 14, steps: 3, wide: 4, tones: [0.28, 0.46, 0.62], gaps: 0.35, cracks: 0.22 } as const;
/** How far off the colour of the rock that of a way is from where on it stays as it is, and how much lighter one of the same colour gets. */
const APART = { least: 20, enough: 70, lift: 0.2 } as const;
/** The stone along the edge of a way, and the earth. */
const PALE: Rgb = [232, 232, 226];
const EARTH: Rgb = [206, 164, 108];

/** A picture of a way in a cell that climbs, or of the rock that it lies in, with the upper left pixel at `left`, `top`. */
export interface WayPiece {
  readonly pixels: Pixels;
  readonly left: number;
  readonly top: number;
  /** Where in the order from north to south it comes, in cells. */
  readonly order: number;
}

/** A line through a cell, or what of it runs on one mountain. */
interface Run extends Omit<Line, 'isKept'> {
  readonly order: number;
  readonly isWater: boolean;
}

/** What of the ways in a cell runs on one mountain, and what that is drawn in, in pixels. */
interface Way {
  readonly runs: readonly Run[];
  readonly box: Box;
  /** Its pictures, drawn when they are first asked for. */
  pieces: readonly WayPiece[] | null;
}

/** Draws the ways of a scene in the cells that climb. Each is drawn once, when it is asked for, and what a line covers is found once for all the cells around. */
export class ClimbPaint {
  /** `risen` is the scene with the mountains in those cells. */
  constructor(private readonly risen: HexScene, private readonly ways: ClimbWays) {}

  /** The pictures of the ways in a cell that can show in `box`, in pixels, each part of one right after the mountain that it runs on. */
  piecesIn(cell: number, box: Box): readonly WayPiece[] {
    return this.waysIn(cell).flatMap(way => (meet(way.box, box) ? way.pieces ??= this.drawn(cell, way) : []));
  }

  private readonly waysIn = remembered((cell: number): readonly Way[] => {
    const runs = this.runsIn(cell).filter(isWay);
    return [...new Set(runs.map(({ order }) => order))].map(order => {
      const own = runs.filter(run => run.order === order);
      return { runs: own, box: this.boxOf(cell, own), pieces: null };
    });
  });

  private drawn(cell: number, { runs, box }: Way): readonly WayPiece[] {
    const { risen: { side, looks, terrain } } = this;
    const coverOf = (lines: readonly Run[]) => new Cover(box, lines.filter(line => meet(this.boxOn(line), box)).map(this.stripOn));
    const near = this.cellsNear(cell).flatMap(at => this.linesIn(at));
    const waters = [...near, ...this.linesIn(cell)].filter(isWater);
    const others = coverOf([...near.filter(isWay), ...this.runsIn(cell).filter(run => isWay(run) && !runs.includes(run))]);
    const wet = waters.length > 0 ? coverOf(waters) : null;
    const rock = rockOf(looks[terrain[cell]]);
    const [bed, way] = [canvasOn(box, side), canvasOn(box, side)];
    for (const terrain of new Set(runs.map(({ of }) => of))) {
      const some = runs.filter(({ of }) => of === terrain);
      const cover = coverOf(some);
      // Only one that goes through its cell alone has its mountain to a side.
      drawBed(bed, cover, others, wet, this.riseOf(some[0]), rock);
      drawWay(way, cover, others, looks[terrain], rock, some.some(({ isBridge }) => isBridge));
    }
    const { order, isLevel } = runs[0];
    return [...cropped(bed, order - (isLevel ? BED_BEFORE.across : BED_BEFORE.down)), ...cropped(way, order)];
  }

  /** What tells apart how ways and waters run through a cell. */
  keyOf(cell: number): string {
    return JSON.stringify(this.runsIn(cell).map(run => [run, this.riseOf(run)]));
  }

  private readonly stripOn = recalled(MOST_STRIPS, (run: Run) => stripOf(run, this.riseOf(run), this.risen.side));

  private boxOn({ box, isWater }: Run): Box {
    return stripBox(box, isWater, this.risen.side);
  }

  /** To which side the mountain of a line rises; null for a water. */
  private riseOf({ of, stops, isWater, isLevel }: Run): Rise | null {
    if (isWater) return null;
    return isLevel ? 'up' : this.ways.riseAt(of, stops[0]);
  }

  /** The lines through a cell, each whole. */
  private readonly linesIn = remembered((cell: number): readonly Run[] => this.ways.linesIn(cell).map(({ of, stops, box, isBridge, isLevel }) => (
    { of, stops, box, isBridge, isLevel, order: stops[0].order, isWater: this.risen.looks[of].liquid }
  )));

  /** The parts of those on one mountain after another. */
  private readonly runsIn = remembered((cell: number): readonly Run[] => this.linesIn(cell).flatMap(line => {
    const orders = [...new Set(line.stops.map(({ order }) => order))];
    if (orders.length === 1) return [line];
    return orders.map(order => {
      const stops = line.stops.filter(stop => stop.order === order);
      return { ...line, stops, box: boxAlong(stops), order };
    });
  }));

  /** The cells up to two away from another. */
  private cellsNear(cell: number): readonly number[] {
    const besideOf = (at: number) => besideIn(this.risen, at).filter(next => next >= 0);
    return [...new Set(besideOf(cell).flatMap(at => [at, ...besideOf(at)]))].filter(at => at !== cell);
  }

  /** The part of the picture that what is drawn of some of the ways in a cell lies in, in pixels. */
  private boxOf(cell: number, runs: readonly Run[]): Box {
    const { risen, risen: { side } } = this;
    const { x, y } = centerIn(risen, cell);
    const [left, top] = [Math.round((x - SPREAD.side) * side), Math.round((y - SPREAD.up) * side)];
    const near = around(runs.map(run => this.boxOn(run)));
    return {
      left: Math.max(left, near.left),
      top: Math.max(top, near.top - Math.ceil((CLIFF.most + CLIFF.steps) * side / CELL_SIDE)),
      right: Math.min(left + Math.ceil(2 * SPREAD.side * side), near.right),
      bottom: Math.min(top + Math.ceil((SPREAD.up + SPREAD.down) * side), near.bottom),
    };
  }
}

function isWater(run: Run): boolean {
  return run.isWater;
}

function isWay(run: Run): boolean {
  return !run.isWater;
}

/** An empty picture of a box of the map of `side` pixels a cell. */
interface Canvas {
  readonly pixels: Pixels;
  readonly left: number;
  readonly top: number;
  /** Pixels of the picture to one at {@link CELL_SIDE} a cell. */
  readonly unit: number;
}

function canvasOn({ left, top, right, bottom }: Box, side: number): Canvas {
  return { pixels: emptyPixels(right - left, bottom - top), left, top, unit: side / CELL_SIDE };
}

function put({ pixels: { data } }: Canvas, at: number, color: Rgb, alpha = 255): void {
  for (let k = 0; k < 3; k++) data[at * 4 + k] = color[k];
  data[at * 4 + 3] = alpha;
}

/** What is not empty of a canvas, to be drawn at `order`; none where all of it is. */
function cropped({ pixels: { width, height, data }, left, top }: Canvas, order: number): readonly WayPiece[] {
  let [west, north, east, south] = [width, height, 0, 0];
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      west = Math.min(west, x);
      north = Math.min(north, y);
      east = Math.max(east, x + 1);
      south = y + 1;
    }
  }
  if (south === 0) return [];
  const pixels = emptyPixels(east - west, south - north);
  for (let y = north; y < south; y++) pixels.data.set(data.subarray((y * width + west) * 4, (y * width + east) * 4), (y - north) * pixels.width * 4);
  return [{ pixels, left: left + west, top: top + north, order }];
}

/** The colours of the rock around a way: its own, in the light and in the shade, in a crack, there and where it is only a little darker. */
interface Rock {
  readonly color: Rgb;
  readonly lit: Rgb;
  readonly face: Rgb;
  readonly dim: Rgb;
  readonly line: Rgb;
}

function rockOf(look: TileLook): Rock {
  const { color } = mountainsOf(look)[0];
  return { color, lit: mixed(color, LIGHT, 0.34), face: mixed(color, SHADE, 0.12), dim: mixed(color, SHADE, 0.45), line: mixed(color, SHADE, 0.76) };
}

/** Draws the rock that a way lies in where no mountain carries it: rough, the further off the way the less of it, and lit from the west. It stays off the `others`, and off what lies right beside those, which is drawn with them: it would lie on what stands in front of them. */
function drawBed(to: Canvas, way: Cover, others: Cover, wet: Cover | null, rise: Rise | null, rock: Rock): void {
  const { pixels: { width, height }, left, top, unit } = to;
  /** Where the slope below faces: -1 to the light in the west, 1 to the east. */
  const facing = typeof rise === 'number' ? -rise : 0;
  for (let at = 0; at < width * height; at++) {
    const off = way.off[at];
    const far = Math.abs(off);
    if (off === Infinity || way.mask[at] === OPEN || others.isCovered(at) || wet?.isCovered(at)) continue;
    const offOthers = Math.abs(others.off[at]);
    if (offOthers < far && offOthers - others.edgeAt(at).half < 2 * VERGE.below * unit) continue;
    const [x, y] = [(left + at % width) / unit, (top + Math.floor(at / width)) / unit];
    const past = Math.max(0, far - way.edgeAt(at).half);
    const isAbove = off > 0;
    const reach = BED_DEEP * CELL_SIDE * unit * (isAbove || facing === 0 ? 0.5 : 1) * (0.2 + 1.2 * noise(x / 5, y / 5, SALT.ragged));
    if (past > reach) continue;
    const dark = isAbove ? 0.5 : 0.24 + 0.2 * facing;
    const color = past <= 1.5 * unit && isAbove ? rock.line : mixed(rock.color, SHADE, dark + 0.12 * Math.round(2 * noise(x / 3, y / 5, SALT.foam) - 1));
    put(to, at, color, past < reach * 0.6 ? 255 : 130);
  }
}

/**
 * Draws a way on a mountain: in the shade of that along the side it is cut in, with a broken bright rim and stones of the slope over it along the other, earth that has slid over its lower
 * edge, and a face of rock over its upper one. The last two are not on a bridge.
 */
function drawWay(to: Canvas, way: Cover, others: Cover, look: TileLook, rock: Rock, isBridge: boolean): void {
  const { pixels: { width, height }, left, top, unit } = to;
  const isOnWay = (i: number, j: number) => i >= 0 && j >= 0 && i < width && j < height && (way.isCovered(j * width + i) || others.isCovered(j * width + i));
  const isAround = (i: number, j: number, by: number) => isOnWay(i, j - by) && isOnWay(i, j + by) && isOnWay(i - by, j) && isOnWay(i + by, j);
  const toneAt = toneOf(look, rock);
  const [rimGaps, rim] = unit < 1 ? [WAY.farGaps, WAY.farRim] : [WAY.gaps, WAY.rim];
  /** The colour of a pixel of the way itself. */
  const wayAt = (at: number, i: number, j: number): Rgb => {
    const [x, y] = [Math.floor((left + i + 0.5) / unit), Math.floor((top + j + 0.5) / unit)];
    if (way.mask[at] & OPEN) return look.ground(x, y, 0);
    const { half, inside } = way.edgeAt(at);
    const tone = toneAt(x, y, inside);
    const plain = way.mask[at] & SHADED ? mixed(tone, SHADE, WAY.shaded * inside) : tone;
    const isEdge = !isAround(i, j, 1);
    if (way.off[at] > 0) {
      if (isEdge) return mixed(plain, SHADE, WAY.inner);
      return unit === 1 && half - way.off[at] < 2 && !isAround(i, j, 2) ? mixed(plain, SHADE, WAY.inner / 2) : plain;
    }
    if (!isEdge) return plain;
    const stone = noise(x / 2.3, y / 2.3, SALT.stone);
    if (stone > 1 - WAY.stones) return stone > 1 - WAY.stones * 0.6 ? rock.lit : rock.dim;
    return noise(x / 4, y / 4, SALT.rim) > rimGaps ? mixed(plain, PALE, rim) : plain;
  };
  const earthAt = earthOf(look, rock, unit);
  const cliffAt = cliffOf(rock, unit);
  for (let i = 0; i < width; i++) {
    /** The nearest pixel of a way below, and the row it is in. */
    let [foot, footRow] = [-1, height];
    for (let j = height - 1; j >= 0; j--) {
      const at = j * width + i;
      const isOwn = way.isCovered(at);
      const isWayHere = isOwn || others.isCovered(at);
      if (isWayHere) [foot, footRow] = [at, j];
      if (isWayHere && !isOwn) continue;
      const near = Math.abs(others.off[at]) < Math.abs(way.off[at]) ? others : way;
      const earth = isBridge || way.mask[at] & OPEN ? null : earthAt(left + i, top + j, near, at);
      if (isOwn) put(to, at, earth ?? wayAt(at, i, j));
      else if (earth) {
        if (near === way) put(to, at, earth);
      } else if (!isBridge && foot >= 0 && way.isCovered(foot) && !(way.mask[foot] & OPEN)) {
        const rockHere = cliffAt(left + i, top + j, footRow - j, way.edgeAt(foot).inside);
        if (rockHere) put(to, at, rockHere);
      }
    }
  }
}

/** The rock that stands upright where a way is cut into its mountain, in the shade below its bright top and in parts of which each stands out a little more or less: the colour of a pixel `up` pixels over the upper edge of the way, `inside` as far among the mountains; null over its top. */
function cliffOf(rock: Rock, unit: number): (px: number, py: number, up: number, inside: number) => Rgb | null {
  const tones = CLIFF.tones.map(share => mixed(rock.color, SHADE, share));
  const edgeOf = (n: number) => (n + (hash(n, 0, SALT.cliff) - 0.5) * 0.9) * CLIFF.wide;
  return (px, py, up, inside) => {
    if (up > (CLIFF.most + CLIFF.steps) * unit) return null;
    const [x, y] = [(px + 0.5) / unit, (py + 0.5) / unit];
    let n = Math.floor(x / CLIFF.wide);
    if (edgeOf(n) > x) n--;
    else if (edgeOf(n + 1) <= x) n++;
    const swell = clamp((noise(x / 14, y / 14, SALT.cliff) - 0.2) * 1.6, 0, 1);
    const high = Math.round(inside * unit * (CLIFF.least + (CLIFF.most - CLIFF.least) * swell + (hash(n, 1, SALT.cliff) - 0.5) * CLIFF.steps));
    if (up > high) return null;
    if (up === high) return hash(Math.floor(x / 2), n, SALT.cliff) < CLIFF.gaps ? rock.color : rock.lit;
    if (up === 1) return rock.line;
    const [chance, reach] = [hash(n, 4, SALT.cliff), hash(n, 3, SALT.cliff)];
    if (unit === 1 && x - edgeOf(n) < 1 && chance < 2 * CLIFF.cracks && up > high * (reach - 0.4) && up < high * (reach + 0.4)) return chance < CLIFF.cracks ? rock.line : rock.face;
    // Darker towards the way, and a bed here and there that stands out.
    const tone = 2 * noise(x / 7, y / 7, SALT.tone) + (up < high * 0.45 ? 0.8 : 0) - (noise(x / 4, y / 1.5, SALT.stone) > 0.6 ? 1 : 0);
    return tones[clamp(Math.floor(tone), 0, tones.length - 1)];
  };
}

/** The earth and stones that have slid over the lower edge of a way in waves: the colour of a pixel, by the edge of `near` there; null where nothing lies. */
function earthOf({ base }: TileLook, rock: Rock, unit: number): (px: number, py: number, near: Cover, at: number) => Rgb | null {
  const body = mixed(rock.color, EARTH, VERGE.warm);
  // Lighter than the rock, so that it draws the line of the way, but not than a pale way.
  const bright = lightness(base) > 170 ? Math.min(VERGE.bright, lightness(base) - 45) : VERGE.bright;
  const rim = mixed(body, LIGHT, clamp((bright - lightness(body)) / (255 - lightness(body)), 0, 0.8));
  const [dark, stone] = [mixed(body, SHADE, 0.38), mixed(rock.lit, LIGHT, 0.3)];
  return (px, py, near, at) => {
    const { half, south, inside } = near.edgeAt(at);
    const share = clamp((south - VERGE.south[0]) / (VERGE.south[1] - VERGE.south[0]), 0, 1) * inside;
    const past = Math.abs(near.off[at]) - half;
    if (share === 0 || past > VERGE.below * 2 * unit) return null;
    const [x, y] = [px / unit / VERGE.wave, py / unit / VERGE.wave];
    const swell = clamp((noise(x, y, SALT.verge) - 0.25) * 2, 0, 1);
    const over = share * 2 * half * VERGE.over * (VERGE.least + 2 * (1 - VERGE.least) * swell);
    const below = share * VERGE.below * unit * 2 * noise(x, y, SALT.pebble);
    if (past < -over || past > below) return null;
    if (past < 1 - over) return rim;
    // Stones two pixels wide, with their shade under them.
    const isStone = (row: number) => unit === 1 && hash(Math.floor((px + row) / 2), row, SALT.grit) < VERGE.stones;
    if (isStone(py)) return stone;
    if (isStone(py - 1)) return dark;
    return past > below - 1 && hash(px, py, SALT.grit) < 0.6 ? dark : body;
  };
}

/** The colours of a way on a mountain, `inside` as far among them: its own, lighter where it is hard to tell from the rock. */
function toneOf({ base, ground }: TileLook, { color }: Rock): (x: number, y: number, inside: number) => Rgb {
  const off = Math.hypot(...base.map((part, k) => part - color[k]));
  const lift = APART.lift * (1 - clamp((off - APART.least) / (APART.enough - APART.least), 0, 1));
  return (x, y, inside) => mixed(ground(x, y, 0), PALE, lift * inside);
}
