import { CELL_REACH, SIDES, drawnCentre, halfHeightAt } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { TOWER_FOOT, alongEdge, outsideOf, type Band } from './tile-bands.js';
import type { Land, Standing } from './tile-land.js';
import type { TileLook, WallLook } from './tile-look.js';
import { emptyPixels, type Pixels, type Rgb } from './tile-pixels.js';
import { TILE_SIDE } from './tile-recipe.js';
import type { Reach } from './tile-relief.js';
import { pictureSize } from './tile-scene.js';

/** How many rows of the ground a piece of a wall stands on: everything on those rows is in front of all the pieces north of it, and behind those south of it. */
const PIECE_ROWS = 4;
/** How wide the edge along the top of a wall is, in pixels at {@link TILE_SIDE} a cell, and the share of a battlement and the gap after it that is the battlement. */
const EDGE = 1.7;
const TOOTH = 0.58;
/** The joints of the front: how high a course of stones is, how wide a stone, and at which height the line along the front is. */
const COURSE = 3;
const STONE = 6;
const LINE_HEIGHT = 3;
/** How far a hexagon reaches north and south of its centre, in cells. */
const HALF_HEIGHT = halfHeightAt(0);

/** A part of a wall as it is drawn on the map: its upper left pixel, and the row its foot is on, in cells. */
export interface WallPiece {
  readonly pixels: Pixels;
  readonly left: number;
  readonly top: number;
  readonly foot: number;
}

/** The farthest off the middle of its cell a tower stands, across the map and down it, in cells. */
const FARTHEST_TOWER = 1.45;
/** How far {@link CELL_REACH} goes on at least from the middle of a cell, across and down, in cells. */
const LEAST_REACH = { aside: 0.5, down: CELL_REACH.south - drawnCentre(0, 0).y } as const;

/** How far the walls of `looks` are drawn past {@link CELL_REACH} of the cell they are in, in cells. */
export function wallReach(looks: readonly TileLook[]): Reach {
  const reaches = looks.flatMap(({ band }): Reach[] => {
    if (!band?.wall) return [];
    const { rises, tower } = band.wall;
    // An outline on either side, and one more pixel for what is rounded.
    const wall = { side: 2 / TILE_SIDE, up: (rises + 2) / TILE_SIDE, down: 2 / TILE_SIDE };
    if (!tower) return [wall];
    const below = FARTHEST_TOWER - LEAST_REACH.down + band.half + TOWER_FOOT;
    return [wall, { side: FARTHEST_TOWER - LEAST_REACH.aside + tower.width / 2, up: tower.height + FARTHEST_TOWER - LEAST_REACH.down - band.half - TOWER_FOOT, down: below }];
  });
  return {
    side: Math.max(0, ...reaches.map(({ side }) => side)),
    up: Math.max(0, ...reaches.map(({ up }) => up)),
    down: Math.max(0, ...reaches.map(({ down }) => down)),
  };
}

/** The upper left pixel of a prop drawn where it stands. */
export function cornerOf({ prop: { sprite, height }, x, foot }: Standing, side: number): { readonly left: number; readonly top: number } {
  return { left: Math.round(x * side - sprite.pixels.width / 2), top: Math.round((foot - height) * side - sprite.rim) };
}

/** The towers of the wall `terrain` that stand in `cell`; none under a marker, but those of a gate, which are beside it. */
export function towersIn(land: Land, cell: number, terrain: number): readonly Standing[] {
  const { looks } = land.scene;
  const band = looks[terrain].band;
  const tower = band?.wall?.tower;
  if (!tower || !land.bands) return [];
  const isGate = land.bands.isGate(cell, terrain);
  return land.bands.towersOf(cell, terrain)
    .map(([x, y]): Standing => ({ prop: tower, x, foot: y + band.half + TOWER_FOOT }))
    .filter(standing => isGate || !land.coversMarker(standing, cell));
}

