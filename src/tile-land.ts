import { HOLD_ROOM, LONGEST_STRETCH } from './bridge-cells.js';
import { mayClimb } from './climb-cells.js';
import { PIECES_REACH, PIECES_ROOM } from './climb-pieces.js';
import { WAYS_ROOM } from './climb-ways.js';
import { SIDES, besideIn, cellIn, cellsIn, centerAt, centerIn, colIn, hexDistance, numberIn, pastSide, placeOf, rowIn, type MapPart, type MapPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { REACH, pointsAround } from './tile-around.js';
import { boxOfStanding, farthest, farthestAlong, type Box, type Reach } from './tile-box.js';
import { BAND_REACH, Bands, RUNS_OUT, outsideOf, spotAmong, type Band, type Course } from './tile-bands.js';
import { BRIDGE_REACH, Bridges } from './tile-bridge.js';
import { City } from './tile-city.js';
import { Climbs } from './tile-climb.js';
import { isCrossing, type GateLook, type LookProp, type TileLook } from './tile-look.js';
import { hash, noise } from './tile-noise.js';
import { alongPlanks, deckOf, offDeck, type Deck } from './tile-planks.js';
import { CELL_SIDE } from './tile-recipe.js';
import { Plots, plotsReach } from './tile-plots.js';
import { MARKER_ROOM, Relief } from './tile-relief.js';
import { wholeBox, type HexScene } from './hex-scene.js';
import { skyOf, type Sky } from './tile-sky.js';
import { Spill } from './tile-spill.js';
import { RIM as SPRITE_RIM, lightReach, type PropSprite } from './tile-sprite.js';
import { chosen, clamp, remembered } from './tile-values.js';
import { Mason, towersIn, wallReach, type WallPiece } from './tile-wall.js';

/** How far a terrain reaches over a lower one, in cells, and how wide the line between two cells is. */
const OVERLAP = 0.085;
const LINE_WIDTH = 0.035;
/** How far a border wanders, in cells, and how often it turns in one. */
const WARP = 0.26;
const WARP_FREQUENCY = 2.3;
/** How far around a point the ground there goes by the cells, past how the bands run in them. */
const GROUND_ROOM = 3;
/** How many cells around a part of the map the picture of a bridge goes by: all of a stretch that is drawn there, and past that which way the bridge goes on from a hold, or where the shore runs. */
export const BRIDGE_ROOM = Math.ceil(farthestAlong(BRIDGE_REACH)) + 1 + LONGEST_STRETCH + Math.max(HOLD_ROOM, 1 + BAND_REACH + GROUND_ROOM);
const NO_WARP: MapPoint = { x: 0, y: 0 };
/** Within how far off the middle of a cell the bands that wander do so less, in cells: the middle itself stays on them. */
const STEADY = 0.35;
/** How far past the planks of a strip its edges wander as much as ever again, in cells: along them they are even. */
const EVENED = 0.3;
/** From how far off where a bridge comes to a way the edges of that wander, and how much further off as much as ever, in cells. */
const AT_BRIDGE = { even: 0.3, evened: 0.5 } as const;
/** How far off the ways through a cell the planks fill what is between them where those part, in cells. */
const PLANK_FILL = 0.25;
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
/** Within how far off its middle, in cells, a cell keeps its own terrain from what those around it spill, and by how much more with each cell nearer to it. */
const KEPT = { within: 0.42, by: 3 } as const;
/** How near a fence no house of a city stands, in cells. */
const FENCE_ROOM = 0.1;

const SALT = { warpX: 1, warpY: 2, teeth: 3, tooth: 4, jitterX: 60, jitterY: 80 } as const;

/** Which hexagon each pixel of a repeating piece of the picture, one cell wide and two rows high, is in. */
interface HexTable {
  /** The hexagon's column and row off the ones of the piece. */
  readonly col: Int8Array;
  readonly row: Int8Array;
  /** 1 on the line between two hexagons. */
  readonly line: Uint8Array;
}

const hexTable = remembered((side): HexTable => {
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
  return table;
});

/** By the pixels of a part of the picture of `part`, row by row, `side` of them a cell: the number of the cell whose centre is nearest, or -1 off it. */
export function cellsOfPixels(part: MapPart, side: number, { left, top, right, bottom }: Box): Int32Array {
  const { col, row } = hexTable(side);
  const cells = new Int32Array((right - left) * (bottom - top));
  for (let py = top, at = 0; py < bottom; py++) {
    const line = (py % (2 * side)) * side;
    const pair = 2 * Math.floor(py / (2 * side));
    for (let px = left; px < right; px++, at++) {
      const piece = line + px % side;
      const cell = numberIn(part, Math.floor(px / side) + col[piece], pair + row[piece]);
      cells[at] = cell < 0 && px >= 0 && py >= 0 ? cellIn(part, { x: (px + 0.5) / side, y: (py + 0.5) / side }) : cell;
    }
  }
  return cells;
}

interface NearHexagon {
  readonly col: number;
  readonly row: number;
  readonly distance: number;
}

/** The two hexagons nearest to a point of the first column and the first two rows, their cells counted from 0. */
function nearestHexagons(x: number, y: number): { readonly nearest: NearHexagon; readonly second: NearHexagon } {
  const hexagons = [-1, 0, 1, 2].flatMap(row => [-1, 0, 1].map((col): NearHexagon => {
    const centre = centerAt(col, row);
    return { col, row, distance: hexDistance(x - centre.x, y - centre.y) };
  }));
  const [nearest, second] = hexagons.sort((a, b) => a.distance - b.distance);
  return { nearest, second };
}

/** What is around one cell. The lists go by {@link SIDES}. */
export interface Surroundings {
  /** The scene that it is so in. */
  readonly on: HexScene;
  /** The middle of the cell. */
  readonly centre: MapPoint;
  /** The row-major index of the cell; -1 off the grid. */
  readonly beside: readonly number[];
  /** The terrains of the cell and of those around it, and what goes on under them, the highest first, and of two as high the one with the higher index. */
  readonly kinds: readonly number[];
  /** The index in `kinds` of the terrain that fills the cell; -1 when that lies in a band. */
  readonly own: number;
  /** The index in `kinds` of the terrain that fills it; -1 when that lies in a band, and for a cell never seen or off the grid. */
  readonly kindOf: readonly number[];
  /** 1 for a cell never seen, 0 for one seen, and -1 off the grid. */
  readonly dark: readonly number[];
  readonly isByDark: boolean;
  /** How deep the cell and those of its land around it are inside that, when they all are as deep; otherwise null. */
  readonly evenDepth: number | null;
  /** The bands of those of `kinds` that lie in one, in the same order, and whether the edges of any of them wander. */
  readonly bands: readonly Band[];
  /** Those of them that cover the ground they lie on. */
  readonly solid: readonly Band[];
  readonly wanders: boolean;
  /** Those of `kinds` that fill cells, in the same order, and the index in `kinds` of the last of them. */
  readonly filling: readonly number[];
  readonly lowest: number;
  /** The indexes in `kinds` of those that spill over the land beside them, in the same order. */
  readonly spilling: readonly number[];
  /** For a cell of a band that is a strip or has one beside it, unless its own terrain is all around it: the filled cells up to two away, and those just off the grid without a strip; otherwise null. */
  readonly faint: readonly FaintCell[] | null;
  /** Nothing but its own terrain shows in the cell. */
  readonly isPlain: boolean;
  /** Water that moves shows in the cell: a liquid in it has waves or a bank. */
  readonly flows: boolean;
}

/** What is the same in all cells of one terrain that has no band and is all around them. */
type Shown = Omit<Surroundings, 'centre' | 'beside' | 'evenDepth'>;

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
  /** How far along the planks it is on it is, in cells; null off them. */
  onPlanks: number | null;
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
const OVER_MARKER = MARKER_ROOM + 1 / CELL_SIDE;

/** How many steps around a cell all has to be bare by a bridge for it to keep something there: a wide land with few trees is not bare for want of one in a cell. */
const BARE_REACH = 3;

/** How many times as large what a cell has to itself has to be before not every cell has it. */
const LEAST_APART = 2;

/** Which of `props` stands at a point of their spread. */
function propAt(props: readonly LookProp[], i: number, j: number): LookProp {
  const at = i * TURN.x + j * TURN.y;
  return chosen(props, at - Math.floor(at));
}

/** Where `prop` has its foot when its middle is at `y`, or a little north of it for a high one. */
function middleFoot(prop: PropSprite, y: number): number {
  return y + Math.min(LOWEST_FOOT, prop.height / 2);
}

/** What still stands in a cell beside the ways that climb and the bridges, and where that is nothing, what can stay in the way of a bridge; null for nothing. */
interface Left {
  readonly standing: readonly Standing[];
  readonly last: Standing | null;
}

/** A tower of the wall that is the terrain `wall`. */
export interface Tower extends Standing {
  readonly wall: number;
}

/** How far the evenly spread props and the walls of `scene` are drawn past {@link CELL_REACH} of the cell they stand in, and how far off a changed piece of ground they are drawn that change with it. */
function propReaches({ looks, side, view, marked }: HexScene): { readonly drawn: Reach; readonly changed: Reach } {
  const props = looks.flatMap(({ props, gate, plots }) => [...props, ...(gate ? Object.values(gate) : []), ...(plots?.pictures ?? [])]);
  // What stands along plots can stand in a cell beside its own.
  const beside = looks.some(({ plots }) => plots) ? 1 : 0;
  const towers = looks.flatMap(({ band }) => band?.wall?.tower ?? []);
  const width = Math.max(0, ...props.map(prop => prop.width));
  const height = Math.max(0, ...props.map(prop => prop.height));
  // Its shadow and outline, its light, and its place and its size rounded to whole pixels.
  const room = SPRITE_RIM / CELL_SIDE + lightReach([...props, ...towers]) + 1 / side;
  /** From the centre of a cell up to the top of a prop put there, above the marker where there may be one or room is left for it. */
  const top = height + (marked.size > 0 || looks.some(({ layout, gate }) => layout === 'each' || gate) ? OVER_MARKER : -Math.min(LOWEST_FOOT, height / 2));
  const walls = wallReach(looks);
  /** How far off a cell can be that has what another would have to itself, see {@link Land.hasOwn}, and past that one that keeps something by a bridge where another is bare. */
  const apart = plotsReach(looks) + (view.grows < LEAST_APART ? 0 : view.grows) + (props.length > 0 && looks.some(isCrossing) ? BARE_REACH : 0);
  const withWalls = (reach: Reach): Reach => {
    const { side, up, down } = farthest([reach, walls]);
    return { side: side + room, up: up + room, down: down + room };
  };
  return {
    drawn: withWalls({ side: beside + width / 2, up: beside + Math.max(height / 2, top - REACH.up), down: beside + height / 2 }),
    // The ground under its foot and its middle decides whether a prop stands, and with it whether its cell has one put there.
    changed: withWalls({ side: width / 2 * FOOTING + REACH.aside + width / 2 + apart, up: height / 2 + REACH.up + top + apart, down: Math.max(height / 2, REACH.up + LOWEST_FOOT) + apart }),
  };
}

/**
 * How the terrains of a scene lie: which one each pixel of the picture shows, the cells of one ground that touch being one
 * piece of land, and where their props stand. A cell never seen counts as none of them.
 */
export class Land {
  /** The ways and waters that climb; null without any. */
  readonly climbs: Climbs | null;
  /** The scene as its ground and its mountains have it, with those in the cells of what climbs. All else goes by {@link scene}. */
  readonly risen: HexScene;
  /** Where the props that grow stand; null without any. */
  readonly relief: Relief | null;
  /** How far the evenly spread props and the walls are drawn, and change. */
  readonly propReach: ReturnType<typeof propReaches>;
  /** Where the terrains that lie in bands do; null without any. */
  readonly bands: Bands | null;
  /** What floats over the terrains; null for nothing. */
  readonly sky: Sky | null;
  /** The houses of the cities; null without any. */
  readonly city: City | null;
  /** The plots of homes; null without any. */
  readonly plots: Plots | null;
  /** The bridges; null without any. */
  readonly bridges: Bridges | null;
  private readonly table: HexTable;
  private readonly hasFence: boolean;
  /** Which part of the map it is of. */
  readonly part: MapPart;
  /** What its picture lies in, in pixels. */
  readonly picture: Box;
  private readonly surroundings: Surroundings[] = [];
  /** By terrain: what shows in each of its cells that has nothing else around it. */
  private readonly alike: Shown[] = [];
  /** The {@link around} of a cell as it is on the map. */
  private readonly aroundOnMap: (cell: number) => Surroundings;
  private readonly props: (readonly Standing[])[] = [];
  private readonly left: Left[] = [];
  private readonly towers: (readonly Tower[])[] = [];
  private readonly walls: (readonly WallPiece[])[] = [];
  /** By terrain, null for one that is no wall. */
  private readonly masons: readonly (Mason | null)[];
  /** By terrain, null for one that does not spill. */
  private readonly spills: readonly (Spill | null)[];
  /** By the index of a terrain in {@link Surroundings.kinds}: how much its cells pull a pixel, and the distance to its border. */
  private readonly pulls = new Float64Array(TWO_AWAY.length + 1);
  private readonly pullsOnLobe = new Float64Array(TWO_AWAY.length + 1);
  private readonly gaps = new Float64Array(TWO_AWAY.length + 1);
  private readonly warp = { x: 0, y: 0 };
  private readonly decks = new Map<Course, Deck | null>();
  private readonly decksNear = new Map<Surroundings, readonly Deck[]>();
  private readonly found: Border = { terrain: UNSEEN, lip: Infinity, inside: Infinity, isUnderBridge: false, onLine: false, onPlanks: null };

  constructor(readonly scene: HexScene) {
    this.part = placeOf(scene);
    this.picture = wholeBox(scene);
    this.bands = Bands.of(scene);
    this.climbs = Climbs.of(scene, this.bands, this);
    this.risen = this.climbs?.risen ?? scene;
    this.aroundOnMap = this.climbs ? remembered(cell => this.surroundingsOf(cell, scene, [])) : cell => this.around(cell);
    this.relief = Relief.of(this.risen, this.climbs);
    this.sky = skyOf(scene);
    this.propReach = propReaches(scene);
    this.masons = scene.looks.map((_, terrain) => Mason.of(this, terrain));
    this.spills = scene.looks.map(({ spill }, terrain) => spill && new Spill(spill, scene, (x, y) => this.farFrom(terrain, x, y)));
    this.table = hexTable(scene.side);
    this.hasFence = scene.looks.some(({ band }) => band?.wall?.fence);
    this.plots = Plots.of(this);
    this.city = City.of(this);
    this.bridges = Bridges.of(this);
  }

  /** How many cells around a part of the map its picture goes by at most. */
  get room(): number {
    const { propReach: { changed }, relief, city, sky, scene: { looks } } = this;
    // What stands beside a bridge goes by all that goes by.
    const bridges = looks.some(isCrossing) ? BRIDGE_ROOM : 0;
    const [lines, climbing] = mayClimb(this.scene) ? [WAYS_ROOM, farthestAlong(PIECES_REACH) + PIECES_ROOM] : [0, 0];
    return Math.ceil(Math.max(farthestAlong(changed) + Math.max(Math.max(BAND_REACH, lines) + GROUND_ROOM, bridges), climbing, relief?.room ?? 0, city ? city.room + Math.max(lines, bridges) : 0, sky?.room ?? 0));
  }

  /** The row-major index of the cell whose centre is nearest to a pixel, or -1 off the map. */
  cellAt(px: number, py: number): number {
    if (px < 0 || py < 0) return -1;
    const { part, scene: { side }, table } = this;
    const piece = this.pieceAt(px, py);
    const cell = numberIn(part, Math.floor(px / side) + table.col[piece], 2 * Math.floor(py / (2 * side)) + table.row[piece]);
    return cell < 0 ? cellIn(part, { x: (px + 0.5) / side, y: (py + 0.5) / side }) : cell;
  }

  /** {@link cellAt} of all the pixels of a part of the picture, row by row. */
  cellsOf(box: Box): Int32Array {
    return cellsOfPixels(this.part, this.scene.side, box);
  }

  /** Whether a pixel is on a line between two cells that shows. */
  onLine(px: number, py: number): boolean {
    return this.scene.gridLines && this.table.line[this.pieceAt(px, py)] === 1;
  }

  /** How the terrains meet at a pixel of `cell`, which is not {@link Surroundings.isPlain}. The result is good until the next call. */
  borderAt(cell: number, px: number, py: number): Border {
    const near = this.around(cell);
    const { solid, wanders, filling } = near;
    const { x: warpX, y: warpY } = wanders || filling.length > 1 ? this.warpAt(px, py) : NO_WARP;
    if (solid.length > 0) this.meetBands(cell, near, px, py, warpX, warpY);
    else if (this.landAt(near, px, py, warpX, warpY) === 0) this.findOnly(this.risen.under[cell]);
    return this.found;
  }

  /** How far the borders at a pixel wander, in cells. The result is good until the next call. */
  private warpAt(px: number, py: number): MapPoint {
    const u = px / this.scene.side * WARP_FREQUENCY;
    const v = py / this.scene.side * WARP_FREQUENCY;
    this.warp.x = (noise(u, v, SALT.warpX) - 0.5) * WARP;
    this.warp.y = (noise(u, v, SALT.warpY) - 0.5) * WARP;
    return this.warp;
  }

  /** Finds the border at a pixel of `cell`, `warpX` and `warpY` cells of which it wanders off, with a terrain that lies in a band near. */
  private meetBands(cell: number, near: Surroundings, px: number, py: number, warpX: number, warpY: number): void {
    const { scene: { side, looks }, found } = this;
    const { solid: bands, wanders } = near;
    const x = (px + 0.5) / side;
    const y = (py + 0.5) / side;
    const sway = wanders ? Math.min(1, lengthOf(this.offsetOf(near, px, py)) / STEADY) * this.evenedAt(cell, x, y) : 0;
    // Before all that goes into `found`: looking for water to lay them over does too.
    let decks = this.decksNear.get(near);
    if (!decks) this.decksNear.set(near, decks = bands.flatMap(band => (band.look.planks ? this.decksOf(band) : [])));
    const offPlanks = decks.reduce((least, deck) => Math.min(least, offDeck(deck, x, y)), Infinity);
    const land = this.landAt(near, px, py, warpX, warpY);
    const beside = found.terrain;
    const { on, far, edge, isBridge, onLine } = spotAmong(bands, land, x, y, warpX * sway, warpY * sway, clamp(offPlanks / EVENED, 0, 1));
    /** What is spilled over the edges of a band: what lies beside it, over a road. */
    const spillOn = ({ terrain }: Band) => (land > 0 && this.bands?.isWay(terrain) && !looks[terrain].liquid ? this.spills[beside] : null);
    /** How far inside what a band shows of itself a point is that is `deep` in it. */
    const shownIn = (band: Band, deep: number) => spillOn(band)?.outOnWay(x, y, deep, band.look.half) ?? deep;
    const inside = on < 0 ? -Infinity : shownIn(bands[on], edge);
    const isShown = on >= 0 && (inside > 0 || !spillOn(bands[on]));
    found.onLine = onLine && isShown;
    found.onPlanks = isShown && offPlanks < PLANK_FILL ? alongPlanks(decks.filter(({ terrain }) => terrain === bands[on].terrain), x, y) : null;
    if (isShown) {
      this.findOnly(bands[on].terrain);
      if (land > 0) this.meet(beside, inside);
    } else if (on >= 0) this.meet(bands[on].terrain, -inside);
    for (let i = 0; i < bands.length; i++) this.meet(bands[i].terrain, isShown ? far[i] : -shownIn(bands[i], -far[i]), isBridge[i]);
  }

  /** How much of their wandering the edges of the bands have at a point of `cell`, in cells: none where a bridge comes to them, whose own are even. */
  private evenedAt(cell: number, x: number, y: number): number {
    const landings = this.bands!.landingsNear(cell);
    if (landings.length === 0) return 1;
    const far = landings.reduce((least, [atX, atY]) => Math.min(least, lengthOf({ x: x - atX, y: y - atY })), Infinity);
    return clamp((far - AT_BRIDGE.even) / AT_BRIDGE.evened, 0, 1);
  }

  /** The planks of a band wherever it goes over water. */
  private decksOf({ terrain, look: { half }, courses }: Band): readonly Deck[] {
    return courses.flatMap(course => {
      if (!course.isBridge) return [];
      let deck = this.decks.get(course);
      if (deck === undefined) this.decks.set(course, deck = deckOf(course, terrain, half, (x, y) => this.isWaterAt(x, y)));
      return deck ?? [];
    });
  }

  /** Whether there is water at a point, in cells, under what goes over it. */
  private isWaterAt(x: number, y: number): boolean {
    const { side, ground, looks } = this.scene;
    const [px, py] = [Math.floor(x * side), Math.floor(y * side)];
    const cell = this.cellAt(px, py);
    if (cell < 0 || ground[cell] === UNSEEN) return false;
    const near = this.aroundOnMap(cell);
    if (near.solid.some(band => looks[band.terrain].liquid && outsideOf(band, x, y) < 0)) return true;
    const { x: warpX, y: warpY } = this.warpAt(px, py);
    return this.landAt(near, px, py, warpX, warpY) > 0 && looks[this.found.terrain].liquid;
  }

  /** Notes `terrain` as what the pixel shows, with no border near. */
  private findOnly(terrain: number): void {
    const { found } = this;
    found.terrain = terrain;
    found.lip = Infinity;
    found.inside = Infinity;
  }

  /** Counts `other` as `far` off the pixel of the border found so far. */
  private meet(other: number, far: number, isBridge = false): void {
    const { found, scene: { looks } } = this;
    if (other === found.terrain) return;
    const [here, there] = [looks[found.terrain], looks[other]];
    const higher = here.band?.wall || there.band?.wall ? there.height - here.height : there.rank - here.rank;
    const isLower = (higher || other - found.terrain) < 0;
    if (isLower) found.inside = Math.min(found.inside, far);
    else if (far < found.lip && !(here.liquid && there.liquid)) {
      found.lip = far;
      found.isUnderBridge = isBridge;
    }
  }

  /** Finds the border at a pixel between the terrains that fill their cells, with what they spill over each other, and gives how much they count there. */
  private landAt(near: Surroundings, px: number, py: number, warpX: number, warpY: number): number {
    const land = this.blend(near, px, py, warpX, warpY);
    const { filling, spilling } = near;
    if (land > 0 && spilling.length > 0 && filling.length > 1 && !this.scene.looks[this.found.terrain].liquid) this.spillOver(near, px, py, warpX, warpY);
    return land;
  }

  /** Lays what the terrains around a cell spill on the border {@link blend} found at a pixel: the highest of them over the others, and none over a liquid. */
  private spillOver(near: Surroundings, px: number, py: number, warpX: number, warpY: number): void {
    const { scene: { side }, pulls, found } = this;
    const { kinds, spilling } = near;
    const under = found.terrain;
    const { x, y } = this.offsetOf(near, px, py);
    const off = Math.sqrt((x + warpX) ** 2 + (y + warpY) ** 2);
    const outOf = (kind: number) => this.spills[kinds[kind]]!.outAt((px + 0.5) / side, (py + 0.5) / side, this.farIn(near, kind, pulls, off));
    for (const kind of spilling) {
      if (kinds[kind] !== under) continue;
      // Its border is where what it spills ends, or the shore.
      found.inside = Math.min(Math.max(found.inside, -outOf(kind)), this.shoreFrom(near, px, py));
    }
    let nearest = Infinity;
    for (const kind of spilling) {
      if (kinds[kind] === under) return;
      const out = outOf(kind);
      if (out < 0) {
        this.findOnly(kinds[kind]);
        found.lip = nearest;
        this.meet(under, Math.min(-out, this.shoreFrom(near, px, py)));
        return;
      }
      nearest = Math.min(nearest, out);
      this.meet(kinds[kind], out);
    }
  }

  /** How far a pixel of a cell on land is from the liquids around it by its {@link pulls}, in cells; infinite without any. */
  private shoreFrom({ kinds }: Surroundings, px: number, py: number): number {
    const { scene: { looks }, pulls } = this;
    let [all, wet] = [0, 0];
    for (let i = 0; i < kinds.length; i++) {
      all += pulls[i];
      if (looks[kinds[i]].liquid) wet += pulls[i];
    }
    return wet === 0 ? Infinity : (1 - 2 * wet / all) * PULL_DISTANCE + teethAt(px, py);
  }

  /** How far a pixel of a cell, `off` its middle and pulled by `pulls`, is from the terrain at `kind` of those around it, in cells; less than 0 in it. */
  private farIn({ kinds, own }: Surroundings, kind: number, pulls: Float64Array, off: number): number {
    if (pulls[kind] === 0) return Infinity;
    let others = 0;
    for (let i = 0; i < kinds.length; i++) if (i !== kind) others += pulls[i];
    // Exact on the way from the middle of one cell to that of the next, where the simpler distance of `blend` hardly grows past half of it.
    const [away, near] = [Math.sqrt(others), Math.sqrt(pulls[kind])];
    const by = (away - near) / (away + near);
    const far = 4 * PULL_DISTANCE * by / (1 + Math.sqrt(1 + 8 * PULL_DISTANCE * by * by));
    return kind === own ? far : Math.max(far, (KEPT.within - off) * KEPT.by);
  }

  /** How far a point, in cells, is from `terrain`: {@link farIn} for one anywhere. */
  private farFrom(terrain: number, x: number, y: number): number {
    const { picture: { left, top, right, bottom }, risen: { side, ground } } = this;
    const [px, py] = [clamp(Math.floor(x * side), left, right - 1), clamp(Math.floor(y * side), top, bottom - 1)];
    const cell = this.cellAt(px, py);
    if (ground[cell] === UNSEEN) return Infinity;
    const near = this.around(cell);
    const kind = near.kinds.indexOf(terrain);
    if (kind < 0) return Infinity;
    const [off, warp] = [this.offsetOf(near, px, py), this.warpAt(px, py)];
    const [dx, dy] = [off.x + warp.x, off.y + warp.y];
    this.pullOn(near, dx, dy, this.pullsOnLobe);
    return this.farIn(near, kind, this.pullsOnLobe, Math.sqrt(dx * dx + dy * dy));
  }

  /** Puts how much the cells of each of the terrains around a cell pull a point `dx`, `dy` off its middle in `pulls`, and gives how much they all do. */
  private pullOn({ kinds, kindOf, own }: Surroundings, dx: number, dy: number, pulls: Float64Array): number {
    let all = 0;
    for (let kind = 0; kind < kinds.length; kind++) pulls[kind] = 0;
    if (own >= 0) {
      all = pull(dx, dy);
      pulls[own] = all;
    }
    for (let i = 0; i < SIDES.length; i++) {
      if (kindOf[i] < 0) continue;
      const by = pull(dx - SIDES[i][0], dy - SIDES[i][1]);
      pulls[kindOf[i]] += by;
      all += by;
    }
    return all;
  }

  /**
   * Finds the border at a pixel between the terrains that fill their cells, and gives how much they count there: 1 near them, 0 out of
   * reach of them all. Each cell pulls the pixel to its terrain by how near it is, so the notches between cells of one terrain fill up; a
   * higher terrain takes a little more. Out of reach of them all in a cell away from strips it is the lowest.
   */
  private blend(near: Surroundings, px: number, py: number, warpX: number, warpY: number): number {
    const { scene: { looks }, pulls, gaps, found } = this;
    const { kinds, filling, lowest: last, faint } = near;
    found.isUnderBridge = false;
    found.onLine = false;
    found.onPlanks = null;
    if (filling.length === 0 && !faint) return 0;
    if (filling.length === 1 && !faint) {
      this.findOnly(filling[0]);
      return 1;
    }
    const off = this.offsetOf(near, px, py);
    const dx = off.x + warpX;
    const dy = off.y + warpY;
    let rest = this.pullOn(near, dx, dy, pulls);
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
      if (faint) return reach > 0 ? Math.min(reach, this.landOffGrid(near.on, (px + 0.5) / this.scene.side, (py + 0.5) / this.scene.side)) : 0;
      this.findOnly(filling[filling.length - 1]);
      return 1;
    }
    const teeth = teethAt(px, py);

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

  /** Finds the border at a point off the grid that no land on it reaches between the two lands of a scene nearest to it, and gives how much they count there. */
  private landOffGrid({ ground, looks }: HexScene, x: number, y: number): number {
    const { part } = this;
    let [land, near, other, next] = [UNSEEN, Infinity, UNSEEN, Infinity];
    for (const at of cellsIn(part, { west: x - OFF_GRID_PULL - 1, north: y - OFF_GRID_PULL, east: x + OFF_GRID_PULL, south: y + OFF_GRID_PULL })) {
      if (ground[at] === UNSEEN || looks[ground[at]].band) continue;
      const centre = centerIn(part, at);
      const far = Math.hypot(centre.x - x, centre.y - y);
      if (far < near) {
        if (ground[at] !== land) [other, next] = [land, near];
        [land, near] = [ground[at], far];
      } else if (ground[at] !== land && far < next) [other, next] = [ground[at], far];
    }
    if (near >= OFF_GRID_PULL) return 0;
    this.findOnly(land);
    if (other !== UNSEEN) this.meet(other, (next - near) / 2);
    return Math.min(1, (OFF_GRID_PULL - near) / RUNS_OUT);
  }

  /**
   * The share of the pull on a pixel of `cell` that those of the cells around it have that `counts` has a 1 for, by {@link SIDES}: 0 away
   * from all of them, and at least {@link CORNER_SHARE} where the nearest of them begins. The others have a 0; one with less does not pull.
   */
  shareOf(cell: number, px: number, py: number, counts: readonly number[]): number {
    const { x: dx, y: dy } = this.offsetOf(this.around(cell), px, py);
    let others = pull(dx, dy);
    let counted = 0;
    for (let i = 0; i < SIDES.length; i++) {
      if (counts[i] < 0) continue;
      const by = pull(dx - SIDES[i][0], dy - SIDES[i][1]);
      if (counts[i] > 0) counted += by;
      else others += by;
    }
    return counted / (counted + others);
  }

  /** How deep inside `terrain` a pixel of `cell` is, in cells: between the depths of the cells of that terrain around it, each counted by its pull. */
  depthAt(cell: number, terrain: number, px: number, py: number): number {
    const near = this.around(cell);
    const { beside, evenDepth } = near;
    const { land } = this.risen;
    if (evenDepth !== null && land[cell] === terrain) return evenDepth;
    const { x: dx, y: dy } = this.offsetOf(near, px, py);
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
   * cells of one look that touch, the first has one even without a point of the spread in it, or with a marker in the way, so that they are not all bare;
   * by a bridge the first that can keep one does where all of them would be.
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
    return this.surroundings[cell] ??= this.surroundingsOf(cell, this.risen, this.alike);
  }

  /** How far a pixel of `cell` is from its centre, in cells. */
  offCenter(cell: number, px: number, py: number): number {
    return lengthOf(this.offsetOf(this.around(cell), px, py));
  }

  /** Where a pixel of a cell is off its centre, in cells, no more than {@link FARTHEST}. */
  private offsetOf({ centre }: Surroundings, px: number, py: number): MapPoint {
    const { side } = this.scene;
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

  /** The terrain whose ground a pixel shows, a mountain's where a way or a water climbs; {@link UNSEEN} in the dark and off the grid. */
  terrainAt(px: number, py: number): number {
    const cell = this.cellAt(px, py);
    return cell < 0 || this.scene.terrain[cell] === UNSEEN ? UNSEEN : this.shownIn(cell, px, py);
  }

  /** Whether a pixel shows water; none in the dark and off the grid. */
  showsWater(px: number, py: number): boolean {
    const terrain = this.terrainAt(px, py);
    return terrain !== UNSEEN && this.scene.looks[terrain].liquid;
  }

  /** Whether a pixel of a cell ever seen is one of those along the middle of a way that its markings are on. */
  isMarked(px: number, py: number): boolean {
    const cell = this.cellAt(px, py);
    return !this.around(cell).isPlain && this.borderAt(cell, px, py).onLine;
  }

  /** Whether a way that climbs runs over a pixel. */
  isOnClimb(px: number, py: number): boolean {
    const { climbs, scene: { side } } = this;
    return climbs !== null && climbs.isWayAt({ x: (px + 0.5) / side, y: (py + 0.5) / side });
  }

  /** Whether a way that climbs, or what is drawn along it, takes a pixel. */
  isByClimb(px: number, py: number): boolean {
    const { climbs, scene: { side } } = this;
    return climbs !== null && climbs.isByWay({ x: (px + 0.5) / side, y: (py + 0.5) / side });
  }

  /** What somebody with their feet at a point of the ground, in cells, is on that is over that: a bridge, or a way that climbs by where in the order from north to south it comes; null for neither. */
  wayAt(point: MapPoint): number | 'bridge' | null {
    return this.bridges?.carries(point) ? 'bridge' : this.climbs?.orderAt(point) ?? null;
  }

  /** Whether a fence runs over a pixel or right beside it. */
  isByFence(px: number, py: number): boolean {
    if (!this.hasFence) return false;
    const cell = this.cellAt(px, py);
    if (cell < 0 || this.scene.terrain[cell] === UNSEEN) return false;
    const { bands, solid } = this.around(cell);
    return bands.length > solid.length && bands.some(band => band.look.wall?.fence && outsideOf(band, (px + 0.5) / this.scene.side, (py + 0.5) / this.scene.side) < FENCE_ROOM);
  }

  /** The terrain whose ground a pixel of `cell`, one ever seen, shows. */
  shownIn(cell: number, px: number, py: number): number {
    return this.around(cell).isPlain ? this.risen.ground[cell] : this.borderAt(cell, px, py).terrain;
  }

  /** Whether what a cell has all to itself stands there. Far away it takes the room of several cells: of those of one look in a square as large the one nearest to its middle has it. */
  hasOwn(cell: number): boolean {
    const { part, risen: { terrain, view: { grows } } } = this;
    if (grows < LEAST_APART) return true;
    const squareOf = ({ x, y }: MapPoint) => [Math.floor(x / grows), Math.floor(y / grows)];
    const [col, row] = squareOf(centerIn(part, cell));
    const offMiddle = (at: number) => {
      const centre = centerIn(part, at);
      const [atCol, atRow] = squareOf(centre);
      return atCol === col && atRow === row ? Math.hypot(centre.x - (col + 0.5) * grows, centre.y - (row + 0.5) * grows) : Infinity;
    };
    const others = cellsIn(part, { west: col * grows - 2, north: row * grows - 2, east: (col + 1) * grows, south: (row + 1) * grows }).filter(at => at !== cell && terrain[at] === terrain[cell]);
    return others.every(at => offMiddle(at) > offMiddle(cell) || (offMiddle(at) === offMiddle(cell) && at > cell));
  }

  private standingOn(cell: number): readonly Standing[] {
    const { climbs, bands, bridges, risen: { looks, terrain } } = this;
    const { gate, band } = looks[terrain[cell]];
    if (gate && bands) return [this.gateIn(cell, gate, bands)];
    if (!climbs && !bridges) return this.standingByGround(cell);
    const { standing, last } = this.leftOf(cell);
    // A road is told by its strip, whatever lies on it.
    return last && !band?.isStrip && this.keepsLast(cell) ? [last] : standing;
  }

  /** Whether a cell with a {@link Left.last} keeps it, so that a town or a forest is still to be told: all cells {@link alikeNear} are bare too, and none of them before it can keep one. */
  private keepsLast(cell: number): boolean {
    for (const at of this.alikeNear(cell)) {
      const { standing, last } = this.leftOf(at);
      if (standing.length > 0 || (last && at < cell)) return false;
    }
    return true;
  }

  /** The cells of one look with `cell` up to {@link BARE_REACH} steps from it over such cells, the nearest first. */
  private *alikeNear(cell: number): Generator<number, void> {
    const { terrain } = this.risen;
    const found = new Set([cell]);
    let ring: readonly number[] = [cell];
    for (let step = 0; step < BARE_REACH; step++) {
      ring = ring.flatMap(from => this.around(from).beside).filter(at => at >= 0 && terrain[at] === terrain[cell] && !found.has(at) && found.add(at));
      yield* ring;
    }
  }

  private leftOf(cell: number): Left {
    return this.left[cell] ??= this.leftBesideWays(cell);
  }

  /** The {@link Left} of a cell. One that would lose all that stands there has one further up, if that has room. */
  private leftBesideWays(cell: number): Left {
    const { climbs, bridges } = this;
    const isOffWays = ({ x, foot: y }: Standing) => !climbs?.covers({ x, y }) && !climbs?.isByWay({ x, y });
    const isOffBridges = (one: Standing) => !bridges?.isIn(boxOfStanding(one));
    const byGround = this.standingByGround(cell);
    if (!climbs && !byGround.some(one => bridges?.mayBeIn(boxOfStanding(one)))) return { standing: byGround, last: null };
    const offWays = byGround.filter(isOffWays);
    const free = offWays.filter(isOffBridges);
    if (free.length > 0 || byGround.length === 0) return { standing: free, last: null };
    const above = this.putAbove(cell);
    if (!isOffWays(above)) return { standing: [], last: offWays[0] ?? null };
    if (this.fits(above, cell) && isOffBridges(above)) return { standing: [above], last: null };
    return { standing: [], last: offWays[0] ?? (bridges?.mayBeIn(boxOfStanding(above)) && !this.coversMarker(above, cell) ? above : null) };
  }

  /** The props of a cell by the ground there alone. */
  private standingByGround(cell: number): readonly Standing[] {
    const { looks, terrain } = this.risen;
    const { props, layout, plots } = looks[terrain[cell]];
    if (plots) return this.plots!.standingBy(cell);
    if (layout === 'each' && props.length > 0) return this.hasOwn(cell) ? [this.putAbove(cell)] : [];
    const spread = this.spreadOn(cell);
    if (spread.length > 0 || props.length === 0) return spread;
    // Of the cells of one look that touch, one has none of them before it on any side.
    return this.around(cell).beside.some(at => at >= 0 && at < cell && terrain[at] === terrain[cell]) ? [] : [this.putOn(cell)];
  }

  /** A prop put in the middle of `cell`; where a marker is there, above it, or under it where it does not fit there. */
  private putOn(cell: number): Standing {
    const above = this.putAbove(cell);
    return this.scene.marked.has(cell) && this.fits(above, cell) ? above : { ...above, foot: middleFoot(above.prop, centerIn(this.part, cell).y) };
  }

  /** What stands in a cell of a gate: its front before the walls that come there, the other pictures about the middle. */
  private gateIn(cell: number, gate: GateLook, bands: Bands): Standing {
    const { lie, aside, front } = bands.gateIn(cell);
    const prop = gate[lie];
    const { x, y } = centerIn(this.part, cell);
    return { prop, x: x + aside, foot: y + (prop === gate.across ? front : prop.height / 2 - GATE_LIFT) };
  }

  /** A prop put where it is just above the marker in `cell`, there or not. */
  private putAbove(cell: number): Standing {
    const { part, risen: { looks, terrain } } = this;
    const { x, y } = centerIn(part, cell);
    return { prop: propAt(looks[terrain[cell]].props, colIn(part, cell), rowIn(part, cell)), x, foot: y - OVER_MARKER };
  }

  private spreadOn(cell: number): readonly Standing[] {
    const { looks, terrain, marked } = this.risen;
    const spread = this.spreadIn(cell, looks[terrain[cell]]);
    const fitting = spread.filter(prop => this.fits(prop, cell));
    if (fitting.length > 0 || spread.length === 0 || marked.has(cell)) return fitting;
    const { prop } = spread[0];
    const centre = centerIn(this.part, cell);
    return [{ prop, x: centre.x, foot: middleFoot(prop, centre.y) }].filter(prop => this.fits(prop, cell));
  }

  /** The evenly spread props of `look` whose middle is in `cell`, whatever is there. */
  spreadIn(cell: number, { spacing, props, layout }: TileLook): readonly Standing[] {
    const { side } = this.risen;
    const inRows = layout === 'rows';
    if (props.length === 0) return [];
    const off = (chance: number) => (inRows ? 0 : (chance - 0.5) * JITTER);
    return pointsAround(centerIn(this.part, cell), [spacing, spacing], (i, j) => ({
      x: (i + (inRows ? 0 : (j & 1) / 2 + off(hash(i, j, SALT.jitterX)))) * spacing,
      y: (j + off(hash(i, j, SALT.jitterY))) * spacing,
      prop: propAt(props, i, j),
    })).filter(({ x, y }) => this.cellAt(Math.floor(x * side), Math.floor(y * side)) === cell).map(({ x, y, prop }): Standing => ({ prop, x, foot: y + prop.height / 2 }));
  }

  /** Whether the foot and the middle of a prop of `cell` are on the ground the cell shows, away from the markers. */
  fits(standing: Standing, cell: number): boolean {
    if (this.coversMarker(standing, cell)) return false;
    const { prop: { width, height }, x, foot } = standing;
    const { side, ground } = this.risen;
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
      const centre = centerIn(this.part, at);
      return Math.abs(centre.x - x) < width / 2 + MARKER_ROOM && Math.abs(centre.y - foot + height / 2) < height / 2 + MARKER_ROOM;
    });
  }

  private depthOf(cell: number): number {
    return this.relief?.depthOf(cell) ?? 0;
  }

  /** The cells up to two away from the one in a column and a row that are filled with their terrain, and those just off the grid that no strip goes on in, of none: how far off its middle theirs is. */
  private filledAround(scene: HexScene, col: number, row: number): { readonly x: number; readonly y: number; readonly terrain: number | null }[] {
    return TWO_AWAY.flatMap((steps): { x: number; y: number; terrain: number | null }[] => {
      const [c, r] = steps.reduce(([atCol, atRow], side) => pastSide(atCol, atRow, side), [col, row] as readonly [number, number]);
      const [x, y] = [0, 1].map(axis => steps.reduce((sum, side) => sum + SIDES[side][axis], 0));
      const cell = numberIn(this.part, c, r);
      if (cell < 0) return this.bands?.isBareOffGrid(c, r) ? [{ x, y, terrain: null }] : [];
      const terrain = this.fillingOf(scene, cell);
      return terrain === UNSEEN ? [] : [{ x, y, terrain }];
    });
  }

  /** The terrain that fills a cell: its own, or what goes on under one of a fence with no land beside it, which would go on up to its line; {@link UNSEEN} where that lies in a band, for a cell never seen and off the grid. */
  private fillingOf({ ground, under, looks }: HexScene, cell: number): number {
    const isFilled = (at: number) => ground[at] !== UNSEEN && !looks[ground[at]].band;
    if (cell < 0 || ground[cell] === UNSEEN) return UNSEEN;
    if (isFilled(cell)) return ground[cell];
    return under[cell] === ground[cell] || besideIn(this.part, cell).some(at => at >= 0 && isFilled(at)) ? UNSEEN : under[cell];
  }

  /** The {@link around} of a cell of `on`; `alike` has what is known of others there. */
  private surroundingsOf(cell: number, on: HexScene, alike: Shown[]): Surroundings {
    const { part } = this;
    const { ground, looks } = on;
    const beside = besideIn(part, cell);
    const terrain = ground[cell];
    const isAlike = !looks[terrain]?.band && this.fillingOf(on, cell) === terrain && beside.every(at => at >= 0 && ground[at] === terrain && this.fillingOf(on, at) === terrain);
    const shown = isAlike ? alike[terrain] ??= this.shownAround(on, cell, beside) : this.shownAround(on, cell, beside);
    const depth = this.depthOf(cell);
    return { centre: centerIn(part, cell), beside, evenDepth: beside.every(at => ground[at] !== terrain || this.depthOf(at) === depth) ? depth : null, ...shown };
  }

  /** What shows in a cell of `on` for the terrains of it and of those `beside` it. */
  private shownAround(on: HexScene, cell: number, beside: readonly number[]): Shown {
    const { part } = this;
    const { ground: terrain, looks } = on;
    const terrains = beside.map(at => (at < 0 ? UNSEEN : terrain[at]));
    const highestFirst = (some: readonly number[]) => [...new Set(some)].sort((a, b) => looks[b].rank - looks[a].rank || b - a);
    const fillings = [cell, ...beside].map(at => this.fillingOf(on, at));
    const shown = highestFirst([terrain[cell], ...terrains.filter(other => other !== UNSEEN)]);
    const near = highestFirst([...shown, ...fillings.filter(other => other !== UNSEEN)]);
    const dark = beside.map((at, i) => (at < 0 ? -1 : terrains[i] === UNSEEN ? 1 : 0));
    const bands = this.bands?.near(cell, shown) ?? [];
    const isSolid = terrains.every(other => other === terrain[cell]);
    const isByStrip = !isSolid && looks[terrain[cell]]?.band && bands.some(({ look }) => look.isStrip);
    const faint = isByStrip ? this.filledAround(on, colIn(part, cell), rowIn(part, cell)) : null;
    const kinds = faint ? highestFirst([...near, ...faint.flatMap(({ terrain: other }) => other ?? [])]) : near;
    const filling = kinds.filter(kind => !looks[kind].band || fillings.includes(kind) || faint?.some(({ terrain: other }) => other === kind));
    const [own, ...kindOf] = fillings.map(other => (other === UNSEEN ? -1 : kinds.indexOf(other)));
    const isBanked = (at: number) => kinds.slice(0, at).some(higher => !looks[higher].liquid);
    return {
      on,
      kinds,
      own,
      kindOf,
      dark,
      isByDark: dark.includes(1),
      bands,
      solid: bands.filter(({ look }) => look.covers),
      wanders: bands.some(({ look }) => look.wanders),
      filling,
      lowest: kinds.indexOf(filling[filling.length - 1]),
      spilling: filling.filter(kind => looks[kind].spill).map(kind => kinds.indexOf(kind)),
      faint: faint && faint.map(({ x, y, terrain: other }) => ({ x, y, kind: other === null ? -1 : kinds.indexOf(other) })),
      isPlain: kinds.length === 1 && !faint?.length,
      flows: kinds.some((kind, at) => looks[kind].flows || (looks[kind].liquid && isBanked(at))),
    };
  }
}

/** The steps from a cell to those one and two away. */
const TWO_AWAY = SIDES.flatMap((_, side) => [[side], [side, side], [side, (side + 1) % SIDES.length]]);

function lengthOf({ x, y }: MapPoint): number {
  return Math.sqrt(x * x + y * y);
}

/** How far the higher of two terrains reaches over the other at a pixel, in cells. */
function teethAt(px: number, py: number): number {
  return OVERLAP + (hash(px >> 1, py >> 1, SALT.teeth) - 0.5) * 0.07 + (hash(px, py, SALT.tooth) - 0.5) * 0.03;
}

/** How much a cell pulls a point `dx`, `dy` off its centre, from 1 there down to 0 at `within`. */
function pull(dx: number, dy: number, within = PULL): number {
  const left = 1 - (dx * dx + dy * dy) / (within * within);
  return left > 0 ? left * left : 0;
}
