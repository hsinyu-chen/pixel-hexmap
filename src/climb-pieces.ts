import { canvasOn, cropped, rockOf, type Canvas, type ClimbPiece } from './climb-canvas.js';
import { CLIFF_TOP, VERGE_REACH, drawBed, drawWay } from './climb-paint.js';
import { Cover, insideOf, stripBox, stripOf } from './climb-strip.js';
import { bankOf, drawWater, shineOf, type Stream } from './climb-water.js';
import { WAYS_ROOM, boxAlong, type ClimbWays, type Line } from './climb-ways.js';
import { besideIn, centerIn, type MapPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { HexScene } from './hex-scene.js';
import { around, meet, type Box, type Reach } from './tile-box.js';
import type { Rise } from './tile-cut.js';
import type { Pixels } from './tile-pixels.js';
import { CELL_SIDE } from './tile-recipe.js';
import { recalled, remembered } from './tile-values.js';
import { WATER_FRAMES } from './tile-water.js';

/** How many cells around another the pictures of what climbs in that one go by at most: to which side a mountain rises is told by the turns before and after. */
export const PIECES_ROOM = WAYS_ROOM + 5;
/** How far past a cell that climbs the pictures of what runs in it are drawn at most, and those of others go by what does, in cells. */
export const PIECES_REACH: Reach = { side: 1.2, up: 1.25, down: 0.7 };

/** How far around the middle of its cell the picture of what climbs is drawn, in cells. */
const SPREAD: Reach = { side: 1.2, up: 1.6, down: 1.4 };
/** How far before the mountain that a way runs on the rock comes that the way lies in without one, in the order from north to south: across the map and down it, in cells. */
const BED_BEFORE = { across: 0.25, down: 1 } as const;
/** How many strips are kept, which only the pictures of the cells right around go by. */
const MOST_STRIPS = 256;

/** A line through a cell, or what of it runs on one mountain. */
interface Run extends Omit<Line, 'isKept'> {
  readonly order: number;
  readonly isWater: boolean;
}

/** What of the ways in a cell runs on one mountain, or the water in it, and what that is drawn in, in pixels. */
interface Part {
  readonly runs: readonly Run[];
  readonly box: Box;
  /** Its pictures, drawn when they are first asked for. */
  pieces: readonly ClimbPiece[] | null;
}

/** What lies flat under all that climbs, pixel by pixel of the map. */
export interface FlatLand {
  /** The terrain whose ground a pixel shows, or {@link UNSEEN}. */
  terrainAt(px: number, py: number): number;
  /** Whether a pixel that shows a terrain is on a marking along a way. */
  isMarked(px: number, py: number): boolean;
}

/** Draws the ways and waters of a scene in the cells that climb. Each is drawn once, when it is asked for, and what a line covers is found once for all the cells around. */
export class ClimbPieces {
  /** `risen` is the scene with the mountains in those cells. */
  constructor(private readonly risen: HexScene, private readonly ways: ClimbWays, private readonly flat: FlatLand) {}

  /** The pictures of what climbs in a cell that can show in `box`, in pixels, each part of a way right after the mountain that it runs on. */
  piecesIn(cell: number, box: Box): readonly ClimbPiece[] {
    return this.partsIn(cell).flatMap(part => (meet(part.box, box) ? part.pieces ??= this.drawn(cell, part) : []));
  }

  /** What the pictures of the waters in a cell, which all move, lie in, in pixels. */
  watersIn(cell: number): readonly Box[] {
    return this.partsIn(cell).filter(({ runs }) => runs[0].isWater).map(({ box }) => box);
  }

  /** Whether a point is on a way, in the earth along that, or in the rock that stands over it: what is drawn there hides a house, or would be hidden by one. */
  isByWay({ x, y }: MapPoint): boolean {
    const [over, along] = [CLIFF_TOP / CELL_SIDE, VERGE_REACH / CELL_SIDE];
    return this.ways.linesInto({ left: x, top: y, right: x, bottom: y + over }).some(({ of, stops, box, isBridge }) => {
      if (this.risen.looks[of].liquid || x < box.left - along || x > box.right + along || y < box.top - over || y > box.bottom + along) return false;
      return stops.some(stop => {
        const [aside, up] = [x - stop.x, stop.y - y];
        const edge = stop.half ** 2 - aside ** 2;
        if (edge > 0 && up > 0) return up < Math.sqrt(edge) + (isBridge ? 0 : over * insideOf(stop.weight));
        return aside ** 2 + up ** 2 < (stop.half + (up < 0 && !isBridge ? along : 0)) ** 2;
      });
    });
  }

  private readonly partsIn = remembered((cell: number): readonly Part[] => {
    const runs = this.runsIn(cell);
    return [...new Set(runs.map(({ order }) => order))].map(order => {
      const own = runs.filter(run => run.order === order);
      return { runs: own, box: this.boxOf(cell, own), pieces: null };
    });
  });

  private drawn(cell: number, part: Part): readonly ClimbPiece[] {
    const near = [...this.cellsNear(cell).flatMap(at => this.linesIn(at)), ...this.runsIn(cell).filter(run => !part.runs.includes(run))];
    return part.runs[0].isWater ? this.drawnWater(cell, part, near.filter(isWater)) : this.drawnWay(cell, part, near);
  }

  private drawnWater(cell: number, { runs, box }: Part, others: readonly Run[]): readonly ClimbPiece[] {
    const { side, looks, terrain } = this.risen;
    const [water, around] = [runs, others].map(some => this.coverOf(some, box));
    const bank = bankOf(canvasOn(box, side), { water, others: around }, runs.flatMap(({ stops }) => stops), side, looks, (px, py) => this.flat.terrainAt(px, py));
    const stream: Stream = { water, others: around, look: looks[runs[0].of], rock: rockOf(looks[terrain[cell]]), bank };
    const drawn = (draw: (to: Canvas) => void) => {
      const to = canvasOn(box, side);
      draw(to);
      return cropped(to, runs[0].order);
    };
    let moved: readonly Pixels[] | null = null;
    let shining: ClimbPiece | null | undefined;
    return drawn(to => drawWater(to, stream, 0)).map(piece => ({
      ...piece,
      // Each only where somebody has the water move, or a filter with lights.
      get moved() {
        return moved ??= Array.from({ length: WATER_FRAMES - 1 }, (_, i) => drawn(to => drawWater(to, stream, i + 1))[0].pixels);
      },
      get shining() {
        return shining === undefined ? shining = drawn(to => shineOf(to, stream))[0] ?? null : shining;
      },
    }));
  }

  private drawnWay(cell: number, { runs, box }: Part, near: readonly Run[]): readonly ClimbPiece[] {
    const { side, looks, terrain } = this.risen;
    const isWet = this.wetIn(cell, near.filter(isWater), box);
    const rock = rockOf(looks[terrain[cell]]);
    const [bed, way] = [canvasOn(box, side), canvasOn(box, side)];
    const others = [...near.filter(run => !isWater(run)), ...runs];
    const kinds = [...new Set(runs.map(({ of }) => of))].map(of => ({ of, own: runs.filter(run => run.of === of) }));
    const width = box.right - box.left;
    const last = kinds[kinds.length - 1];
    const joined = kinds.length > 1 ? { cover: this.coverOf(last.own, box), look: looks[last.of] } : null;
    for (const kind of kinds) {
      const { of, own } = kind;
      const cover = this.coverOf(own, box);
      const [alike, unlike] = [true, false].map(isAlike => others.filter(run => !own.includes(run) && (run.of === of) === isAlike));
      const isOnFlatMark = (at: number) => {
        const [px, py] = [box.left + at % width, box.top + Math.floor(at / width)];
        return this.flat.terrainAt(px, py) === of ? this.flat.isMarked(px, py) : null;
      };
      const around = { others: this.coverOf([...alike, ...unlike], box), alike: this.coverOf(alike, box), unlike: unlike.length > 0 ? this.coverOf(unlike, box) : null, isWet, isOnFlatMark };
      // Only one that goes through its cell alone has its mountain to a side.
      drawBed(bed, cover, around, this.riseOf(own[0]), rock);
      drawWay(way, cover, around, kind === last ? null : joined, looks[of], rock, own.some(({ isBridge }) => isBridge));
    }
    const { order, isLevel } = runs[0];
    return [...cropped(bed, order - (isLevel ? BED_BEFORE.across : BED_BEFORE.down)), ...cropped(way, order)];
  }

  /** Whether a pixel of `box`, by its index there, is one of the `waters` or of one that lies flat near a cell. */
  private wetIn(cell: number, waters: readonly Run[], box: Box): (at: number) => boolean {
    const { looks, ground } = this.risen;
    const cover = waters.length > 0 ? this.coverOf(waters, box) : null;
    const isByFlat = this.cellsNear(cell).some(at => ground[at] !== UNSEEN && looks[ground[at]].liquid);
    const width = box.right - box.left;
    return at => cover?.isCovered(at) === true || (isByFlat && this.isFlatWater(box.left + at % width, box.top + Math.floor(at / width)));
  }

  private isFlatWater(px: number, py: number): boolean {
    const of = this.flat.terrainAt(px, py);
    return of !== UNSEEN && this.risen.looks[of].liquid;
  }

  /** What tells apart how ways and waters run through a cell. */
  keyOf(cell: number): string {
    return JSON.stringify(this.runsIn(cell).map(run => [run, this.riseOf(run)]));
  }

  private coverOf(runs: readonly Run[], box: Box): Cover {
    return new Cover(box, runs.filter(run => meet(this.boxOn(run), box)).map(this.stripOn));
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
  private readonly linesIn = remembered((cell: number): readonly Run[] => this.ways.linesIn(cell).map(({ of, stops, box, isBridge, isMarked, isLevel }) => (
    { of, stops, box, isBridge, isMarked, isLevel, order: stops[0].order, isWater: this.risen.looks[of].liquid }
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

  /** The part of the picture that what is drawn of some of the lines in a cell lies in, in pixels. */
  private boxOf(cell: number, runs: readonly Run[]): Box {
    const { risen, risen: { side } } = this;
    const { x, y } = centerIn(risen, cell);
    const [left, top] = [Math.round((x - SPREAD.side) * side), Math.round((y - SPREAD.up) * side)];
    const near = around(runs.map(run => this.boxOn(run)));
    return {
      left: Math.max(left, near.left),
      top: Math.max(top, near.top - (runs[0].isWater ? 0 : Math.ceil(CLIFF_TOP * side / CELL_SIDE))),
      right: Math.min(left + Math.ceil(2 * SPREAD.side * side), near.right),
      bottom: Math.min(top + Math.ceil((SPREAD.up + SPREAD.down) * side), near.bottom),
    };
  }
}

function isWater(run: Run): boolean {
  return run.isWater;
}
