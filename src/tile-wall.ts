import { CELL_REACH, HALF_HEIGHT, SIDES, centerAt, centerIn, colIn, extentOf, rowIn } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { farthest, type Reach } from './tile-box.js';
import { TOWER_FOOT, alongEdge, outsideOf, type Band } from './tile-bands.js';
import type { Land, Standing } from './tile-land.js';
import { hideLight, type Light } from './tile-lights.js';
import type { TileLook, WallLook } from './tile-look.js';
import { BLACK, emptyPixels, layOver, type Pixels, type Rgb } from './tile-pixels.js';
import { CELL_SIDE, type TileFence } from './tile-recipe.js';
import { PAGE_PLACES, Pages, indexInPage } from './tile-pages.js';
import type { Picture } from './tile-sprite.js';
import { remembered } from './tile-values.js';

/** How many rows of the ground a piece of a wall stands on: everything on those rows is in front of all the pieces north of it, and behind those south of it. */
const PIECE_ROWS = 4;
/** How wide the edge along the top of a wall is, in pixels at {@link CELL_SIDE} a cell, and the share of a battlement and the gap after it that is the battlement. */
const EDGE = 1.7;
const TOOTH = 0.58;
/** The joints of the front: how high a course of stones is, how wide a stone, and at which height the line along the front is. */
const COURSE = 3;
const STONE = 6;
const LINE_HEIGHT = 3;

/** A part of a wall as it is drawn on the map: its upper left pixel, and the row its foot is on, in cells. */
export interface WallPiece extends Picture {
  readonly left: number;
  readonly top: number;
  readonly foot: number;
}

/** The farthest off the middle of its cell a tower stands, across the map and down it, in cells. */
const FARTHEST_TOWER = 1.45;
/** How far {@link CELL_REACH} goes on at least from the middle of a cell, across and down, in cells. */
const LEAST_REACH = { aside: 0.5, down: CELL_REACH.south - centerAt(0, 0).y } as const;

