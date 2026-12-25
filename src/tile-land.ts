import { CELL_REACH, SIDES, drawnCellAt, drawnCentre, hexDistance, pastSide, type SheetPoint } from './hex-layout.js';
import { SHADES, UNSEEN } from './hex-map.js';
import { Bands, RUNS_OUT, spotAmong, type Band } from './tile-bands.js';
import type { GateLook, LookProp } from './tile-look.js';
import { hash, noise } from './tile-noise.js';
import { TILE_SIDE } from './tile-recipe.js';
import { MARKER_ROOM, Relief, type Reach } from './tile-relief.js';
import type { TileScene } from './tile-scene.js';
import { RIM as SPRITE_RIM, type PropSprite } from './tile-sprite.js';
import { Mason, towersIn, wallReach, type WallPiece } from './tile-wall.js';

/** How far a terrain reaches over a lower one, in cells, and how wide the line between two cells is. */
const OVERLAP = 0.085;
const LINE_WIDTH = 0.035;
/** How far a border wanders, in cells, and how often it turns in one. */
const WARP = 0.26;
const WARP_FREQUENCY = 2.3;
/** Within how far off the middle of a cell the bands that wander do so less, in cells: the middle itself stays on them. */
const STEADY = 0.35;
/** Below this many pixels a cell the lines between the cells would cover the ground, so none are drawn. */
const LEAST_LINED_SIDE = 12;

/** How far from its centre a cell pulls, in cells: short of the hexagons that are not beside its own. */
const PULL = 1.2;
/** The farthest off its cell's centre a pixel is counted, in cells: one in a corner of the picture is past the reach of the pull. */
const FARTHEST = 1;
/** The least share of the pull a cell has anywhere on its border: at a corner, against the two cells it meets there. */
export const CORNER_SHARE = 0.32;
/** Turns the share of the pull one terrain has over another into the distance from the border between them, in cells. */
const PULL_DISTANCE = (PULL ** 2 - 0.25) / 2;

/**
 * How far from its centre a cell pulls faintly, in cells: short of the hexagons past the ones two away. Between two strips no cell that is
 * filled may be nearer, and what shows there has to be the same from the cells of both; anywhere else the faint pull changes nothing.
 */
const FAINT_PULL = 2;
/** How far the land goes on off the grid, in cells from the middle of its last cell. */
const OFF_GRID_PULL = 3;
const FAINT = { share: 0.0005, below: 0.05 } as const;

/** The shade of a cell never seen, past all of {@link SHADES}. */
export const DARK = SHADES.old + 1;

const SALT = { warpX: 1, warpY: 2, teeth: 3, tooth: 4, jitterX: 60, jitterY: 80 } as const;

/** Which hexagon each pixel of a repeating piece of the picture, one cell wide and two rows high, is in. */
interface HexTable {
  /** The hexagon's column and row off the ones of the piece. */
  readonly col: Int8Array;
  readonly row: Int8Array;
  /** 1 on the line between two hexagons. */
  readonly line: Uint8Array;
}

const tables = new Map<number, HexTable>();

function hexTable(side: number): HexTable {
  const known = tables.get(side);
  if (known) return known;
  const count = 2 * side * side;
  const table: HexTable = { col: new Int8Array(count), row: new Int8Array(count), line: new Uint8Array(count) };
  for (let at = 0; at < count; at++) {
    const [i, j] = [at % side, Math.floor(at / side)];
    const { nearest } = nearestHexagons((i + 0.5) / side, (j + 0.5) / side);
    [table.col[at], table.row[at]] = [nearest.col, nearest.row];
    // A line lies on the pixel at whose corner two hexagons meet, so that it is one pixel wide.
    const corner = nearestHexagons(i / side, j / side);
    table.line[at] = side >= LEAST_LINED_SIDE && corner.second.distance - corner.nearest.distance < LINE_WIDTH ? 1 : 0;
  }
  tables.set(side, table);
  return table;
}

interface NearHexagon {
  readonly col: number;
  readonly row: number;
  readonly distance: number;
}

