import type { MapPoint } from './hex-layout.js';
import { hash, noise } from './tile-noise.js';
import { CELL_SIDE } from './tile-recipe.js';
import { recalled } from './tile-values.js';

/** How a city is cut into quarters by its lanes, in pixels at {@link CELL_SIDE} a cell. */
export type LaneRule = NetRule | StreetRule;

/** Winding lanes between uneven quarters. */
export interface NetRule {
  readonly way: 'net';
  /** How far apart the middles of two quarters are. */
  readonly quarter: number;
  /** The share of the lanes that are shut, and the width of the widest. */
  readonly closed: number;
  readonly widest: number;
  /** The share of the places where three quarters meet that open into a small square. */
  readonly squares: number;
}

/** Straight streets, and a row of houses along each block. */
export interface StreetRule {
  readonly way: 'streets';
  /** How far apart the streets down the map are, and how wide. */
  readonly block: number;
  readonly street: number;
  /** How far apart the rows are, and how far down in its strip a row has its foot. */
  readonly row: number;
  readonly foot: number;
}

/** {@link CELL_SIDE} × {@link CELL_SIDE} pixels of a plan. */
export interface LanePiece {
  /** The quarters in it, and by pixel the index in them of its own. */
  readonly quarters: readonly number[];
  readonly of: Uint8Array;
  /** By pixel: 1 on a lane. */
  readonly lane: Uint8Array;
}

/** The narrowest an open lane is, and how much narrower and wider it gets along the way, as a share of its width. */
const NARROWEST = 1.6;
const WAVER = 1.1;
/** How fast the lanes get rarer with their width: most are narrow. */
const RARER = 2.6;
/** The quarters are a little wider than they are high. */
const FLATNESS = 0.8;
/** How far the middle of a quarter keeps off the sides of its place, as a share of that. */
const APART = 0.05;
/** How far the lanes wander, and how long a bend is. */
const WARP = 13;
const BEND = 13;
const SQUARE = { least: 5, more: 4 } as const;
/** How wide and how high a quarter between winding lanes is at most, in what the middles of two are apart: seldom more than one and a half. */
const WIDEST_QUARTER = 1.8;
/** How far a street down the map stands off its place, as a share of a block. */
const UNEVEN = 0.26;

/** The number of a quarter is made of the column and the row of its place, both counted from far off the map. */
const OFFSET = 4096;
const COLUMNS = 65_536;

const SALT = { warpX: 201, warpY: 202, siteX: 203, siteY: 204, width: 205, waver: 206, square: 207, room: 208, street: 31 } as const;

/** How many pieces a plan keeps: those of the largest city that is drawn at its full size, a few times over. */
const KEPT_PIECES = 20_000;

const plans = new Map<string, LanePlan>();

/** The plan of `rule`, which every map shares: it goes by the place alone. */
export function planOf(rule: LaneRule): LanePlan {
  const key = JSON.stringify(rule);
  let plan = plans.get(key);
  if (!plan) plans.set(key, plan = new LanePlan(rule));
  return plan;
}

/** Which quarter every pixel of the map is in, and where the lanes are. */
export class LanePlan {
  /** How far across and down a quarter goes at most, in pixels. */
  readonly widest: number;
  private readonly layout: Layout;

  constructor(rule: LaneRule) {
    this.widest = rule.way === 'net' ? rule.quarter * WIDEST_QUARTER + WARP : Math.max(rule.block * (1 + UNEVEN) + 1, rule.row);
    this.layout = rule.way === 'net' ? new Net(rule) : new Streets(rule);
  }

  /** The piece in a column and a row of pieces, counted from 0. */
  pieceAt(col: number, row: number): LanePiece {
    return this.piece(keyOf(col, row));
  }

  private readonly piece = recalled(KEPT_PIECES, (key: number) => {
    const [col, row] = placeOf(key);
    return this.layout.draw(col * CELL_SIDE, row * CELL_SIDE);
  });

