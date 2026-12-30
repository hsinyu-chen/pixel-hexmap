import { shoresOf } from './bridge-cells.js';
import { ALL_SIDES, HALF_HEIGHT, SIDES, centerAt, colIn, numberIn, pastSide, placeOf, rowIn, type MapPart } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { HexScene } from './hex-scene.js';
import type { BandLook, GateLie } from './tile-look.js';
import { MIN_STRIP, CELL_SIDE } from './tile-recipe.js';
import { clamp, remembered } from './tile-values.js';

export type Point = readonly [x: number, y: number];

/** The middle of a band in one cell: a line through its points, or the convex shape they go round. */
export interface Course {
  readonly points: readonly Point[];
  readonly isLine: boolean;
  /** There is room inside the shape; none in one whose points are all the same or in a row. */
  readonly hasInside: boolean;
  /** Its straight pieces one after another, {@link PIECE} numbers each: where it starts, how far it goes across and down, and 1 through the square of its length, 0 for a single point. */
  readonly pieces: Float64Array;
  /** The middle of the box around the course and how far from there it reaches, across and down. */
  readonly centre: Point;
  readonly reach: Point;
  /** The terrain of the cell, when the band goes under it there, as a river does under a bridge. */
  readonly under?: number;
  /** The band is a bridge there: a strip with water on both sides. */
  readonly isBridge: boolean;
}

const PIECE = 5;
/** The area below which a shape has no room inside but what is rounded, in cells squared. */
const LEAST_AREA = 1e-9;

/** A way through a cell: where it leaves that, and by which of its sides. */
export interface Passage {
  readonly terrain: number;
  readonly look: BandLook;
  readonly isBridge: boolean;
  /** It goes on as one line, not to where some meet. */
  readonly isLine: boolean;
  readonly ends: readonly { readonly side: number; readonly at: Point }[];
}

/** A terrain that lies in a band near a cell. */
export interface Band {
  readonly terrain: number;
  readonly look: BandLook;
  readonly courses: readonly Course[];
}

/** Where a point is among the bands near it; distances in cells. */
export interface BandSpot {
  /** The index of the band it is on; -1 for none. */
  readonly on: number;
  /** How far off the border with each band is; infinite for the one it is on, and for one that does not meet that one here. */
  readonly far: readonly number[];
  /** How far off it is where the land without bands begins, for a point on a band. */
  readonly edge: number;
  /** Whether each band is a bridge where it is nearest. */
  readonly isBridge: readonly boolean[];
  /** It is on a line along the band it is on. */
  readonly onLine: boolean;
}

/** How far inside a band that wanders the middle of a cell is at least, in cells, so that it shows its own terrain. */
const MIDDLE_ROOM = 0.05;
/** Half the width of the line along the middle of a band, in cells, and how many dashes of a broken one a cell has. */
const LINE = { half: 1 / CELL_SIDE, dashes: 2 } as const;
/** What counts as nothing beside half a pixel, in cells. */
const HAIR = 1e-6;
/**
 * Two bands with no more room between them than this, in cells, meet in the middle of it. Around a crossing it is what lies between two
 * side by side: with more, its corners would fill up. Strips go on to each other by themselves.
 */
const ROOM = { apart: 0.36, crossing: 0.17, strips: 0.1 } as const;
/** How far around the way one goes under another that one keeps its outline, in cells, and how far off it no longer counts. */
const CROSSING = { whole: 0.62, least: 0.78 } as const;
/** How far short of the middle of another strip one that ends at it stops at most, in cells: with more, the middle of a cell can come to lie off its own strip. */
const MOST_SHORT = 0.35;
/** How far south of the front of its wall a tower has its foot, in cells. */
export const TOWER_FOOT = 0.1;
/** How far the edge of a way that wanders is most often off where it runs, in cells, and how wide the narrowest way is. */
const SWAY = 0.05;
const LEAST_WAY = MIN_STRIP / 10;
/** The cosine of the least a strip goes on straight without a corner. */
const CORNER = -0.8;
/** Where along a bend its curve is cut into straight pieces, from the middle of a cell to the side it leaves by. */
const CUTS = [0.125, 0.25, 0.375, 0.5];

/** A cell by its column and row counted from 0, off the grid too: there the land goes on as it is at the edge. */
interface At {
  readonly col: number;
  readonly row: number;
}

/** Where a wall ends and the middle of it from there on. */
interface WallEnd {
  readonly at: Point;
  readonly here: readonly Point[];
}

/** Where a wall ends beside a gate, with its middle from there on: in the cell of the gate, and in the next one, null where all of that is left. */
interface GateEnd {
  readonly at: Point;
  readonly here: readonly Point[];
  readonly next: readonly Point[] | null;
}

/** How the gate in a cell stands; distances in cells. */
export interface GateStand {
  readonly lie: GateLie;
  /** How far east of the middle of the cell. */
  readonly aside: number;
  /** How far south of the middle of its wall what stands before that has its foot. */
  readonly front: number;
}

/** The two sides a band runs between in a cell, and what it comes to past the middle when it does not leave by the second: where it stops, or null for the middle; one that `isWhole` goes on as far as that side all the same. */
interface Stretch {
  readonly from: number;
  readonly to: number;
  readonly end?: Point | null;
  readonly isWhole?: boolean;
}

/**
 * Where the terrains that lie in bands do. A band runs through the cells of its terrain from the middle of one side to that of another, in
 * a curve where they turn. Where three or more meet, a strip goes on to the middle of the cell from each of them, and fills what is between
 * two beside each other; another band fills all between them. A strip that ends beside another one goes on to it, and one that ends at the
 * edge of the map goes on over it.
 */
export class Bands {
  /** The bands of `scene`; null when none of its terrains lies in one. */
  static of(scene: HexScene): Bands | null {
    return scene.looks.some(look => look.band) ? new Bands(scene) : null;
  }

  private readonly part: MapPart;
  /** By cell: the sides by which bridges come to it. */
  private readonly landings = new Map<number, readonly number[]>();

  private constructor(private readonly scene: HexScene) {
    this.part = placeOf(scene);
    for (const { cell, side } of shoresOf(this.part, scene.bridges)) this.landings.set(cell, [...this.landings.get(cell) ?? [], side]);
  }

  /** Where bridges come to a cell and to those around it. */
  readonly landingsNear = remembered((cell): readonly Point[] => {
    const at = this.atOf(cell);
    return this.landings.size === 0 ? [] : [at, ...ALL_SIDES.map(side => beside(at, side))].flatMap(near => this.landingsIn(near).map(side => sideOf(near, side)));
  });

  /** The bands of those of `terrains` that lie in one around the cell with this row-major index, in the same order. */
  near(cell: number, terrains: readonly number[]): readonly Band[] {
    const { looks } = this.scene;
    const at = this.atOf(cell);
    const cells = [at, ...SIDES.map((_, side) => beside(at, side))];
    return terrains.flatMap(terrain => {
      const look = looks[terrain].band;
      return look ? [{ terrain, look, courses: cells.flatMap(near => this.coursesOf(near, terrain)) }] : [];
    });
  }