/** The two hexagons nearest to a point of the first column and the first two rows, their cells counted from 0. */
function nearestHexagons(x: number, y: number): { readonly nearest: NearHexagon; readonly second: NearHexagon } {
  const hexagons = [-1, 0, 1, 2].flatMap(row => [-1, 0, 1].map((col): NearHexagon => {
    const centre = drawnCentre(col, row);
    return { col, row, distance: hexDistance(x - centre.x, y - centre.y) };
  }));
  const [nearest, second] = hexagons.sort((a, b) => a.distance - b.distance);
  return { nearest, second };
}

/** What is around one cell. The lists go by {@link SIDES}. */
export interface Surroundings {
  /** The row-major index of the cell; -1 off the grid. */
  readonly beside: readonly number[];
  /** The terrains of the cell and of those around it, the highest first, and of two as high the one with the higher index. */
  readonly kinds: readonly number[];
  /** The index in `kinds` of the cell's own terrain; -1 when that lies in a band. */
  readonly own: number;
  /** The index of its terrain in `kinds`; -1 when that lies in a band, and for a cell never seen or off the grid. */
  readonly kindOf: readonly number[];
  /** Its shade; {@link DARK} for a cell never seen, and -1 off the grid. */
  readonly shades: readonly number[];
  readonly darkest: number;
  /** How deep the cell and those of its land around it are inside that, when they all are as deep; otherwise null. */
  readonly evenDepth: number | null;
  /** The bands of those of `kinds` that lie in one, in the same order, and whether the edges of any of them wander. */
  readonly bands: readonly Band[];
  readonly wanders: boolean;
  /** The others of `kinds`, which fill their cells, in the same order, and the index in `kinds` of the last of them. */
  readonly filling: readonly number[];
  readonly lowest: number;
  /** For a cell of a band that is a strip or has one beside it, unless its own terrain is all around it: the filled cells up to two away, and those just off the grid without a strip; otherwise null. */
  readonly faint: readonly FaintCell[] | null;
  /** Nothing but its own terrain shows in the cell. */
  readonly isPlain: boolean;
  /** Water that moves shows in the cell: it is clear, and a liquid in it has waves or a bank. */
  readonly flows: boolean;
}

/** A cell up to two away from another: how far off that its middle is, in cells, and the index of its terrain in `kinds`; -1 off the grid, where the land goes on. */
interface FaintCell {
  readonly x: number;
  readonly y: number;
  readonly kind: number;
}

/** Where a pixel is among the terrains that meet around it; distances in cells. */
export interface Border {
  /** The terrain it shows. */
  terrain: number;
  /** How far off the higher terrain over it is, a liquid over a liquid left out; infinite for none. */
  lip: number;
  /** How far it is inside its terrain from the lower ones; infinite for none. */
  inside: number;
  /** What `lip` is counted to is a bridge. */
  isUnderBridge: boolean;
  /** It is on the line along the middle of the band it is on. */
  onLine: boolean;
}

/** A prop where it stands: the middle of its foot, in cells. */
export interface Standing {
  readonly prop: PropSprite;
  readonly x: number;
  readonly foot: number;
}

/** How far a prop stands off the even spread, in steps of it. */
const JITTER = 0.5;
/**
 * How the props of a terrain take turns along the spread, so that each of them is spread evenly too: the two fractions that stay furthest from repeating,
 * those of the R2 sequence of Martin Roberts: https://extremelearning.com.au/unreasonable-effectiveness-of-quasirandom-sequences/
 */
const TURN = { x: 0.7548776662, y: 0.5698402910 } as const;
/** The part of its width a prop stands on. */
const FOOTING = 0.72;
/** How far south of a cell's centre a prop put in its middle has its foot at most, in cells. */
const LOWEST_FOOT = 0.3;
/** How far north of the middle of its cell that of a gate in a wall down the map or aslant is, in cells. */
const GATE_LIFT = 0.3;
/** How far north of a cell's centre a prop put above the marker there has its foot, in cells. */
const OVER_MARKER = MARKER_ROOM + 1 / TILE_SIDE;
/** How far what counts to a cell reaches off its centre, to the east and to the north, in cells. */
const REACH = { aside: 1, up: drawnCentre(0, 0).y - CELL_REACH.north };

/** Which of `props` stands at a point of their spread. */
function propAt(props: readonly LookProp[], i: number, j: number): LookProp {
  const chosen = i * TURN.x + j * TURN.y;
  return props.find(({ upTo }) => chosen - Math.floor(chosen) < upTo) ?? props[props.length - 1];
}

