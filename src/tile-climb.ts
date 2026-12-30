import type { ClimbPiece } from './climb-canvas.js';
import { ClimbCells } from './climb-cells.js';
import { ClimbMountains, type Host } from './climb-mountains.js';
import { ClimbPieces, type FlatLand } from './climb-pieces.js';
import { ClimbWays } from './climb-ways.js';
import { placeOf, type MapPart, type MapPoint } from './hex-layout.js';
import type { HexScene } from './hex-scene.js';
import type { Box } from './tile-box.js';
import type { Bands } from './tile-bands.js';
import { CELL_SIDE } from './tile-recipe.js';
import { clamp } from './tile-values.js';

/** How many columns or rows off a point the cells are at most whose lines and mountains can be there. */
const AT_POINT = 3;

/** The ways and waters of a scene that climb, with the mountains that they run along: what the land and all that stands on it have to know of them. */
export class Climbs {
  /** Those of `scene`, which run as `bands` has them, over what lies `flat`; null where none climbs. */
  static of(scene: HexScene, bands: Bands | null, flat: FlatLand): Climbs | null {
    const cells = ClimbCells.of(scene, bands);
    return cells && cells.risen !== scene ? new Climbs(scene, cells, bands, flat) : null;
  }

  /** The scene with the mountains beside it in each cell that climbs, which it is a piece of the land of. */
  readonly risen: HexScene;
  private readonly part: MapPart;
  private readonly ways: ClimbWays;
  private readonly mountains: ClimbMountains;
  private readonly pieces: ClimbPieces;
  /** {@link ClimbCells.apart}: nearly all of a map is far from any, and this tells it at once. */
  private readonly apart: Uint8Array;

  private constructor(scene: HexScene, private readonly cells: ClimbCells, bands: Bands | null, flat: FlatLand) {
    this.part = placeOf(scene);
    this.risen = cells.risen;
    this.ways = new ClimbWays(scene, cells, bands);
    this.mountains = new ClimbMountains(scene, cells, this.ways);
    this.pieces = new ClimbPieces(this.risen, this.ways, flat);
    this.apart = cells.apart;
  }

  climbs(cell: number): boolean {
    return this.cells.climbs(cell);
  }

  /** The mountains that what runs through a cell goes along. */
  hostsOf(cell: number): readonly Host[] {
    return this.apart[cell] === 0 ? this.mountains.hostsOf(cell) : [];
  }

  /** {@link ClimbPieces.piecesIn}. */
  piecesIn(cell: number, box: Box): readonly ClimbPiece[] {
    return this.apart[cell] === 0 ? this.pieces.piecesIn(cell, box) : [];
  }

  /** {@link ClimbPieces.watersIn}. */
  watersIn(cell: number): readonly Box[] {
    return this.apart[cell] === 0 ? this.pieces.watersIn(cell) : [];
  }

  /** {@link ClimbMountains.highestAt}. */
  highestAt(foot: MapPoint, half: number, most: number): number {
    return this.isNear(foot, Math.max(most, most * half + CELL_SIDE) / CELL_SIDE + 1.5) ? this.mountains.highestAt(foot, half, most) : most;
  }

  /** {@link ClimbMountains.isTaken}. */
  isTaken(foot: MapPoint): boolean {
    return this.isNear(foot, AT_POINT) && this.mountains.isTaken(foot);
  }

  /** {@link ClimbWays.covers}. */
  covers(foot: MapPoint): boolean {
    return this.isNear(foot, AT_POINT) && this.ways.covers(foot);
  }

  /** {@link ClimbWays.isWayAt}. */
  isWayAt(point: MapPoint): boolean {
    return this.isNear(point, AT_POINT) && this.ways.isWayAt(point);
  }

  /** {@link ClimbPieces.isByWay}. */
  isByWay(point: MapPoint): boolean {
    return this.isNear(point, AT_POINT) && this.pieces.isByWay(point);
  }

  /** {@link ClimbWays.orderAt}. */
  orderAt(point: MapPoint): number | null {
    return this.isNear(point, AT_POINT) ? this.ways.orderAt(point) : null;
  }

  /** {@link ClimbPieces.keyOf}; empty where none climbs. */
  keyOf(cell: number): string {
    return this.apart[cell] === 0 ? this.pieces.keyOf(cell) : '';
  }

  /** Whether a cell that climbs can be in a column and a row no more than `by` off those that a point is in. */
  private isNear({ x, y }: MapPoint, by: number): boolean {
    const { west, north, cols, rows } = this.part;
    const [col, row] = [Math.floor(x), Math.floor(y)];
    const [c, r] = [clamp(col, west, west + cols - 1), clamp(row, north, north + rows - 1)];
    return this.apart[(r - north) * cols + c - west] <= Math.ceil(by) + Math.max(Math.abs(col - c), Math.abs(row - r));
  }
}