  /** Whether a cell lies between water, so that what crosses it goes over that. */
  isOverWater(cell: number): boolean {
    return this.isBetweenWater(this.atOf(cell));
  }

  /** The ways through a cell, the one of its own terrain last. */
  waysIn(cell: number): readonly Passage[] {
    const at = this.atOf(cell);
    const own = this.terrainAt(at);
    const others = this.scene.looks.flatMap((_, terrain) => (terrain === own ? [] : [terrain]));
    return [...others, own].filter(terrain => this.isWay(terrain) && this.carries(at, terrain)).map(terrain => {
      const look = this.lookOf(terrain);
      return { terrain, look, isBridge: this.isBridgeIn(at, terrain, look), isLine: this.stretchOf(at, terrain, look) !== null, ends: this.endsOf(at, terrain, look) };
    });
  }

  /** Whether a column and a row off the grid are a cell just past its edge that no strip goes on in. */
  isBareOffGrid(col: number, row: number): boolean {
    const { part: { cols, rows, west, north }, scene: { looks } } = this;
    return col >= west - 1 && row >= north - 1 && col <= west + cols && row <= north + rows && !looks.some((look, terrain) => look.band?.isStrip && this.carries({ col, row }, terrain));
  }

  /** Whether a cell is a gate through `wall`: one of a way that goes on beside it. */
  isGate(cell: number, wall: number): boolean {
    const at = this.atOf(cell);
    return this.goesUnder(at, wall) && ALL_SIDES.some(side => this.isOnGrid(beside(at, side)) && this.isWay(this.terrainAt(beside(at, side))));
  }

  /** The points along the middle of `wall` where the towers of a cell stand: on both sides of a gate, at an end, a corner and where three walls meet; none at an end by the dark, where the wall may go on. */
  towersOf(cell: number, wall: number): readonly Point[] {
    const at = this.atOf(cell);
    if (!this.carries(at, wall)) return [];
    if (this.isGate(cell, wall)) return [...this.gateEndsIn(at, wall).values()].map(end => end.at);
    if (this.terrainAt(at) !== wall) return [];
    const look = this.lookOf(wall);
    const stretch = this.stretchOf(at, wall, look);
    const sides = this.sidesOf(at, wall);
    if (sides.length < 2) return this.isByDark(at) || sides.some(side => this.gateEndBeside(at, side, wall)?.next) ? [] : [this.endIn(at, wall)?.at ?? centerOf(at)];
    const middle = stretch ? this.middleIn(at, wall, stretch, look) : centerOf(at);
    if (this.partsIn(at, wall)) return [middle];
    if (!this.turnsIn(at, wall) || ALL_SIDES.some(side => this.goesUnder(beside(at, side), wall) || this.isGatehouse(beside(at, side)))) return [];
    // Beside where three walls meet that has the tower, and of corners one after another the first.
    const isBesideTower = ALL_SIDES.some(side => this.liesPast(at, side, wall) && (
      this.partsIn(beside(at, side), wall) || ((SIDES[side][1] < 0 || side === WEST) && this.turnsIn(beside(at, side), wall))
    ));
    return isBesideTower ? [] : [middle];
  }

  private isByDark(at: At): boolean {
    return ALL_SIDES.some(side => this.isOnGrid(beside(at, side)) && this.terrainAt(beside(at, side)) === UNSEEN);
  }

  /** Where the wall that comes to a cell by `side` ends beside a gate there. */
  private gateEndBeside(at: At, side: number, wall: number): GateEnd | undefined {
    return this.gateEndsIn(beside(at, side), wall).get(turned(side, 3));
  }

  /** By the side it leaves by, where `wall` ends on either side of the gate in a cell: as near as what stands there leaves the way free. */
  private readonly gateEndsIn = byPlace((at, wall): ReadonlyMap<number, GateEnd> => {
    const ends = new Map<number, GateEnd>();
    const look = this.lookOf(wall);
    const stretch = this.isOnGrid(at) && this.isGate(this.cellOf(at), wall) && this.stretchOf(at, wall, look);
    if (!stretch) return ends;
    for (const side of [stretch.from, stretch.to]) {
      const isClear = this.clearOfWays([at, beside(at, side)], look);
      const here = finely([this.middleIn(at, wall, stretch, look), ...this.bend(at, side, stretch, wall, look)]);
      const inHere = here.findIndex(isClear);
      if (inHere >= 0) {
        ends.set(side, { at: here[inHere], here: here.slice(inHere), next: null });
        continue;
      }
      // With no room beside the way it stands as far off as the middle of the next cell.
      const next = this.lineInto(beside(at, side), turned(side, 3), wall, look);
      const inNext = next.findIndex(isClear);
      const left = inNext < 0 ? next.slice(-1) : next.slice(inNext);
      ends.set(side, { at: left[0], here: [], next: left });
    }
    return ends;
  });

  /** Where `wall` ends in the last cell of it, as near to where it would by itself as what stands there leaves the ways beside it free, or just there where nothing would; null in any other cell, and by the dark, where the wall may go on. */
  private endIn(at: At, wall: number): WallEnd | null {
    const look = this.lookOf(wall);
    const stretch = this.stretchOf(at, wall, look);
    if (!stretch?.end || this.isByDark(at)) return null;
    const line = finely([stretch.end, this.middleIn(at, wall, stretch, look), ...this.bend(at, stretch.from, stretch, wall, look)]);
    const here = line.slice(Math.max(0, line.findIndex(this.clearOfWays([at], look))));
    return { at: here[0], here };
  }

  /** Whether what stands where the wall of `look` ends, put at a point of its middle in or beside `cells`, covers nothing of a way. */
  private clearOfWays(cells: readonly At[], look: BandLook): (point: Point) => boolean {
    const near = new Map([...cells, ...cells.flatMap(at => ALL_SIDES.map(side => beside(at, side)))].map(at => [`${at.col},${at.row}`, at]));
    const ways = this.scene.looks.flatMap(({ band }, terrain): Band[] => {
      const courses = band && this.isWay(terrain) ? [...near.values()].flatMap(at => this.coursesOf(at, terrain)) : [];
      return band && courses.length > 0 ? [{ terrain, look: band, courses }] : [];
    });
    const { width, height, below } = postOf(look);
    const [across, up] = [stepsOver(width), stepsOver(height)];
    return ([x, y]) => ways.every(way => across.every(aside => up.every(high => outsideOf(way, x + aside - width / 2, y + below - high) >= (way.look.wanders ? SWAY : 0))));
  }

  /** The middle of `wall` from where it comes into a cell by `side` as far as the middle of that; empty where there is none. */
  private lineInto(at: At, side: number, wall: number, look: BandLook): Point[] {
    if (!this.carries(at, wall)) return [];
    const stretch = this.stretchOf(at, wall, look);
    return finely(stretch ? [...this.bend(at, side, stretch, wall, look).reverse(), this.middleIn(at, wall, stretch, look)] : [sideOf(at, side), centerOf(at)]);
  }

  private partsIn(at: At, terrain: number): boolean {
    return runsOf(this.sidesOf(at, terrain)).length > 2;
  }