/** Where `prop` has its foot when its middle is at `y`, or a little north of it for a high one. */
function middleFoot(prop: PropSprite, y: number): number {
  return y + Math.min(LOWEST_FOOT, prop.height / 2);
}

/** A tower of the wall that is the terrain `wall`. */
export interface Tower extends Standing {
  readonly wall: number;
}

/** How far the evenly spread props and the walls of `scene` are drawn past {@link CELL_REACH} of the cell they stand in, and how far off a changed piece of ground they are drawn that change with it. */
function propReaches({ looks, side, marked }: TileScene): { readonly drawn: Reach; readonly changed: Reach } {
  const props = looks.flatMap(look => [...look.props, ...(look.gate ? Object.values(look.gate) : [])]);
  const width = Math.max(0, ...props.map(prop => prop.width));
  const height = Math.max(0, ...props.map(prop => prop.height));
  // Its shadow and outline, and its place and its size rounded to whole pixels.
  const room = SPRITE_RIM / TILE_SIDE + 1 / side;
  /** From the centre of a cell up to the top of a prop put there, above the marker where there may be one or room is left for it. */
  const top = height + (marked.size > 0 || looks.some(({ layout, gate }) => layout === 'each' || gate) ? OVER_MARKER : -Math.min(LOWEST_FOOT, height / 2));
  const walls = wallReach(looks);
  const drawn = farthest({ side: width / 2, up: Math.max(height / 2, top - REACH.up), down: height / 2 }, walls);
  // The ground under its foot and its middle decides whether a prop stands, and with it whether its cell has one put there.
  const changed = farthest({ side: width / 2 * FOOTING + REACH.aside + width / 2, up: height / 2 + REACH.up + top, down: Math.max(height / 2, REACH.up + LOWEST_FOOT) }, walls);
  return { drawn: widened(drawn, room), changed: widened(changed, room) };
}

function farthest(a: Reach, b: Reach): Reach {
  return { side: Math.max(a.side, b.side), up: Math.max(a.up, b.up), down: Math.max(a.down, b.down) };
}

function widened({ side, up, down }: Reach, by: number): Reach {
  return { side: side + by, up: up + by, down: down + by };
}

/**
 * How the terrains of a scene lie: which one each pixel of the picture shows, the cells of one ground that touch being one
 * piece of land, and where their props stand. A cell never seen counts as none of them.
 */
export class Land {
  /** Where the props that grow stand; null without any. */
  readonly relief: Relief | null;
  /** How far the evenly spread props and the walls are drawn, and change. */
  readonly propReach: ReturnType<typeof propReaches>;
  /** Where the terrains that lie in bands do; null without any. */
  readonly bands: Bands | null;
  private readonly table: HexTable;
  private readonly surroundings: Surroundings[] = [];
  private readonly props: (readonly Standing[])[] = [];
  private readonly towers: (readonly Tower[])[] = [];
  private readonly walls: (readonly WallPiece[])[] = [];
  /** By terrain, null for one that is no wall. */
  private readonly masons: readonly (Mason | null)[];
  /** By the index of a terrain in {@link Surroundings.kinds}: how much its cells pull a pixel, and the distance to its border. */
  private readonly pulls = new Float64Array(TWO_AWAY.length + 1);
  private readonly gaps = new Float64Array(TWO_AWAY.length + 1);
  private readonly found: Border = { terrain: UNSEEN, lip: Infinity, inside: Infinity, isUnderBridge: false, onLine: false };

  constructor(readonly scene: TileScene) {
    this.relief = Relief.of(scene);
    this.bands = Bands.of(scene);
    this.propReach = propReaches(scene);
    this.masons = scene.looks.map((_, terrain) => Mason.of(this, terrain));
    this.table = hexTable(scene.side);
  }

  /** The row-major index of the cell whose centre is nearest to a pixel, or -1 off the map. */
  cellAt(px: number, py: number): number {
    if (px < 0 || py < 0) return -1;
    const { side, cols, rows } = this.scene;
    const piece = this.pieceAt(px, py);
    const col = Math.floor(px / side) + this.table.col[piece];
    const row = 2 * Math.floor(py / (2 * side)) + this.table.row[piece];
    if (col >= 0 && row >= 0 && col < cols && row < rows) return row * cols + col;
    return drawnCellAt(this.scene, { x: (px + 0.5) / side, y: (py + 0.5) / side }) ?? -1;
  }

