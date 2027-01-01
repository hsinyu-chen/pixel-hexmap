import { PAD, cellsIn, centerIn, colIn, rowIn, type MapPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { pointsAround } from './tile-around.js';
import { boxOfStanding, cellsReaching, meet, type Box } from './tile-box.js';
import type { Land, Standing } from './tile-land.js';
import type { LookProp, PlotsLook, TileLook } from './tile-look.js';
import { hash, noise } from './tile-noise.js';
import { CELL_SIDE } from './tile-recipe.js';
import { MARKER_ROOM } from './tile-relief.js';
import { chosen } from './tile-values.js';

/** How a row of plots bends: how far up and down at most, in plots, how often that turns in one along it, and how much from a row to the next, which so never lies over more than the edge of its lane. */
const BEND = { by: 2.6 / CELL_SIDE, often: 0.31, apart: 0.06 } as const;
/** How many points across and down tell whether a plot has room, and how far in from its edges it can lie on other land, in plots. */
const ROOM = { points: 9, over: 5.5 / CELL_SIDE } as const;
/** Where something can stand on a plot, by its foot, in plots: so near to its sides, or between these two along its back; never on the lane, which takes this much of it in front. */
const EDGE = { side: 2.5 / CELL_SIDE, back: [1 / CELL_SIDE, 5 / CELL_SIDE], lane: 5 / CELL_SIDE } as const;
/** How the pictures take turns along a row and from one to the next, and how much of that is left to chance: so little that of four or more that are as common, none is beside itself. */
const TURN = { x: 0.3819660113, y: 0.6909830056, chance: 0.12 } as const;

const SALT = { bend: 401, taken: 402, which: 403 } as const;

/** How far off a piece of ground can be, in cells, that tells where the plots of `looks` lie: one by itself goes by those around it, and these by what they lie on. */
export function plotsReach(looks: readonly TileLook[]): number {
  const spans = looks.flatMap(({ plots }) => plots?.span ?? []);
  return spans.length > 0 ? 2 * Math.max(...spans) + 2 : 0;
}

/** Where the plots of a map lie, and what stands along them. */
export class Plots {
  private readonly laid: (readonly Standing[])[] = [];
  private readonly lying: (readonly Standing[])[] = [];

  /** The one for `land`; null without any. */
  static of(land: Land): Plots | null {
    return land.scene.looks.some(({ plots }) => plots) ? new Plots(land) : null;
  }

  private constructor(private readonly land: Land) {}

  /** The plots with their middle in `cell`. Where a piece of land has room for none, its first cell that is dry has one all the same. */
  lyingIn(cell: number): readonly Standing[] {
    return this.lying[cell] ??= this.isFirstBare(cell) ? [this.plotOn(cell)] : this.laidIn(cell);
  }

  /** What stands along the plots and where there are none: of the evenly spread props those in `cell`, and those on its land in the cells beside it that have no plots, such as along a road. */
  standingBy(cell: number): readonly Standing[] {
    const { land, land: { risen: { terrain, looks } } } = this;
    const look = looks[terrain[cell]];
    const isFirstBeside = (at: number) => at >= 0 && terrain[at] !== UNSEEN && !looks[terrain[at]].plots && land.around(at).beside.find(other => other >= 0 && terrain[other] === terrain[cell]) === cell;
    return [cell, ...land.around(cell).beside.filter(isFirstBeside)].flatMap(at => land.spreadIn(at, look)).filter(one => this.isClear(one, look.plots!) && land.fits(one, cell));
  }

  private laidIn(cell: number): readonly Standing[] {
    return this.laid[cell] ??= this.layIn(cell);
  }

  private layIn(cell: number): readonly Standing[] {
    const { land, land: { part, risen: { terrain, looks, side } } } = this;
    const plots = terrain[cell] === UNSEEN ? null : looks[terrain[cell]].plots;
    if (!plots) return [];
    const { span, pictures, taken } = plots;
    return pointsAround(centerIn(part, cell), [span, span], (i, j): MapPoint & { readonly i: number; readonly j: number } => {
      const x = (i + ((j + 1) & 1) / 2) * span;
      return { i, j, x, y: (j + 0.5) * span + PAD + (noise(x / span * BEND.often, j * BEND.apart, SALT.bend) - 0.5) * 2 * BEND.by * span };
    }).filter(({ x, y }) => land.cellAt(Math.floor(x * side), Math.floor(y * side)) === cell)
      .filter(({ i, j }) => hash(i, j, SALT.taken) < taken)
      .map(({ i, j, x, y }) => laidAt(pictureAt(pictures, i, j), x, y))
      .filter(plot => this.hasRoom(plot, cell, span));
  }

  /** Whether `cell` has no plot near and can have one, and no such cell before it would have its own right beside that. */
  private isFirstBare(cell: number): boolean {
    const { land: { part, risen: { terrain, looks } } } = this;
    const plots = terrain[cell] === UNSEEN ? null : looks[terrain[cell]].plots;
    if (!plots || !this.isBare(cell)) return false;
    const { x, y } = centerIn(part, cell);
    const { span } = plots;
    const own = boxOfStanding(this.plotOn(cell));
    return !cellsIn(part, { west: x - 1 - span, north: y - 0.75 - span, east: x - 0.5 + span, south: y - 0.75 + span })
      .some(at => at < cell && terrain[at] === terrain[cell] && meet(own, boxOfStanding(this.plotOn(at))) && this.isBare(at));
  }

  private isBare(cell: number): boolean {
    const { terrain, looks } = this.land.risen;
    const plot = this.plotOn(cell);
    return this.laidNear(boxOfStanding(plot), at => this.laidIn(at)).length === 0 && this.isDry(plot, looks[terrain[cell]].plots!.span);
  }

  /** The plot right in the middle of `cell`. */
  private plotOn(cell: number): Standing {
    const { part, risen: { terrain, looks } } = this.land;
    const { x, y } = centerIn(part, cell);
    return laidAt(pictureAt(looks[terrain[cell]].plots!.pictures, colIn(part, cell), rowIn(part, cell)), x, y);
  }

  /** The plots that touch `box`, of those that `of` has for a cell. */
  private laidNear(box: Box, of: (cell: number) => readonly Standing[]): Standing[] {
    const { part, risen: { looks } } = this.land;
    const pictures = looks.flatMap(({ plots }) => plots?.pictures ?? []);
    const [side, up] = [Math.max(...pictures.map(({ width }) => width)) / 2, Math.max(...pictures.map(({ height }) => height)) / 2];
    return cellsReaching(part, box, { side, up, down: up }).flatMap(of).filter(plot => meet(boxOfStanding(plot), box));
  }

  /** Whether a plot lies on the land of `cell`, and over no more than the rim of another, in none of the dark, on no marker, no water and no way. */
  private hasRoom(plot: Standing, cell: number, span: number): boolean {
    const { land, land: { risen: { ground, looks, side } } } = this;
    return this.isFree(plot) && everyPoint(plot, span, side, (px, py, isRim) => {
      const shown = land.terrainAt(px, py);
      if (shown === UNSEEN || land.isByClimb(px, py) || land.isByFence(px, py)) return false;
      return shown === ground[cell] || (isRim && !isWetOrWay(looks[shown]));
    });
  }

  /** Whether no more than the rim of a plot is over water or a way. */
  private isDry(plot: Standing, span: number): boolean {
    const { land, land: { risen: { looks, side } } } = this;
    return this.isFree(plot) && everyPoint(plot, span, side, (px, py, isRim) => {
      const shown = land.terrainAt(px, py);
      return isRim || shown === UNSEEN || !isWetOrWay(looks[shown]);
    });
  }

  /** Whether a plot is over no bridge and no marker. */
  private isFree(plot: Standing): boolean {
    const { part, scene: { marked }, bridges } = this.land;
    const box = boxOfStanding(plot);
    if (bridges?.isIn(box)) return false;
    return marked.size === 0 || cellsReaching(part, box, { side: MARKER_ROOM, up: MARKER_ROOM, down: MARKER_ROOM }).every(cell => {
      const { x, y } = centerIn(part, cell);
      return !marked.has(cell) || !meet(box, { left: x - MARKER_ROOM, top: y - MARKER_ROOM, right: x + MARKER_ROOM, bottom: y + MARKER_ROOM });
    });
  }

  /** Whether something stands on no plot, or along the edge of one. */
  private isClear({ x, foot }: Standing, { span }: PlotsLook): boolean {
    return this.laidNear({ left: x, top: foot, right: x, bottom: foot }, at => this.lyingIn(at)).every(plot => {
      const { left, top, right, bottom } = boxOfStanding(plot);
      const [aside, down] = [Math.min(x - left, right - x), foot - top];
      const [near, far] = EDGE.back.map(length => length * span);
      return bottom - foot > EDGE.lane * span && (aside < EDGE.side * span || (down > near && down < far));
    });
  }
}

/** Whether `isFine` holds all over a plot, by pixels of a map with cells of `side`. */
function everyPoint(plot: Standing, span: number, side: number, isFine: (px: number, py: number, isRim: boolean) => boolean): boolean {
  const { left, top, right, bottom } = boxOfStanding(plot);
  return Array.from({ length: ROOM.points ** 2 }, (_, at) => [at % ROOM.points, Math.floor(at / ROOM.points)].map(step => (step + 0.5) / ROOM.points)).every(([across, down]) => {
    const isRim = Math.min(across, 1 - across, down, 1 - down) * Math.min(right - left, bottom - top) < ROOM.over * span;
    return isFine(Math.floor((left + (right - left) * across) * side), Math.floor((top + (bottom - top) * down) * side), isRim);
  });
}

function isWetOrWay({ liquid, band }: TileLook): boolean {
  return liquid || band?.isStrip === true;
}

function laidAt(prop: LookProp, x: number, y: number): Standing {
  return { prop, x, foot: y + prop.height / 2 };
}

function pictureAt(pictures: readonly LookProp[], i: number, j: number): LookProp {
  const at = i * TURN.x + j * TURN.y + hash(i, j, SALT.which) * TURN.chance;
  return chosen(pictures, at - Math.floor(at));
}
