import { isMountain, tallestIn, type ClimbCells } from './climb-cells.js';
import { ACROSS, BELOW, DOWN, WAYS_ROOM, WAY_ORDER, riseBetween, runsAcross, turnAt, turnFrom, turnsIn, wideOf, type Along, type ClimbWays, type Line, type Stop, type Turn } from './climb-ways.js';
import { cellIn, centerIn, type MapPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { HexScene } from './hex-scene.js';
import type { Reach } from './tile-box.js';
import { Cut, stepOf, type Rise } from './tile-cut.js';
import { hash } from './tile-noise.js';
import { CELL_SIDE } from './tile-recipe.js';
import { remembered } from './tile-values.js';

/** How many cells further on the lines are at most that the mountains of a cell go by: the highest, with its tip over the next turn of the widest way, keeps off those. */
export const PAST_WAYS = 9;
/** How many cells around another its mountains go by at most. */
export const MOUNTAINS_ROOM = WAYS_ROOM + PAST_WAYS;
/** How many cells around a point {@link ClimbMountains.isTaken} and {@link ClimbMountains.highestAt} go by at most: the mountains that can cover it are of cells up to so far off, and what a mountain can hide is nearer than what those go by. */
export const OTHERS_ROOM = MOUNTAINS_ROOM + 3.6;

/** How far the foot of a mountain is off the middle of its cell at most, in cells: to the side by a turn that is as far aside as a way can be followed from the one before. */
const FEET: Reach = { side: 3.35, up: 1.45, down: 1.8 };

const SALT = { size: 153, spur: 154, rib: 159 } as const;

/** How high over a way the mountain that carries it rises, and how high those beside a water are, at least and at most, in cells. */
const OVER = { least: 1.3, most: 2 } as const;
const BY_WATER = { least: 0.7, most: 1.15 } as const;
/** How often one stands before a way where it could, from 0 to 1. */
const SPURS = 0.95;
/** How far one that carries a way across the map reaches to either side at its foot, as a share of its height. */
const CARRIER = 0.62;
/** Where the lesser mountains are that a way up the map is cut into on its way, and those to either side of a water: closer to each other than the turns. */
const RIBS: Along = { every: 0.7, salt: SALT.rib };
/** Which stop on its way out of the cell an arm of a fork has a mountain at. */
const ON_ARM = 17;
/** How much of the rock below a way nothing stands before, in cells. */
const BARE = 0.65;
/** How far to either side of its turn the step of a way in a mountain is known, in cells. */
const CUT_REACH = 2.6;
/** How far along a way, and along a water, from what it covers of that a mountain may cover more, in cells: further where it comes elsewhere in the order than by its foot. */
const ALONG = { way: 0.8, apart: 1, water: 0.5 } as const;
/** The least height of one that carries a way, in pixels at {@link CELL_SIDE} a cell. */
const LEAST = 8;
/** How far one reaches to either side at its foot at most, as a share of its height, or in cells where it is low. */
const STEEPEST = { share: 0.7, low: 1.2 } as const;

/** A mountain beside a way or a water: where its foot is, in cells, how high it is at most, in pixels at {@link CELL_SIDE} a cell and below 0 where there is no room by a water, and how far it reaches to either side at its foot, as a share of that. */
export interface Host {
  readonly x: number;
  readonly foot: number;
  readonly height: number;
  readonly steep: number;
  /** It stands before what it is beside, with one slender tip. */
  readonly isSpur: boolean;
  /** Where in the order from north to south it comes, in cells. */
  readonly order: number;
  /** The step of the way it carries. */
  readonly cut: Cut | null;
}

/** How far the feet of the mountains by what climbs on a map of the looks and the size of `scene`, with what of them is past the way, are off the middle of their cell at most, and how far a mountain `tallest` cells high reaches from there to either side, as a share of its height. */
export function hostReach({ looks, side }: Pick<HexScene, 'looks' | 'side'>, tallest: number): { readonly feet: Reach; readonly steep: number } {
  const steps = looks.map(({ climbs, band }) => (climbs && band ? stepOf(wideOf(band, side) * side, side).depth / side : 0));
  return { feet: { ...FEET, side: FEET.side + Math.max(...steps) }, steep: Math.max(STEEPEST.share, STEEPEST.low / tallest) };
}

/** A mountain as it would stand with nothing in its way: `high` in cells, and the stop of a way or a water that it may cover. */
interface Wanted extends Omit<Host, 'height'> {
  readonly high: number;
  readonly covers: Stop | null;
}

/** A turn of a line in its cell: the stop there, and how large, from 0 to 1, what stands by it is. */
interface Bend extends Turn {
  readonly stop: Stop;
  readonly size: number;
}

/** The mountains that the ways and waters of a scene go round or lie between, and how much room they leave for others. Those of a cell are found once, when they are asked for. */
export class ClimbMountains {
  constructor(private readonly scene: HexScene, private readonly cells: ClimbCells, private readonly ways: ClimbWays) {}

  /** The mountains at the turns of what runs through a cell, or the one that carries the ways that meet there; none where they cross a water, or where waters meet. */
  readonly hostsOf = remembered((cell: number): readonly Host[] => {
    const lines = this.ways.linesIn(cell);
    if (lines.length === 0 || lines.some(({ isBridge }) => isBridge)) return [];
    if (lines.length === 1) return this.alongLine(lines[0], cell).flatMap(host => this.fitted(host, cell, this.isWater(lines[0])) ?? []);
    return lines.some(line => this.isWater(line)) ? [] : this.underFork(lines, cell).flatMap(host => this.fitted(host, cell, false) ?? []);
  });

  /** How high something with its foot at `foot`, `half` as wide to either side as it is high, can be before what climbs, in pixels at {@link CELL_SIDE} a cell and at most `most`: it hides neither that nor much of the rock right below a way. */
  highestAt(foot: MapPoint, half: number, most: number): number {
    return this.roomBefore(foot, half, most, line => (this.isWater(line) ? 0 : BARE), () => true);
  }

  /** Whether the foot of something at `x`, `y` would show on what climbs, in the rock right below a way, or on a mountain of {@link hostsOf}. */
  isTaken(point: MapPoint): boolean {
    const { x, y } = point;
    const isOnHost = ({ x: atX, foot, height, steep }: Host) => {
      const behind = (foot - y) * CELL_SIDE;
      return behind > -2 && behind < height && Math.abs(atX - x) * CELL_SIDE < steep * (height - behind) * 0.95;
    };
    return this.ways.covers(point) || this.cells.near({ west: x - 2.6, north: y - 1, east: x + 2.3, south: y + 2.6 }, this.hostsOf).some(isOnHost);
  }

  /** The mountains at the turns of the only line through a cell. */
  private alongLine(line: Line, cell: number): readonly Wanted[] {
    const { stops } = line;
    const isWater = this.isWater(line);
    const isAcross = line.isKept || isWater ? runsAcross(stops[0], stops[stops.length - 1]) : line.isLevel;
    const middle = centerIn(this.scene, cell);
    const bends = turnsIn(isAcross ? ACROSS : DOWN, isAcross ? middle.x : middle.y).map((turn): Bend => (
      { ...turn, stop: nearest(stops, isAcross ? 'x' : 'y', turn.at), size: hash(turn.k, Math.round(isAcross ? middle.y : middle.x), SALT.size) }
    ));
    if (isWater) {
      const by = [...bends.map(bend => atTurn(bend, isAcross)), ...(isAcross ? [] : banksOf(stops, middle))];
      return stops[0].buried === 1 ? [overSpring(stops, hash(Math.round(middle.x), Math.round(middle.y), SALT.size)), ...by] : by;
    }
    if (isAcross) return bends.flatMap(bend => this.alongAcross(bend, middle.y));
    return [...bends.flatMap(bend => this.alongDown(bend, line)), ...this.ribsOf(line, middle)];
  }

  /** The mountains that carry the ways that meet in a cell: one right under where they do, and one under each arm that runs across the map. */
  private underFork(lines: readonly Line[], cell: number): readonly Wanted[] {
    const middle = centerIn(this.scene, cell);
    // The last is of the cell's own way: it goes right through, or from the middle to one side.
    const { isKept, stops } = lines[lines.length - 1];
    const fork = stops[isKept ? 0 : stops.length >> 1];
    const arms = lines.flatMap(line => line.stops.filter((_, i) => i === ON_ARM || (i === line.stops.length - 1 - ON_ARM && !line.isKept)));
    const under = (stop: Stop) => {
      const { k } = turnFrom(ACROSS, stop.x);
      return this.carrying(stop, Math.min(middle.y + WAY_ORDER - 0.01, stop.y + BELOW), 'up', k, hash(k, Math.round(middle.y), SALT.size));
    };
    // Those of the arms are not seen over the way, where they would stand close behind each other.
    return [under(fork), ...arms.filter(stop => Math.abs(stop.y - fork.y) < 0.2).map(stop => ({ ...under(stop), high: BELOW + 0.4 }))];
  }

  /** At a turn of a way across the map in a cell with its middle at `middle`: the mountain that the way goes round, or one before it. */
  private alongAcross({ k, value, stop, size }: Bend, middle: number): readonly Wanted[] {
    if (value > 0) return [this.carrying(stop, Math.min(middle + WAY_ORDER - 0.01, stop.y + BELOW), 'up', k, size)];
    const foot = middle + WAY_ORDER + 0.08;
    return size > 1 - SPURS ? [spur({ x: stop.x, foot, high: foot - stop.y + stop.half * (1 + 2.2 * size), steep: 0.55, covers: stop })] : [];
  }

  /** At a turn of a way down the map: the mountain that it goes up, with its tip where it turns next, further north; one before the turn; and one to either side. */
  private alongDown({ k, at, value, stop, size }: Bend, { of, isKept }: Line): readonly Wanted[] {
    const { ways } = this;
    const by = Math.sign(value);
    const tip = ways.stopNear(of, { x: stop.x, y: turnAt(DOWN, k - 1).at });
    const rise = riseBetween(stop, tip, by);
    const between = rise === 'up' && tip ? ways.stopNear(of, { x: (stop.x + tip.x) / 2, y: (stop.y + tip.y) / 2 }) : null;
    const carrier = this.carrying(stop, at + BELOW, rise, k, size);
    // Where the way goes on another way its tip is over that.
    const high = tip ? at + BELOW - tip.y + tip.half * (0.8 + 2.6 * size) : at + BELOW - stop.y + overOf(size);
    return [
      ...(between ? [this.carrying(between, between.y + BELOW, 'up', k, size)] : []),
      { ...carrier, x: (tip?.x ?? stop.x - by * 0.3) - (carrier.cut?.shift.x ?? 0) / this.scene.side, high, steep: Math.max(0.55, 1.2 / high), covers: tip },
      ...(isKept || size <= 1 - SPURS || Math.abs(stop.y - at) >= 0.1 ? [] : this.beforeTurn(stop, at, size, of)),
      ...[-1, 1].map(aside => {
        const beside = 1.1 + 0.8 * hash(k, aside, SALT.spur);
        return spur({ x: stop.x + aside * (stop.half + 0.75 * beside), foot: stop.y + 0.2, high: beside, steep: 0.64 });
      }),
    ];
  }

  /** The mountain before the turn at `at` of a way down the map, on the side that the way goes off from there, so that its slope lies along that and over part of it. */
  private beforeTurn(stop: Stop, at: number, size: number, of: number): readonly Wanted[] {
    const south = this.ways.stopNear(of, { x: stop.x, y: at + 0.6 }) ?? this.ways.stopNear(of, { x: stop.x, y: at + 0.3 });
    if (!south) return [];
    const off = south.x - stop.x;
    const far = Math.min(1, Math.abs(off));
    // Along a way that goes aside as far as up its slope would hide more of it.
    const part = 1 - 0.45 * far;
    const foot = at + 0.28 * part;
    const high = (0.38 + 0.18 * size) * part + 0.28 * part;
    return [{ ...spur({ x: stop.x - Math.sign(off) * (0.18 - 0.05 * far), foot, high, steep: 0.46, covers: stop }), order: turnFrom(DOWN, foot).at + BELOW + 0.02 }];
  }

  /** The lesser mountains that a way down the map is cut into between its turns, in a cell with its middle at `middle`. */
  private ribsOf({ of, stops }: Line, middle: MapPoint): readonly Wanted[] {
    return turnsIn(RIBS, middle.y).flatMap(({ at, k }) => {
      const stop = nearest(stops, 'y', at);
      if (stop.y - turnAt(DOWN, turnFrom(DOWN, stop.y).k - 1).at < 0.5) return [];
      const [aside, down, size] = [0, 1, 2].map(i => hash(k, Math.round(middle.x) * 3 + i, SALT.rib));
      const rise = this.ways.riseAt(of, stop);
      return [{
        ...this.carrying(stop, stop.y + 0.5 + 0.25 * down, rise, k, size),
        x: stop.x + (rise === 'up' ? (aside - 0.5) * 0.4 : -rise * (0.2 + 0.4 * aside)),
        high: (rise === 'up' ? 1.5 : 1.2) + 0.8 * size,
      }];
    });
  }

  /** The mountain with its foot at `foot` that rises to the side `rise` of a way and carries it at `stop`. */
  private carrying(stop: Stop, foot: number, rise: Rise, k: number, size: number): Wanted {
    return { x: stop.x, foot, order: foot, high: overOf(size) + BELOW, steep: CARRIER, covers: null, isSpur: false, cut: this.cutAt(stop, rise, k) };
  }

  /** The step of the way at `stop` in the mountain that rises to its side `rise`. */
  private cutAt(stop: Stop, rise: Rise, seed: number): Cut {
    const { side } = this.scene;
    const inPixels = ({ x, y, half }: Stop) => ({ x: x * side, y: y * side, half: half * side });
    const near = () => this.ways.linesNear({ west: stop.x - CUT_REACH - 1, north: stop.y - CUT_REACH - 1, east: stop.x + CUT_REACH, south: stop.y + CUT_REACH });
    const spots = () => near().flatMap(line => (this.isWater(line) ? [] : line.stops.map(inPixels)));
    return new Cut(spots, inPixels(stop), rise, side, Math.ceil(CUT_REACH * side), seed);
  }

  /** `wanted` by what runs through `cell`, as high as leaves that and all else that climbs to be seen; null where nothing can stand. */
  private fitted({ high, covers, ...host }: Wanted, cell: number, isByWater: boolean): Host | null {
    const { scene: { side, view }, cells, cells: { risen } } = this;
    const { x, foot, steep, isSpur, order, cut } = host;
    const at = { x, y: foot };
    if (!this.isMountainAt(at, false) || (isSpur && order === foot && this.isOnLine(at))) return null;
    const most = tallestIn(risen.looks[risen.terrain[cell]]) / view.rises / CELL_SIDE;
    const top = Math.min(isSpur ? high : high * (0.5 + 0.5 * cells.insideOf(cell)), most) * CELL_SIDE;
    const roomAt = (point: MapPoint) => this.roomBefore(point, isSpur ? steep : steep * 1.2, top, () => 0, (stop, line) => (
      order > stop.order && !(covers && !line.isKept && Math.hypot(stop.x - covers.x, stop.y - covers.y) < (this.isWater(line) ? ALONG.water : point.y === order ? ALONG.way : ALONG.apart))
    ));
    // What of it is past the way stands further back, and is to be no higher for that.
    const past = cut ? { x: x + cut.shift.x / side, y: foot + cut.shift.y / side } : at;
    const room = Math.min(roomAt(at), top + (past.y - foot) * CELL_SIDE, cut ? roomAt(past) : Infinity);
    if (isByWater) return { ...host, height: room };
    const height = this.keptOnMountains(past, steep, room);
    const isTooLow = isSpur && covers && height < (foot - covers.y + covers.half * 0.3) * CELL_SIDE;
    return height > 0 && !isTooLow ? { ...host, height } : null;
  }

  /** How high something can be with its foot at a point, as {@link highestAt} has it: it hides none of the stops that `counts` holds for, nor the rock as far below them as `bareOf` says. */
  private roomBefore({ x, y }: MapPoint, half: number, most: number, bareOf: (line: Line) => number, counts: (stop: Stop, line: Line) => boolean): number {
    const wide = most * half / CELL_SIDE + 1;
    let room = most;
    for (const line of this.ways.linesNear({ west: x - wide - 1.5, north: y - most / CELL_SIDE - 1.5, east: x + wide, south: y + 0.5 })) {
      const { box, stops } = line;
      const bare = bareOf(line);
      const off = Math.max(0, box.left - x, x - box.right);
      // Most are too far down or aside to leave less room than there is.
      if (y <= box.top || (y - box.bottom - Math.max(0, bare - off) + off / half) * CELL_SIDE >= room) continue;
      for (let i = 0; i < stops.length; i += 2) {
        const stop = stops[i];
        if (y <= stop.y) continue;
        const aside = Math.max(0, Math.abs(x - stop.x) - stop.half);
        const under = (y - stop.y - Math.max(0, bare - aside) - stop.half + aside / half) * CELL_SIDE;
        if (under < room && counts(stop, line)) room = under;
      }
    }
    return room;
  }

  /** `height`, or as much less as keeps a mountain with its foot at a point off all that is none, in pixels at {@link CELL_SIDE} a cell; 0 where too little is left. */
  private keptOnMountains({ x, y }: MapPoint, steep: number, height: number): number {
    for (let tall = height; tall > LEAST; tall *= 0.85) {
      const up = tall / CELL_SIDE;
      if ([0.35, 0.65, 1].every(share => [-1, 0, 1].every(way => this.isMountainAt({ x: x + way * steep * up * (1 - share), y: y - share * up }, true)))) return tall;
    }
    return 0;
  }

  /** Whether a point is on a mountain, or what is not known, off the map too, where that `counts`. */
  private isMountainAt(point: MapPoint, counts: boolean): boolean {
    const { risen } = this.cells;
    const cell = cellIn(risen, point);
    const of = cell < 0 ? UNSEEN : risen.terrain[cell];
    return of === UNSEEN ? counts : isMountain(risen.looks[of]);
  }

  /** Whether a foot at a point would stand on what climbs. */
  private isOnLine({ x, y }: MapPoint): boolean {
    return this.ways.linesNear({ west: x - 2, north: y - 2, east: x + 1, south: y + 0.6 }).some(({ stops }) => stops.some(stop => Math.hypot(stop.x - x, stop.y - y) < stop.half + 0.08));
  }

  private isWater({ of }: Line): boolean {
    return this.scene.looks[of].liquid;
  }
}

/** The mountain at a turn of a water: behind or before it where it runs across the map, else on the inside of the turn. */
function atTurn({ value, stop, size }: Bend, isAcross: boolean): Wanted {
  const by = Math.sign(value);
  const high = byWater(size);
  if (!isAcross) return spur({ x: stop.x - by * (0.6 * high + stop.half * 0.2), foot: stop.y + 0.34, high, steep: 0.6, covers: stop });
  if (by < 0) return spur({ x: stop.x, foot: stop.y + stop.half + 0.5, high: 0.5 + stop.half * (0.7 + 0.6 * size), steep: 0.7, covers: stop });
  return { ...spur({ x: stop.x, foot: stop.y - stop.half - 0.03, high: high * 1.15, steep: 0.7 }), isSpur: false };
}

/** The lesser mountains all along both sides of a water that runs down the map, in a cell with its middle at `middle`. */
function banksOf(stops: readonly Stop[], middle: MapPoint): readonly Wanted[] {
  return turnsIn(RIBS, middle.y).flatMap(({ at, k }) => {
    const { x, y, half } = nearest(stops, 'y', at);
    return [-1, 1].map(aside => {
      const [size, down] = [0, 1].map(i => hash(k, Math.round(middle.x) * 4 + aside + i, SALT.rib));
      const high = byWater(size);
      return spur({ x: x + aside * (0.75 * high + half), foot: y + 0.1 + 0.2 * down, high, steep: 0.66 });
    });
  });
}

/** The mountain that a water along `stops` comes out from under: before its first stop where it goes off up the map, else behind that. */
function overSpring(stops: readonly Stop[], size: number): Wanted {
  const [stop, end] = [stops[0], stops[stops.length - 1]];
  const high = byWater(size);
  const isBefore = end.y < stop.y - 0.25;
  return { ...spur({ x: stop.x, foot: stop.y + (isBefore ? 0.35 : 0.06), high, steep: 0.62, covers: stop }), isSpur: isBefore };
}

function spur({ covers = null, ...at }: Pick<Wanted, 'x' | 'foot' | 'high' | 'steep'> & Partial<Pick<Wanted, 'covers'>>): Wanted {
  return { ...at, covers, order: at.foot, isSpur: true, cut: null };
}

/** How high a mountain of its `size` by a water is, in cells. */
function byWater(size: number): number {
  return BY_WATER.least + (BY_WATER.most - BY_WATER.least) * size;
}

/** How far over a way of its `size` the mountain that carries it rises, in cells. */
function overOf(size: number): number {
  return OVER.least + (OVER.most - OVER.least) * size;
}

/** The first of the `stops` that is nearest to `at` along an axis. */
function nearest(stops: readonly Stop[], axis: 'x' | 'y', at: number): Stop {
  return stops.reduce((best, stop) => (Math.abs(stop[axis] - at) < Math.abs(best[axis] - at) ? stop : best));
}