/** What a pixel of the ground is to a wall: not looked at yet, not of it, as far from its middle line as the edge of its top, or further in. */
const FOOTING = { unknown: 0, none: 1, outer: 2, inner: 3 } as const;
/** The pixels one of which is not of the wall where its top has its edge: a little further off than {@link EDGE}, all around. */
const PAST_EDGE = [[2, 0], [2, 1], [1, 2], [0, 2], [-1, 2], [-2, 1], [-2, 0], [-2, -1], [-1, -2], [0, -2], [1, -2], [2, -1]] as const;

/**
 * Draws the wall that is one terrain of a map. A pixel of the ground that is of the wall stands up as high as the wall: its top is drawn
 * that much further north, and its front below that where the wall ends to the south.
 */
export class Mason {
  private readonly scale: number;
  private readonly rises: number;
  private readonly width: number;
  private readonly height: number;
  /** The {@link FOOTING} of each pixel of the map, and of the rows south of it that a wall can stand on and still show. */
  private readonly footings: Uint8Array;
  private readonly bands = new Map<number, Band | null>();
  private readonly besideGates = new Map<number, boolean>();

  /** The one for `terrain` of `land`; null for one that is no wall. */
  static of(land: Land, terrain: number): Mason | null {
    const wall = land.scene.looks[terrain].band?.wall;
    return wall ? new Mason(land, terrain, wall) : null;
  }

  private constructor(private readonly land: Land, private readonly terrain: number, private readonly look: WallLook) {
    const { width, height } = pictureSize(land.scene);
    this.scale = TILE_SIDE / land.scene.side;
    this.rises = Math.max(1, Math.round(look.rises / this.scale));
    this.width = width;
    this.height = height;
    this.footings = new Uint8Array(width * (height + this.rises));
  }

  /** The wall in `cell`, in pieces from north to south. Those south of one of `towers` leave its shape free, so that it shows down to its foot. */
  piecesIn(cell: number, towers: readonly Standing[]): readonly WallPiece[] {
    if (this.isInside(cell)) return [];
    const { land, rises, scale } = this;
    const { side, looks } = land.scene;
    const { ground } = looks[this.terrain];
    const { west, east, north, south } = this.boundsOf(cell);
    const canvas = new PieceCanvas(west - 1, east - west + 2, PIECE_ROWS + rises + 2);
    const pieces: WallPiece[] = [];
    for (let top = north - north % PIECE_ROWS; top < south; top += PIECE_ROWS) {
      const foot = top + PIECE_ROWS;
      canvas.start(top - rises - 1, towers.filter(tower => tower.foot * side <= foot).map(tower => shapeOf(tower, side)));
      for (let y = Math.max(north, top); y < Math.min(south, foot); y++) {
        for (let x = west; x < east; x++) {
          const own = land.cellAt(x, y);
          if (own !== cell && (this.isInSight(own) || this.groundAt(x, y).cell !== cell)) continue;
          const footing = this.footingAt(x, y);
          if (footing === FOOTING.none) continue;
          const isEdge = footing === FOOTING.outer && PAST_EDGE.some(([dx, dy]) => !this.stands(x + dx, y + dy));
          canvas.put(x, y - rises, isEdge ? this.edgeAt(x, y) : ground(Math.floor((x + 0.5) * scale), Math.floor((y - rises + 0.5) * scale), 0));
          if (!this.stands(x, y + 1)) this.front(canvas, x, y);
          if (!this.stands(x, y - 1)) this.outline(canvas, x, y - rises - 1);
          for (const aside of [x - 1, x + 1]) {
            if (!this.stands(aside, y)) this.outline(canvas, aside, y - rises);
          }
        }
      }
      const drawn = canvas.cut();
      if (drawn) pieces.push({ ...drawn, foot: foot / side });
    }
    return pieces;
  }

  /** Whether the wall fills `cell` and those north of it: its top there would cover ground that shows as the same. */
  private isInside(cell: number): boolean {
    const { land } = this;
    const { beside } = land.around(cell);
    return land.scene.terrain[cell] === this.terrain
      && [cell, ...beside.filter((_, side) => SIDES[side][1] < 0)].every(at => at >= 0 && land.scene.terrain[at] === this.terrain && land.around(at).isPlain);
  }