  /** Whether a pixel is on a line between two cells that shows. */
  onLine(px: number, py: number): boolean {
    return this.scene.gridLines && this.table.line[this.pieceAt(px, py)] === 1;
  }

  /** How the terrains meet at a pixel of `cell`, which is not {@link Surroundings.isPlain}. The result is good until the next call. */
  borderAt(cell: number, px: number, py: number): Border {
    const { bands, wanders, filling } = this.around(cell);
    let warpX = 0;
    let warpY = 0;
    if (wanders || filling.length > 1) {
      const u = px / this.scene.side * WARP_FREQUENCY;
      const v = py / this.scene.side * WARP_FREQUENCY;
      warpX = (noise(u, v, SALT.warpX) - 0.5) * WARP;
      warpY = (noise(u, v, SALT.warpY) - 0.5) * WARP;
    }
    if (bands.length > 0) this.meetBands(cell, px, py, warpX, warpY);
    else this.blend(cell, px, py, warpX, warpY);
    return this.found;
  }

  /** Finds the border at a pixel, `warpX` and `warpY` cells of which it wanders off, with a terrain that lies in a band near. */
  private meetBands(cell: number, px: number, py: number, warpX: number, warpY: number): void {
    const { scene: { side }, found } = this;
    const { bands, wanders } = this.around(cell);
    const x = (px + 0.5) / side;
    const y = (py + 0.5) / side;
    const sway = wanders ? Math.min(1, this.offCentre(cell, px, py) / STEADY) : 0;
    const land = this.blend(cell, px, py, warpX, warpY);
    const { on, far, edge, isBridge, onLine } = spotAmong(bands, land, x, y, warpX * sway, warpY * sway);
    if (on >= 0) {
      const others = found.terrain;
      found.terrain = bands[on].terrain;
      found.lip = Infinity;
      found.inside = Infinity;
      if (land > 0) this.meet(others, edge);
    }
    found.onLine = onLine;
    for (let i = 0; i < bands.length; i++) this.meet(bands[i].terrain, far[i], isBridge[i]);
  }

  /** Counts `other` as `far` off the pixel of the border found so far. */
  private meet(other: number, far: number, isBridge = false): void {
    const { found, scene: { looks } } = this;
    const [here, there] = [looks[found.terrain], looks[other]];
    const isLower = (there.height - here.height || other - found.terrain) < 0;
    if (isLower) found.inside = Math.min(found.inside, far);
    else if (far < found.lip && !(here.liquid && there.liquid)) {
      found.lip = far;
      found.isUnderBridge = isBridge;
    }
  }