/** How far the walls of `looks` are drawn past {@link CELL_REACH} of the cell they are in, in cells. */
export function wallReach(looks: readonly TileLook[]): Reach {
  return farthest(looks.flatMap(({ band }): Reach[] => {
    if (!band?.wall) return [];
    const { rises, tower } = band.wall;
    // An outline on either side, and one more pixel for what is rounded.
    const wall = { side: 2 / CELL_SIDE, up: (rises + 2) / CELL_SIDE, down: 2 / CELL_SIDE };
    if (!tower) return [wall];
    const below = FARTHEST_TOWER - LEAST_REACH.down + band.half + TOWER_FOOT;
    return [wall, { side: FARTHEST_TOWER - LEAST_REACH.aside + tower.width / 2, up: tower.height + FARTHEST_TOWER - LEAST_REACH.down - band.half - TOWER_FOOT, down: below }];
  }));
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
/** How many pages of them are kept of a wall: more than a map has that is painted as a whole. */
const MOST_PAGES = 512;
/** The pixels one of which is not of the wall where its top has its edge: a little further off than {@link EDGE}, all around. */
const PAST_EDGE = [[2, 0], [2, 1], [1, 2], [0, 2], [-1, 2], [-2, 1], [-2, 0], [-2, -1], [-1, -2], [0, -2], [1, -2], [2, -1]] as const;

/**
 * Draws the wall that is one terrain of a map. A pixel of the ground that is of the wall stands up as high as the wall: its top is drawn
 * that much further north, and its front below that where the wall ends to the south.
 */
export class Mason {
  private readonly scale: number;
  private readonly rises: number;
  /** The {@link FOOTING} of the pixels of the map, and of the rows south of it that a wall can stand on and still show. */
  private readonly footings: Pages<Uint8Array>;

  /** The one for `terrain` of `land`; null for one that is no wall. */
  static of(land: Land, terrain: number): Mason | null {
    const wall = land.scene.looks[terrain].band?.wall;
    return wall ? new Mason(land, terrain, wall) : null;
  }

  private constructor(private readonly land: Land, private readonly terrain: number, private readonly look: WallLook) {
    this.scale = CELL_SIDE / land.scene.side;
    this.rises = Math.max(1, Math.round(look.rises / this.scale));
    this.footings = new Pages(MOST_PAGES, () => new Uint8Array(PAGE_PLACES));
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
          if (this.look.fence) {
            this.fenceAt(canvas, x, y, this.look.fence);
            continue;
          }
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
      if (drawn) pieces.push({ pixels: drawn.pixels, left: drawn.left, top: drawn.top, foot: foot / side });
    }
    return pieces;
  }

  /** Whether the wall fills `cell` and those north of it: its top there would cover ground that shows as the same. */
  private isInside(cell: number): boolean {
    const { land } = this;
    const { beside } = land.around(cell);
    return land.scene.ground[cell] === this.terrain
      && [cell, ...beside.filter((_, side) => SIDES[side][1] < 0)].every(at => at >= 0 && land.scene.ground[at] === this.terrain && land.around(at).isPlain);
  }

  /** The pixels of the ground that count to `cell`, with the rows past it where the wall goes on into the dark. */
  private boundsOf(cell: number): { readonly west: number; readonly east: number; readonly north: number; readonly south: number } {
    const { land, rises, land: { part, scene: { side, terrain } } } = this;
    const [col, row] = [colIn(part, cell), rowIn(part, cell)];
    const { x, y } = centerIn(part, cell);
    const ends = extentOf(part);
    // The gaps between the hexagons and the edge of the map count to the cells there.
    const isAtEdge = col === ends.west || row === ends.north || col === ends.east || row === ends.south;
    const [west, east] = isAtEdge ? [col + CELL_REACH.west, col + CELL_REACH.east] : [x - 0.5, x + 0.5];
    const [north, south] = isAtEdge ? [row + CELL_REACH.north, row + CELL_REACH.south] : [y - HALF_HEIGHT, y + HALF_HEIGHT];
    const goesOn = land.around(cell).beside.some(at => at < 0 || terrain[at] === UNSEEN);
    return { west: Math.floor(west * side), east: Math.ceil(east * side), north: Math.max(land.picture.top, Math.floor(north * side)), south: Math.ceil(south * side) + (goesOn ? rises : 0) };
  }

  /** Draws what stands on a pixel of a fence: a post, or the rails between two and the shadow under them. */
  private fenceAt(canvas: PieceCanvas, x: number, y: number, { posts, rails }: TileFence): void {
    const { look, rises } = this;
    if (!this.isOnLine(x, y)) return;
    if (this.isPost(x, y, posts)) {
      for (let up = 0; up < rises; up++) canvas.put(x, y - up, look.face);
      return;
    }
    if (!this.stands(x, y + 1)) canvas.put(x, y, BLACK, 0.2);
    for (let rail = 1; rail <= rails; rail++) {
      const up = Math.round(rail * (rises - 1) / rails);
      // Down the map the rails of one stretch run over the posts north of it, which are to be seen all the same.
      const isBehind = Array.from({ length: up }, (_, i) => y - i - 1).some(north => this.isOnLine(x, north) && this.isPost(x, north, posts));
      if (!isBehind) canvas.put(x, y - up, look.edge);
    }
  }

  /** Whether a pixel is on the line of a fence, which runs around what several cells of it enclose. */
  private isOnLine(x: number, y: number): boolean {
    return this.stands(x, y) && !(this.stands(x, y - 1) && this.stands(x, y + 1) && this.stands(x - 1, y) && this.stands(x + 1, y));
  }

  /** Whether a fence is no more than one post, in the middle of its cell: as wide as two pixels, since four of them meet there. */
  private isLonePost({ courses }: Band): boolean {
    return this.look.fence !== null && courses.every(({ reach: [aside, down] }) => aside + down === 0);
  }

  /** Whether a post stands on a pixel of the line of a fence: at its ends, and evenly along a run across the map, or along one aslant or down it; there only every other one, since each covers the line behind it. */
  private isPost(x: number, y: number, apart: number): boolean {
    const beside = [-1, 0, 1].map(down => [-1, 0, 1].filter(aside => (aside !== 0 || down !== 0) && this.stands(x + aside, y + down)).length);
    if (beside[0] + beside[1] + beside[2] < 2) return true;
    const band = this.bandAt(this.groundAt(x, y).cell);
    if (band && this.isLonePost(band)) return true;
    const isSteep = beside[0] > 0 && beside[2] > 0;
    const isUpright = this.stands(x, y - 1) && this.stands(x, y + 1);
    return (isSteep ? y : x) % (Math.max(2, Math.round(apart / this.scale)) * (isUpright ? 2 : 1)) === 0;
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
    const { left, top, right, bottom } = this.land.picture;
    if (x < left || y < top || x >= right || y >= bottom + this.rises) return FOOTING.none;
    const page = this.footings.at(x, y);
    const at = indexInPage(x, y);
    if (page[at] === FOOTING.unknown) page[at] = this.newFootingAt(x, y);
    return page[at];
  }

  /** The way through a gate stays free, with all that would be drawn over it. */
  private newFootingAt(x: number, y: number): number {
    const { side } = this.land.scene;
    const { cell, row } = this.groundAt(x, y);
    const band = this.bandAt(cell);
    if (band && this.land.around(cell).isPlain) return FOOTING.inner;
    // Of two pixels as far from the line of a thin one only one counts.
    const off = this.look.fence ? 0.5 + 1e-6 : 0.5;
    const room = band && this.isLonePost(band) ? 0.5 / side : 0;
    const outside = band ? outsideOf(band, (x + off) / side, (row + off) / side) - room : Infinity;
    if (outside > 0) return FOOTING.none;
    if (this.isByWayThrough(cell)) {
      for (let up = 0; up <= this.rises + 1; up++) {
        if (this.isWayAt(x, y - up)) return FOOTING.none;
      }
    }
    return -outside * CELL_SIDE < Math.max(EDGE, this.scale) ? FOOTING.outer : FOOTING.inner;
  }

  /** The cell a pixel goes by and the row it lies on there: past the map its own row, but in the dark the last one seen north of it, so that the wall goes on there as it comes. */
  private groundAt(x: number, y: number): { readonly cell: number; readonly row: number } {
    const { top, bottom } = this.land.picture;
    for (let row = y; row >= Math.max(top, y - this.rises); row--) {
      const cell = row < bottom ? this.land.cellAt(x, row) : -1;
      if (this.isInSight(cell)) return { cell, row: row === bottom - 1 ? y : row };
    }
    return { cell: -1, row: y };
  }

  private isInSight(cell: number): boolean {
    return cell >= 0 && this.land.scene.terrain[cell] !== UNSEEN;
  }

  private isWayAt(x: number, y: number): boolean {
    const terrain = this.land.terrainAt(x, y);
    return (terrain !== UNSEEN && this.land.bands?.isWay(terrain) === true) || this.land.isOnClimb(x, y);
  }

  /** Whether a way goes through the wall in a cell or in one beside it: at a gate without a building, or under a narrow one. */
  private readonly isByWayThrough = remembered(cell => [cell, ...this.land.around(cell).beside].some(at => this.isInSight(at) && (this.land.bands?.isGate(at, this.terrain) || this.isNarrowGate(at))));

  private isNarrowGate(cell: number): boolean {
    const { terrain, looks } = this.land.scene;
    const { gate, band } = looks[terrain[cell]];
    return gate !== null && band?.covers === false;
  }

  /** The band of the wall near a cell; null for none, and in the dark. */
  private bandAt(cell: number): Band | null {
    return this.isInSight(cell) ? this.bandNear(cell) : null;
  }

  private readonly bandNear = remembered(cell => this.land.around(cell).bands.find(({ terrain }) => terrain === this.terrain) ?? null);
}

