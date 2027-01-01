import { TALLEST_BUILDING, type Building } from './building-forms.js';
import { cellsIn, centerIn, colIn, extentOf, numberIn, rowIn, type CellRect, type MapPart, type MapPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { boxOfPart, farthestAlong, meet, widened, type Box, type Reach } from './tile-box.js';
import { DEPTH_ROOM, Depth } from './tile-depth.js';
import type { Land, Standing } from './tile-land.js';
import { LIGHT_REACH, lightOf } from './tile-lights.js';
import type { CityLook, LookProp } from './tile-look.js';
import type { LanePlan } from './tile-lanes.js';
import { hash, noise } from './tile-noise.js';
import type { Pixels } from './tile-pixels.js';
import { plotsReach } from './tile-plots.js';
import { CELL_SIDE } from './tile-recipe.js';
import { lightReach, shrunk } from './tile-sprite.js';
import { chosen, recalled } from './tile-values.js';
import { PieceCanvas, cornerOf, type WallPiece } from './tile-wall.js';

/** One building of a city, or the prop in place of one. */
export interface House {
  /** The index of its city in the looks. */
  readonly of: number;
  readonly plot: Building;
  /** The prop that stands there, with its middle and its foot in cells; null for a building. */
  readonly prop: Standing | null;
  /** The row its foot is on, in cells. */
  readonly foot: number;
}

/** What a pixel of the map is to the buildings, other than the index of the city whose ground it shows: ground a roof can hide, and what none does; that and all below it, too. */
const OTHER = -1;
const KEPT = -2;
/** A pixel that was `ground` until something stood on it, which none hides, and the other way round. */
const covered = (ground: number) => (ground > KEPT ? KEPT - 2 - ground : ground);
const uncovered = (ground: number) => (ground < KEPT ? KEPT - 2 - ground : ground);

/** The least ground a building takes, in pixels. */
const LEAST = { width: 4, deep: 4 } as const;
/** How far off the middle of its cell the one building of a cell can be, in pixels, the nearest first. */
const FARTHEST_OFF = 11;
const OFFSETS = Array.from({ length: (2 * FARTHEST_OFF + 1) ** 2 }, (_, i) => ({ x: i % (2 * FARTHEST_OFF + 1) - FARTHEST_OFF, y: Math.floor(i / (2 * FARTHEST_OFF + 1)) - FARTHEST_OFF })).sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
/** The most columns of a building. */
const WIDEST = 64;
/** How many pictures are kept: those for a few rows of pieces of the largest city. */
const KEPT_PICTURES = 20_000;
/** How often a building begins where it could, going east. */
const CHANCE = 0.4;
/** How far in from the edge a city is filled at least, in pixels, and how large the stretches of the edge are that are as full. */
const RAGGED = { least: 4, stretch: 24 } as const;
/** How much further than its cells the ground of a city goes, in cells. */
const SPILL = 0.12;
/** How far inside a city its high buildings reach their full height, in cells. */
const HIGH_FROM = 1.4;
/** How far a cell changes the ground around it, in cells. */
const GROUND_REACH = 2;
/** Half the side of what is left free around a marker, in pixels. */
const MARKER = 5;
/** The narrowest run of a row that is built on. */
const LEAST_RUN = 6;
/** How far in from the west and up from its foot, in pixels, a row looks for its ground. */
const BACK = 5;

const SALT = { chance: 301, width: 302, edge: 308, prop: 309, which: 310, ragged: 81 } as const;

/** Where a building is to stand. */
type Spot = Pick<Building, 'x' | 'foot' | 'width' | 'isOpen'>;

/** Some pixels to build on, 1 for each that is free, from the one at `left`, `top` on. */
interface Plot {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly free: Uint8Array;
}

/** What is built on a quarter, and the squares it lies in, in cells. */
interface Quarter {
  readonly houses: readonly House[];
  readonly box: Box;
}

/** Where the houses of the cities of a map stand. A quarter between the lanes is built on by itself, from north to south, and what is not in one of its houses does not change it. */
export class City {
  /** How far the houses are drawn past the reach of the cell they are asked for by, and over how many cells that keep theirs a difference can reach. */
  readonly reach: Reach;
  readonly influence: number;
  /** How many cells around a part of the map the houses that are drawn there go by at most: a quarter is built on as a whole. */
  readonly room: number;
  /** How far the light of a house reaches past that, in cells. */
  private readonly glow: number;
  /** How many pixels a cell has for the buildings, and how many cells a square of the plan of their city, {@link CELL_SIDE} pixels a side: far away the same building takes more cells. */
  private readonly unit: number;
  private readonly span: number;
  /** The squares the map lies in, as cells with numbers of their own. */
  private readonly squares: MapPart;
  /** What the map lies in, in pixels of the plan. */
  private readonly plan: Box;
  private readonly depth: Depth;
  private readonly canvas = new PieceCanvas(0, WIDEST, TALLEST_BUILDING + 2);
  /** By square: what each of its pixels is to the houses. */
  private readonly grounds: (Int16Array | undefined)[] = [];
  /** Those of an older map with the same terrains there, under what stood on them. */
  private readonly olderGrounds: (Int16Array | undefined)[] = [];
  /** The quarters built on, and by a cell the houses with their foot in the square of its column and row. */
  private readonly built = new Map<string, Quarter>();
  private readonly spread: (House[] | undefined)[] = [];
  /** By square: 1 where all the quarters are built on. */
  private readonly looked: Uint8Array;
  private readonly standing: (readonly House[])[] = [];

  /** The one for the cities of `land`; null without any. */
  static of(land: Land): City | null {
    const looks = land.scene.looks.map(({ city }) => city).filter(city => city !== null);
    return looks.length > 0 ? new City(land, looks) : null;
  }

  private constructor(private readonly land: Land, looks: readonly CityLook[]) {
    const { scene } = land;
    this.span = scene.view.grows;
    this.unit = CELL_SIDE / this.span;
    const picture = boxOfPart(land.part);
    const [left, top, right, bottom] = [picture.left, picture.top, picture.right, picture.bottom].map(at => at * this.unit);
    this.plan = { left, top, right, bottom };
    const [west, north] = [left, top].map(at => Math.floor(at / CELL_SIDE));
    this.squares = { cols: Math.ceil(right / CELL_SIDE) - west, rows: Math.ceil(bottom / CELL_SIDE) - north, west, north };
    this.looked = new Uint8Array(this.squares.cols * this.squares.rows);
    // A city goes on in the dark, off the map and past a strip.
    this.depth = new Depth(land.part, scene.ground, at => at === undefined || at === UNSEEN || scene.looks[at].band?.isStrip === true);
    const props = looks.flatMap(city => city.props);
    const widest = Math.max(...looks.map(city => city.widest), ...props.map(prop => prop.width * this.unit));
    this.glow = looks.some(({ shines, signs, shops }) => shines.length + signs.length + shops.length > 0) ? LIGHT_REACH : lightReach(props);
    // Close by, the house a cell has by itself stays in it.
    const strays = FARTHEST_OFF * (this.span - 1) / CELL_SIDE;
    this.reach = { side: (widest / 2 + 2) / this.unit + strays + this.glow, up: (TALLEST_BUILDING + 2) / this.unit + strays + this.glow, down: 3 / this.unit + strays + this.glow };
    this.influence = Math.ceil(Math.max(TALLEST_BUILDING, ...looks.map(({ fringe }) => RAGGED.least + fringe)) / this.unit + GROUND_REACH);
    this.room = farthestAlong(this.reach) + this.span + Math.max(...looks.map(({ plan }) => plan.widest)) / this.unit + DEPTH_ROOM + plotsReach(scene.looks);
  }

  /** Takes over what `before` has found where it would find the same: it is the one of a map that shows other terrains only in the box `ground`, and other things, but for houses, only in `changed` around that. */
  takeOver(before: City, ground: Box, changed: Box): void {
    const { land: { part }, span, squares } = this;
    /** By square, as {@link grounds} are: 1 where the houses may be others. */
    const isOpen = new Uint8Array(squares.cols * squares.rows);
    const evenly = (by: number): Reach => ({ side: by, up: by, down: by });
    const open = (box: Box) => {
      for (const at of this.squaresIn({ west: box.left, north: box.top, east: box.right, south: box.bottom })) isOpen[at] = 1;
    };
    // What a pixel shows is found by whole ones.
    const [inGround, inChanged] = [ground, changed].map(box => widened(box, evenly(1 / this.unit)));
    before.grounds.forEach((found, at) => {
      const [left, top] = [colIn(squares, at) * span, rowIn(squares, at) * span];
      const square: Box = { left, top, right: left + span, bottom: top + span };
      if (!meet(square, inChanged)) this.grounds[at] = found;
      else if (!meet(square, inGround)) this.olderGrounds[at] = found;
    });
    const near = widened(changed, evenly(this.influence));
    open(near);
    for (const [key, quarter] of before.built) {
      if (meet(quarter.box, near)) open(quarter.box);
      else this.settle(key, quarter);
    }
    before.standing.forEach((houses, cell) => {
      const [col, row] = [colIn(part, cell), rowIn(part, cell)];
      // The house a cell has by itself goes by those of the cells around it.
      const around = this.squaresIn({ west: col - 1, north: row - 1, east: col + 2, south: row + 2 });
      if (around.every(at => isOpen[at] === 0)) this.standing[cell] = houses;
    });
  }

  /** The numbers of the squares that a part of the map, in cells, has something of. */
  private squaresIn({ west, north, east, south }: CellRect): number[] {
    const { span } = this;
    return cellsIn(this.squares, { west: west / span, north: north / span, east: east / span, south: south / span });
  }

  /** The houses that are drawn for `cell`, from north to south: those in the square of its column and row, and the one it has when its city has no other. */
  housesOf(cell: number): readonly House[] {
    // A quarter is built on when one of its cells is first asked for.
    return this.standing[cell] ??= [...this.spreadOn(cell), ...this.loneOn(cell)].sort(({ plot: a }, { plot: b }) => a.foot - b.foot || a.x - b.x);
  }

  /** The picture of a house and where it is on the map. */
  readonly pieceOf = recalled(KEPT_PICTURES, (house: House) => this.drawn(house));

  /** The part of the map a house can be drawn in, in cells. */
  boxOf({ plot: { x, width }, foot }: House): Box {
    const { glow, unit, reach: { up, down } } = this;
    return { left: (x - 1) / unit - glow, top: foot - up, right: (x + width + 2) / unit + glow, bottom: foot + down };
  }

  private drawn({ of, plot, prop, foot }: House): WallPiece {
    const { looks, side } = this.land.scene;
    if (prop) return { ...prop.prop.sprite, ...cornerOf(prop, side), foot };
    const look = looks[of].city!;
    this.canvas.start(-TALLEST_BUILDING);
    look.rule.draw(plot, look, (i, up, color, share, light) => this.canvas.put(i, -up, color, share, light));
    const { pixels, lit, left, top } = this.canvas.cut()!;
    const scale = side / this.unit;
    const [x, y] = [plot.x + left, plot.foot + top].map(at => Math.round(at * scale));
    const fitted = (picture: Pixels) => (scale === 1 ? picture : shrunk(picture, scale));
    let light: Pixels | null = null;
    return {
      pixels: fitted(pixels),
      left: x,
      top: y,
      foot,
      // The glow of all the windows of a city takes as long as the rest of it, and only filters want it.
      get light() {
        return lit && (light ??= lightOf(fitted(lit), side));
      },
    };
  }

  private spreadOn(cell: number): readonly House[] {
    const { squares, land: { scene, part } } = this;
    const last = extentOf(part);
    const [col, row] = [colIn(part, cell), rowIn(part, cell)];
    // The picture is half a cell wider and higher than its columns and rows. A square that only begins where the cell ends has none of its pixels.
    const [east, south] = [col === last.east ? col + 1.5 : col + 1, row === last.south ? row + 1.5 : row + 1].map(end => end - 0.5 / this.unit);
    for (const at of this.squaresIn({ west: col, north: row, east, south })) {
      if (this.looked[at] === 1) continue;
      this.looked[at] = 1;
      const [along, down] = [colIn(squares, at), rowIn(squares, at)];
      if (!this.isNearCity(along, down)) continue;
      for (const of of new Set(this.groundIn(along, down))) {
        const city = of >= 0 ? scene.looks[of].city : null;
        if (!city || city.isEach) continue;
        for (const quarter of city.plan.pieceAt(along, down).quarters) this.build(of, city, quarter);
      }
    }
    return this.spread[cell] ?? [];
  }

  /** Whether a city is near enough to a square for its ground to reach in: that goes up to two cells far, past a strip, from where it shows and from where it goes on under a fence. */
  private isNearCity(col: number, row: number): boolean {
    const { land: { scene: { looks, terrain, ground, under }, part }, span } = this;
    const isCity = (of: number) => of !== UNSEEN && looks[of].city !== null;
    return cellsIn(part, { west: col * span - 3, north: row * span - 3, east: (col + 1) * span + 2, south: (row + 1) * span + 2 }).some(at => isCity(terrain[at]) || isCity(ground[at]) || isCity(under[at]));
  }

  /** The house `cell` has though none was built there: in a city with one to a cell, or in the first cell of a city that has none around that. */
  private loneOn(cell: number): readonly House[] {
    const { scene: { ground, terrain, looks }, part } = this.land;
    const of = ground[cell];
    const city = of === UNSEEN || terrain[cell] === UNSEEN ? null : looks[terrain[cell]].city;
    if (!city || (city.isEach && !this.land.hasOwn(cell))) return [];
    if (!city.isEach) {
      const own = this.land.around(cell).beside.filter(at => at >= 0 && ground[at] === of);
      if (own.some(at => at < cell && looks[terrain[at]].city)) return [];
      const patch = new Set([cell, ...own]);
      const [col, row] = [colIn(part, cell), rowIn(part, cell)];
      const beside = cellsIn(part, { west: col - 1, north: row - 1, east: col + 1, south: row + 1 });
      if (beside.some(at => this.spreadOn(at).some(house => house.of === of && patch.has(this.cellOf(house))))) return [];
    }
    const centre = centerIn(part, cell);
    const [x, foot] = [Math.round(centre.x * this.unit), Math.round(centre.y * this.unit + LEAST.deep / 2)];
    const prop = city.isEach ? propAt(city, x, foot) : null;
    const tries: [width: number, picture: LookProp | null][] = [[Math.round(city.width), null], [LEAST.width, null]];
    if (prop) tries.unshift([this.widthOf(prop), prop]);
    for (const [width, picture] of tries) {
      for (const off of OFFSETS) {
        const plot = { x: x + off.x - (width >> 1), foot: foot + off.y, width, isOpen: true };
        const house = this.isFree(of, plot) ? this.stood(of, plot, picture) : null;
        if (house) return [house];
      }
    }
    return [];
  }

  /** Whether the least of the ground that a building takes is all of the city `of`. */
  private isFree(of: number, { x, foot, width }: Spot): boolean {
    for (let i = 0; i < width * LEAST.deep; i++) {
      if (this.groundAt(x + i % width, foot - Math.floor(i / width)) !== of) return false;
    }
    return true;
  }

  /** The cell a house has the middle of its foot in. */
  private cellOf({ plot: { x, width, foot } }: House): number {
    const scale = this.land.scene.side / this.unit;
    return this.land.cellAt(Math.floor((x + (width >> 1) + 0.5) * scale), Math.floor((foot + 0.5) * scale));
  }

  /** Builds on a quarter of the city that is the look `of`, once. */
  private build(of: number, city: CityLook, quarter: number): void {
    const key = `${of} ${quarter}`;
    if (this.built.has(key)) return;
    const { squares, span } = this;
    const parts = city.plan.piecesOf(quarter).filter(({ col, row }) => numberIn(squares, col, row) >= 0);
    if (parts.length === 0) return;
    const west = Math.min(...parts.map(({ col }) => col));
    const north = Math.min(...parts.map(({ row }) => row));
    const width = (Math.max(...parts.map(({ col }) => col)) - west + 1) * CELL_SIDE;
    const height = (Math.max(...parts.map(({ row }) => row)) - north + 1) * CELL_SIDE;
    const free = new Uint8Array(width * height);
    let lowest = 0;
    for (const { col, row, index } of parts) {
      const { of: quarters, lane } = city.plan.pieceAt(col, row);
      const ground = this.groundIn(col, row);
      const from = (row - north) * CELL_SIDE * width + (col - west) * CELL_SIDE;
      for (let i = 0; i < ground.length; i++) {
        if (quarters[i] !== index || lane[i]) continue;
        const down = Math.floor(i / CELL_SIDE);
        // A row that the edge of the map cuts off has its feet along that.
        if (row * CELL_SIDE + down + 0.5 < this.plan.bottom) lowest = Math.max(lowest, (row - north) * CELL_SIDE + down);
        if (ground[i] === of) free[from + down * width + i % CELL_SIDE] = 1;
      }
    }
    const plot = { left: west * CELL_SIDE, top: north * CELL_SIDE, width, height, free };
    this.settle(key, {
      houses: city.isJoined ? this.joined(of, city, plot, lowest) : this.packed(of, city, plot),
      box: { left: west * span, top: north * span, right: (west + width / CELL_SIDE) * span, bottom: (north + height / CELL_SIDE) * span },
    });
  }

  /** Notes what is built on a quarter. */
  private settle(key: string, quarter: Quarter): void {
    this.built.set(key, quarter);
    const { part } = this.land;
    const last = extentOf(part);
    for (const house of quarter.houses) {
      const { x, width: wide, foot } = house.plot;
      const [atX, atY] = [x + (wide >> 1), foot].map(at => Math.floor((at + 0.5) / this.unit));
      const cell = numberIn(part, Math.min(last.east, atX), Math.min(last.south, atY));
      (this.spread[cell] ??= []).push(house);
    }
  }

  /** Houses packed from north to south, nothing in line, fewer at some of the edges. */
  private packed(of: number, city: CityLook, { left, top, width, height, free }: Plot): House[] {
    const { narrowest, widest, scale } = city;
    const deep = Math.max(LEAST.deep, Math.round(city.rule.deep * scale));
    const houses: House[] = [];
    // By column: how many rows up to the one being filled are free.
    const above = new Uint8Array(width);
    for (let j = 0; j < height; j++) {
      for (let i = 0; i < width; i++) above[i] = free[j * width + i] ? Math.min(deep, above[i] + 1) : 0;
      if (j < deep - 1) continue;
      for (let i = 0; i < width; i++) {
        if (above[i] < deep) continue;
        const [x, foot] = [left + i, top + j];
        if (hash(x, foot, SALT.chance) > CHANCE) continue;
        const prop = propAt(city, x, foot);
        const wanted = narrowest + Math.floor(hash(x, foot, SALT.width) ** 1.5 * (widest - narrowest + 1));
        const most = Math.max(wanted, prop ? this.widthOf(prop) : 0);
        let open = 1;
        while (open < most && i + open < width && above[i + open] === deep) open++;
        const standing = (wide: number, picture: LookProp | null) =>
          (wide <= open && this.isFilled(of, city, x + (wide >> 1), foot - 2) ? this.stood(of, { x, foot, width: wide, isOpen: true }, picture, city.plan) : null);
        const house = (prop && standing(this.widthOf(prop), prop)) ?? standing(Math.max(narrowest, Math.min(open, wanted)), null);
        if (!house) continue;
        houses.push(house);
        above.fill(0, i, i + house.plot.width);
        free.fill(0, j * width + i, j * width + i + house.plot.width);
      }
    }
    return houses;
  }

  /** One row of houses side by side, their feet in the row `foot` of the plot. */
  private joined(of: number, city: CityLook, { left, top, width, free }: Plot, foot: number): House[] {
    const houses: House[] = [];
    const isFree = (i: number) => i < width && free[foot * width + i] === 1 && free[(foot - BACK) * width + i] === 1;
    for (let from = 0; from < width; from++) {
      if (!isFree(from)) continue;
      let run = 1;
      while (isFree(from + run)) run++;
      for (let done = 0; run >= LEAST_RUN && done < run;) {
        const [x, rest] = [left + from + done, run - done];
        const prop = propAt(city, x, top + foot);
        const isRoomy = prop !== null && (this.widthOf(prop) === rest || this.widthOf(prop) + LEAST_RUN <= rest);
        const usual = Math.round(rest / Math.max(1, Math.round(rest / city.width)));
        const standing = (wide: number, picture: LookProp | null) => this.stood(of, { x, foot: top + foot, width: wide, isOpen: done === 0 }, picture);
        const house = (prop && standing(isRoomy ? this.widthOf(prop) : usual, prop)) ?? standing(usual, null);
        if (house) houses.push(house);
        done += house?.plot.width ?? usual;
      }
      from += run;
    }
    return houses;
  }

  /** Whether a city is built on as far out as a pixel is: up to its border in some stretches, thinning out over a way in others. */
  private isFilled(of: number, { fringe }: CityLook, x: number, y: number): boolean {
    const ragged = RAGGED.least + noise(x / RAGGED.stretch, y / RAGGED.stretch, SALT.ragged) ** 2 * fringe;
    const inside = this.insideAt(of, x, y, ragged / this.unit) * this.unit / ragged;
    return inside >= 1 || hash(x, y, SALT.edge) < inside / 2;
  }

  /** How far a pixel is inside its city, in cells, at most `most`. */
  private insideAt(of: number, x: number, y: number, most: number): number {
    return Math.min(most, this.depth.at(of, { x: (x + 0.5) / this.unit, y: (y + 0.5) / this.unit }, most) + SPILL);
  }

  /** The building of the city `of` on `spot`, or `picture` in place of it; null where there is no room for that. It hides none of `lanes`. */
  private stood(of: number, spot: Spot, picture: LookProp | null, lanes: LanePlan | null = null): House | null {
    const { x, foot, width } = spot;
    const { rule } = this.land.scene.looks[of].city!;
    const room = this.roomOver(spot, lanes);
    if (room <= rule.lowest || (picture && (this.widthOf(picture) > width || picture.height * this.unit + 1 >= room))) return null;
    const row = (foot + 1) / this.unit;
    const inside = rule.rises ? this.insideAt(of, x + (width >> 1), foot, HIGH_FROM) / HIGH_FROM : 0;
    const prop: Standing | null = picture && { prop: picture, x: (x + width / 2) / this.unit, foot: row };
    return { of, plot: { ...spot, room, inside }, prop, foot: row };
  }

  /** How many rows there are from a foot up to what is not to be hidden: the edge of the map, the dark, a strip, what stands on the city, a bridge, and `lanes`. */
  private roomOver({ x, foot, width }: Spot, lanes: LanePlan | null): number {
    let room = TALLEST_BUILDING;
    for (let i = x; i < x + width; i++) {
      for (let up = 1; up < room; up++) {
        if (this.groundAt(i, foot - up) <= KEPT || lanes?.isLane(i, foot - up)) room = up;
      }
    }
    return room;
  }

  /** What a pixel is to the houses: the index of a city, {@link OTHER}, or {@link KEPT} and below. */
  private groundAt(x: number, y: number): number {
    const { left, top, right, bottom } = this.plan;
    if (x < left || y < top || x >= right || y >= bottom) return KEPT;
    return this.groundIn(Math.floor(x / CELL_SIDE), Math.floor(y / CELL_SIDE))[(y % CELL_SIDE) * CELL_SIDE + x % CELL_SIDE];
  }

  /** {@link groundAt} of the pixels of the square in a column and a row, on the map or at its eastern or southern edge. */
  private groundIn(col: number, row: number): Int16Array {
    const at = numberIn(this.squares, col, row);
    return this.grounds[at] ??= this.withStanding(col, row, this.olderGrounds[at]?.map(uncovered) ?? this.groundOf(col, row));
  }

  private groundOf(col: number, row: number): Int16Array {
    const { land, land: { scene: { side, looks } }, plan: { right, bottom }, unit } = this;
    const scale = side / unit;
    return Int16Array.from({ length: CELL_SIDE * CELL_SIDE }, (_, i) => {
      const [x, y] = [col * CELL_SIDE + i % CELL_SIDE, row * CELL_SIDE + Math.floor(i / CELL_SIDE)];
      const [px, py] = [Math.floor((x + 0.5) * scale), Math.floor((y + 0.5) * scale)];
      const of = x < right && y < bottom ? land.terrainAt(px, py) : UNSEEN;
      return of === UNSEEN || looks[of].band?.isStrip || land.isByClimb(px, py) || land.isByFence(px, py) ? KEPT : looks[of].city ? of : OTHER;
    });
  }

  /** Covers in `found`, the ground of a square, what the markers and the things that stand on the map take. */
  private withStanding(col: number, row: number, found: Int16Array): Int16Array {
    const { land, unit, span } = this;
    const { side, terrain, marked } = land.scene;
    const [left, top] = [col * CELL_SIDE, row * CELL_SIDE];
    const scale = side / unit;
    const keep = (from: MapPoint, wide: number, high: number, isSolid: (i: number, j: number) => boolean) => {
      for (let y = Math.max(top, from.y); y < Math.min(top + CELL_SIDE, from.y + high); y++) {
        for (let x = Math.max(left, from.x); x < Math.min(left + CELL_SIDE, from.x + wide); x++) {
          const at = (y - top) * CELL_SIDE + x - left;
          if (isSolid(x - from.x, y - from.y)) found[at] = covered(found[at]);
        }
      }
    };
    const keepPicture = ({ width, height, data }: Pixels, corner: { readonly left: number; readonly top: number }) => {
      const at = (i: number, most: number) => Math.min(most - 1, Math.floor((i + 0.5) * scale));
      keep(
        { x: Math.round(corner.left / scale), y: Math.round(corner.top / scale) },
        Math.round(width / scale),
        Math.round(height / scale),
        (i, j) => data[(at(j, height) * width + at(i, width)) * 4 + 3] > 0,
      );
    };
    // Close by, up to three cells high and as wide, and from the square of its row to the one after next.
    for (const cell of cellsIn(land.part, { west: (col - 1.5) * span - 1.5, north: (row - 1.5) * span - 0.5, east: (col + 2.5) * span, south: (row + 3.5) * span })) {
      if (terrain[cell] === UNSEEN) continue;
      if (marked.has(cell)) {
        const { x, y } = centerIn(land.part, cell);
        keep({ x: Math.round(x * unit) - MARKER, y: Math.round(y * unit) - MARKER }, 2 * MARKER, 2 * MARKER, () => true);
      }
      for (const standing of [...land.propsOf(cell), ...land.towersOf(cell), ...land.plots?.lyingIn(cell) ?? []]) keepPicture(standing.prop.sprite.pixels, cornerOf(standing, side));
    }
    const square = { left: left * scale, top: top * scale, right: (left + CELL_SIDE) * scale, bottom: (top + CELL_SIDE) * scale };
    for (const piece of land.bridges?.piecesIn(square) ?? []) keepPicture(piece.pixels, piece);
    return found;
  }

  /** The columns a prop takes, with its outline. */
  private widthOf({ width }: LookProp): number {
    return Math.ceil(width * this.unit) + 2;
  }
}

/** The prop that stands in place of a building with its foot at a pixel; null for none. */
function propAt({ props, propShare }: CityLook, x: number, foot: number): LookProp | null {
  return hash(x, foot, SALT.prop) < propShare ? chosen(props, hash(x, foot, SALT.which)) : null;
}