  /** Whether the strip of `terrain` turns a corner in a cell, by where it is two cells on either way: a slanted line goes to and fro from one row to the next. */
  private turnsIn(at: At, terrain: number): boolean {
    const stretch = this.stretchOf(at, terrain, this.lookOf(terrain));
    if (!stretch || stretch.end !== undefined) return false;
    const [x, y] = centerOf(at);
    const [a, b] = [stretch.from, stretch.to].map(side => {
      const next = beside(at, side);
      const on = this.sidesOf(next, terrain).filter(way => way !== turned(side, 3));
      const [farX, farY] = centerOf(on.length === 1 ? beside(next, on[0]) : next);
      const length = Math.hypot(farX - x, farY - y);
      return [(farX - x) / length, (farY - y) / length];
    });
    return a[0] * b[0] + a[1] * b[1] > CORNER;
  }

  private lookOf(terrain: number): BandLook {
    const { band } = this.scene.looks[terrain];
    if (!band) throw new Error(`Terrain ${terrain} lies in no band.`);
    return band;
  }

  private atOf(cell: number): At {
    return { col: colIn(this.part, cell), row: rowIn(this.part, cell) };
  }

  private cellOf({ col, row }: At): number {
    return numberIn(this.part, col, row);
  }

  /** The terrain whose ground shows in a cell. */
  private terrainAt({ col, row }: At): number {
    const { part, part: { cols, rows, west, north } } = this;
    return this.scene.ground[numberIn(part, clamp(col, west, west + cols - 1), clamp(row, north, north + rows - 1))];
  }

  private isOnGrid({ col, row }: At): boolean {
    return numberIn(this.part, col, row) >= 0;
  }

  /** Whether a cell is off the grid and `terrain` a strip, which lies there only where it goes on from the edge. */
  private isStripOffGrid(at: At, terrain: number): boolean {
    return this.isStrip(terrain) && !this.isOnGrid(at);
  }

  /** Whether `terrain` lies past a side of a cell; a strip only on the grid. */
  private liesPast(at: At, side: number, terrain: number): boolean {
    const past = beside(at, side);
    return this.terrainAt(past) === terrain && !this.isStripOffGrid(past, terrain);
  }

  /** Whether a side of a cell leads straight off the map: past the cell beyond it there is no other on the grid, which would not show what comes by there. */
  private isWayOut(at: At, side: number): boolean {
    const past = beside(at, side);
    return !this.isOnGrid(past) && [-1, 0, 1].every(by => !this.isOnGrid(beside(past, turned(side, SIDES.length + by))));
  }

  /** Whether a cell is one of a gate, which the strips beside it all go on to the middle of. */
  private isGatehouse(at: At): boolean {
    return this.isOnGrid(at) && this.isGateLook(this.terrainAt(at));
  }

  private isGateLook(terrain: number): boolean {
    return terrain !== UNSEEN && this.scene.looks[terrain].gate !== null;
  }

  /** How the gate in a cell stands: in line with the walls that come to it and the gates that go on from it, or across the ways where neither does. */
  gateIn(cell: number): GateStand {
    const at = this.atOf(cell);
    const to = (from: At, isAny: (terrain: number) => boolean) => ALL_SIDES.filter(side => this.isOnGrid(beside(from, side)) && isAny(this.terrainAt(beside(from, side))));
    const wallsTo = (from: At) => to(from, terrain => this.isWall(terrain));
    const [walls, gates] = [wallsTo(at), to(at, terrain => this.isGateLook(terrain))];
    // As far forward as the ones in a row with it, of which only those at the ends have the wall beside them.
    const row = [at, ...[0, WEST].filter(side => gates.includes(side)).map(side => beside(at, side))];
    const front = TOWER_FOOT + Math.max(0, ...row.flatMap(from => wallsTo(from).map(side => this.lookOf(this.terrainAt(beside(from, side))).half)));
    const line = isParting(walls) || walls.length + gates.length < 2 ? walls : [...walls, ...gates];
    const lie = lieAlong(line);
    if (lie === null) return { lie: ACROSS[lieAlong(to(at, terrain => this.isWay(terrain))) ?? 'down'], aside: 0, front };
    const uprights = lie === 'down' ? uprightsOf(line) : [];
    return { lie, aside: uprights.length === 1 ? SIDES[uprights[0]][0] / 2 : 0, front };
  }

  /** Whether what stands in the gate in a cell takes the place of the wall there. */
  private isLongGate(at: At): boolean {
    const { lie } = this.gateIn(this.cellOf(at));
    const gate = this.scene.looks[this.terrainAt(at)].gate;
    return gate !== null && gate[lie] !== gate.across;
  }

  /** Where all that comes to a gate meets under it. */
  private middleOfGate(at: At): Point {
    const [x, y] = centerOf(at);
    return [x + this.gateIn(this.cellOf(at)).aside, y];
  }

  /** Where the strip of `terrain` crosses a side of a cell: its middle, but for a way through the front of a gate right above or below the middle of that, unless two come to it from there. */
  private crossingAt(at: At, side: number, terrain: number): Point {
    const past = beside(at, side);
    if (this.isGatehouse(at) === this.isGatehouse(past)) return sideOf(at, side);
    return this.isGatehouse(at) ? this.doorOf(at, side, terrain) : this.doorOf(past, turned(side, 3), terrain);
  }

  private doorOf(gate: At, side: number, terrain: number): Point {
    const down = Math.sign(SIDES[side][1]);
    const other = ALL_SIDES.find(at => at !== side && Math.sign(SIDES[at][1]) === down);
    if (down === 0 || other === undefined || this.isWall(terrain) || this.gateIn(this.cellOf(gate)).lie !== 'across' || this.isStrip(this.terrainAt(beside(gate, other)))) return sideOf(gate, side);
    const [x, y] = centerOf(gate);
    return [x, y + down * HALF_HEIGHT];
  }

  /** Whether the band of `terrain` runs through a cell: one of its own, one of a gate it goes on to, or one of another band that it goes under or ends at. */
  private carries(at: At, terrain: number): boolean {
    if (this.isStripOffGrid(at, terrain)) return this.sidesOf(at, terrain).length > 0;
    return this.terrainAt(at) === terrain || this.goesUnder(at, terrain) || (this.isGatehouse(at) ? this.sidesOf(at, terrain) : this.endingAt(at, terrain)).length > 0;
  }

  /**
   * Whether the band of `terrain` goes under the one that a cell is of, which parts it there. Of two that part each other there the one that
   * runs less along the other goes under, a river between two bridges in a row; both stop where they are alike, as roads and canals side by
   * side in turn, and one stops at a cell of its own with the other all around, an island. A wall is parted only by a way, at a gate.
   */
  private goesUnder(at: At, terrain: number): boolean {
    const own = this.terrainAt(at);
    if (own === terrain || !this.isBand(own) || this.isGateLook(own) || this.isGateLook(terrain) || this.isStripOffGrid(at, terrain) || (this.isWall(terrain) && !this.isWay(own))) return false;
    const sides = this.sidesTo(at, terrain);
    const isCutOff = (around: readonly number[]) => around.length === SIDES.length || (isParting(around) && alongness(around) <= alongness(sides));
    // A strip with a gate right beside the cell goes through that.
    if (!isParting(sides) || !isParting(ALL_SIDES.filter(side => sides.includes(side) || (this.isStrip(terrain) && this.isGatehouse(beside(at, side)))))) return false;
    if (sides.some(side => isCutOff(this.sidesTo(beside(at, side), own)))) return false;
    // Two cells beside each other can both lie between the same two; it goes under one of them.
    const middle = middleSide(sides);
    return middle === null || middle < SIDES.length / 2 || !this.isBand(this.terrainAt(beside(at, middle)));
  }