/** Whether the shape of a prop, without its shadow, covers a pixel. */
function shapeOf(standing: Standing, side: number): (x: number, y: number) => boolean {
  const { left, top } = cornerOf(standing, side);
  const { width, height, data } = standing.prop.sprite.pixels;
  return (x, y) => x >= left && y >= top && x < left + width && y < top + height && data[((y - top) * width + x - left) * 4 + 3] === 255;
}

/** What one piece after another is put together on, a pixel at a time, `width` × `height` pixels of the map from its column `left`. */
export class PieceCanvas {
  private readonly drawn: Pixels;
  /** What shines, as large; null until something does. */
  private lit: Pixels | null = null;
  private isLit = false;
  protected top = 0;
  private holes: readonly ((x: number, y: number) => boolean)[] = [];
  private west = Infinity;
  private east = -Infinity;
  private north = Infinity;
  private south = -Infinity;

  constructor(private readonly left: number, private readonly width: number, height: number) {
    this.drawn = emptyPixels(width, height);
  }

  /** Clears it for a piece from the row `top` of the map on, in which every pixel that one of `holes` covers stays empty. */
  start(top: number, holes: readonly ((x: number, y: number) => boolean)[] = []): void {
    this.drawn.data.fill(0);
    if (this.isLit) this.lit?.data.fill(0);
    this.isLit = false;
    this.top = top;
    this.holes = holes;
    [this.west, this.east, this.north, this.south] = [Infinity, -Infinity, Infinity, -Infinity];
  }

  /** Paints a pixel, which hides `share` of what was put there before. */
  put(x: number, y: number, color: Rgb, share = 1, light: Light | null = null): void {
    for (const covers of this.holes) {
      if (covers(x, y)) return;
    }
    const at = this.indexOf(x, y);
    layOver(this.drawn, at, color, share);
    if (this.lit && this.isLit) hideLight(this.lit, at, share);
    if (light) {
      layOver(this.lit ??= emptyPixels(this.drawn.width, this.drawn.height), at, light.color, light.strength * share);
      this.isLit = true;
    }
    if (x < this.west) this.west = x;
    if (x > this.east) this.east = x;
    if (y < this.north) this.north = y;
    if (y > this.south) this.south = y;
  }

  /** Whether anything was put at a pixel. */
  protected has(x: number, y: number): boolean {
    return this.drawn.data[this.indexOf(x, y) * 4 + 3] > 0;
  }

  protected indexOf(x: number, y: number): number {
    return (y - this.top) * this.width + x - this.left;
  }

  /** The smallest picture with all that was put, and what of it shines; null for nothing. */
  cut(): { readonly pixels: Pixels; readonly lit: Pixels | null; readonly left: number; readonly top: number } | null {
    const { west, east, north, south } = this;
    if (west > east) return null;
    const cut = ({ data }: Pixels) => {
      const pixels = emptyPixels(east - west + 1, south - north + 1);
      for (let y = north; y <= south; y++) {
        const from = this.indexOf(west, y) * 4;
        pixels.data.set(data.subarray(from, from + pixels.width * 4), (y - north) * pixels.width * 4);
      }
      return pixels;
    };
    return { pixels: cut(this.drawn), lit: this.isLit && this.lit ? cut(this.lit) : null, left: west, top: north };
  }
}