  /**
   * Finds the border at a pixel between the terrains that fill their cells, and gives how much they count there: 1 near them, 0 out of
   * reach of them all. Each cell pulls the pixel to its terrain by how near it is, so the notches between cells of one terrain fill up; a
   * higher terrain takes a little more. Out of reach of them all in a cell away from strips it is the lowest.
   */
  private blend(cell: number, px: number, py: number, warpX: number, warpY: number): number {
    const { scene: { looks }, pulls, gaps, found } = this;
    const { kinds, kindOf, own, filling, lowest: last, faint } = this.around(cell);
    found.isUnderBridge = false;
    found.onLine = false;
    if (filling.length === 0 && !faint) return 0;
    if (filling.length === 1 && !faint) {
      found.terrain = filling[0];
      found.lip = Infinity;
      found.inside = Infinity;
      return 1;
    }
    const off = this.offsetOf(cell, px, py);
    const dx = off.x + warpX;
    const dy = off.y + warpY;
    let rest = 0;
    for (let kind = 0; kind < kinds.length; kind++) pulls[kind] = 0;
    if (own >= 0) {
      rest = pull(dx, dy);
      pulls[own] = rest;
    }
    for (let i = 0; i < SIDES.length; i++) {
      if (kindOf[i] < 0) continue;
      const by = pull(dx - SIDES[i][0], dy - SIDES[i][1]);
      pulls[kindOf[i]] += by;
      rest += by;
    }
    let reach = 1;
    if (faint && rest < FAINT.below) {
      let nearest = Infinity;
      for (const { x, y, kind } of faint) {
        nearest = Math.min(nearest, (dx - x) ** 2 + (dy - y) ** 2);
        if (kind < 0) continue;
        const by = pull(dx - x, dy - y, FAINT_PULL) * FAINT.share;
        pulls[kind] += by;
        rest += by;
      }
      reach = Math.min(1, (FAINT_PULL - Math.sqrt(nearest)) / RUNS_OUT);
    }
    if (rest === 0) {
      if (faint) return reach > 0 ? Math.min(reach, this.landOffGrid((px + 0.5) / this.scene.side, (py + 0.5) / this.scene.side)) : 0;
      found.terrain = filling[filling.length - 1];
      found.lip = Infinity;
      found.inside = Infinity;
      return 1;
    }
    const teeth = OVERLAP + (hash(px >> 1, py >> 1, SALT.teeth) - 0.5) * 0.07 + (hash(px, py, SALT.tooth) - 0.5) * 0.03;

    // From the highest down, each terrain stands against all the lower ones; the lowest takes what is left.
    let top = 0;
    for (; top < last; top++) {
      gaps[top] = (1 - 2 * pulls[top] / rest) * PULL_DISTANCE - teeth;
      if (gaps[top] < 0) break;
      rest -= pulls[top];
    }
    const { liquid } = looks[kinds[top]];
    found.terrain = kinds[top];
    found.inside = top < last && rest > pulls[top] ? -gaps[top] : Infinity;
    found.lip = Infinity;
    for (let kind = 0; kind < top; kind++) {
      if (!(liquid && looks[kinds[kind]].liquid)) found.lip = Math.min(found.lip, gaps[kind]);
    }
    return reach;
  }

  /** Finds the border at a point off the grid that no land on it reaches between the two lands nearest to it, and gives how much they count there. */
  private landOffGrid(x: number, y: number): number {
    const { scene: { cols, rows, ground, looks }, found } = this;
    let [land, near, other, next] = [UNSEEN, Infinity, UNSEEN, Infinity];
    for (let row = Math.max(0, Math.floor(y - OFF_GRID_PULL)); row < Math.min(rows, y + OFF_GRID_PULL); row++) {
      for (let col = Math.max(0, Math.floor(x - OFF_GRID_PULL - 1)); col < Math.min(cols, x + OFF_GRID_PULL); col++) {
        const at = row * cols + col;
        if (ground[at] === UNSEEN || looks[ground[at]].band) continue;
        const centre = this.centreOf(at);
        const far = Math.hypot(centre.x - x, centre.y - y);
        if (far < near) {
          if (ground[at] !== land) [other, next] = [land, near];
          [land, near] = [ground[at], far];
        } else if (ground[at] !== land && far < next) [other, next] = [ground[at], far];
      }
    }
    if (near >= OFF_GRID_PULL) return 0;
    found.terrain = land;
    found.lip = Infinity;
    found.inside = Infinity;
    if (other !== UNSEEN) this.meet(other, (next - near) / 2);
    return Math.min(1, (OFF_GRID_PULL - near) / RUNS_OUT);
  }

  /**
   * The share of the pull on a pixel of `cell` that the cells around it whose shade is from `least` to `most` have: 0 away
   * from all of them, and at least {@link CORNER_SHARE} where the nearest of them begins. Darker ones do not count.
   */
  shareOfShade(cell: number, px: number, py: number, least: number, most: number): number {
    const { shades } = this.around(cell);
    const { x: dx, y: dy } = this.offsetOf(cell, px, py);
    let lighter = pull(dx, dy);
    let darker = 0;
    for (let i = 0; i < SIDES.length; i++) {
      if (shades[i] < 0 || shades[i] > most) continue;
      const by = pull(dx - SIDES[i][0], dy - SIDES[i][1]);
      if (shades[i] >= least) darker += by;
      else lighter += by;
    }
    return darker / (darker + lighter);
  }

