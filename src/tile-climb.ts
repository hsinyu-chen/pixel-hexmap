import { ClimbCells } from './climb-cells.js';
import { ClimbMountains, type Host } from './climb-mountains.js';
import { ClimbWays } from './climb-ways.js';
import { placeOf, type GridSize, type MapPart, type MapPoint } from './hex-layout.js';
import type { HexScene } from './hex-scene.js';
import type { Bands } from './tile-bands.js';
import { CELL_SIDE } from './tile-recipe.js';
import { clamp } from './tile-values.js';

/** How many columns or rows off a point the cells are at most whose lines and mountains can be there. */
const AT_POINT = 3;
/** The most that {@link Climbs} counts how far off something is, in cells. */
const FAR_OFF = 255;

/** The ways and waters of a scene that climb, with the mountains that they run along: what the land and all that stands on it have to know of them. */
export class Climbs {
  /** Those of `scene`, which run as `bands` has them; null where none climbs. */
  static of(scene: HexScene, bands: Bands | null): Climbs | null {
    const cells = ClimbCells.of(scene, bands);
    return cells && cells.risen !== scene ? new Climbs(scene, cells, bands) : null;
  }

  /** The scene with the mountains beside it in each cell that climbs, which it is a piece of the land of. */
  readonly risen: HexScene;
  private readonly part: MapPart;
  private readonly ways: ClimbWays;
  private readonly mountains: ClimbMountains;
  /** By cell: how many columns or rows off the nearest one is that climbs. Nearly all of a map is far from any, and this tells it at once. */
  private readonly apart: Uint8Array;

  private constructor(scene: HexScene, private readonly cells: ClimbCells, bands: Bands | null) {
    this.part = placeOf(scene);
    this.risen = cells.risen;
    this.ways = new ClimbWays(scene, cells, bands);
    this.mountains = new ClimbMountains(scene, cells, this.ways);
    this.apart = apartFrom(this.part, cell => cells.climbs(cell));
  }

  climbs(cell: number): boolean {
    return this.cells.climbs(cell);
  }

  /** The mountains that what runs through a cell goes along. */
  hostsOf(cell: number): readonly Host[] {
    return this.apart[cell] === 0 ? this.mountains.hostsOf(cell) : [];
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

  /** What tells apart how ways and waters climb through a cell. */
  keyOf(cell: number): string {
    return this.apart[cell] === 0 ? JSON.stringify(this.ways.linesIn(cell)) : '';
  }

  /** Whether a cell that climbs can be in a column and a row no more than `by` off those that a point is in. */
  private isNear({ x, y }: MapPoint, by: number): boolean {
    const { west, north, cols, rows } = this.part;
    const [col, row] = [Math.floor(x), Math.floor(y)];
    const [c, r] = [clamp(col, west, west + cols - 1), clamp(row, north, north + rows - 1)];
    return this.apart[(r - north) * cols + c - west] <= Math.ceil(by) + Math.max(Math.abs(col - c), Math.abs(row - r));
  }
}

/** By cell: how many columns or rows off the nearest one is that `isIt` holds for, at most {@link FAR_OFF}. */
function apartFrom({ cols, rows }: GridSize, isIt: (cell: number) => boolean): Uint8Array {
  const apart = Uint8Array.from({ length: cols * rows }, (_, cell) => (isIt(cell) ? 0 : FAR_OFF));
  const at = (col: number, row: number) => (col < 0 || row < 0 || col >= cols || row >= rows ? FAR_OFF : apart[row * cols + col]);
  /** Goes by the cells beside one that come before it, on the way down the map, or up it with `way` -1. */
  const settle = (col: number, row: number, way: 1 | -1) => {
    const nearest = Math.min(at(col - way, row), at(col - 1, row - way), at(col, row - way), at(col + 1, row - way));
    apart[row * cols + col] = Math.min(at(col, row), nearest + 1);
  };
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) settle(col, row, 1);
  for (let row = rows - 1; row >= 0; row--) for (let col = cols - 1; col >= 0; col--) settle(col, row, -1);
  return apart;
}