  private isBand(terrain: number): boolean {
    return terrain !== UNSEEN && this.scene.looks[terrain].band !== null;
  }

  private isStrip(terrain: number): boolean {
    return terrain !== UNSEEN && this.scene.looks[terrain].band?.isStrip === true;
  }

  private isWall(terrain: number): boolean {
    return terrain !== UNSEEN && !!this.scene.looks[terrain].band?.wall;
  }

  /** Whether `terrain` is a strip that lies flat, for people to go along. */
  isWay(terrain: number): boolean {
    return this.isStrip(terrain) && !this.isWall(terrain) && !this.isGateLook(terrain);
  }

  /** The sides by which the strip of a cell of `terrain` goes on to other strips where it would end, which a wall does not: one way on, unless the way over the edge of the map is straighter, or from a cell alone one to each piece of them. */
  private joinsOf(at: At, terrain: number): readonly number[] {
    if (!this.isWay(terrain)) return [];
    const others = ALL_SIDES.filter(side => {
      const other = this.terrainAt(beside(at, side));
      return other !== terrain && this.isStrip(other) && this.isOnGrid(beside(at, side)) && !(this.isWall(other) && this.isByWayThrough(at, other));
    });
    if (others.length === 0) return [];
    const [from, ...more] = this.ownSides(at, terrain);
    if (more.length > 0) return [];
    if (from === undefined) return runsOf(others).map(run => run[(run.length - 1) >> 1]);
    const joined = straightest(from, [...others, ...ALL_SIDES.filter(side => this.isWayOut(at, side))]);
    return others.filter(side => side === joined);
  }

  /** Whether `wall` lets a way through in a cell or in one beside it. */
  private isByWayThrough(at: At, wall: number): boolean {
    return [at, ...ALL_SIDES.map(side => beside(at, side))].some(cell => this.goesUnder(cell, wall));
  }

  /** The sides by which the strip of `terrain` comes to a cell of another one that it ends at; two that end at each other meet between their cells instead. */
  private endingAt(at: At, terrain: number): number[] {
    const own = this.terrainAt(at);
    if (own === terrain || !this.isStrip(own) || !this.isStrip(terrain)) return [];
    return this.sidesTo(at, terrain).filter(side => this.joinsOf(beside(at, side), terrain).includes(turned(side, 3)) && !this.joinsOf(at, own).includes(side));
  }

  /** The sides of a cell past which `terrain` lies. */
  private sidesTo(at: At, terrain: number): number[] {
    return ALL_SIDES.filter(side => this.liesPast(at, side, terrain));
  }

  /** The sides past which the band of `terrain` goes on in cells of its own, under another, to the middle of a gate, or as a way on a bridge. */
  private ownSides(at: At, terrain: number): number[] {
    const landings = this.isWay(terrain) && this.terrainAt(at) === terrain ? this.landingsIn(at) : [];
    return ALL_SIDES.filter(side => landings.includes(side) || this.liesPast(at, side, terrain) || (this.isStrip(terrain) && this.isGatehouse(beside(at, side))) || this.sidesUnder(beside(at, side), terrain).includes(turned(side, 3)));
  }

  private landingsIn(at: At): readonly number[] {
    return this.landings.size > 0 && this.isOnGrid(at) ? this.landings.get(this.cellOf(at)) ?? [] : [];
  }

  /** The sides by which the band of `terrain` leaves a cell of another one that it goes under; a wall the two that lie straightest across from each other, so that each cell of a way through it has a gate. */
  private sidesUnder(at: At, terrain: number): number[] {
    if (!this.goesUnder(at, terrain)) return [];
    const sides = this.sidesTo(at, terrain);
    return this.isWall(terrain) ? acrossIn(sides) : sides;
  }

  /** The sides by which the band of `terrain` leaves a cell it runs through. */
  private sidesOf(at: At, terrain: number): number[] {
    if (this.isStripOffGrid(at, terrain)) return this.sidesOffGrid(at, terrain);
    if (this.isGatehouse(at)) return this.isStrip(terrain) && !this.isGateLook(terrain) ? this.sidesTo(at, terrain) : [];
    if (this.terrainAt(at) !== terrain) return this.goesUnder(at, terrain) ? this.sidesUnder(at, terrain) : this.endingAt(at, terrain);
    const joins = this.joinsOf(at, terrain);
    const on = [...this.ownSides(at, terrain), ...joins, ...this.waysOut(at, terrain)];
    return ALL_SIDES.filter(side => on.includes(side));
  }

  /** The sides by which the strip of `terrain` goes over the edge of the map from a cell: across from its own, and where it is several cells wide to where one beside it does too. */
  private waysOut(at: At, terrain: number): readonly number[] {
    const across = this.waysAcross(at, terrain);
    if (across.length === 0) return across;
    return ALL_SIDES.filter(side => across.includes(side) || [1, 5].some(by => (
      this.liesPast(at, turned(side, by), terrain) && this.waysAcross(beside(at, turned(side, by)), terrain).includes(turned(side, SIDES.length - by))
    )));
  }

  /** The sides over the edge of the map across from where the strip of `terrain` comes to a cell from, when that is one side of it, so that it ends there; none for one a cell wide with the dark as straight ahead, into which it goes on. */
  private waysAcross(at: At, terrain: number): readonly number[] {
    if (!this.isStrip(terrain) || this.isGateLook(terrain) || !this.isOnGrid(at) || this.terrainAt(at) !== terrain) return [];
    const ways = ALL_SIDES.filter(side => this.isWayOut(at, side));
    if (ways.length === 0 || this.joinsOf(at, terrain).length > 0) return [];
    const [run, ...more] = runsOf(this.ownSides(at, terrain));
    if (!run || more.length > 0) return [];
    if (run.length > 1) return ways.filter(side => bendTo(run[0] + (run.length - 1) / 2, side) <= 1);
    const ahead = ALL_SIDES.filter(side => this.terrainAt(beside(at, side)) === UNSEEN && this.isOnGrid(beside(at, side)));
    const way = straightest(run[0], ways);
    return ahead.some(side => bendTo(run[0], side) <= bendTo(run[0], way)) ? [] : [way];
  }

  /** The sides by which the strip of `terrain` leaves a cell off the grid: to those on it that it comes from, and where it is several cells wide to the next one off it. */
  private sidesOffGrid(at: At, terrain: number): number[] {
    const from = (cell: At) => ALL_SIDES.filter(side => this.waysOut(beside(cell, side), terrain).includes(turned(side, 3)));
    const isWide = (cell: At) => from(cell).some(side => this.ownSides(beside(cell, side), terrain).length > 1);
    const sides = from(at);
    return ALL_SIDES.filter(side => sides.includes(side) || (!this.isOnGrid(beside(at, side)) && isWide(at) && isWide(beside(at, side))));
  }