  /** The pixels of the ground that count to `cell`, with the rows past it where the wall goes on into the dark. */
  private boundsOf(cell: number): { readonly west: number; readonly east: number; readonly north: number; readonly south: number } {
    const { land, rises, land: { scene: { side, cols, rows, terrain } } } = this;
    const [col, row] = [cell % cols, Math.floor(cell / cols)];
    const { x, y } = drawnCentre(col, row);
    // The gaps between the hexagons and the edge of the map count to the cells there.
    const isAtEdge = col === 0 || row === 0 || col === cols - 1 || row === rows - 1;
    const [west, east] = isAtEdge ? [col + CELL_REACH.west, col + CELL_REACH.east] : [x - 0.5, x + 0.5];
    const [north, south] = isAtEdge ? [row + CELL_REACH.north, row + CELL_REACH.south] : [y - HALF_HEIGHT, y + HALF_HEIGHT];
    const goesOn = land.around(cell).beside.some(at => at < 0 || terrain[at] === UNSEEN);
    return { west: Math.floor(west * side), east: Math.ceil(east * side), north: Math.max(0, Math.floor(north * side)), south: Math.ceil(south * side) + (goesOn ? rises : 0) };
  }

  /** Draws the front under a pixel that the wall ends at to the south, with the outline around it. */
  private front(canvas: PieceCanvas, x: number, y: number): void {
    for (let up = 0; up < this.rises; up++) canvas.put(x, y - up, this.frontAt(x, up));
    this.outline(canvas, x, y + 1);
    for (const aside of [x - 1, x + 1]) {
      if (this.stands(aside, y)) continue;
      for (let up = 0; up < this.rises; up++) this.outline(canvas, aside, y - up);
    }
  }

  private outline(canvas: PieceCanvas, x: number, y: number): void {
    if (!this.covers(x, y)) canvas.put(x, y, this.look.outline);
  }

  private edgeAt(x: number, y: number): Rgb {
    const { look: { edge, outline, teeth }, land: { scene: { side } } } = this;
    if (teeth === 0) return edge;
    const { cell, row } = this.groundAt(x, y);
    const band = this.bandAt(cell);
    const along = band ? (alongEdge(band, (x + 0.5) / side, (row + 0.5) / side) + (y - row) / side) * teeth : 0;
    return Math.abs(along - Math.floor(along) - 0.5) < TOOTH / 2 ? edge : outline;
  }

  private frontAt(x: number, up: number): Rgb {
    const { look, scale, rises } = this;
    const height = up * scale;
    if (up === rises - 1) return look.outline;
    if (look.line && Math.floor(height) === LINE_HEIGHT) return look.line;
    const isJoint = Math.floor(height) % COURSE === COURSE - 1 || (x * scale + Math.floor(height / COURSE) * STONE / 2) % STONE < 1;
    return isJoint ? look.joint : look.face;
  }

  /** Whether anything of the wall is drawn over a pixel. */
  private covers(x: number, y: number): boolean {
    for (let down = 0; down <= this.rises; down++) {
      if (this.stands(x, y + down)) return true;
    }
    return false;
  }

  /** Whether the wall stands on a pixel of the ground. */
  private stands(x: number, y: number): boolean {
    return this.footingAt(x, y) !== FOOTING.none;
  }

