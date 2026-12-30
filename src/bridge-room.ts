import type { BridgeWay } from './bridge-cells.js';
import { HALF } from './bridge-stretch.js';
import { SIDES, cellsIn, centerIn, placeOf, type MapPart, type MapPoint } from './hex-layout.js';
import type { HexScene } from './hex-scene.js';
import { CELL_SIDE } from './tile-recipe.js';
import { remembered } from './tile-values.js';

/** How many cells past the middle of its own the room of a bridge goes on by the side it leaves by: to the next cell of it, or over the end of the way on the shore. */
const ONWARD = { bridge: 0.5, shore: 0.9 } as const;
/** How far apart the places are that its room is told by, and how much more there is to either side than its deck is wide, in cells. */
const STEP = 0.1;
const BESIDE = 0.12;
/** How many cells off a point the column or the row of a cell is at most whose bridge has its room there. */
const AT_POINT = 1.5;

/** How much room the bridges of a scene leave for mountains and hills. It goes by nothing but their cells and the sides they leave those by, as what runs up into the mountains goes by where bridges are. */
export class BridgeRoom {
  /** That of `scene`; null for one without bridges. */
  static of(scene: HexScene): BridgeRoom | null {
    return scene.bridges.length > 0 ? new BridgeRoom(scene) : null;
  }

  private readonly part: MapPart;
  private readonly ways: ReadonlyMap<number, readonly BridgeWay[]>;

  private constructor(private readonly scene: HexScene) {
    this.part = placeOf(scene);
    this.ways = new Map(scene.bridges.map(({ cell, ways }) => [cell, ways]));
  }

  /** How high something with its foot at a point, `half` as wide to either side as it is high, can be without hiding any of a bridge, none where it would stand on one or on the end of the way that comes to it, in pixels at {@link CELL_SIDE} a cell and at most `most`. */
  highestAt({ x, y }: MapPoint, half: number, most: number): number {
    let room = most;
    for (const cell of this.cellsNear(x, y, most * half / CELL_SIDE + AT_POINT, most / CELL_SIDE + AT_POINT)) {
      const wide = this.halfOf(cell);
      for (const place of this.placesOn(cell)) {
        if (y > place.y - wide) room = Math.min(room, (y - place.y - wide + Math.max(0, Math.abs(x - place.x) - wide) / half) * CELL_SIDE);
      }
    }
    return room;
  }

  /** The cells of bridges no more than so far beside a point, and so far north of it. */
  private cellsNear(x: number, y: number, aside: number, up: number): readonly number[] {
    return cellsIn(this.part, { west: x - aside - 0.5, north: y - up, east: x + aside, south: y + AT_POINT }).filter(cell => this.ways.has(cell));
  }

  /** The places along the bridge in a cell. */
  private readonly placesOn = remembered((cell: number): readonly MapPoint[] => {
    const { x, y } = centerIn(this.part, cell);
    return this.ways.get(cell)!.flatMap(({ side, cells, to }) => {
      const far = cells === 0 && to === 'shore' ? ONWARD.shore : ONWARD.bridge;
      const [dx, dy] = SIDES[side];
      return Array.from({ length: Math.round(far / STEP) + 1 }, (_, i) => ({ x: x + dx * i * STEP, y: y + dy * i * STEP }));
    });
  });

  /** Half how wide the room of the bridge in a cell is, in cells. */
  private halfOf(cell: number): number {
    const { looks, terrain, view } = this.scene;
    return HALF[looks[terrain[cell]].bridge!.size] / CELL_SIDE * view.widens + BESIDE;
  }
}