  private readonly coursesOf = byPlace((at, terrain): readonly Course[] => (this.carries(at, terrain) ? this.newCourses(at, terrain, this.lookOf(terrain)) : []));

  private newCourses(at: At, terrain: number, look: BandLook): Course[] {
    const own = this.isStripOffGrid(at, terrain) ? terrain : this.terrainAt(at);
    const here = { isBridge: this.isBridgeIn(at, terrain, look), ...(own !== terrain && { under: own }) };
    // What stands in a gate for a wall that does not run across the map is as long as the cell; the wall would show beside it, before the way through.
    if (look.wall && this.isGatehouse(at) && this.isLongGate(at)) {
      return this.sidesOf(at, terrain).map(side => courseThrough(side % WEST === 0 ? [sideOf(at, side), this.middleOfGate(at)] : [sideOf(at, side)], true, here));
    }
    const stretch = this.stretchOf(at, terrain, look);
    const cut = (side: number) => (look.wall ? this.gateEndBeside(at, side, terrain)?.next : null);
    if (stretch) {
      const ends = look.wall ? this.gateEndsIn(at, terrain) : null;
      if (ends?.size) {
        const middle = this.middleIn(at, terrain, stretch, look);
        const left = [stretch.from, stretch.to].map(side => ends.get(side)?.here ?? [middle, ...this.bend(at, side, stretch, terrain, look)]);
        return left.filter(points => points.length > 0).map(points => courseThrough(points, true, here));
      }
      const way = (side: number) => cut(side)?.slice(0, -1).reverse() ?? this.bend(at, side, stretch, terrain, look);
      const last = stretch.end && cut(stretch.from);
      // Too little of a wall of one cell is left past the tower at the gate.
      if (last && !this.isByDark(at)) return [courseThrough([last[0]], true, here)];
      const end = look.wall && !last && this.endIn(at, terrain);
      if (end) return [courseThrough(end.here, true, here)];
      const on = stretch.end === undefined ? way(stretch.to) : stretch.end ? [stretch.end] : [];
      const points = [...way(stretch.from).reverse(), this.middleIn(at, terrain, stretch, look), ...on];
      return [courseThrough(points, true, here)];
    }
    const middle = this.isGatehouse(at) ? this.middleOfGate(at) : centerOf(at);
    const ends = this.sidesWithDark(at, terrain);
    if (ends.length === 0) return [courseThrough([middle], true, here)];
    return (look.isStrip ? runsOf(ends) : [ends]).map(run => {
      const points = run.flatMap(side => {
        const point = cut(side)?.[0] ?? this.crossingAt(at, side, terrain);
        return look.isStrip && run.includes(turned(side, 1)) ? [point, cornerOf(at, side)] : [point];
      });
      // Over more than half of the way round the middle is among them already.
      const isWhole = run.length > (look.isStrip ? SIDES.length / 2 : 2);
      return courseThrough(isWhole ? points : [middle, ...points], false, here);
    });
  }

  /** Where the strip of `terrain` leaves a cell. */
  private endsOf(at: At, terrain: number, look: BandLook): Passage['ends'] {
    const stretch = this.stretchOf(at, terrain, look);
    if (!stretch) return runsOf(this.sidesWithDark(at, terrain)).flat().map(side => ({ side, at: this.crossingAt(at, side, terrain) }));
    const { from, to, end, isWhole } = stretch;
    const leaving = (side: number) => ({ side, at: this.bend(at, side, stretch, terrain, look).slice(-1)[0] });
    if (end === undefined) return [leaving(from), leaving(to)];
    return end && isWhole ? [leaving(from), { side: to, at: end }] : [leaving(from)];
  }

  /** The sides by which the band of `terrain` leaves a cell that it parts in, with those across from one of them by which it goes on into the dark. */
  private sidesWithDark(at: At, terrain: number): number[] {
    const sides = this.sidesOf(at, terrain);
    return ALL_SIDES.filter(side => sides.includes(side) || (sides.includes(turned(side, 3)) && this.terrainAt(beside(at, side)) === UNSEEN));
  }

  /** Whether the band of `terrain` is a bridge in a cell that it runs through. */
  private isBridgeIn(at: At, terrain: number, look: BandLook): boolean {
    const isOnTop = this.isStripOffGrid(at, terrain) || this.terrainAt(at) === terrain || this.isGatehouse(at);
    return isOnTop && look.isStrip && (this.isBetweenWater(at) || (look.planks !== null && this.isPier(at, terrain)));
  }

  /** Whether the water around a cell lies in more than one piece, so that what crosses the cell goes over it. */
  private isBetweenWater(at: At): boolean {
    const { looks } = this.scene;
    return isParting(ALL_SIDES.filter(side => {
      const terrain = this.terrainAt(beside(at, side));
      return terrain !== UNSEEN && looks[terrain].liquid;
    }));
  }

  /** Whether the strip of `terrain` ends in a cell with water all around the rest of it. */
  private isPier(at: At, terrain: number): boolean {
    const { looks } = this.scene;
    const around = ALL_SIDES.map(side => this.terrainAt(beside(at, side)));
    return around.filter(other => other === terrain).length === 1 && around.every(other => other === terrain || (other !== UNSEEN && looks[other].liquid));
  }

  /** The stretch of the band through a cell; null where it lies there alone, turns back on itself or parts. */
  private stretchOf(at: At, terrain: number, { half }: BandLook): Stretch | null {
    const [from, to, ...more] = this.sidesOf(at, terrain);
    if (from === undefined || more.length > 0) return null;
    if (to !== undefined) return (to - from) % 4 === 1 ? null : { from, to };
    if (this.isStripOffGrid(at, terrain)) return { from, to: turned(from, 3) };
    if (this.terrainAt(at) !== terrain && !this.goesUnder(at, terrain)) return { from, to: turned(from, 3), end: null };

    const ahead = this.aheadOf(at, from, terrain);
    const [[ax, ay], [bx, by]] = [sideOf(at, from), sideOf(at, ahead)];
    // Into the dark and over another band it goes on whole; elsewhere its round end stays inside the cell.
    const isWhole = this.terrainAt(beside(at, ahead)) === UNSEEN || this.scene.looks.some((look, other) => other !== terrain && look.band && this.carries(at, other));
    const share = isWhole ? 1 : Math.max(0.5, 1 - half / Math.hypot(bx - ax, by - ay));
    return { from, to: ahead, end: [ax + (bx - ax) * share, ay + (by - ay) * share], isWhole };
  }