  private footingAt(x: number, y: number): number {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height + this.rises) return FOOTING.none;
    const at = y * this.width + x;
    if (this.footings[at] === FOOTING.unknown) this.footings[at] = this.newFootingAt(x, y);
    return this.footings[at];
  }

  /** The way through a gate stays free, with all that would be drawn over it. */
  private newFootingAt(x: number, y: number): number {
    const { side } = this.land.scene;
    const { cell, row } = this.groundAt(x, y);
    const band = this.bandAt(cell);
    if (band && this.land.around(cell).isPlain) return FOOTING.inner;
    const outside = band ? outsideOf(band, (x + 0.5) / side, (row + 0.5) / side) : Infinity;
    if (outside > 0) return FOOTING.none;
    if (this.isByGate(cell)) {
      for (let up = 0; up <= this.rises + 1; up++) {
        if (this.isWayAt(x, y - up)) return FOOTING.none;
      }
    }
    return -outside * TILE_SIDE < Math.max(EDGE, this.scale) ? FOOTING.outer : FOOTING.inner;
  }

  /** The cell a pixel goes by and the row it lies on there: past the map its own row, but in the dark the last one seen north of it, so that the wall goes on there as it comes. */
  private groundAt(x: number, y: number): { readonly cell: number; readonly row: number } {
    for (let row = y; row >= Math.max(0, y - this.rises); row--) {
      const cell = row < this.height ? this.land.cellAt(x, row) : -1;
      if (this.isInSight(cell)) return { cell, row: row === this.height - 1 ? y : row };
    }
    return { cell: -1, row: y };
  }

  private isInSight(cell: number): boolean {
    return cell >= 0 && this.land.scene.terrain[cell] !== UNSEEN;
  }

  private isWayAt(x: number, y: number): boolean {
    const terrain = this.land.terrainAt(x, y);
    return terrain !== UNSEEN && this.land.bands?.isWay(terrain) === true;
  }

  private isByGate(cell: number): boolean {
    let is = this.besideGates.get(cell);
    if (is === undefined) {
      is = [cell, ...this.land.around(cell).beside].some(at => at >= 0 && this.land.bands?.isGate(at, this.terrain));
      this.besideGates.set(cell, is);
    }
    return is;
  }

  /** The band of the wall near a cell; null for none, and in the dark. */
  private bandAt(cell: number): Band | null {
    if (!this.isInSight(cell)) return null;
    let band = this.bands.get(cell);
    if (band === undefined) this.bands.set(cell, band = this.land.around(cell).bands.find(({ terrain }) => terrain === this.terrain) ?? null);
    return band;
  }
}

/** Whether the shape of a prop, without its shadow, covers a pixel. */
function shapeOf(standing: Standing, side: number): (x: number, y: number) => boolean {
  const { left, top } = cornerOf(standing, side);
  const { width, height, data } = standing.prop.sprite.pixels;
  return (x, y) => x >= left && y >= top && x < left + width && y < top + height && data[((y - top) * width + x - left) * 4 + 3] === 255;
}

/** What one piece after another is put together on, a pixel at a time, `width` × `height` pixels of the map from its column `left`. */
class PieceCanvas {
  private readonly data: Uint8ClampedArray;
  private top = 0;
  private holes: readonly ((x: number, y: number) => boolean)[] = [];
  private west = Infinity;
  private east = -Infinity;
  private north = Infinity;
  private south = -Infinity;

  constructor(private readonly left: number, private readonly width: number, height: number) {
    this.data = emptyPixels(width, height).data;
  }

  /** Clears it for a piece from the row `top` of the map on, in which every pixel that one of `holes` covers stays empty. */
  start(top: number, holes: readonly ((x: number, y: number) => boolean)[]): void {
    this.data.fill(0);
    this.top = top;
    this.holes = holes;
    [this.west, this.east, this.north, this.south] = [Infinity, -Infinity, Infinity, -Infinity];
  }

  put(x: number, y: number, [r, g, b]: Rgb): void {
    for (const covers of this.holes) {
      if (covers(x, y)) return;
    }
    const at = ((y - this.top) * this.width + x - this.left) * 4;
    this.data[at] = r;
    this.data[at + 1] = g;
    this.data[at + 2] = b;
    this.data[at + 3] = 255;
    if (x < this.west) this.west = x;
    if (x > this.east) this.east = x;
    if (y < this.north) this.north = y;
    if (y > this.south) this.south = y;
  }

  /** The smallest picture with all that was put; null for nothing. */
  cut(): Omit<WallPiece, 'foot'> | null {
    const { west, east, north, south } = this;
    if (west > east) return null;
    const pixels = emptyPixels(east - west + 1, south - north + 1);
    for (let y = north; y <= south; y++) {
      const from = ((y - this.top) * this.width + west - this.left) * 4;
      pixels.data.set(this.data.subarray(from, from + pixels.width * 4), (y - north) * pixels.width * 4);
    }
    return { pixels, left: west, top: north };
  }
}