  isLane(x: number, y: number): boolean {
    const [col, row] = [Math.floor(x / CELL_SIDE), Math.floor(y / CELL_SIDE)];
    return this.pieceAt(col, row).lane[(y - row * CELL_SIDE) * CELL_SIDE + x - col * CELL_SIDE] === 1;
  }

  /** Whether one of the four pixels around is on a lane. */
  isBesideLane(x: number, y: number): boolean {
    return this.isLane(x - 1, y) || this.isLane(x + 1, y) || this.isLane(x, y - 1) || this.isLane(x, y + 1);
  }

  /** The columns and rows of the pieces that have a pixel of `quarter`. */
  piecesOf(quarter: number): readonly { readonly col: number; readonly row: number; readonly index: number }[] {
    const { x, y } = this.layout.middleOf(quarter);
    const open = [[Math.floor(x / CELL_SIDE), Math.floor(y / CELL_SIDE)]];
    const [first] = open;
    const seen = new Set(open.map(([col, row]) => keyOf(col, row)));
    const found: { col: number; row: number; index: number }[] = [];
    for (const [col, row] of open) {
      const index = this.pieceAt(col, row).quarters.indexOf(quarter);
      if (index >= 0) found.push({ col, row, index });
      // A bend can leave the very middle to another quarter.
      else if (Math.max(Math.abs(col - first[0]), Math.abs(row - first[1])) > 1) continue;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const key = keyOf(col + dx, row + dy);
        if (seen.has(key)) continue;
        seen.add(key);
        open.push([col + dx, row + dy]);
      }
    }
    return found;
  }
}

function keyOf(col: number, row: number): number {
  return (row + OFFSET) * COLUMNS + col + OFFSET;
}

function placeOf(quarter: number): readonly [col: number, row: number] {
  return [quarter % COLUMNS - OFFSET, Math.floor(quarter / COLUMNS) - OFFSET];
}

/** One way to lay out quarters. */
interface Layout {
  /** The piece whose upper left pixel is `left`, `top`. */
  readonly draw: (left: number, top: number) => LanePiece;
  /** About where a quarter is. */
  readonly middleOf: (quarter: number) => MapPoint;
}

/** Draws a piece by asking for the quarter of each pixel, and whether that is on a lane. */
function drawn(left: number, top: number, at: (x: number, y: number) => { readonly quarter: number; readonly isLane: boolean }): LanePiece {
  const quarters: number[] = [];
  const of = new Uint8Array(CELL_SIDE * CELL_SIDE);
  const lane = new Uint8Array(CELL_SIDE * CELL_SIDE);
  for (let i = 0; i < of.length; i++) {
    const { quarter, isLane } = at(left + i % CELL_SIDE, top + Math.floor(i / CELL_SIDE));
    let index = quarters.indexOf(quarter);
    if (index < 0) index = quarters.push(quarter) - 1;
    of[i] = index;
    if (isLane) lane[i] = 1;
  }
  return { quarters, of, lane };
}

interface Site extends MapPoint {
  readonly quarter: number;
}

/** Each pixel belongs to the nearest of the uneven middles, and the lanes run where two are as near. */
class Net implements Layout {
  private readonly place: MapPoint;

  constructor(private readonly rule: NetRule) {
    this.place = { x: rule.quarter, y: rule.quarter * FLATNESS };
  }

  middleOf(quarter: number): MapPoint {
    return this.siteIn(...placeOf(quarter));
  }