  /** Where the stretch of the band of `terrain` through a cell is halfway: at one that it ends at, as far as the middle of that one, its own end covered. */
  private middleIn(at: At, terrain: number, stretch: Stretch, look: BandLook): Point {
    if (this.isGatehouse(at)) return this.middleOfGate(at);
    if (stretch.end !== null) return middleOf(at, stretch, look);
    const own = this.terrainAt(at);
    const over = this.scene.looks[own].band ?? look;
    const through = this.stretchOf(at, own, over);
    const [x, y] = through ? this.middleIn(at, own, through, over) : centerOf(at);
    const [sideX, sideY] = sideOf(at, stretch.from);
    // Short of the far side by more than two strips fill between them, so that none of it shows there.
    const short = shortOf(look.half, over.half, ROOM.strips) / Math.hypot(sideX - x, sideY - y);
    return [x + (sideX - x) * short, y + (sideY - y) * short];
  }

  /** The side of a band's last cell, which it enters by `from`, that goes on straightest from its way through the cell before. */
  private aheadOf(at: At, from: number, terrain: number): number {
    const before = beside(at, from);
    const others = this.sidesOf(before, terrain).filter(side => side !== turned(from, 3));
    if (others.length !== 1) return turned(from, 3);
    const [start, turn] = [sideOf(before, others[0]), sideOf(at, from)];
    const straightness = (side: number) => {
      const end = sideOf(at, side);
      const [ax, ay, bx, by] = [turn[0] - start[0], turn[1] - start[1], end[0] - turn[0], end[1] - turn[1]];
      return (ax * bx + ay * by) / Math.hypot(ax, ay) / Math.hypot(bx, by);
    };
    return [turned(from, 2), turned(from, 4)].reduce((best, side) => (straightness(side) > straightness(best) + 1e-6 ? side : best), turned(from, 3));
  }

  /** The way from the middle of a stretch to where it leaves the cell by `side`: half of a curve on to the middle of the next stretch. */
  private bend(at: At, side: number, stretch: Stretch, terrain: number, look: BandLook): Point[] {
    const corner = this.crossingAt(at, side, terrain);
    const next = beside(at, side);
    const other = this.carries(next, terrain) ? this.stretchOf(next, terrain, look) : null;
    if (!other) return [corner];
    const [start, end] = [this.middleIn(at, terrain, stretch, look), this.middleIn(next, terrain, other, look)];
    const along = (part: number, axis: 0 | 1) => (1 - part) ** 2 * start[axis] + 2 * part * (1 - part) * corner[axis] + part ** 2 * end[axis];
    return CUTS.map((part): Point => [along(part, 0), along(part, 1)]);
  }
}

/** How far a point is outside a band, negative inside, the course of it that is nearest, and what the point is off that, in cells. */
interface Nearness {
  readonly outside: number;
  readonly course: Course;
  readonly offX: number;
  readonly offY: number;
}

function nearnessOf({ look: { half }, courses }: Band, x: number, y: number): Nearness {
  let course = courses[0];
  let least = Infinity;
  let offX = 0;
  let offY = 0;
  for (const other of courses) {
    const { centre, reach } = other;
    const across = Math.max(0, Math.abs(x - centre[0]) - reach[0]);
    const down = Math.max(0, Math.abs(y - centre[1]) - reach[1]);
    if (across * across + down * down >= least) continue;
    const off = offsetFrom(other, x, y);
    const square = off.x * off.x + off.y * off.y;
    if (square >= least) continue;
    course = other;
    least = square;
    offX = off.x;
    offY = off.y;
  }
  return { outside: Math.sqrt(least) - half, course, offX, offY };
}

/** How far a point is outside a band, negative inside, in cells. */
export function outsideOf(band: Band, x: number, y: number): number {
  return nearnessOf(band, x, y).outside;
}

/** How far along the edge of a band the point of it nearest to another is, in cells: from the start of the cell where the band is a line there, else along the whole map. */
export function alongEdge(band: Band, x: number, y: number): number {
  const { course, offX, offY } = nearnessOf(band, x, y);
  if (course.isLine) return shareAlong(course.points, x, y);
  const off = Math.hypot(offX, offY) || 1;
  return (offX * y - offY * x) / off;
}

/** How many cells off a cell that is another terrain than it was changes how a band runs, on a map that has any: where it goes under another, where it ends and which way it bends each go by the cells one further along. */
export const BAND_REACH = 6;

/** Over how much of the end of its reach the land beside a band runs out, in cells. */
export const RUNS_OUT = 0.3;
/** The most room there is between two bands in a cell, in cells. */
const MOST_ROOM = 2;

/** How much further off a band still is what shows where land counts for `land` of 1, in cells. */
const filledWithout = (land: number) => (1 - land) * MOST_ROOM;
/** How fast that grows on the way out of the reach of land, in cells a cell. */
const steepness = (land: number) => (land < 1 ? MOST_ROOM / RUNS_OUT : 0);

/** How far apart the ways are that a point is off two bands: 2 where it is on the same side of both, 0 between them. */
function spread(a: Nearness, b: Nearness): number {
  const farA = Math.sqrt(a.offX ** 2 + a.offY ** 2) || 1;
  const farB = Math.sqrt(b.offX ** 2 + b.offY ** 2) || 1;
  return Math.sqrt((a.offX / farA + b.offX / farB) ** 2 + (a.offY / farA + b.offY / farB) ** 2);
}

/**
 * Where the point `x`, `y` is among `bands`, where the land around counts for `land`, 1 near it and 0 out of its reach; for one whose edges
 * wander, the point `swayX`, `swayY` off that. Two with little room between them, more of it the less the land counts, have a border: the
 * outline of the one that the other goes under or that is a single cell there; else the middle between them. One with planks wanders only
 * `plankSway` as far, from 0 to 1.
 */
