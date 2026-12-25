import { SIDES, drawnCellAt, drawnCentre, halfHeightAt, hexDistance, pastSide, sheetSpan, type SheetPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { GrowingProp } from './tile-look.js';
import { hash } from './tile-noise.js';
import { TILE_SIDE } from './tile-recipe.js';
import { RISES } from './tile-rises.js';
import type { TileScene } from './tile-scene.js';
import { RIM } from './tile-sprite.js';
import { FORM_KINDS, summitsOf, type Form, type RiseRule } from './tile-summits.js';
import { clamp } from './tile-values.js';

/** How deep inside its land counts as deepest, in cells, and how far around a cell the deepest one is looked for. */
const MOST_DEEP = 3;
/** How much further than {@link MOST_DEEP} the middle of a cell is from any other land when all of the cell is that deep. */
const HALF_CELL = 0.56;

/** The part of the way in from the edge where nothing stands. */
const BARE = 0.15;
/** The smallest that stands, as a share of a prop's tallest. */
const SMALLEST = 6 / 66;
/** The height of a small prop over the least its rule gives, as such shares: by chance, and by how far inside it stands. */
const LOW_HEIGHT = { chance: 5 / 66, inside: 6 / 66 };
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

/** A growing prop where it stands: the middle of its foot in cells, its height in pixels at {@link TILE_SIDE} a cell. */
export interface Grown {
  readonly prop: GrowingProp;
  readonly x: number;
  readonly foot: number;
  readonly height: number;
  readonly form: Form;
}

/** A part of the picture in cells. */
export interface CellBox {
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** How far things are drawn from what they stand on at most, to either side, up and down, in cells. */
export interface Reach {
  readonly side: number;
  readonly up: number;
  readonly down: number;
}

/** The part of the picture `grown` is drawn in at `side` pixels a cell. */
export function boxOf({ prop, x, foot, height, form }: Grown, side: number): CellBox {
  const scale = height / prop.height;
  const box = { left: x, right: x, top: foot, bottom: foot };
  const cover = (middle: number, half: number, aside: number, above: number, below: number) => {
    box.left = Math.min(box.left, x + (middle - half) / TILE_SIDE - aside / side);
    box.right = Math.max(box.right, x + (middle + half) / TILE_SIDE + aside / side);
    box.top = Math.min(box.top, foot - height / TILE_SIDE - above / side);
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

/**
 * Where the growing props of a scene stand and how large they are: one cell at a time, each from the cells around it alone,
 * so that a change far away moves none of them.
 */
export class Relief {
  /** How far from its foot anything grown reaches at most, to either side, up and down, in cells. */
  readonly reach: Reach;
  /** How many cells away from a cell that changes, or from a prop that does, the next one that changes for it can be. */
  readonly influence: number;

  /** How far to either side of its foot the slopes of the largest prop hide a small one, in cells. */
  private readonly slopes: number;
  private readonly marks: readonly SheetPoint[];
  /** By a cell's row-major index, NaN until it is asked for: how far its middle is from any other land, and the deepest cell of its own around it. */
  private readonly distances: Float64Array;
  private readonly deepest: Float64Array;
  private readonly high: Scatter;
  private readonly low: Scatter;
  /** By cell: its large props, and all of its props, once they are asked for. */
  private readonly large: (readonly Grown[])[] = [];
  private readonly standing: (readonly Grown[])[] = [];

  /** The relief of `scene`; null when none of its terrains has a growing prop. */
  static of(scene: TileScene): Relief | null {
    return scene.looks.some(({ growing }) => growing.length > 0) ? new Relief(scene) : null;
  }

  private constructor(private readonly scene: TileScene) {
    const props = scene.looks.flatMap(({ growing }) => growing);
    const largest = props.flatMap(prop => FORM_KINDS.map(kind => boxOf({ prop, x: 0, foot: 0, height: prop.tallest, form: { kind, seed: 0, blunt: bluntness(1) } }, scene.side)));
    this.reach = {
      side: Math.max(...largest.map(({ left, right }) => Math.max(-left, right))),
      up: Math.max(...largest.map(({ top }) => -top)),
      down: Math.max(...largest.map(({ bottom }) => bottom)),
    };
    const count = scene.cols * scene.rows;
    this.distances = new Float64Array(count).fill(NaN);
    this.deepest = new Float64Array(count).fill(NaN);
    this.slopes = Math.max(...props.map(({ tallest, width, height }) => tallest * width / height)) * SLOPE / TILE_SIDE + 0.1;
    this.marks = [...scene.marked].map(cell => this.centreOf(cell));
    const span = sheetSpan(scene);
    this.high = new Scatter({ step: 7, salts: SALT.high, room: { x: 0.39, y: 0.44 }, highest: () => 1 }, span, props, spot => this.highAt(spot));
    this.low = new Scatter({ step: 6, salts: SALT.low, room: { x: 0.525, y: 0.54 }, highest: ({ low }) => low.least + LOW_HEIGHT.chance + LOW_HEIGHT.inside }, span, props, spot => this.lowAt(spot));
    // Two feet are up to a cell and a half further apart than the columns of their cells are, and a cell and a third than the rows.
    this.influence = Math.floor(Math.max(this.reach.side + 1.5, this.high.reach.x + 1.5, this.reach.up + 1.34, this.high.reach.y + 1.34));
  }

  /** How deep the middle of `cell` lies inside its land, in cells, at most {@link MOST_DEEP}; 0 where nothing grows. */
  depthOf(cell: number): number {
    return this.grows(cell) ? Math.min(MOST_DEEP, this.distanceOf(cell)) : 0;
  }

  /** The props with their foot in `cell`, the large ones first. */
  standingOn(cell: number): readonly Grown[] {
    return this.standing[cell] ??= this.grows(cell) ? this.allOn(cell) : [];
  }

  private allOn(cell: number): readonly Grown[] {
    const spread = [...this.largeOn(cell), ...this.low.standingAround(this.centreOf(cell))];
    return spread.length === 0 && this.isAlone(cell) ? this.underMarkerOf(cell) : spread;
  }

  private underMarkerOf(cell: number): readonly Grown[] {
    const { terrain, looks } = this.scene;
    const { x, y } = this.centreOf(cell);
    return UNDER_MARKER.map((off, i) => {
      const prop = chosen(looks[terrain[cell]].growing, hash(cell, i, SALT.low.prop));
      return { prop, x: x + off.x, foot: y + off.y, height: prop.tallest * SMALLEST, form: { kind: FORM_KINDS[i], seed: seedOf(cell, i, SALT.low.seed), blunt: 1 } };
    });
  }

  /** Whether no cell beside `cell` is of its land. */
  private isAlone(cell: number): boolean {
    const { cols, rows, land } = this.scene;
    return SIDES.every((_, side) => {
      const [col, row] = pastSide(cell % cols, Math.floor(cell / cols), side);
      return col < 0 || row < 0 || col >= cols || row >= rows || land[row * cols + col] !== land[cell];
    });
  }

  private largeOn(cell: number): readonly Grown[] {
    return this.large[cell] ??= this.grows(cell) ? this.high.standingAround(this.centreOf(cell)) : [];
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
    const { scene, scene: { terrain, land } } = this;
    const cell = drawnCellAt(scene, { x, y });
    if (cell === null || !this.grows(cell)) return null;
    const depth = this.distanceOf(cell) >= MOST_DEEP + HALF_CELL ? MOST_DEEP : this.distanceAt(land[cell], x, y, MOST_DEEP);
    const most = Math.max(depth, this.deepestAround(cell));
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
      height = Math.min(height, grown.height * this.clearNorthOf(x, x + main.x / TILE_SIDE, foot, top) / top);
    }
    if (height < prop.tallest * SMALLEST) return null;
    const cut = summits(height / prop.height).flatMap(all => all.slice(0, -1)).some(lesser => {
      const [top, at] = [lesser.height - lesser.foot, x + lesser.x / TILE_SIDE];
      return this.clearNorthOf(at, at, foot, top) < top;
    });
    const fitting: Grown = { ...grown, height, form: cut ? { ...form, kind: 'horn' } : form };
    if (this.marks.length === 0) return fitting;
    const box = boxOf(fitting, this.scene.side);
    const covers = ({ x: atX, y: atY }: SheetPoint) => atX > box.left - MARKER_ROOM && atX < box.right + MARKER_ROOM && atY > box.top - MARKER_ROOM && atY < box.bottom + MARKER_ROOM;
    return this.marks.some(covers) ? null : fitting;
  }

  /** How far due north of `y` the map is seen all along from `x` to `toX`, in pixels at {@link TILE_SIDE} a cell and at most `most`, a pixel kept free; below 0 where it is not at `y` itself. */
  private clearNorthOf(x: number, toX: number, y: number, most: number): number {
    const { cols, rows, terrain } = this.scene;
    const west = Math.min(x, toX);
    const east = Math.max(x, toX);
    let clear = most;
    for (let row = Math.floor(y - most / TILE_SIDE) - 1; row <= y; row++) {
      for (let col = Math.floor(west) - 1; col <= east; col++) {
        if (row >= 0 && col >= 0 && row < rows && col < cols && terrain[row * cols + col] !== UNSEEN) continue;
        const centre = drawnCentre(col, row);
        const half = halfHeightAt(clamp(centre.x, west, east) - centre.x);
        if (centre.y - half < y) clear = Math.min(clear, (y - centre.y - half) * TILE_SIDE - 1);
      }
    }
    return clear;
  }

  private onSlope({ x, foot }: Grown): boolean {
    const { cols, rows } = this.scene;
    const { slopes, reach: { up } } = this;
    for (let row = Math.max(0, Math.floor(foot) - 2); row <= Math.min(rows - 1, foot + up); row++) {
      for (let col = Math.max(0, Math.floor(x - slopes - 1.5)); col <= Math.min(cols - 1, x + slopes); col++) {
        if (this.largeOn(row * cols + col).some(peak => isOnSlope(peak, x, foot))) return true;
      }
    }
    return false;
  }

  private distanceOf(cell: number): number {
    if (Number.isNaN(this.distances[cell])) {
      const { x, y } = this.centreOf(cell);
      this.distances[cell] = this.distanceAt(this.scene.land[cell], x, y, MOST_DEEP + HALF_CELL);
    }
    return this.distances[cell];
  }

  /** How far a point is from any cell that is not seen as `of`, one of {@link TileScene.land}, at most `most`. */
  private distanceAt(of: number, x: number, y: number, most: number): number {
    const { cols, rows, land } = this.scene;
    let nearest = most;
    // A hexagon further off than this along a row or across them is further off than `most`.
    const along = most + 0.5;
    const across = most * 1.21 + 0.67;
    const [north, south] = [Math.floor(y - 0.75 - across), Math.floor(y - 0.75 + across)];
    const [west, east] = [Math.floor(x - 1 - along), Math.floor(x - 0.5 + along)];
    for (let row = north; row <= south; row++) {
      for (let col = west; col <= east; col++) {
        if (row >= 0 && col >= 0 && row < rows && col < cols && land[row * cols + col] === of) continue;
        const centre = drawnCentre(col, row);
        nearest = Math.min(nearest, hexDistance(x - centre.x, y - centre.y));
      }
    }
    return Math.max(0, nearest);
  }

  /** The depth of the deepest cell of the land of `cell` within {@link MOST_DEEP} cells of it. */
  private deepestAround(cell: number): number {
    if (Number.isNaN(this.deepest[cell])) {
      const { cols, rows, land } = this.scene;
      const [c, r] = [cell % cols, Math.floor(cell / cols)];
      let most = 0;
      for (let row = Math.max(0, r - MOST_DEEP); row <= Math.min(rows - 1, r + MOST_DEEP) && most < MOST_DEEP; row++) {
        for (let col = Math.max(0, c - MOST_DEEP); col <= Math.min(cols - 1, c + MOST_DEEP); col++) {
          const at = row * cols + col;
          if (land[at] === land[cell] && (row - r) ** 2 + (col - c) ** 2 <= MOST_DEEP ** 2 + 1) most = Math.max(most, this.depthOf(at));
        }
      }
      this.deepest[cell] = most;
    }
    return this.deepest[cell];
  }

  private centreOf(cell: number): SheetPoint {
    const { cols } = this.scene;
    return drawnCentre(cell % cols, Math.floor(cell / cols));
  }
}

/** How blunt a prop of `size` is: the smaller for its place, the blunter. */
function bluntness(size: number): number {
  return clamp(1.12 - size, 0, 1);
}

function seedOf(i: number, j: number, salt: number): number {
  return Math.floor(hash(i, j, salt) * 65_536);
}

function chosen(props: readonly GrowingProp[], chance: number): GrowingProp {
  return props.find(({ upTo }) => chance < upTo) ?? props[props.length - 1];
}

/** Whether a foot at `x`, `y` is in front of or behind the slopes of `peak`, close enough to be lost in them. */
function isOnSlope({ prop, x: atX, foot, height }: Grown, x: number, y: number): boolean {
  const width = height * prop.width / prop.height;
  const across = Math.abs(atX - x) * TILE_SIDE;
  const behind = (foot - y) * TILE_SIDE;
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
  /** How far apart the spots are, in pixels at {@link TILE_SIDE} a cell. */
  readonly step: number;
  readonly salts: { readonly x: number; readonly y: number; readonly order: number };
  /** The room each takes, as shares of its width and height. */
  readonly room: { readonly x: number; readonly y: number };
  /** The highest any of them is that grows by a rule, as a share of its prop's tallest. */
  readonly highest: (rule: RiseRule) => number;
}

const UNKNOWN = 0;
const STANDS = 1;
const LEFT_OUT = 2;

/**
 * Things strewn over the map without crowding: a fixed order that comes from the places alone decides who stands, each
 * keeping off all those before it. Every answer is found from the spots around it, whichever is asked for first.
 */
class Scatter {
  /** How far apart two are that keep off each other at most, in cells. */
  readonly reach: { readonly x: number; readonly y: number };
  private readonly across: number;
  private readonly down: number;
  /** By spot: whether something stands there, and the room it takes in cells, NaN until it is asked for and 0 for nothing. */
  private readonly states: Uint8Array;
  private readonly roomX: Float32Array;
  private readonly roomY: Float32Array;

  constructor(
    private readonly rule: ScatterRule,
    { width, height }: { readonly width: number; readonly height: number },
    props: readonly GrowingProp[],
    private readonly candidateAt: (spot: Spot) => Grown | null,
  ) {
    this.across = Math.ceil(width * TILE_SIDE / rule.step);
    this.down = Math.ceil(height * TILE_SIDE / rule.step);
    const count = this.across * this.down;
    this.states = new Uint8Array(count);
    this.roomX = new Float32Array(count).fill(NaN);
    this.roomY = new Float32Array(count);
    const rooms = props.map(prop => this.roomOf(prop, prop.tallest * rule.highest(prop.rule)));
    this.reach = { x: Math.max(...rooms.map(({ x }) => x)), y: Math.max(...rooms.map(({ y }) => y)) };
  }

  /** What stands in the cell whose middle is at `centre`. */
  standingAround(centre: SheetPoint): readonly Grown[] {
    const { step } = this.rule;
    const found: Grown[] = [];
    const first = (middle: number, half: number) => Math.max(0, Math.floor((middle - half) * TILE_SIDE / step) - 1);
    const last = (middle: number, half: number, count: number) => Math.min(count - 1, Math.floor((middle + half) * TILE_SIDE / step));
    for (let j = first(centre.y, 0.67); j <= last(centre.y, 0.67, this.down); j++) {
      for (let i = first(centre.x, 0.5); i <= last(centre.x, 0.5, this.across); i++) {
        const spot = this.spotAt(i, j);
        if (hexDistance(spot.x - centre.x, spot.y - centre.y) >= 0 || !this.stands(spot)) continue;
        const grown = this.candidateAt(spot);
        if (grown) found.push(grown);
      }
    }
    return found;
  }

  private stands(spot: Spot): boolean {
    const at = this.indexOf(spot);
    if (this.states[at] === UNKNOWN) this.states[at] = this.hasRoom(spot) && !this.isCrowded(spot) ? STANDS : LEFT_OUT;
    return this.states[at] === STANDS;
  }

  /** Whether something that stands and comes before `spot` is too near to it. */
  private isCrowded(spot: Spot): boolean {
    const { states, roomX, roomY, reach, across, rule: { step, salts } } = this;
    const at = this.indexOf(spot);
    const x = roomX[at];
    const y = roomY[at];
    const aside = Math.ceil((x + reach.x) / 2 * TILE_SIDE / step);
    const along = Math.ceil((y + reach.y) / 2 * TILE_SIDE / step);
    const east = Math.min(across - 1, spot.i + aside);
    const south = Math.min(this.down - 1, spot.j + along);
    const unknown: Spot[] = [];
    for (let j = Math.max(0, spot.j - along); j <= south; j++) {
      for (let i = Math.max(0, spot.i - aside); i <= east; i++) {
        const near = j * across + i;
        if (near === at || states[near] === LEFT_OUT || roomX[near] === 0 || hash(i, j, salts.order) <= spot.order) continue;
        const other = this.spotAt(i, j);
        const apartX = Math.abs(other.x - spot.x);
        const apartY = Math.abs(other.y - spot.y);
        if (apartX >= (x + reach.x) / 2 || apartY >= (y + reach.y) / 2 || !this.hasRoom(other)) continue;
        if (apartX >= (x + roomX[near]) / 2 || apartY >= (y + roomY[near]) / 2) continue;
        if (states[near] === STANDS) return true;
        unknown.push(other);
      }
    }
    // Those first in the order depend on the fewest others; asked as they lie, wide ones are decided only once half the map is.
    return unknown.sort((a, b) => b.order - a.order).some(other => this.stands(other));
  }

  /** Whether something could stand at `spot`, with the room it takes noted. */
  private hasRoom(spot: Spot): boolean {
    const at = this.indexOf(spot);
    if (Number.isNaN(this.roomX[at])) {
      const grown = this.candidateAt(spot);
      const room = grown ? this.roomOf(grown.prop, grown.height) : { x: 0, y: 0 };
      this.roomX[at] = room.x;
      this.roomY[at] = room.y;
    }
    return this.roomX[at] > 0;
  }

  private roomOf({ width, height, gap }: GrowingProp, tall: number): { readonly x: number; readonly y: number } {
    const { room } = this.rule;
    return { x: room.x * tall * width / height * gap / TILE_SIDE, y: room.y * tall * gap / TILE_SIDE };
  }

  private spotAt(i: number, j: number): Spot {
    const { step, salts } = this.rule;
    return { i, j, x: (i + hash(i, j, salts.x)) * step / TILE_SIDE, y: (j + hash(i, j, salts.y)) * step / TILE_SIDE, order: hash(i, j, salts.order) };
  }

  private indexOf({ i, j }: Spot): number {
    return j * this.across + i;
  }
}