  draw(left: number, top: number): LanePiece {
    const sites = this.sitesNear(left, top);
    // No lane is wider and no square larger, so that most pixels are not asked for either.
    const widest = Math.max(NARROWEST, this.rule.widest) * (1 + WAVER / 2);
    const largest = SQUARE.least + SQUARE.more;
    return drawn(left, top, (x, y) => {
      const wanderedX = x + (noise(x / BEND, y / BEND, SALT.warpX) - 0.5) * WARP;
      const wanderedY = y + (noise(x / BEND, y / BEND, SALT.warpY) - 0.5) * WARP;
      let [first, second, third] = sites;
      let [near, next, last] = [Infinity, Infinity, Infinity];
      for (const site of sites) {
        const far = (wanderedX - site.x) ** 2 + (wanderedY - site.y) ** 2;
        if (far < near) [third, last, second, next, first, near] = [second, next, first, near, site, far];
        else if (far < next) [third, last, second, next] = [second, next, site, far];
        else if (far < last) [third, last] = [site, far];
      }
      const toBorder = (next - near) / (2 * Math.hypot(first.x - second.x, first.y - second.y));
      const toCorner = Math.sqrt(last) - Math.sqrt(near);
      const isLane = (toBorder < widest / 2 && toBorder < this.widthAt(first, second, x, y) / 2) || (toCorner < largest && toCorner < this.squareOf(first, second, third));
      return { quarter: first.quarter, isLane };
    });
  }

  /** How wide the lane between two quarters is at a pixel; 0 for a shut one. */
  private widthAt(one: Site, other: Site, x: number, y: number): number {
    const { closed, widest } = this.rule;
    const chance = hash(Math.min(one.quarter, other.quarter), Math.max(one.quarter, other.quarter), SALT.width);
    if (chance < closed) return 0;
    const wide = NARROWEST + ((chance - closed) / (1 - closed)) ** RARER * (widest - NARROWEST);
    return wide * (1 + (noise(x / 9, y / 9, SALT.waver) - 0.5) * WAVER);
  }

  /** How large the square where three quarters meet is; 0 for none. */
  private squareOf(...sites: readonly Site[]): number {
    const corner = sites.reduce((sum, { quarter }) => sum + quarter, 0);
    return hash(corner, 3, SALT.square) < this.rule.squares ? SQUARE.least + hash(corner, 4, SALT.room) * SQUARE.more : 0;
  }

  /** The middles that can be among the three nearest anywhere in the piece at `left`, `top`. */
  private sitesNear(left: number, top: number): readonly Site[] {
    const { place } = this;
    const range = (from: number, size: number) => {
      const first = Math.floor((from - WARP / 2) / size) - 2;
      return Array.from({ length: Math.floor((from + CELL_SIDE + WARP / 2) / size) + 3 - first }, (_, i) => first + i);
    };
    const near = range(top, place.y).flatMap(row => range(left, place.x).map(col => {
      const site = this.siteIn(col, row);
      return { site, far: Math.hypot(site.x - left - CELL_SIDE / 2, site.y - top - CELL_SIDE / 2) };
    })).sort((a, b) => a.far - b.far);
    const most = near[2].far + (CELL_SIDE + WARP) * Math.SQRT2;
    return near.filter(({ far }) => far <= most).map(({ site }) => site);
  }

  private siteIn(col: number, row: number): Site {
    const off = (salt: number) => APART + hash(col, row, salt) * (1 - 2 * APART);
    return { x: (col + off(SALT.siteX)) * this.place.x, y: (row + off(SALT.siteY)) * this.place.y, quarter: keyOf(col, row) };
  }
}

/** Each quarter is one row of a block. */
class Streets implements Layout {
  constructor(private readonly rule: StreetRule) {}

  middleOf(quarter: number): MapPoint {
    const { block, street, row: high } = this.rule;
    const [col, row] = placeOf(quarter);
    return { x: this.streetAt(col) + street + block / 4, y: (row + 0.5) * high };
  }

  draw(left: number, top: number): LanePiece {
    const { block, street, row: high, foot } = this.rule;
    return drawn(left, top, (x, y) => {
      let col = Math.floor(x / block) + 1;
      while (this.streetAt(col) > x) col--;
      const row = Math.floor(y / high);
      return { quarter: keyOf(col, row), isLane: x - this.streetAt(col) < street || y - row * high > foot };
    });
  }

  /** The western side of the street before a block. */
  private streetAt(col: number): number {
    const { block } = this.rule;
    return Math.floor((col + hash(col, 3, SALT.street) * UNEVEN) * block);
  }
}