export function spotAmong(bands: readonly Band[], land: number, x: number, y: number, swayX: number, swayY: number, plankSway: number): BandSpot {
  const swayOf = ({ wanders, planks }: BandLook) => (!wanders ? 0 : planks ? plankSway : 1);
  if (bands.length === 1) {
    const sway = swayOf(bands[0].look);
    return spotBeside(bands[0], land, x + swayX * sway, y + swayY * sway);
  }
  const near = bands.map(band => {
    const sway = swayOf(band.look);
    return nearnessOf(band, x + swayX * sway, y + swayY * sway);
  });
  const isBridge = near.map(({ course }) => course.isBridge);

  /** How much of `a` lies on top of `b`: 1 where `b` goes under it. */
  const offOf = (course: Course) => {
    const off = offsetFrom(course, x, y);
    return Math.sqrt(off.x ** 2 + off.y ** 2);
  };
  const covers = bands.map(({ terrain, look }) => bands.map(({ courses, look: other }, b) => {
    // Two strips are too narrow to meet anywhere but on the course that goes under.
    if (look.isStrip && other.isStrip) return Number(near[b].course.under === terrain);
    const off = courses.reduce<number>((least, course) => (course.under === terrain ? Math.min(least, offOf(course)) : least), CROSSING.least);
    return Math.min(1, (CROSSING.least - off) / (CROSSING.least - CROSSING.whole));
  }));
  // By their courses alone: where the edges wander, the room between two would open and close along them.
  const even = near.map((nearness, i) => (bands[i].look.wanders ? nearnessOf(bands[i], x, y) : nearness));
  const areStrips = (a: number, b: number) => bands[a].look.isStrip && bands[b].look.isStrip;
  const roomBetween = (a: number, b: number) => (areStrips(a, b) ? ROOM.strips : ROOM.apart + (ROOM.crossing - ROOM.apart) * Math.max(covers[a][b], covers[b][a]));
  /** How much more room there is between two bands than they fill; negative where they fill it. */
  const spare = (a: number, b: number) => even[a].outside + even[b].outside - roomBetween(a, b) - filledWithout(land);
  /** How far the point is inside what two bands fill between them, negative outside: the less they draw apart along it, the further on that ends. */
  const filled = (a: number, b: number) => -spare(a, b) / Math.max(1e-3, spread(even[a], even[b]) + steepness(land));
  const inside = near.map(({ outside }, a) => near.reduce((most, _, b) => (b === a ? most : Math.max(most, filled(a, b))), -outside));
  // Without any land the nearest of them has all there is.
  const nearest = near.reduce((least, { outside }, i) => ((inside[i] > 0 || land === 0) && (least < 0 || outside < near[least].outside) ? i : least), -1);
  if (nearest < 0) return { on: -1, far: inside.map(depth => -depth), edge: Infinity, isBridge, onLine: false };

  /** How far the point is on `a`'s side of its border with `b`; negative on the other. */
  const sideOfBorder = (a: number, b: number) => {
    const alone = Number(near[a].course.points.length === 1) - Number(near[b].course.points.length === 1);
    const lead = covers[a][b] - covers[b][a] || alone;
    return ((1 - lead) * near[b].outside - (1 + lead) * near[a].outside) / 2;
  };
  const borders = near.map((_, a) => near.map((__, b) => (a === b || spare(a, b) >= 0 ? Infinity : sideOfBorder(a, b))));
  const winner = borders.findIndex((far, a) => (a === nearest || spare(a, nearest) < 0) && far.every(off => off >= 0));
  const on = winner < 0 ? nearest : winner;
  return { on, far: borders[on].map(far => Math.max(0, far)), edge: inside[on], isBridge, onLine: isOnLine(bands[on].look, near[on], x + swayX * swayOf(bands[on].look), y + swayY * swayOf(bands[on].look)) };
}

function spotBeside(band: Band, land: number, x: number, y: number): BandSpot {
  const near = nearnessOf(band, x, y);
  const { course } = near;
  const outside = Math.min(near.outside, (near.outside - filledWithout(land)) / (1 + steepness(land)));
  const isBridge = [course.isBridge];
  if (outside >= 0 && land > 0) return { on: -1, far: [outside], edge: Infinity, isBridge, onLine: false };
  return { on: 0, far: [Infinity], edge: -outside, isBridge, onLine: isOnLine(band.look, near, x, y) };
}

/** Whether a point near a band is on a line along it. */
function isOnLine(look: BandLook, { course, offX, offY }: Nearness, x: number, y: number): boolean {
  return look.line !== null && course.isLine && course.points.length > 1 && isMarked(look, offX, offY, () => shareAlong(course.points, x, y));
}

/** Whether a point `offX`, `offY` off the middle of a band, in cells, is on a line along that: the one in its middle, or a dash of that or of one between two lanes, by how far through the cell it is `along` the band, from 0 to 1. */
export function isMarked({ lanes }: BandLook, offX: number, offY: number, along: () => number): boolean {
  const off = Math.hypot(offX, offY);
  // Its width counts along the rows or the columns, whichever it crosses more squarely: so a slanted line has as many pixels in each.
  const squareness = off > 0 ? Math.max(Math.abs(offX), Math.abs(offY)) / off : 1;
  const isWithin = (far: number, half: number) => Math.abs(far + HAIR) < half * squareness;
  const isMiddle = isWithin((Math.abs(offY) > HAIR ? offY : offX) < 0 ? -off : off, LINE.half);
  if (lanes && isMiddle) return true;
  if (lanes ? !isWithin(off - lanes.off, lanes.half) : !isMiddle) return false;
  // Even about the middle of the cell, so that the dashes go on evenly from one cell to the next.
  return Math.abs(along() * LINE.dashes % 1 - 0.5) < 0.25;
}

/** How far along the line through `points` the one of it nearest to a point is, as a share of its length. */
function shareAlong(points: readonly Point[], x: number, y: number): number {
  let [length, along, least] = [0, 0, Infinity];
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1];
    const [ux, uy] = [points[i][0] - ax, points[i][1] - ay];
    const span = Math.hypot(ux, uy);
    const part = clamp(((x - ax) * ux + (y - ay) * uy) / span, 0, span);
    const off = Math.hypot(x - ax - part * ux / span, y - ay - part * uy / span);
    if (off < least) [along, least] = [length + part, off];
    length += span;
  }
  return length > 0 ? along / length : 0;
}

/** What {@link offsetFrom} gives, the same object each time: it runs for every pixel near a band. */
const OFFSET = { x: 0, y: 0 };

/** What a point is off the nearest one of a course. The result is good until the next call. */
function offsetFrom({ pieces, hasInside }: Course, x: number, y: number): { readonly x: number; readonly y: number } {
  let least = Infinity;
  let isInside = hasInside;
  for (let i = 0; i < pieces.length; i += PIECE) {
    const px = x - pieces[i];
    const py = y - pieces[i + 1];
    const ux = pieces[i + 2];
    const uy = pieces[i + 3];
    if (ux * py < uy * px) isInside = false;
    const part = Math.min(1, Math.max(0, (px * ux + py * uy) * pieces[i + 4]));
    const dx = px - part * ux;
    const dy = py - part * uy;
    const square = dx * dx + dy * dy;
    if (square >= least) continue;
    least = square;
    OFFSET.x = dx;
    OFFSET.y = dy;
  }
  if (isInside) OFFSET.x = OFFSET.y = 0;
  return OFFSET;
}

/** The three ways straight through a cell, by the first side of each, and what stands across each. */
const STRAIGHT: readonly GateLie[] = ['across', 'falling', 'rising'];
const ACROSS: Readonly<Record<GateLie, GateLie>> = { across: 'down', down: 'across', rising: 'falling', falling: 'rising' };

/** How what comes to a cell by `sides` runs through it; null without any. */
function lieAlong(sides: readonly number[]): GateLie | null {
  if (sides.length === 0) return null;
  if (sides.length === 1) return STRAIGHT[sides[0] % 3];
  const straight = STRAIGHT.filter((_, side) => sides.includes(side) && sides.includes(turned(side, 3)));
  // Both slanted ways at once are something two cells wide that runs down the map.
  if (straight.length === 1 || straight[0] === 'across') return straight[0];
  return uprightsOf(sides).length === 0 ? 'across' : 'down';
}

/** The lower of each two of `sides` that lie one right above the other: what runs down the map comes in and leaves on the same side of the middle, or on both when it is wider than a cell. */
function uprightsOf(sides: readonly number[]): readonly number[] {
  return [1, 2].filter(side => sides.includes(side) && sides.includes(SIDES.length - side));
}

const WEST = 3;

/** The side `by` further round, clockwise. */
function turned(side: number, by: number): number {
  return (side + by) % SIDES.length;
}