  /** How deep inside `terrain` a pixel of `cell` is, in cells: between the depths of the cells of that terrain around it, each counted by its pull. */
  depthAt(cell: number, terrain: number, px: number, py: number): number {
    const { beside, evenDepth } = this.around(cell);
    const { land } = this.scene;
    if (evenDepth !== null && land[cell] === terrain) return evenDepth;
    const { x: dx, y: dy } = this.offsetOf(cell, px, py);
    let [pulled, deep] = [0, 0];
    if (land[cell] === terrain) {
      pulled = pull(dx, dy);
      deep = pulled * this.depthOf(cell);
    }
    for (let i = 0; i < SIDES.length; i++) {
      if (beside[i] < 0 || land[beside[i]] !== terrain) continue;
      const by = pull(dx - SIDES[i][0], dy - SIDES[i][1]);
      pulled += by;
      deep += by * this.depthOf(beside[i]);
    }
    return pulled > 0 ? deep / pulled : 0;
  }

  /**
   * The evenly spread props whose middle is in `cell`. A terrain's props are spread evenly over the whole picture, across the borders of
   * its cells, and only those that fit on it stand; a cell where none of its props fits has one in the middle. One to a cell each stands above the middle. Of the
   * cells of one look that touch, the first has one even without a point of the spread in it, or with a marker in the way, so that they are not all bare.
   */
  propsOf(cell: number): readonly Standing[] {
    return this.props[cell] ??= this.standingOn(cell);
  }

  /** The towers of all the walls in `cell`. */
  towersOf(cell: number): readonly Tower[] {
    return this.towers[cell] ??= this.wallsNear(cell).flatMap(wall => towersIn(this, cell, wall).map(tower => ({ ...tower, wall })));
  }

  /** The walls in `cell`, in pieces from north to south. */
  wallsOf(cell: number): readonly WallPiece[] {
    return this.walls[cell] ??= this.wallsNear(cell).flatMap(wall => {
      const beside = (cells: readonly number[]) => [...new Set(cells.flatMap(at => [at, ...this.around(at).beside]))].filter(at => at >= 0 && this.scene.terrain[at] !== UNSEEN);
      const gates = beside([cell]).filter(at => this.scene.looks[this.scene.terrain[at]].gate).flatMap(at => this.propsOf(at));
      // A tower beside a road can stand a whole cell off the one it counts to.
      return this.masons[wall]?.piecesIn(cell, [...gates, ...beside(beside([cell])).flatMap(at => this.towersOf(at).filter(tower => tower.wall === wall))]) ?? [];
    });
  }

  private wallsNear(cell: number): number[] {
    return this.around(cell).bands.filter(({ look }) => look.wall).map(({ terrain }) => terrain);
  }

  around(cell: number): Surroundings {
    return this.surroundings[cell] ??= this.surroundingsOf(cell);
  }

  /** How far a pixel of `cell` is from its centre, in cells. */
  offCentre(cell: number, px: number, py: number): number {
    const { x, y } = this.offsetOf(cell, px, py);
    return Math.sqrt(x * x + y * y);
  }

  /** Where a pixel of `cell` is off its centre, in cells, no more than {@link FARTHEST}. */
  private offsetOf(cell: number, px: number, py: number): SheetPoint {
    const { side } = this.scene;
    const centre = this.centreOf(cell);
    const x = (px + 0.5) / side - centre.x;
    const y = (py + 0.5) / side - centre.y;
    const far = x * x + y * y;
    if (far <= FARTHEST ** 2) return { x, y };
    const share = FARTHEST / Math.sqrt(far);
    return { x: x * share, y: y * share };
  }

  /** The index in {@link table} of a pixel. */
  private pieceAt(px: number, py: number): number {
    const { side } = this.scene;
    return (py % (2 * side)) * side + px % side;
  }

  /** The terrain whose ground a pixel shows; {@link UNSEEN} in the dark and off the grid. */
  terrainAt(px: number, py: number): number {
    const cell = this.cellAt(px, py);
    return cell < 0 || this.scene.terrain[cell] === UNSEEN ? UNSEEN : this.shownIn(cell, px, py);
  }

  /** The terrain whose ground a pixel of `cell`, one ever seen, shows. */
  shownIn(cell: number, px: number, py: number): number {
    return this.around(cell).isPlain ? this.scene.ground[cell] : this.borderAt(cell, px, py).terrain;
  }

