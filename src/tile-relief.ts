import { besideIn, cellIn, cellsIn, centerAt, centerIn, colIn, halfHeightAt, hexDistance, numberIn, placeOf, rowIn, type MapPart, type MapPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { HexScene } from './hex-scene.js';
import { pointsAround } from './tile-around.js';
import { boxOfPart, farthest, farthestAlong, widened, type Box, type Reach } from './tile-box.js';
import { DEPTH_ROOM, Depth, HALF_CELL, MOST_DEEP } from './tile-depth.js';
import { LIGHT_REACH } from './tile-lights.js';
import type { GrowingProp } from './tile-look.js';
import { hash } from './tile-noise.js';
import { PAGE_PLACES, Pages, indexInPage } from './tile-pages.js';
import { CELL_SIDE } from './tile-recipe.js';
import { RISES } from './tile-rises.js';
import { RIM } from './tile-sprite.js';
import { FORM_KINDS, TALLEST, summitsOf, type Form, type RiseRule } from './tile-summits.js';
import { chosen, clamp } from './tile-values.js';

/** The part of the way in from the edge where nothing stands. */
const BARE = 0.15;
/** The smallest that stands, as a share of a prop's tallest. */
const SMALLEST = 6 / TALLEST;
/** The height of a small prop over the least its rule gives, as such shares: by chance, and by how far inside it stands. */
const LOW_HEIGHT = { chance: 5 / TALLEST, inside: 6 / TALLEST };
/** The share of a prop's height that chance decides, about 1 with the least. */
const SIZE = { least: 0.72, chance: 0.5 };

/** The share of its width that the slopes of a prop take to either side at its foot, but for their last bit. */
const SLOPE = 0.45;

/** The room between a prop and the middle of a cell to keep clear, where a marker is, in cells. */
export const MARKER_ROOM = 0.12;
/** Where the two smallest stand in a cell of its own that a marker leaves none in, off its centre: south of the marker, one to either side, their tips up to its edge. */
const UNDER_MARKER = [{ x: -0.2, y: 0.46 }, { x: 0.2, y: 0.5 }] as const;

const SALT = {
  high: { x: 90, y: 91, order: 92, stands: 93, kind: 94, seed: 95, prop: 86 },
  low: { x: 96, y: 97, order: 87, stands: 98, height: 99, kind: 88, blunt: 89, seed: 85, prop: 84, kept: 777 },
} as const;

/** A growing prop where it stands: the middle of its foot in cells, its height in pixels at {@link CELL_SIDE} a cell. */
export interface Grown {
  readonly prop: GrowingProp;
  readonly x: number;
  readonly foot: number;
  readonly height: number;
  readonly form: Form;
}

/** The part of the picture `grown` is drawn in at `side` pixels a cell, but for its light. */
export function boxOf({ prop, x, foot, height, form }: Grown, side: number): Box {
  const scale = height / prop.height;
  const box = { left: x, right: x, top: foot, bottom: foot };
  const cover = (middle: number, half: number, aside: number, above: number, below: number) => {
    box.left = Math.min(box.left, x + (middle - half) / CELL_SIDE - aside / side);
    box.right = Math.max(box.right, x + (middle + half) / CELL_SIDE + aside / side);
    box.top = Math.min(box.top, foot - height / CELL_SIDE - above / side);
    box.bottom = Math.max(box.bottom, foot + below / side);
  };
  // Its height and the middle of its foot are rounded to whole pixels, and that of a sprite's canvas up to a whole one more.
  for (const part of prop.parts) {
    if ('drawnAt' in part) cover(0, prop.width * scale / 2, RIM + prop.width / prop.height / 2 + 1, RIM + 1.5, RIM + 0.5);
    else {
      const { halfSpan, aside } = RISES[part.shape.kind];
      for (const summit of summitsOf(part.shape, prop, scale, form)) cover(summit.x, halfSpan(summit), aside, 1.5, 1.5);
    }
  }
  return box;
}

/** {@link boxOf} with its light. */
export function drawnBoxOf(grown: Grown, side: number): Box {
  const box = boxOf(grown, side);
  return grown.prop.shines ? widened(box, { side: LIGHT_REACH, up: LIGHT_REACH, down: LIGHT_REACH }) : box;
}

/**
 * Where the growing props of a scene stand and how large they are: one cell at a time, each from the cells around it alone,
 * so that a change far away moves none of them.
 */
export class Relief {
  /** How far from its foot anything grown reaches at most, to either side, up and down, in cells. */
  readonly reach: Reach;
  /** How many cells away from a cell that changes, or from a prop that does, the next one that changes for it can be. */
  readonly influence: number;
  /** How many cells around a part of the map the props that are drawn there go by at most. */
  readonly room: number;

  /** How far to either side of its foot the slopes of the largest prop hide a small one, in cells. */
  private readonly slopes: number;
  private readonly marks: readonly MapPoint[];
  private readonly part: MapPart;
  private readonly depth: Depth;
  private readonly high: Scatter;
  private readonly low: Scatter;
  /** By cell: its large props, and all of its props, once they are asked for. */
  private readonly large: (readonly Grown[])[] = [];
  private readonly standing: (readonly Grown[])[] = [];

  /** The relief of `scene`; null when none of its terrains has a growing prop. */
  static of(scene: HexScene): Relief | null {
    return scene.looks.some(({ growing }) => growing.length > 0) ? new Relief(scene) : null;
  }

  private constructor(private readonly scene: HexScene) {
    this.part = placeOf(scene);
    const props = scene.looks.flatMap(({ growing }) => growing);
    const largest = props.flatMap(prop => FORM_KINDS.map(kind => drawnBoxOf({ prop, x: 0, foot: 0, height: prop.tallest, form: { kind, seed: 0, blunt: bluntness(1) } }, scene.side)));
    this.reach = farthest(largest.map(({ left, top, right, bottom }) => ({ side: Math.max(-left, right), up: -top, down: bottom })));
    this.depth = new Depth(this.part, scene.land);
    this.slopes = Math.max(...props.map(({ tallest, width, height }) => tallest * width / height)) * SLOPE / CELL_SIDE + 0.1;
    this.marks = [...scene.marked].map(cell => centerIn(this.part, cell));
    const picture = boxOfPart(this.part);
    const { rises } = scene.view;
    this.high = new Scatter({ step: 7 * rises, salts: SALT.high, room: { x: 0.39, y: 0.44 }, highest: () => 1 }, picture, props, spot => this.highAt(spot));
    this.low = new Scatter({ step: 6 * rises, salts: SALT.low, room: { x: 0.525, y: 0.54 }, highest: ({ low }) => low.least + LOW_HEIGHT.chance + LOW_HEIGHT.inside }, picture, props, spot => this.lowAt(spot));
    // Two feet are up to a cell and a half further apart than the columns of their cells are, and a cell and a third than the rows.
    this.influence = Math.floor(Math.max(this.reach.side + 1.5, this.high.reach.x + 1.5, this.reach.up + 1.34, this.high.reach.y + 1.34));
    this.room = farthestAlong(this.reach) + CHAIN * Math.max(this.high.reach.x, this.high.reach.y) + Math.max(DEPTH_ROOM, this.reach.up + 1);
  }

  /** How deep the middle of `cell` lies inside its land, in cells, at most {@link MOST_DEEP}; 0 where nothing grows. */
  depthOf(cell: number): number {
    return this.grows(cell) ? Math.min(MOST_DEEP, this.depth.ofCell(cell)) : 0;
  }

  /** The props with their foot in `cell`, the large ones first. */
  standingOn(cell: number): readonly Grown[] {
    return this.standing[cell] ??= this.grows(cell) ? this.allOn(cell) : [];
  }

  private allOn(cell: number): readonly Grown[] {
    const spread = [...this.largeOn(cell), ...this.low.standingAround(centerIn(this.part, cell))];
    return spread.length === 0 && this.isAlone(cell) ? this.underMarkerOf(cell) : spread;
  }

  private underMarkerOf(cell: number): readonly Grown[] {
    const { terrain, looks } = this.scene;
    const { x, y } = centerIn(this.part, cell);
    const row = rowIn(this.part, cell);
    return UNDER_MARKER.map((off, i) => {
      const at = UNDER_MARKER.length * colIn(this.part, cell) + i;
      const prop = chosen(looks[terrain[cell]].growing, hash(at, row, SALT.low.prop));
      return { prop, x: x + off.x, foot: y + off.y, height: prop.tallest * SMALLEST, form: { kind: FORM_KINDS[i], seed: seedOf(at, row, SALT.low.seed), blunt: 1 } };
    });
  }

  /** Whether no cell beside `cell` is of its land. */
  private isAlone(cell: number): boolean {
    const { part, scene: { land } } = this;
    return besideIn(part, cell).every(at => at < 0 || land[at] !== land[cell]);
  }

  private largeOn(cell: number): readonly Grown[] {
    return this.large[cell] ??= this.grows(cell) ? this.high.standingAround(centerIn(this.part, cell)) : [];
  }

  /** Whether `cell` is seen as a terrain with growing props. */
  grows(cell: number): boolean {
    const { terrain, looks } = this.scene;
    return terrain[cell] !== UNSEEN && looks[terrain[cell]].growing.length > 0;
  }

  /** The large prop that would stand at `spot` if no other did. */
  private highAt({ i, j, x, y, order }: Spot): Grown | null {
    const found = this.insideAt(x, y);
    if (!found) return null;
    const prop = chosen(this.scene.looks[found.terrain].growing, hash(i, j, SALT.high.prop));
    const { spread, high } = prop.rule;
    const weight = Math.exp(-((1 - found.inside) ** 2) / (2 * spread * spread));
    if (hash(i, j, SALT.high.stands) > weight * 1.7) return null;
    const size = weight * (SIZE.least + order * SIZE.chance);
    const share = Math.max(SMALLEST, Math.min(1, high.least + found.most * high.perCell) * Math.min(1, size));
    const kind = FORM_KINDS[Math.floor(hash(i, j, SALT.high.kind) * FORM_KINDS.length)];
    return this.fitted({ prop, x, foot: y, height: prop.tallest * share, form: { kind, seed: seedOf(i, j, SALT.high.seed), blunt: bluntness(size) } });
  }

  /** The small prop that would stand at `spot` if no other small one did: between the large ones, not on the slope of one. */
  private lowAt({ i, j, x, y }: Spot): Grown | null {
    const found = this.insideAt(x, y);
    if (!found || hash(i, j, SALT.low.stands) > Math.min(0.8, 0.3 + found.inside * 1.3)) return null;
    const prop = chosen(this.scene.looks[found.terrain].growing, hash(i, j, SALT.low.prop));
    const { low } = prop.rule;
    if (hash(i, j, SALT.low.kept) > low.kept) return null;
    const share = low.least + hash(i, j, SALT.low.height) * LOW_HEIGHT.chance + Math.min(1, found.inside * 1.4) * LOW_HEIGHT.inside;
    const kind = FORM_KINDS[Math.floor(hash(i, j, SALT.low.kind) * (FORM_KINDS.length - 1))];
    const blunt = 0.75 + hash(i, j, SALT.low.blunt) * 0.25;
    const grown = this.fitted({ prop, x, foot: y, height: prop.tallest * share, form: { kind, seed: seedOf(i, j, SALT.low.seed), blunt } });
    return grown && !this.onSlope(grown) ? grown : null;
  }

  /** How far inside its land a point is, from 0 where the bare edge ends to 1 in the middle, and how deep that is around it; null for none that grows and on the bare edge. */
  private insideAt(x: number, y: number): { readonly terrain: number; readonly inside: number; readonly most: number } | null {
    const { part, scene: { terrain, land } } = this;
    const cell = cellIn(part, { x, y });
    if (cell < 0 || !this.grows(cell)) return null;
    const depth = this.depth.ofCell(cell) >= MOST_DEEP + HALF_CELL ? MOST_DEEP : this.depth.at(land[cell], { x, y }, MOST_DEEP);
    const most = Math.max(depth, this.depth.deepestAround(cell));
    const inside = (depth / most - BARE) / (1 - BARE);
    return inside > 0 ? { terrain: terrain[cell], inside, most } : null;
  }

  /** `grown` as high as the land seen north of each main summit allows, a lesser one that is too high for it left out; null when that is too low, or when it reaches over a marker. */
  private fitted(grown: Grown): Grown | null {
    const { prop, x, foot, form } = grown;
    const summits = (scale: number) => prop.parts.map(part => ('shape' in part ? summitsOf(part.shape, prop, scale, form) : []));
    let height = Math.min(grown.height, this.clearNorthOf(x, x, foot, grown.height));
    for (const main of summits(grown.height / prop.height).map(all => all.at(-1))) {
      if (!main) continue;
      const top = main.height - main.foot;
      // A lower prop has this summit nearer to its middle, so all the way there has to be clear.
      height = Math.min(height, grown.height * this.clearNorthOf(x, x + main.x / CELL_SIDE, foot, top) / top);
    }
    if (height < prop.tallest * SMALLEST) return null;
    const cut = summits(height / prop.height).flatMap(all => all.slice(0, -1)).some(lesser => {
      const [top, at] = [lesser.height - lesser.foot, x + lesser.x / CELL_SIDE];
      return this.clearNorthOf(at, at, foot, top) < top;
    });
    const fitting: Grown = { ...grown, height, form: cut ? { ...form, kind: 'horn' } : form };
    if (this.marks.length === 0) return fitting;
    const box = boxOf(fitting, this.scene.side);
    const covers = ({ x: atX, y: atY }: MapPoint) => atX > box.left - MARKER_ROOM && atX < box.right + MARKER_ROOM && atY > box.top - MARKER_ROOM && atY < box.bottom + MARKER_ROOM;
    return this.marks.some(covers) ? null : fitting;
  }

  /** How far due north of `y` the map is seen all along from `x` to `toX`, in pixels at {@link CELL_SIDE} a cell and at most `most`, a pixel kept free; below 0 where it is not at `y` itself. */
  private clearNorthOf(x: number, toX: number, y: number, most: number): number {
    const { part, scene: { terrain } } = this;
    const west = Math.min(x, toX);
    const east = Math.max(x, toX);
    let clear = most;
    for (let row = Math.floor(y - most / CELL_SIDE) - 1; row <= y; row++) {
      for (let col = Math.floor(west) - 1; col <= east; col++) {
        const cell = numberIn(part, col, row);
        if (cell >= 0 && terrain[cell] !== UNSEEN) continue;
        const centre = centerAt(col, row);
        const half = halfHeightAt(clamp(centre.x, west, east) - centre.x);
        if (centre.y - half < y) clear = Math.min(clear, (y - centre.y - half) * CELL_SIDE - 1);
      }
    }
    return clear;
  }

  private onSlope({ x, foot }: Grown): boolean {
    const { part, slopes, reach: { up } } = this;
    return cellsIn(part, { west: x - slopes - 1.5, north: foot - 2, east: x + slopes, south: foot + up }).some(cell => this.largeOn(cell).some(peak => isOnSlope(peak, x, foot)));
  }
}

/** How blunt a prop of `size` is: the smaller for its place, the blunter. */
function bluntness(size: number): number {
  return clamp(1.12 - size, 0, 1);
}

function seedOf(i: number, j: number, salt: number): number {
  return Math.floor(hash(i, j, salt) * 65_536);
}

/** Whether a foot at `x`, `y` is in front of or behind the slopes of `peak`, close enough to be lost in them. */
function isOnSlope({ prop, x: atX, foot, height }: Grown, x: number, y: number): boolean {
  const width = height * prop.width / prop.height;
  const across = Math.abs(atX - x) * CELL_SIDE;
  const behind = (foot - y) * CELL_SIDE;
  if (Math.abs(behind) < 3 && across < width * SLOPE) return true;
  return behind > -1 && behind < height * 0.95 && across < width * SLOPE * (1 - behind / height) + 1;
}

/** One of the places of a {@link Scatter} something can stand at: `x` and `y` in cells, `order` from 0 to 1. */
interface Spot {
  readonly i: number;
  readonly j: number;
  readonly x: number;
  readonly y: number;
  readonly order: number;
}

interface ScatterRule {
  /** How far apart the spots are, in pixels at {@link CELL_SIDE} a cell. */
  readonly step: number;
  readonly salts: { readonly x: number; readonly y: number; readonly order: number };
  /** The room each takes, as shares of its width and height. */
  readonly room: { readonly x: number; readonly y: number };
  /** The highest any of them is that grows by a rule, as a share of its prop's tallest. */
  readonly highest: (rule: RiseRule) => number;
}

/**
 * How many times as far as two that keep off each other at most the spots lie that decide in turn whether something stands at one: each goes by those before it in the order.
 * No rule says how far that goes; it is the farthest found on large maps of mountains and hills of all kinds, and a tenth more.
 */
const CHAIN = 12.5;

const UNKNOWN = 0;
const STANDS = 1;
const LEFT_OUT = 2;

/** What is known of the spots of a page: whether something stands there, and the room it takes in cells, NaN until it is asked for and 0 for nothing. */
interface SpotPage {
  readonly states: Uint8Array;
  readonly roomX: Float32Array;
  readonly roomY: Float32Array;
}

/** How many pages are kept: those of a few rows of pieces of a map with a thousand columns. */
const MOST_PAGES = 128;

/**
 * Things strewn over the map without crowding: a fixed order that comes from the places alone decides who stands, each
 * keeping off all those before it. Every answer is found from the spots around it, whichever is asked for first.
 */
class Scatter {
  /** How far apart two are that keep off each other at most, in cells. */
  readonly reach: { readonly x: number; readonly y: number };
  /** The columns and rows of the spots that lie on the map. */
  private readonly spots: MapPart;
  private readonly pages: Pages<SpotPage>;

  constructor(
    private readonly rule: ScatterRule,
    picture: Box,
    props: readonly GrowingProp[],
    private readonly candidateAt: (spot: Spot) => Grown | null,
  ) {
    const [west, north] = [picture.left, picture.top].map(at => Math.floor(at * CELL_SIDE / rule.step));
    const [cols, rows] = [Math.ceil(picture.right * CELL_SIDE / rule.step) - west, Math.ceil(picture.bottom * CELL_SIDE / rule.step) - north];
    this.spots = { cols, rows, west, north };
    this.pages = new Pages(MOST_PAGES, () => ({ states: new Uint8Array(PAGE_PLACES), roomX: new Float32Array(PAGE_PLACES).fill(NaN), roomY: new Float32Array(PAGE_PLACES) }));
    const rooms = props.map(prop => this.roomOf(prop, prop.tallest * rule.highest(prop.rule)));
    this.reach = { x: Math.max(...rooms.map(({ x }) => x)), y: Math.max(...rooms.map(({ y }) => y)) };
  }

  /** What stands in the cell whose middle is at `centre`. */
  standingAround(centre: MapPoint): readonly Grown[] {
    const step = this.rule.step / CELL_SIDE;
    return pointsAround(centre, [step, step], (i, j) => (numberIn(this.spots, i, j) < 0 || this.pages.at(i, j).states[indexInPage(i, j)] === LEFT_OUT ? null : this.spotAt(i, j)))
      .filter(({ x, y }) => hexDistance(x - centre.x, y - centre.y) < 0)
      .flatMap(spot => (this.stands(spot) ? this.candidateAt(spot) ?? [] : []));
  }

  private stands(spot: Spot): boolean {
    const { i, j } = spot;
    const at = indexInPage(i, j);
    const known = this.pages.at(i, j).states[at];
    if (known !== UNKNOWN) return known === STANDS;
    const isStanding = this.roomAt(spot).x > 0 && !this.isCrowded(spot);
    this.pages.at(i, j).states[at] = isStanding ? STANDS : LEFT_OUT;
    return isStanding;
  }

  /** Whether something that stands and comes before `spot` is too near to it. */
  private isCrowded(spot: Spot): boolean {
    const { pages, reach, spots, rule: { step, salts } } = this;
    const { x, y } = this.roomAt(spot);
    const aside = Math.ceil((x + reach.x) / 2 * CELL_SIDE / step);
    const along = Math.ceil((y + reach.y) / 2 * CELL_SIDE / step);
    const east = Math.min(spots.west + spots.cols - 1, spot.i + aside);
    const south = Math.min(spots.north + spots.rows - 1, spot.j + along);
    const unknown: Spot[] = [];
    for (let j = Math.max(spots.north, spot.j - along); j <= south; j++) {
      for (let i = Math.max(spots.west, spot.i - aside); i <= east; i++) {
        const near = indexInPage(i, j);
        const { states, roomX } = pages.at(i, j);
        if ((i === spot.i && j === spot.j) || states[near] === LEFT_OUT || roomX[near] === 0 || hash(i, j, salts.order) <= spot.order) continue;
        const other = this.spotAt(i, j);
        const apartX = Math.abs(other.x - spot.x);
        const apartY = Math.abs(other.y - spot.y);
        if (apartX >= (x + reach.x) / 2 || apartY >= (y + reach.y) / 2) continue;
        const room = this.roomAt(other);
        if (room.x === 0 || apartX >= (x + room.x) / 2 || apartY >= (y + room.y) / 2) continue;
        if (states[near] === STANDS) return true;
        unknown.push(other);
      }
    }
    // Those first in the order depend on the fewest others; asked as they lie, wide ones are decided only once half the map is.
    return unknown.sort((a, b) => b.order - a.order).some(other => this.stands(other));
  }

  /** The room that what could stand at `spot` takes, in cells; 0 for nothing. */
  private roomAt(spot: Spot): { readonly x: number; readonly y: number } {
    const { roomX, roomY } = this.pages.at(spot.i, spot.j);
    const at = indexInPage(spot.i, spot.j);
    if (Number.isNaN(roomX[at])) {
      const grown = this.candidateAt(spot);
      const room = grown ? this.roomOf(grown.prop, grown.height) : { x: 0, y: 0 };
      roomX[at] = room.x;
      roomY[at] = room.y;
    }
    return { x: roomX[at], y: roomY[at] };
  }

  private roomOf({ width, height, gap }: GrowingProp, tall: number): { readonly x: number; readonly y: number } {
    const { room } = this.rule;
    return { x: room.x * tall * width / height * gap / CELL_SIDE, y: room.y * tall * gap / CELL_SIDE };
  }

  private spotAt(i: number, j: number): Spot {
    const { step, salts } = this.rule;
    return { i, j, x: (i + hash(i, j, salts.x)) * step / CELL_SIDE, y: (j + hash(i, j, salts.y)) * step / CELL_SIDE, order: hash(i, j, salts.order) };
  }
}
