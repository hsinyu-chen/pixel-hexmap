import { BridgeRoom } from './bridge-room.js';
import { CLIMB_ROOM, mayClimb, mountainsOf, tallestIn } from './climb-cells.js';
import { MOUNTAINS_ROOM, OTHERS_ROOM, PAST_WAYS, hostReach, type Host } from './climb-mountains.js';
import { besideIn, cellIn, cellsIn, centerAt, centerIn, colIn, halfHeightAt, hexDistance, numberIn, placeOf, rowIn, type MapPart, type MapPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { HexScene } from './hex-scene.js';
import { pointsAround } from './tile-around.js';
import { boxOfCells, boxOfPart, farthest, farthestAlong, meet, widened, type Box, type Reach } from './tile-box.js';
import type { Climbs } from './tile-climb.js';
import type { Cut } from './tile-cut.js';
import { DEPTH_ROOM, Depth, HALF_CELL, MOST_DEEP } from './tile-depth.js';
import { LIGHT_REACH } from './tile-lights.js';
import { isCrossing, type GrowingProp } from './tile-look.js';
import { hash } from './tile-noise.js';
import { PAGE_PLACES, Pages, indexInPage } from './tile-pages.js';
import { CELL_SIDE } from './tile-recipe.js';
import { RISES } from './tile-rises.js';
import { RIM } from './tile-sprite.js';
import { FORM_KINDS, TALLEST, summitsOf, type Form, type FormKind, type RiseRule } from './tile-summits.js';
import { chosen, clamp, remembered } from './tile-values.js';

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

/** How many cells further off than what it hides reaches a bridge is at most that a mountain goes by. */
const BRIDGE_CELLS = 2;

/** The outlines of the mountains along what climbs, but for the slender ones before it, and how blunt those are. */
const HOST_KINDS = ['horn', 'left shoulder', 'right shoulder'] as const;
const HOST_BLUNT = { least: 0.15, chance: 0.2 } as const;
/** How far a lesser summit reaches to either side, as a share of its width. */
const LESSER_HALF = 0.6;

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
  /** Where in the order from north to south it is drawn, in cells: by its foot, but for some along what climbs. */
  readonly order: number;
  /** The step of the way that it carries; null for most. */
  readonly cut: Cut | null;
}