  private standingOn(cell: number): readonly Standing[] {
    const { looks, terrain } = this.scene;
    const { props, layout, gate } = looks[terrain[cell]];
    if (gate && this.bands) return [this.gateIn(cell, gate, this.bands)];
    if (layout === 'each' && props.length > 0) return [this.putAbove(cell)];
    const spread = this.spreadOn(cell);
    if (spread.length > 0 || props.length === 0) return spread;
    // Of the cells of one look that touch, one has none of them before it on any side.
    return this.around(cell).beside.some(at => at >= 0 && at < cell && terrain[at] === terrain[cell]) ? [] : [this.putOn(cell)];
  }

  /** A prop put in the middle of `cell`; where a marker is there, above it, or under it where it does not fit there. */
  private putOn(cell: number): Standing {
    const above = this.putAbove(cell);
    return this.scene.marked.has(cell) && this.fits(above, cell) ? above : { ...above, foot: middleFoot(above.prop, this.centreOf(cell).y) };
  }

  /** What stands in a cell of a gate: its front before the walls that come there, the other pictures about the middle. */
  private gateIn(cell: number, gate: GateLook, bands: Bands): Standing {
    const { lie, aside, front } = bands.gateIn(cell);
    const prop = gate[lie];
    const { x, y } = this.centreOf(cell);
    return { prop, x: x + aside, foot: y + (prop === gate.across ? front : prop.height / 2 - GATE_LIFT) };
  }

  /** A prop put where it is just above the marker in `cell`, there or not. */
  private putAbove(cell: number): Standing {
    const { looks, terrain, cols } = this.scene;
    const { x, y } = this.centreOf(cell);
    return { prop: propAt(looks[terrain[cell]].props, cell % cols, Math.floor(cell / cols)), x, foot: y - OVER_MARKER };
  }

  private spreadOn(cell: number): readonly Standing[] {
    const { scene: { side, looks, terrain, marked } } = this;
    const { spacing, props, layout } = looks[terrain[cell]];
    const inRows = layout === 'rows';
    if (props.length === 0) return [];
    const centre = this.centreOf(cell);
    const spread: Standing[] = [];
    const near = (middle: number, half: number) => [Math.floor((middle - half) / spacing - 1), Math.ceil((middle + half) / spacing + 1)];
    const [north, south] = near(centre.y, REACH.up);
    const [west, east] = near(centre.x, REACH.aside);
    for (let j = north; j <= south; j++) {
      for (let i = west; i <= east; i++) {
        const x = (i + (inRows ? 0 : (j & 1) / 2 + (hash(i, j, SALT.jitterX) - 0.5) * JITTER)) * spacing;
        const y = (j + (inRows ? 0 : (hash(i, j, SALT.jitterY) - 0.5) * JITTER)) * spacing;
        if (this.cellAt(Math.floor(x * side), Math.floor(y * side)) !== cell) continue;
        const prop = propAt(props, i, j);
        spread.push({ prop, x, foot: y + prop.height / 2 });
      }
    }
    const fitting = spread.filter(prop => this.fits(prop, cell));
    if (fitting.length > 0 || spread.length === 0 || marked.has(cell)) return fitting;
    const { prop } = spread[0];
    return [{ prop, x: centre.x, foot: middleFoot(prop, centre.y) }].filter(prop => this.fits(prop, cell));
  }

  /** Whether the foot and the middle of a prop of `cell` are on the ground the cell shows, away from the markers. */
  private fits(standing: Standing, cell: number): boolean {
    if (this.coversMarker(standing, cell)) return false;
    const { prop: { width, height }, x, foot } = standing;
    const { side, ground } = this.scene;
    const middle = foot - height / 2;
    const on = (atX: number, atY: number) => this.terrainAt(Math.floor(atX * side), Math.floor(atY * side)) === ground[cell];
    const half = width / 2 * FOOTING;
    return on(x, middle) && on(x - half, foot) && on(x + half, foot);
  }

  /** Whether a prop of `cell` reaches over a marker. */
  coversMarker({ prop: { width, height }, x, foot }: Standing, cell: number): boolean {
    const { marked } = this.scene;
    return marked.size > 0 && [cell, ...this.around(cell).beside].some(at => {
      if (!marked.has(at)) return false;
      const centre = this.centreOf(at);
      return Math.abs(centre.x - x) < width / 2 + MARKER_ROOM && Math.abs(centre.y - foot + height / 2) < height / 2 + MARKER_ROOM;
    });
  }

