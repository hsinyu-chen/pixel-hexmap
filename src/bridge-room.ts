import type { BridgeCell } from './bridge-cells.js';
import { HALF } from './bridge-stretch.js';
import { SIDES, cellsIn, centerIn, colIn, placeOf, rowIn, type MapPart, type MapPoint } from './hex-layout.js';
import type { HexScene } from './hex-scene.js';
import { CELL_SIDE } from './tile-recipe.js';
import { clamp, remembered } from './tile-values.js';

/** How many cells past the middle of its own the room of a bridge goes on by the side it leaves by: to the next cell of it, or over the end of the way on the shore. */
const ONWARD = { bridge: 0.5, shore: 0.9 } as const;
/** How far apart the places are that its room is told by, and how much more there is to either side than its deck is wide, in cells. */
const STEP = 0.1;
const BESIDE = 0.12;
/** The same of a ferry in all, whose boat lies beside its jetty. */
const AT_FERRY = 0.45;
/** How many cells off a point the column or the row of a cell is at most whose bridge has its room there. */
const AT_POINT = 1.5;

/** How much room the bridges of a scene leave for mountains and hills. It goes by nothing but their cells and the sides they leave those by, as what runs up into the mountains goes by where bridges are. */
export class BridgeRoom {
  /** That of `scene`; null for one without bridges. */
  static of(scene: HexScene): BridgeRoom | null {
    return scene.bridges.length > 0 ? new BridgeRoom(scene) : null;
  }

  private readonly part: MapPart;
  private readonly crossings: ReadonlyMap<number, BridgeCell>;
  /** By column and row: how many of these a square is off the nearest cell of a bridge at least. */
  private readonly off: Uint8Array;

  private constructor(private readonly scene: HexScene) {
    this.part = placeOf(scene);
    this.crossings = new Map(scene.bridges.map(bridge => [bridge.cell, bridge]));
    this.off = squaresOff(this.part, this.crossings.keys());
  }

  /** How high something with its foot at a point, `half` as wide to either side as it is high, can be without hiding any of a bridge, none where it would stand on one or on the end of the way that comes to it, in pixels at {@link CELL_SIDE} a cell and at most `most`. */
  highestAt({ x, y }: MapPoint, half: number, most: number): number {
    const [aside, up] = [most * half / CELL_SIDE + AT_POINT, most / CELL_SIDE + AT_POINT];
    if (this.offAt(x, y) > Math.max(aside, up) + AT_POINT) return most;
    let room = most;
    for (const cell of this.cellsNear(x, y, aside, up)) {
      const wide = this.halfOf(cell);
      for (const place of this.placesOn(cell)) {
        if (y > place.y - wide) room = Math.min(room, (y - place.y - wide + Math.max(0, Math.abs(x - place.x) - wide) / half) * CELL_SIDE);
      }
    }
    return room;
  }

  /** How many columns or rows a point is off the nearest bridge at least: most of a map is far from any, and this tells it at once. */
  private offAt(x: number, y: number): number {
    const { off, part: { west, north, cols, rows } } = this;
    return off[clamp(Math.floor(y) - north, 0, rows - 1) * cols + clamp(Math.floor(x) - west, 0, cols - 1)];
  }

  /** The cells of bridges no more than so far beside a point, and so far north of it. */
  private cellsNear(x: number, y: number, aside: number, up: number): readonly number[] {
    return cellsIn(this.part, { west: x - aside - 0.5, north: y - up, east: x + aside, south: y + AT_POINT }).filter(cell => this.crossings.has(cell));
  }

  /** The places along the bridge in a cell. */
  private readonly placesOn = remembered((cell: number): readonly MapPoint[] => {
    const { x, y } = centerIn(this.part, cell);
    return this.crossings.get(cell)!.ways.flatMap(({ side, cells, to }) => {
      const far = cells === 0 && to === 'shore' ? ONWARD.shore : ONWARD.bridge;
      const [dx, dy] = SIDES[side];
      return Array.from({ length: Math.round(far / STEP) + 1 }, (_, i) => ({ x: x + dx * i * STEP, y: y + dy * i * STEP }));
    });
  });

  /** Half how wide the room of the bridge in a cell is, in cells. */
  private halfOf(cell: number): number {
    const { looks, view } = this.scene;
    const { bridge, ferry } = looks[this.crossings.get(cell)!.of];
    return ferry ? AT_FERRY : HALF[bridge!.size] / CELL_SIDE * view.widens + BESIDE;
  }
}

/** By column and row of `part`: how many columns or rows, whichever are more, a square is off the nearest of `cells`, up to 255. */
function squaresOff(part: MapPart, cells: Iterable<number>): Uint8Array {
  const { cols, rows } = part;
  const wide = cols + 2;
  // A square more on each side, so that all have others around them.
  const off = new Uint8Array(wide * (rows + 2)).fill(255);
  const placeOn = (col: number, row: number) => (row + 1) * wide + col + 1;
  for (const cell of cells) off[placeOn(colIn(part, cell) - part.west, rowIn(part, cell) - part.north)] = 0;
  for (let row = 0; row < rows; row++) {
    for (let col = 0, at = placeOn(0, row); col < cols; col++, at++) off[at] = Math.min(off[at], Math.min(off[at - 1], off[at - wide - 1], off[at - wide], off[at - wide + 1], 254) + 1);
  }
  for (let row = rows - 1; row >= 0; row--) {
    for (let col = cols - 1, at = placeOn(col, row); col >= 0; col--, at--) off[at] = Math.min(off[at], Math.min(off[at + 1], off[at + wide + 1], off[at + wide], off[at + wide - 1], 254) + 1);
  }
  const own = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++) own.set(off.subarray(placeOn(0, row), placeOn(cols, row)), row * cols);
  return own;
}