/** The part of the picture `grown` is drawn in at `side` pixels a cell, but for its light. */
export function boxOf({ prop, x, foot, height, form, cut }: Grown, side: number): Box {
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
    if ('drawnAt' in part) cover(0, part.width * scale / 2, RIM + part.width / prop.height / 2 + 1, RIM + 1.5, RIM + 0.5);
    else {
      const { halfSpan, aside } = RISES[part.shape.kind];
      for (const summit of summitsOf(part.shape, prop, scale, form)) cover(summit.x, halfSpan(summit), aside, 1.5, 1.5);
    }
  }
  if (!cut) return box;
  // What is past the way stands further back.
  const { x: aside, y: back } = cut.shift;
  return { left: box.left + Math.min(0, aside) / side, right: box.right + Math.max(0, aside) / side, top: box.top + back / side, bottom: box.bottom };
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
  /** How far past the reach of the cell it is asked for by anything grown is drawn at most, to either side, up and down, in cells. */
  readonly reach: Reach;
  /** The same without the mountains along what climbs. */
  private readonly strewnReach: Reach;
  /** How many cells away from a cell that changes, or from a prop that does, the next one that changes for it can be. */
  readonly influence: number;
  /** How many cells around a part of the map the props that are drawn there go by at most. */
  readonly room: number;

  /** How far to either side of its foot the slopes of the largest prop hide a small one, in cells. */
  private readonly slopes: number;
  private readonly marks: readonly MapPoint[];
  private readonly part: MapPart;
  private readonly depth: Depth;
  /** The same of the land that what climbs leaves open: with that in the middle nothing can stand where the land is deepest. */
  private readonly openDepth: Depth;
  /** By cell: how deep its land is where that is deepest around it, of what is left open. */
  private readonly deepestAround = remembered((cell: number): number => this.openDepth.deepestAround(this.scene.land[cell], cell));
  private readonly bridges: BridgeRoom | null;
  private readonly high: Scatter;
  private readonly low: Scatter;
  /** By cell: its large props, and all of its props, once they are asked for. */
  private readonly large: (readonly Grown[])[] = [];
  private readonly standing: (readonly Grown[])[] = [];

  /** The relief of `scene`, with the mountains beside them in the cells of `climbs`; null when none of its terrains has a growing prop. */
  static of(scene: HexScene, climbs: Climbs | null = null): Relief | null {
    return scene.looks.some(({ growing }) => growing.length > 0) ? new Relief(scene, climbs) : null;
  }

  private constructor(private readonly scene: HexScene, private readonly climbs: Climbs | null) {
    this.part = placeOf(scene);
    const props = scene.looks.flatMap(({ growing }) => growing);
    const strewn = reachOf(props, FORM_KINDS, bluntness(1), scene.side);
    const hosts = mayClimb(scene) ? hostsReach(scene) : null;
    this.strewnReach = strewn;
    this.reach = climbs && hosts ? farthest([strewn, hosts]) : strewn;
    this.depth = new Depth(this.part, scene.land);
    this.openDepth = climbs ? new Depth(this.part, scene.land.map((land, cell) => (climbs.climbs(cell) ? UNSEEN : land))) : this.depth;
    this.bridges = BridgeRoom.of(scene);
    this.slopes = Math.max(...props.map(({ tallest, width, height }) => tallest * width / height)) * SLOPE / CELL_SIDE + 0.1;
    this.marks = [...scene.marked].map(cell => centerIn(this.part, cell));
    const picture = boxOfPart(this.part);
    const { rises } = scene.view;
    this.high = new Scatter({ step: 7 * rises, salts: SALT.high, room: { x: 0.39, y: 0.44 }, highest: () => 1 }, picture, props, spot => this.highAt(spot));
    this.low = new Scatter({ step: 6 * rises, salts: SALT.low, room: { x: 0.525, y: 0.54 }, highest: ({ low }) => low.least + LOW_HEIGHT.chance + LOW_HEIGHT.inside }, picture, props, spot => this.lowAt(spot));
    // Two feet are up to a cell and a half further apart than the columns of their cells are, and a cell and a third than the rows.
    const influence = Math.floor(Math.max(strewn.side + 1.5, this.high.reach.x + 1.5, strewn.up + 1.34, this.high.reach.y + 1.34));
    // From the middle of a cell the room of a bridge there goes on to that of the next, and the foot of a mountain is no further off the middle of its own.
    const byBridges = scene.looks.some(isCrossing) ? Math.ceil(Math.max(strewn.side, strewn.up)) + BRIDGE_CELLS : 0;
    this.influence = Math.max(influence, climbs ? PAST_WAYS : 0, byBridges);
    const spotRoom = Math.max(strewn.up + 1, byBridges, hosts ? Math.max(DEPTH_ROOM + CLIMB_ROOM, OTHERS_ROOM) : DEPTH_ROOM);
    this.room = Math.max(farthestAlong(strewn) + CHAIN * Math.max(this.high.reach.x, this.high.reach.y) + spotRoom, hosts ? farthestAlong(hosts) + MOUNTAINS_ROOM : 0);
  }

  /** How deep the middle of `cell` lies inside its land, in cells, at most {@link MOST_DEEP}; 0 where nothing grows. */
  depthOf(cell: number): number {
    return this.grows(cell) ? Math.min(MOST_DEEP, this.depth.ofCell(cell)) : 0;
  }

  /** The props with their foot in `cell`, the large ones first. */
  standingOn(cell: number): readonly Grown[] {
    return this.standing[cell] ??= this.grows(cell) ? this.allOn(cell) : [];
  }

  /** Those of a cell that may show in `box`, in cells, among others. */
  reachingInto(cell: number, box: Box): readonly Grown[] {
    const { part, climbs, strewnReach } = this;
    if (!climbs) return this.standingOn(cell);
    const [col, row] = [colIn(part, cell), rowIn(part, cell)];
    return meet(widened(boxOfCells({ west: col, north: row, east: col, south: row }), strewnReach), box) ? this.standingOn(cell) : this.hostsOn(cell);
  }

  /** The mountains that what climbs through a cell goes along. */
  private readonly hostsOn = remembered((cell: number): readonly Grown[] => this.climbs?.hostsOf(cell).flatMap(host => this.hostOn(cell, host) ?? []) ?? []);

  private allOn(cell: number): readonly Grown[] {
    const strewn = [...this.largeOn(cell), ...this.low.standingAround(centerIn(this.part, cell))];
    if (this.climbs?.climbs(cell)) return [...this.hostsOn(cell), ...strewn];
    return strewn.length === 0 && this.isAlone(cell) ? this.underMarkerOf(cell).filter(({ x, foot }) => !this.climbs?.isTaken({ x, y: foot })) : strewn;
  }

  /** A mountain of {@link hostsOn}; null where it would be too low, stand on a bridge or reach over a marker. */
  private hostOn(cell: number, { x, foot, height, steep, isSpur, order, cut }: Host): Grown | null {
    const { part, scene: { terrain, looks } } = this;
    const [col, row] = [colIn(part, cell), rowIn(part, cell)];
    const prop = steepened(chosen(mountainsOf(looks[terrain[cell]]), hash(col, row, SALT.high.prop)), steep);
    const kind = isSpur ? 'horn' : HOST_KINDS[Math.floor(hash(col, row, SALT.high.kind) * HOST_KINDS.length)];
    const blunt = isSpur ? 0.05 : HOST_BLUNT.least + HOST_BLUNT.chance * hash(col, row, SALT.low.blunt);
    const grown: Grown = { prop, x, foot, order, cut, height: Math.max(prop.tallest * SMALLEST, height), form: { kind, seed: seedOf(col, row, SALT.high.seed), blunt } };
    const seen = this.inSight(grown);
    return this.asHighAs(this.bridges?.highestAt({ x, y: foot }, halfOf(grown), seen) ?? seen, grown);
  }

  private underMarkerOf(cell: number): readonly Grown[] {
    const { terrain, looks } = this.scene;
    const { x, y } = centerIn(this.part, cell);
    const row = rowIn(this.part, cell);
    return UNDER_MARKER.map((off, i) => {
      const at = UNDER_MARKER.length * colIn(this.part, cell) + i;
      const prop = chosen(looks[terrain[cell]].growing, hash(at, row, SALT.low.prop));
      return { prop, x: x + off.x, foot: y + off.y, height: prop.tallest * SMALLEST, form: { kind: FORM_KINDS[i], seed: seedOf(at, row, SALT.low.seed), blunt: 1 }, order: y + off.y, cut: null };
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
    if (hash(i, j, SALT.high.stands) > weight * 1.7 || this.climbs?.isTaken({ x, y })) return null;
    const size = weight * (SIZE.least + order * SIZE.chance);
    const share = Math.max(SMALLEST, Math.min(1, high.least + found.most * high.perCell) * Math.min(1, size));
    const kind = FORM_KINDS[Math.floor(hash(i, j, SALT.high.kind) * FORM_KINDS.length)];
    return this.fitted({ prop, x, foot: y, height: prop.tallest * share, form: { kind, seed: seedOf(i, j, SALT.high.seed), blunt: bluntness(size) }, order: y, cut: null });
  }

  /** The small prop that would stand at `spot` if no other small one did: between the large ones, not on the slope of one. */
  private lowAt({ i, j, x, y }: Spot): Grown | null {
    const found = this.insideAt(x, y);
    if (!found || hash(i, j, SALT.low.stands) > Math.min(0.8, 0.3 + found.inside * 1.3)) return null;
    const prop = chosen(this.scene.looks[found.terrain].growing, hash(i, j, SALT.low.prop));
    const { low } = prop.rule;
    if (hash(i, j, SALT.low.kept) > low.kept || this.climbs?.isTaken({ x, y }) || this.onSlope(x, y)) return null;
    const share = low.least + hash(i, j, SALT.low.height) * LOW_HEIGHT.chance + Math.min(1, found.inside * 1.4) * LOW_HEIGHT.inside;
    const kind = FORM_KINDS[Math.floor(hash(i, j, SALT.low.kind) * (FORM_KINDS.length - 1))];
    const blunt = 0.75 + hash(i, j, SALT.low.blunt) * 0.25;
    return this.fitted({ prop, x, foot: y, height: prop.tallest * share, form: { kind, seed: seedOf(i, j, SALT.low.seed), blunt }, order: y, cut: null });
  }

  /** How far inside its land a point is, from 0 where the bare edge ends to 1 as deep as others can stand around it, and how deep that is; null for none that grows and on the bare edge. */
  private insideAt(x: number, y: number): { readonly terrain: number; readonly inside: number; readonly most: number } | null {
    const { part, scene: { terrain, land } } = this;
    const cell = cellIn(part, { x, y });
    if (cell < 0 || !this.grows(cell)) return null;
    const depth = this.depth.ofCell(cell) >= MOST_DEEP + HALF_CELL ? MOST_DEEP : this.depth.at(land[cell], { x, y }, MOST_DEEP);
    const most = Math.max(depth, this.deepestAround(cell));
    const inside = (depth / most - BARE) / (1 - BARE);
    return inside > 0 ? { terrain: terrain[cell], inside, most } : null;
  }

  /** One of the strewn props, as high as {@link inSight} allows and as hides nothing that climbs and no bridge; null as {@link asHighAs} has it. */
  private fitted(grown: Grown): Grown | null {
    return this.asHighAs(this.highestAt({ x: grown.x, y: grown.foot }, halfOf(grown), this.inSight(grown)), grown);
  }

  /** How high something with its foot at a point, `half` as wide to either side as it is high, can be without hiding what climbs or a bridge, in pixels at {@link CELL_SIDE} a cell and at most `most`. */
  private highestAt(foot: MapPoint, half: number, most: number): number {
    const height = this.climbs?.highestAt(foot, half, most) ?? most;
    return this.bridges?.highestAt(foot, half, height) ?? height;
  }

  /** As high as the land seen north of each main summit of `grown` allows it to be. */
  private inSight({ prop, x, foot, form, height: most }: Grown): number {
    let height = Math.min(most, this.clearNorthOf(x, x, foot, most));
    for (const main of prop.parts.map(part => ('shape' in part ? summitsOf(part.shape, prop, most / prop.height, form).at(-1) : null))) {
      if (!main) continue;
      const top = main.height - main.foot;
      // A lower prop has this summit nearer to its middle, so all the way there has to be clear.
      height = Math.min(height, most * this.clearNorthOf(x, x + main.x / CELL_SIDE, foot, top) / top);
    }
    return height;
  }

  /** `grown` with this `height`, a lesser summit that is too high for the land seen north of it, for what climbs or for a bridge left out; null where that is too low, or where it reaches over a marker. */
  private asHighAs(height: number, grown: Grown): Grown | null {
    const { prop, x, foot, form } = grown;
    if (height < prop.tallest * SMALLEST) return null;
    const isLeftOut = prop.parts.flatMap(part => ('shape' in part ? summitsOf(part.shape, prop, height / prop.height, form).slice(0, -1) : [])).some(lesser => {
      const [top, at] = [lesser.height - lesser.foot, x + lesser.x / CELL_SIDE];
      return this.clearNorthOf(at, at, foot, top) < top || this.highestAt({ x: at, y: foot }, lesser.width / lesser.height * LESSER_HALF, top) < top;
    });
    const fitting: Grown = { ...grown, height, form: isLeftOut ? { ...form, kind: 'horn' } : form };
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

  /** Whether a foot at a point would stand on the slope of a large prop. */
  private onSlope(x: number, foot: number): boolean {
    const { part, slopes, reach: { up } } = this;
    return cellsIn(part, { west: x - slopes - 1.5, north: foot - 2, east: x + slopes, south: foot + up }).some(cell => this.largeOn(cell).some(peak => isOnSlope(peak, x, foot)));
  }
}

/** How far `props` are drawn off their foot at most, each as high as it gets. */
function reachOf(props: readonly GrowingProp[], kinds: readonly FormKind[], blunt: number, side: number): Reach {
  return farthest(props.flatMap(prop => kinds.map((kind): Reach => {
    const { left, top, right, bottom } = drawnBoxOf({ prop, x: 0, foot: 0, height: prop.tallest, form: { kind, seed: 0, blunt }, order: 0, cut: null }, side);
    return { side: Math.max(-left, right), up: -top, down: bottom };
  })));
}

/** How far past the cells that climb on a map with the looks and the size of `scene` the mountains along that are drawn at most. */
function hostsReach(scene: Pick<HexScene, 'looks' | 'side'>): Reach {
  return farthest(scene.looks.flatMap(look => {
    const tallest = tallestIn(look);
    return mountainsOf(look).map((prop): Reach => {
      const { feet, steep } = hostReach(scene, tallest / CELL_SIDE);
      // One of them is as high as the tallest there, whichever that is.
      const { side, up, down } = reachOf([{ ...steepened(prop, steep), tallest }], HOST_KINDS, HOST_BLUNT.least + HOST_BLUNT.chance, scene.side);
      return { side: side + feet.side - 0.5, up: up + feet.up - 0.75, down: down + feet.down - 0.75 };
    });
  }));
}

/** `prop` with what rises of it as wide to either side at its foot as `steep` of its height. */
function steepened(prop: GrowingProp, steep: number): GrowingProp {
  const width = 2 * steep * prop.height;
  const by = width / prop.width;
  return { ...prop, width, parts: prop.parts.map(part => ('shape' in part ? { ...part, shape: { ...part.shape, x: part.shape.x * by, w: part.shape.w * by } } : part)) };
}

/** How far a prop reaches to either side, as a share of its height: with its lesser summit, and where it leans or bulges. */
function halfOf({ prop: { width, height }, form: { kind, blunt } }: Grown): number {
  return width / height * 0.5 * (1 + blunt) * (kind === 'horn' ? 1.06 : kind === 'leaning' ? 1.35 : 1.25);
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