  private depthOf(cell: number): number {
    return this.relief?.depthOf(cell) ?? 0;
  }

  private centreOf(cell: number): SheetPoint {
    const { cols } = this.scene;
    return drawnCentre(cell % cols, Math.floor(cell / cols));
  }

  /** The cells up to two away from the one in a column and a row that are filled with their terrain, and those just off the grid that no strip goes on in, of none: how far off its middle theirs is. */
  private filledAround(col: number, row: number): { readonly x: number; readonly y: number; readonly terrain: number | null }[] {
    const { cols, rows, ground, looks } = this.scene;
    return TWO_AWAY.flatMap((steps): { x: number; y: number; terrain: number | null }[] => {
      const [c, r] = steps.reduce(([atCol, atRow], side) => pastSide(atCol, atRow, side), [col, row] as readonly [number, number]);
      const [x, y] = [0, 1].map(axis => steps.reduce((sum, side) => sum + SIDES[side][axis], 0));
      if (c < 0 || r < 0 || c >= cols || r >= rows) return this.bands?.isBareOffGrid(c, r) ? [{ x, y, terrain: null }] : [];
      const terrain = ground[r * cols + c];
      return terrain === UNSEEN || looks[terrain].band ? [] : [{ x, y, terrain }];
    });
  }

  private surroundingsOf(cell: number): Surroundings {
    const { cols, rows, ground: terrain, shade, looks } = this.scene;
    const col = cell % cols;
    const row = Math.floor(cell / cols);
    const beside = SIDES.map((_, side) => {
      const [c, r] = pastSide(col, row, side);
      return c >= 0 && r >= 0 && c < cols && r < rows ? r * cols + c : -1;
    });
    const terrains = beside.map(at => (at < 0 ? UNSEEN : terrain[at]));
    const highestFirst = (some: readonly number[]) => [...new Set(some)].sort((a, b) => looks[b].height - looks[a].height || b - a);
    const near = highestFirst([terrain[cell], ...terrains.filter(other => other !== UNSEEN)]);
    const shades = beside.map((at, i) => (at < 0 ? -1 : terrains[i] === UNSEEN ? DARK : shade[at]));
    const bands = this.bands?.near(cell, near) ?? [];
    const isSolid = terrains.every(other => other === terrain[cell]);
    const isByStrip = !isSolid && looks[terrain[cell]]?.band && bands.some(({ look }) => look.isStrip);
    const faint = isByStrip ? this.filledAround(col, row) : null;
    const kinds = faint ? highestFirst([...near, ...faint.flatMap(({ terrain: other }) => other ?? [])]) : near;
    const filling = kinds.filter(kind => !looks[kind].band);
    const indexOf = (other: number) => (filling.includes(other) ? kinds.indexOf(other) : -1);
    const isBanked = (at: number) => kinds.slice(0, at).some(higher => !looks[higher].liquid);
    return {
      beside,
      kinds,
      own: indexOf(terrain[cell]),
      kindOf: terrains.map(indexOf),
      shades,
      darkest: Math.max(...shades),
      evenDepth: beside.every((at, i) => terrains[i] !== terrain[cell] || this.depthOf(at) === this.depthOf(cell)) ? this.depthOf(cell) : null,
      bands,
      wanders: bands.some(({ look }) => look.wanders),
      filling,
      lowest: kinds.indexOf(filling[filling.length - 1]),
      faint: faint && faint.map(({ x, y, terrain: other }) => ({ x, y, kind: other === null ? -1 : kinds.indexOf(other) })),
      isPlain: kinds.length === 1 && !faint?.length,
      flows: shade[cell] === SHADES.now && kinds.some((kind, at) => looks[kind].flows || (looks[kind].liquid && isBanked(at))),
    };
  }
}

/** The steps from a cell to those one and two away. */
const TWO_AWAY = SIDES.flatMap((_, side) => [[side], [side, side], [side, (side + 1) % SIDES.length]]);

/** How much a cell pulls a point `dx`, `dy` off its centre, from 1 there down to 0 at `within`. */
function pull(dx: number, dy: number, within = PULL): number {
  const left = 1 - (dx * dx + dy * dy) / (within * within);
  return left > 0 ? left * left : 0;
}