/** How far the way into a cell by `from`, which can lie between two sides, bends to leave by `side`: 0 for straight on, 3 for back. */
function bendTo(from: number, side: number): number {
  return Math.abs((side - from + 2 * SIDES.length) % SIDES.length - SIDES.length / 2);
}

/** The one of `sides`, of which there is one at least, by which the way into a cell by `from` goes on straightest, the first of two alike. */
function straightest(from: number, sides: readonly number[]): number {
  return sides.reduce((best, side) => (bendTo(from, side) < bendTo(from, best) ? side : best));
}

/** How far what lies past `sides` of a cell runs along it: 0 where it comes up to the cell by one side at a time, 1 where a part of it does, 2 where none does. */
function alongness(sides: readonly number[]): number {
  const single = sides.filter(side => !sides.includes(turned(side, 1)) && !sides.includes(turned(side, 5)));
  return single.length === sides.length ? 0 : single.length > 0 ? 1 : 2;
}

/** How far short of the middle of another strip one stops that ends at that, in cells, from half the widths of it and of the other: so far that it does not show past the far side, with `room` to spare. */
export function shortOf(half: number, over: number, room: number): number {
  return clamp(half - over + MIDDLE_ROOM + room, 0, MOST_SHORT);
}

/** The runs of sides beside each other that `sides` lie in around a cell, each clockwise. */
export function runsOf(sides: readonly number[]): number[][] {
  if (sides.length === SIDES.length) return [[...sides]];
  return sides.filter(side => !sides.includes(turned(side, 5))).map(first => {
    const end = ALL_SIDES.find(by => !sides.includes(turned(first, by))) ?? 0;
    return ALL_SIDES.slice(0, end).map(by => turned(first, by));
  });
}

/** Whether `sides` lie in more than one run around a cell. */
function isParting(sides: readonly number[]): boolean {
  return runsOf(sides).length > 1;
}

/** The two of `sides`, which lie in more than one run, that are straightest across from each other, one across the map before one down it. */
function acrossIn(sides: readonly number[]): number[] {
  const pairs = sides.flatMap(from => sides.filter(to => to > from).map(to => [from, to]));
  return pairs.reduce((best, pair) => (bendTo(pair[0], pair[1]) < bendTo(best[0], best[1]) ? pair : best));
}

/** The side between the two of `sides`; null for other than two, and for two beside or across from each other. */
function middleSide(sides: readonly number[]): number | null {
  const first = sides.length === 2 && sides.find(side => sides.includes(turned(side, 2)));
  return typeof first === 'number' ? turned(first, 1) : null;
}

/** `of` for a cell and a terrain, asked once for each two. */
function byPlace<T>(of: (at: At, terrain: number) => T): (at: At, terrain: number) => T {
  const known = new Map<string, T>();
  return (at, terrain) => {
    const key = `${at.col},${at.row},${terrain}`;
    let found = known.get(key);
    if (found === undefined) known.set(key, found = of(at, terrain));
    return found;
  };
}

function beside({ col, row }: At, side: number): At {
  const [nextCol, nextRow] = pastSide(col, row, side);
  return { col: nextCol, row: nextRow };
}

function centerOf({ col, row }: At): Point {
  const { x, y } = centerAt(col, row);
  return [x, y];
}

/** What stands where a wall ends beside a gate: its tower, or without one the wall itself. In cells, `below` how far south of its middle it has its foot. */
function postOf({ half, wall }: BandLook): { readonly width: number; readonly height: number; readonly below: number } {
  if (!wall) return { width: 0, height: 0, below: 0 };
  const { rises, tower } = wall;
  return tower ? { width: tower.width, height: tower.height, below: half + TOWER_FOOT } : { width: half * 2, height: half * 2 + rises / CELL_SIDE, below: half };
}

/** How far along a length in cells to look for a way, from its start to its end, so near to each other that none fits between. */
function stepsOver(length: number): number[] {
  const steps = Math.max(1, Math.ceil(length / LEAST_WAY));
  return Array.from({ length: steps + 1 }, (_, step) => length * step / steps);
}

/** The line through `points` with more of them, about a pixel apart. */
function finely(points: readonly Point[]): Point[] {
  return points.flatMap(([x, y], i): Point[] => {
    if (i === points.length - 1) return [[x, y]];
    const [toX, toY] = points[i + 1];
    const steps = Math.max(1, Math.round(Math.hypot(toX - x, toY - y) * CELL_SIDE));
    return Array.from({ length: steps }, (_, step) => [x + (toX - x) * step / steps, y + (toY - y) * step / steps]);
  });
}

/** The middle of one side of a cell. */
function sideOf(at: At, side: number): Point {
  const [x, y] = centerOf(at);
  return [x + SIDES[side][0] / 2, y + SIDES[side][1] / 2];
}

/** The corner of a cell between a side and the next one clockwise, where it meets the cells past both. */
function cornerOf(at: At, side: number): Point {
  const [x, y] = centerOf(at);
  const [a, b] = [SIDES[side], SIDES[turned(side, 1)]];
  return [x + (a[0] + b[0]) / 3, y + (a[1] + b[1]) / 3];
}

/** Where a stretch is halfway through a cell: as far off its middle as the turn takes it, which leaves a straight one straight down the map, and for one that wanders as far as its width lets it. */
function middleOf(at: At, { from, to }: Stretch, { half, wanders }: BandLook): Point {
  const [x, y] = centerOf(at);
  const [dx, dy] = [(SIDES[from][0] + SIDES[to][0]) / 4, (SIDES[from][1] + SIDES[to][1]) / 4];
  const share = wanders ? Math.min(1, (half - MIDDLE_ROOM) / Math.max(1e-6, Math.hypot(dx, dy))) : 1;
  return [x + dx * share, y + dy * share];
}

function courseThrough(points: readonly Point[], isLine: boolean, here: Pick<Course, 'under' | 'isBridge'>): Course {
  const [[west, east], [north, south]] = [0, 1].map(axis => [Math.min(...points.map(point => point[axis])), Math.max(...points.map(point => point[axis]))]);
  return { points, isLine, hasInside: !isLine && Math.abs(areaOf(points)) > LEAST_AREA, pieces: piecesBetween(points, isLine), centre: [(west + east) / 2, (north + south) / 2], reach: [(east - west) / 2, (south - north) / 2], ...here };
}

/** The area inside `points`, in cells squared, below 0 when they go round it the other way. */
function areaOf(points: readonly Point[]): number {
  return points.reduce((sum, [x, y], i) => {
    const [nextX, nextY] = points[(i + 1) % points.length];
    return sum + (x * nextY - nextX * y) / 2;
  }, 0);
}

/** {@link Course.pieces} of a course. */
function piecesBetween(points: readonly Point[], isLine: boolean): Float64Array {
  const starts = isLine && points.length > 1 ? points.slice(0, -1) : points;
  return Float64Array.from(starts.flatMap(([x, y], i) => {
    const next = points[(i + 1) % points.length];
    const [ux, uy] = [next[0] - x, next[1] - y];
    const square = ux * ux + uy * uy;
    return [x, y, ux, uy, square > 0 ? 1 / square : 0];
  }));
}
