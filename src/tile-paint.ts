import { crossingsOf, ferryTerrainOf } from './bridge-cells.js';
import { waterUnderFerries } from './bridge-ground.js';
import type { BridgePiece } from './bridge-paint.js';
import { centerIn, wholeOf, type MapPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { CLOSE } from './far-view.js';
import { litScene, wholeBox, type HexScene, type PixelBox } from './hex-scene.js';
import { areLitBy, shownFilters, type MapFilter } from './map-filter.js';
import type { ClimbPiece } from './climb-canvas.js';
import { PIECES_REACH } from './climb-pieces.js';
import { cellsReaching, farthest, meet, type Box } from './tile-box.js';
import { beforeWay, cutInTwo } from './tile-cut.js';
import { applyFilters, faded, regionPainter, waverAt, type FilterGuides } from './tile-filter.js';
import { CORNER_SHARE, Land, type Standing } from './tile-land.js';
import { glowAt, hideLight } from './tile-lights.js';
import { lookOf } from './tile-look.js';
import { hash } from './tile-noise.js';
import { BLACK, emptyPixels, layOver, layUpTo, mixed, type Pixels, type Rgb } from './tile-pixels.js';
import { CELL_SIDE, type TileRecipe } from './tile-recipe.js';
import { drawnBoxOf, type Grown } from './tile-relief.js';
import { RISES } from './tile-rises.js';
import type { Picture } from './tile-sprite.js';
import { summitsOf, type Pen, type Summit } from './tile-summits.js';
import { cornerOf } from './tile-wall.js';
import { BANK, WATER_FRAMES, bankAt } from './tile-water.js';

/** The dark of the cells never seen. */
export const FOG: Rgb = [14, 15, 20];
const WHITE: Rgb = [255, 255, 255];
const FOG_LINE: Rgb = mixed(FOG, [70, 78, 96], 0.28);

/** Widths along a border, in pixels at {@link CELL_SIDE} a cell: the outline and the rim of the upper terrain, and its shadow on the lower one. */
const OUTLINE = 1.1;
const RIM = 2.4;
const SHADOW = { near: 1.4, far: 2.6 };
/** How much of the ground under them the outline and the two parts of the shadow hide. */
const BORDER_SHARES = { outline: 0.5, near: 0.2, far: 0.09 };
/** What a bridge casts on the water: the dark along it, and its shadow. */
const BRIDGE_SHADOW = { near: 1.2, far: 4 };
/** Between which distances from the middle of a cell to keep clear what covers it clears, in cells, so that a marker there is on clear ground. */
const CLEARING = { from: 0.18, to: 0.48 };
/** Before and behind every foot on a map: where what floats there has its own. */
const OFF_GROUND = 1e6;
/** How wide the line along the shore of a liquid without banks is, in pixels of the picture. */
const SHORE = 0.6;
/** A bridge of planks: how far it is from one to the next, how wide the gap between them and the beam along either side, in the same pixels; how dark those two are, and how far the planks differ in lightness. */
const PLANKS = { every: 4, gap: 1, beam: 1.3, darkGap: 0.34, darkBeam: 0.62, vary: 0.12 };
/** How dark the line between two cells is. */
const LINE_SHARE = 0.13;

/** Between which values of {@link Land.shareOf} the fog fades in; it is whole along the border of a cell never seen. */
const FOG_FADE = { from: 0, to: CORNER_SHARE };

/** How far the ground of a terrain with growing props darkens a cell further inside, from what depth on, and at most. */
const DEEPENING = { from: 0.5, perCell: 0.22, most: 0.55 };

/** What {@link Painter.standers} has beside the lands: nothing standing there, and a wall, which no land of props has. */
const NOBODY = -1;
const WALL = -2;

const SALT = { planks: 5 } as const;

/** The whole picture of `scene` under `filters`, the first at the bottom; a null among them is passed over. With a `box` it is only what the picture has in that, in whole pixels, for which only
 * the cells around it are looked at. Throws where a filter is wrong, and where the box is empty or not of whole pixels in the picture. */
export function paintMap(scene: HexScene, filters: readonly (MapFilter | null)[] = [], box: PixelBox = wholeBox(scene)): Pixels {
  assertBox(box, wholeBox(scene));
  const shown = shownFilters(filters, scene.terrain.length);
  const land = new Land(areLitBy(shown) ? litScene(scene) : scene);
  if (shown.length === 0) return landPainter(land)(box);
  const { picture, ...guides } = mapPainter(land)(box);
  applyFilters(picture, guides, shown, filter => regionPainter(land, filter)(box));
  return picture;
}

function assertBox({ left, top, right, bottom }: PixelBox, whole: PixelBox): void {
  const isIn = left >= whole.left && top >= whole.top && right <= whole.right && bottom <= whole.bottom && left < right && top < bottom;
  if (!isIn || ![left, top, right, bottom].every(Number.isInteger)) throw new Error(`The box from ${left}, ${top} to ${right}, ${bottom} is empty or not one of whole pixels in the picture, which goes from ${whole.left}, ${whole.top} to ${whole.right}, ${whole.bottom}.`);
}

/** A part of a map as it is painted: its picture, and what the filters over it need. */
export interface PaintedMap extends FilterGuides {
  readonly picture: Pixels;
}

/** Paints parts of the picture of `land` as {@link landPainter} does, each with what the filters over it need. */
export function mapPainter(land: Land): (box: PixelBox) => PaintedMap {
  return box => new Painter(land, box, true).painted();
}

/**
 * Paints parts of the picture of `land`: its terrains, each laid over the lower ones around it, their props from north to
 * south, and the fog. Pixels off the map stay empty. Any two parts agree where they meet.
 */
export function landPainter(land: Land): (box: PixelBox) => Pixels {
  return box => new Painter(land, box, false).painted().picture;
}

/**
 * Paints parts of what moving water changes of the picture of `land`: for each frame after the first, the pixels that then
 * differ from it, the rest empty; null for a part without any. Any two parts agree where they meet.
 */
export function waterPainter(land: Land): (box: PixelBox) => readonly Pixels[] | null {
  return box => new Painter(land, box, false).water();
}

/**
 * Paints how much of each pixel of a part of the picture of `land` is hidden by what stands there with its foot south of `feet`, in pixels of the picture, or floats above it: as the
 * alpha of black pixels; null where nothing is. Somebody on a way that climbs has their place where that comes in the order from north to south, `onWay`, in cells: what carries it comes before it, and
 * its foot may be further south than theirs. No way that climbs and no such water hides anybody, and no bridge itself somebody on one. Any two parts agree where they meet.
 */
export function frontPainter(land: Land): (box: PixelBox, feet: number, onWay?: ReturnType<Land['wayAt']>) => Pixels | null {
  return (box, feet, onWay = null) => new Painter(land, box, false).front(feet, onWay);
}

/** The side of the uniform land a sample is cut from, in cells, and of a sample with props that grow, which only show together. */
const SAMPLE_CELLS = 8;
const WIDE_SAMPLE_CELLS = 3;

/** How much of the height of a house counts in a sample, in cells. */
const MOST_OF_HOUSE = 0.6;

/** What a sample of a wall stands on. */
const UNDER_WALL: TileRecipe = { height: 0, liquid: false, ground: { base: '#8d9a78', layers: [] }, props: [] };
/** What a sample of a bridge goes over. */
const UNDER_BRIDGE: TileRecipe = { height: 0, liquid: true, ground: { base: '#4a94c0', layers: [] }, props: [] };

/** A square piece, {@link CELL_SIDE} pixels a side, of land that looks like `recipe`: where the props and buildings that show whole cover the most, or around the largest of those that grow; of a wall, its end; of a bridge, its middle; of a ferry, its boat at a jetty. What floats over it is left out, which would blur the rest at this size. */
export function paintSample(look: TileRecipe): Pixels {
  // Of a city the houses are to be seen, not a tree among them.
  const recipe = look.buildings ? { ...look, props: [] } : look;
  if (recipe.strip?.wall) return paintWallEnd(recipe);
  if (recipe.bridge) return paintBridgeMiddle(recipe);
  if (recipe.ferry) return paintBoat(recipe);
  const wide = recipe.props.some(({ grows }) => grows);
  const across = wide ? WIDE_SAMPLE_CELLS : 1;
  const side = CELL_SIDE / across;
  const count = SAMPLE_CELLS * SAMPLE_CELLS;
  const land = sampleLand([recipe], side, { cols: SAMPLE_CELLS, terrain: new Int16Array(count) });
  const standing = Array.from({ length: count }, (_, cell) => [
    ...[...land.propsOf(cell), ...(land.plots?.lyingIn(cell) ?? [])].map(({ prop: { width, height }, x, foot }) => ({ width, height, x, y: foot - height / 2 })),
    ...(land.relief?.standingOn(cell) ?? []).map(({ prop, x, foot, height: tall }) => {
      const height = tall / CELL_SIDE;
      return { width: height * prop.width / prop.height, height, x, y: foot - height / 2 };
    }),
    ...(land.city?.housesOf(cell) ?? []).map(house => {
      const { pixels, left, foot } = land.city!.pieceOf(house);
      const [width, height] = [pixels.width / side, pixels.height / side];
      // A high one counts for no more than the houses beside it.
      return { width, height: Math.min(height, MOST_OF_HOUSE), x: left / side + width / 2, y: foot - height / 2 };
    }),
  ]).flat();
  const margin = (across + 1) / 2;
  const inner = standing.filter(({ x, y }) => Math.min(x, y) > margin && Math.max(x, y) < SAMPLE_CELLS - margin);
  let shown: MapPoint = { x: SAMPLE_CELLS / 2, y: SAMPLE_CELLS / 2 };
  let most = 0;
  for (const prop of inner) {
    const { x, y } = prop;
    // One larger than the sample counts where the sample is around its middle.
    const isShown = (from: number, size: number) => Math.abs(from) <= Math.max(0, 1 - size) / 2;
    const counted = wide ? [prop] : standing.filter(other => isShown(other.x - x, other.width) && isShown(other.y - y, other.height));
    const covered = counted.reduce((sum, { width, height }) => sum + width * height, 0);
    if (covered > most) [shown, most] = [{ x, y }, covered];
  }
  const left = Math.round((shown.x - across / 2) * side);
  const top = Math.round((shown.y - across / 2) * side);
  return landPainter(land)({ left, top, right: left + CELL_SIDE, bottom: top + CELL_SIDE });
}

/** A map seen all over of the terrains that look like `recipes`, by their indexes in the cells of `terrain`, row by row, with `ground` under its bridges. */
function sampleLand(recipes: readonly TileRecipe[], side: number, { cols, terrain: cells, ground: shown }: { readonly cols: number; readonly terrain: Int16Array; readonly ground?: Int16Array }): Land {
  const looks = recipes.map(recipe => lookOf({ ...recipe, above: undefined }, side));
  const part = wholeOf({ cols, rows: cells.length / cols });
  const terrain = waterUnderFerries(cells, part, recipes.map(ferryTerrainOf));
  const ground = shown ?? terrain;
  const bridges = crossingsOf(part, cells, terrain, [...recipes.keys()], recipes);
  return new Land({ ...part, side, view: CLOSE, looks, keys: looks.map(() => ''), groundKeys: looks.map(() => ''), towns: looks.map(() => null), terrain, land: ground, ground, under: ground, marked: new Set(), marks: [], bridges, gridLines: false });
}

/** The end of a wall that looks like `recipe` and comes from the west, with its tower. */
function paintWallEnd(recipe: TileRecipe): Pixels {
  const cols = 3;
  const end = cols + 1;
  const land = sampleLand([UNDER_WALL, recipe], CELL_SIDE, { cols, terrain: Int16Array.of(0, 0, 0, 1, 1, 0, 0, 0, 0) });
  const [tower] = land.towersOf(end);
  const { x, y } = centerIn(land.scene, end);
  const right = Math.round((tower ? tower.x + tower.prop.width / 2 : x + 0.5) * CELL_SIDE) + 2;
  const bottom = Math.round((tower ? tower.foot : y + 0.3) * CELL_SIDE) + 2;
  return landPainter(land)({ left: right - CELL_SIDE, top: bottom - CELL_SIDE, right, bottom });
}

/** The middle of a bridge that looks like `recipe` over a river a cell wide, in the tone of it. */
function paintBridgeMiddle(recipe: TileRecipe): Pixels {
  const [water, bank] = [UNDER_BRIDGE, UNDER_WALL].map(under => ({ ...under, tone: recipe.tone }));
  const cols = 3;
  const middle = cols + 1;
  const land = sampleLand([water, bank, recipe], CELL_SIDE, { cols, terrain: Int16Array.of(0, 0, 0, 1, 2, 1, 0, 0, 0), ground: Int16Array.of(0, 0, 0, 1, 0, 1, 0, 0, 0) });
  const { x, y } = centerIn(land.scene, middle);
  const [left, top] = [x - 0.5, y - 0.7].map(at => Math.round(at * CELL_SIDE));
  return landPainter(land)({ left, top, right: left + CELL_SIDE, bottom: top + CELL_SIDE });
}

/** The boat of a ferry that looks like `recipe`, at its jetty on the northern shore of its water, in the tone of it. */
function paintBoat(recipe: TileRecipe): Pixels {
  const cols = 3;
  const land = sampleLand([{ ...recipe, ferry: undefined }, { ...UNDER_WALL, tone: recipe.tone }, recipe], CELL_SIDE, { cols, terrain: Int16Array.of(1, 1, 1, 0, 2, 0, 0, 0, 0) });
  const { x, y } = centerIn(land.scene, cols + 1);
  const [left, top] = [x - 0.2, y - 0.6].map(at => Math.round(at * CELL_SIDE));
  return landPainter(land)({ left, top, right: left + CELL_SIDE, bottom: top + CELL_SIDE });
}

/** The rows of pixels of a piece: the props standing around a piece are drawn for it too, so a flat one costs far more. */
const PIECE_ROWS = 48;

/** `box` cut into pieces to paint one at a time, row by row, each of about as many pixels as `pixels` says once it is due. */
export function* piecesOf(box: PixelBox, pixels: () => number): Generator<PixelBox, void> {
  for (let { top } = box; top < box.bottom; top += PIECE_ROWS) {
    const bottom = Math.min(box.bottom, top + PIECE_ROWS);
    for (let { left } = box; left < box.right;) {
      const right = Math.min(box.right, left + Math.max(1, Math.floor(pixels() / (bottom - top))));
      yield { left, top, right, bottom };
      left = right;
    }
  }
}

/** `box` in cells. */
function partOf({ left, top, right, bottom }: PixelBox, side: number): Box {
  return { left: left / side, top: top / side, right: right / side, bottom: bottom / side };
}

type IsInFront = (order: number, isDeck: boolean) => boolean;

/** Where on the map a picture has its upper left pixel. */
interface Corner {
  readonly left: number;
  readonly top: number;
}

class Painter {
  private readonly out: Pixels;
  /** {@link Land.risen}. */
  private readonly scene: HexScene;
  private readonly width: number;
  private readonly height: number;
  /** By pixel: the row-major index of the cell it is in, or -1 off the grid. */
  private readonly cells: Int32Array;
  /** By pixel: the land of the cell of the last thing drawn there, one of {@link HexScene.land}, or {@link NOBODY}, or {@link WALL}. */
  private readonly standers: Int16Array;
  /** Pixels at {@link CELL_SIDE} a cell to one pixel of the picture. */
  private readonly scale: number;
  /** {@link FilterGuides}, each null until something is in it. */
  private lights: Pixels | null = null;
  private shining: Pixels | null = null;
  private unseen: Pixels | null = null;
  /** What {@link front} gives, null until something is drawn that counts for it, and whether what is drawn does. */
  private hidden: Pixels | null = null;
  private isInFront = false;

  constructor(private readonly land: Land, private readonly box: PixelBox, private readonly isGuided: boolean) {
    const scene = land.risen;
    this.scene = scene;
    this.width = box.right - box.left;
    this.height = box.bottom - box.top;
    this.out = emptyPixels(this.width, this.height);
    this.scale = CELL_SIDE / scene.side;
    this.cells = land.cellsOf(box);
    this.standers = new Int16Array(this.width * this.height);
  }

  painted(): PaintedMap {
    this.ground();
    if (this.isGuided && this.scene.looks.some(({ shining }) => shining)) this.shiningGround();
    this.cover(0);
    const { out: picture, lights, shining, unseen } = this;
    return { picture, lights, shining, unseen };
  }

  front(feet: number, onWay: ReturnType<Land['wayAt']>): Pixels | null {
    this.props(0, (order, isDeck) => Math.round(order * this.scene.side) > feet && !(isDeck && onWay === 'bridge') && !(typeof onWay === 'number' && order <= onWay));
    return this.hidden?.data.some(part => part > 0) ? this.hidden : null;
  }

  water(): readonly Pixels[] | null {
    const { out, cells, land, box, width } = this;
    const flowing: number[] = [];
    cells.forEach((cell, at) => {
      if (cell >= 0 && this.scene.terrain[cell] !== UNSEEN && land.around(cell).flows) flowing.push(at);
    });
    if (flowing.length === 0 && !this.hasClimbingWater()) return null;
    this.ground();
    const ground = out.data.slice();
    this.cover(0);
    const still = out.data.slice();
    return Array.from({ length: WATER_FRAMES - 1 }, (_, i) => {
      out.data.set(ground);
      for (const at of flowing) this.set(at, this.landAt(cells[at], box.left + at % width, box.top + Math.floor(at / width), i + 1));
      this.cover(i + 1);
      return differing(out, still);
    });
  }

  private hasClimbingWater(): boolean {
    const { land: { climbs }, scene, box } = this;
    return climbs !== null && cellsReaching(scene, partOf(box, scene.side), PIECES_REACH).some(cell => climbs.watersIn(cell).some(water => meet(water, box)));
  }

  private ground(): void {
    const { scene: { terrain }, cells, land } = this;
    this.eachPixel((at, px, py) => {
      const cell = cells[at];
      if (cell < 0) return;
      if (terrain[cell] === UNSEEN) {
        const color = land.onLine(px, py) ? FOG_LINE : FOG;
        this.set(at, color);
        this.hideUnseen(at, color, 1);
      } else this.set(at, this.landAt(cell, px, py, 0));
    });
  }

  /** Notes how strongly the ground shines. */
  private shiningGround(): void {
    const { scene: { terrain, ground, looks }, cells, land, scale } = this;
    this.eachPixel((at, px, py) => {
      const cell = cells[at];
      if (cell < 0 || terrain[cell] === UNSEEN) return;
      const { isPlain, kinds } = land.around(cell);
      if (kinds.every(kind => !looks[kind].shining)) return;
      const border = isPlain ? null : land.borderAt(cell, px, py);
      const { shining, liquid, shine } = looks[border ? border.terrain : ground[cell]];
      if (!shining) return;
      const lip = (border?.lip ?? Infinity) * CELL_SIDE;
      // Of the bank of a liquid only the foam is its own; the earth is lit by it.
      const strength = liquid && lip < BANK.foot ? glowAt(BANK.foot - lip) : shining(Math.floor((px + 0.5) * scale), Math.floor((py + 0.5) * scale));
      if (strength > 0) (this.shining ??= emptyPixels(this.width, this.height)).data.set([...shine, strength * 255], at * 4);
    });
  }

  /** Notes `share` of a pixel as hidden by the dark of the cells never seen, which has the colour `color` there. */
  private hideUnseen(at: number, color: Rgb, share: number): void {
    if (!this.isGuided || share === 0) return;
    const { data } = this.unseen ??= emptyPixels(this.width, this.height);
    for (let k = 0; k < 3; k++) data[at * 4 + k] = color[k];
    data[at * 4 + 3] = share * 255;
  }

  /** Hides `share` of what shines at a pixel, and of the dark there, and notes it as hidden for {@link front}. */
  private hideLights(at: number, share: number): void {
    if (this.lights) hideLight(this.lights, at, share);
    if (this.shining) hideLight(this.shining, at, share);
    if (this.unseen) hideLight(this.unseen, at, share);
    if (this.isInFront) this.hide(at, share);
  }

  /** Notes `share` of a pixel as hidden for {@link front}. */
  private hide(at: number, share: number): void {
    layOver(this.hidden ??= emptyPixels(this.width, this.height), at, BLACK, share);
  }

  /** Draws what lies over the ground, in a frame of moving water. */
  private cover(frame: number): void {
    this.props(frame);
    this.fog();
    this.marks();
  }

  /** Draws the pictures over the towns, whole also where a cell never seen is under one. */
  private marks(): void {
    const { box, scene: { side, marks } } = this;
    for (const mark of marks) {
      if (meet(mark.box, partOf(box, side))) this.stamp(mark.prop.sprite, cornerOf(mark, side), NOBODY, undefined, true);
    }
  }

  /** The colour of the ground at a pixel of a cell ever seen, in a frame of moving water. */
  private landAt(cell: number, px: number, py: number, frame: number): Rgb {
    const { scene: { ground }, scale, land } = this;
    const x = Math.floor((px + 0.5) * scale);
    const y = Math.floor((py + 0.5) * scale);
    return land.around(cell).isPlain ? this.groundAt(cell, ground[cell], px, py, x, y, frame) : this.border(cell, px, py, x, y, frame);
  }

  /** The colour of the ground of `terrain`, darker the further inside when it has props that grow there. */
  private groundAt(cell: number, terrain: number, px: number, py: number, x: number, y: number, frame: number): Rgb {
    const look = this.scene.looks[terrain];
    const color = look.ground(x, y, frame);
    if (look.growing.length === 0) return color;
    const depth = this.land.depthAt(cell, terrain, px, py);
    return depth > DEEPENING.from ? mixed(color, look.deep, Math.min(DEEPENING.most, (depth - DEEPENING.from) * DEEPENING.perCell)) : color;
  }

  /** The colour of a pixel of a cell that more than its own terrain shows in. */
  private border(cell: number, px: number, py: number, x: number, y: number, frame: number): Rgb {
    const border = this.land.borderAt(cell, px, py);
    const look = this.scene.looks[border.terrain];
    const lip = border.lip * CELL_SIDE;
    const inside = border.inside * CELL_SIDE;
    if (border.onPlanks !== null) return plankAt(look.band!.planks!, border.onPlanks * CELL_SIDE, inside, this.scale);
    const color = this.groundAt(cell, border.terrain, px, py, x, y, frame);
    if (border.onLine && look.band?.line) return look.band.line;
    if (look.liquid && border.isUnderBridge) return lip < BRIDGE_SHADOW.far ? mixed(color, BLACK, lip < BRIDGE_SHADOW.near ? 0.6 : 0.32) : color;
    if (look.liquid && !this.scene.view.banks) return lip < this.scale * SHORE ? look.bank.thinFoam : color;
    if (look.liquid) return bankAt(look.bank, lip, px, py, frame) ?? color;
    if (lip < SHADOW.near) return mixed(color, BLACK, BORDER_SHARES.near);
    if (lip < SHADOW.far) return mixed(color, BLACK, BORDER_SHARES.far);
    if (inside < Math.max(OUTLINE, this.scale)) return mixed(color, look.line, BORDER_SHARES.outline);
    return inside < RIM ? look.rim : color;
  }

  /** Draws what stands on the ground and floats over it, from north to south, in a frame of moving water; what `isInFront` by its place in that order, in cells, and by whether it is a bridge itself, counts for {@link front}. */
  private props(frame: number, isInFront: IsInFront | null = null): void {
    const { scene, scene: { side, terrain, land: lands }, box, land } = this;
    const { relief, city, sky, climbs, propReach: { drawn } } = land;
    const part = partOf(box, side);
    const standing: { readonly order: number; readonly isFlat?: true; readonly draw: () => void }[] = [];
    const stand = <T extends { readonly foot: number }>(things: readonly T[], draw: (thing: T) => void) => {
      for (const thing of things) standing.push({ order: thing.foot, draw: () => draw(thing) });
    };
    for (const cell of cellsReaching(scene, part, farthest([drawn, ...[relief, city, sky].flatMap(of => (of ? [of.reach] : [])), ...(climbs ? [PIECES_REACH] : [])]))) {
      stand(city?.housesOf(cell).filter(house => meet(city.boxOf(house), part)) ?? [], house => {
        const piece = city!.pieceOf(house);
        this.stamp(piece, piece, house.of);
      });
      if (terrain[cell] === UNSEEN) continue;
      stand(land.propsOf(cell), prop => this.prop(prop, lands[cell]));
      // A plot lies on the ground, so all with its foot on it is in front.
      for (const plot of land.plots?.lyingIn(cell) ?? []) standing.push({ order: plot.foot - plot.prop.height, isFlat: true, draw: () => this.prop(plot, lands[cell]) });
      for (const grown of relief?.reachingInto(cell, part) ?? []) standing.push({ order: grown.order, draw: () => this.grown(grown, lands[cell]) });
      for (const piece of climbs?.piecesIn(cell, box) ?? []) standing.push({ order: piece.order, isFlat: true, draw: () => this.climbing(piece, frame) });
      stand(land.wallsOf(cell), piece => this.stamp(piece, piece, WALL));
      stand(land.towersOf(cell), tower => this.prop(tower, WALL));
      for (const floating of sky?.over(cell) ?? []) standing.push({ order: floating.foot + (floating.isBehind ? -OFF_GROUND : OFF_GROUND), draw: () => this.prop(floating, NOBODY, floating.share) });
    }
    for (const piece of land.bridges?.piecesIn(box) ?? []) standing.push({ order: piece.order, isFlat: true, draw: () => this.bridge(piece, isInFront) });
    this.standers.fill(NOBODY);
    for (const { order, isFlat, draw } of standing.sort((a, b) => a.order - b.order)) {
      this.isInFront = !isFlat && isInFront?.(order, false) === true;
      draw();
    }
  }

  /** Draws a prop of the land `of` where it stands, as {@link stamp} does. */
  private prop(standing: Standing, of: number, share?: number): void {
    this.stamp(standing.prop.sprite, cornerOf(standing, this.scene.side), of, share);
  }

  /** Draws a picture of what climbs as it is in a frame of moving water, and notes what of it shines. */
  private climbing(piece: ClimbPiece, frame: number): void {
    this.stamp(frame > 0 && piece.moved ? { pixels: piece.moved[frame - 1] } : piece, piece, NOBODY);
    const shining = this.isGuided ? piece.shining : null;
    if (!shining) return;
    this.eachOf(shining.pixels, shining, undefined, false, (at, from, alpha) => {
      layUpTo(this.shining ??= emptyPixels(this.width, this.height), at, shining.pixels.data, alpha, from);
    });
  }

  /** Draws a picture of a bridge, whose pixels each count for {@link front} by where that is which they show. */
  private bridge(piece: BridgePiece, isInFront: IsInFront | null): void {
    this.stamp(piece, piece, NOBODY);
    if (!isInFront) return;
    const { pixels, top, rows, decks } = piece;
    this.eachOf(pixels, piece, undefined, false, (at, from, alpha) => {
      if (isInFront((top + rows[from >> 2] + 1) / this.scene.side, decks[from >> 2] === 1)) this.hide(at, alpha);
    });
  }

  /** Draws a grown prop of the land `of` part by part at its own size. */
  private grown(grown: Grown, of: number): void {
    const { prop, x, foot, height, form, order, cut } = grown;
    const { side } = this.scene;
    if (!meet(drawnBoxOf(grown, side), partOf(this.box, side))) return;
    const scale = height / prop.height;
    for (const part of prop.parts) {
      if ('drawnAt' in part) {
        const sprite = part.drawnAt(scale / this.scale);
        const { pixels, rim } = sprite;
        this.stamp(sprite, { left: Math.round(x * side - pixels.width / 2), top: Math.round(foot * side) - pixels.height + rim }, of);
        continue;
      }
      const { keepsToLand } = RISES[part.shape.kind];
      const penFor = (summit: Summit) => this.penFor(summit, grown, of, keepsToLand);
      for (const summit of summitsOf(part.shape, prop, scale, form)) {
        if (cut) for (const { summit: some, keptTo } of cutInTwo(summit, cut, this.scale)) part.draw(some, 1 / this.scale, keptTo(penFor(some), this.box));
        else part.draw(summit, 1 / this.scale, order === foot ? penFor(summit) : beforeWay(penFor(summit), form.seed, this.scale));
      }
    }
  }

  /** What draws `summit` of a grown prop of the land `of`, on the pixels of the cells ever seen; of one that keeps to its land neither on other ground nor over what stands on that. */
  private penFor(summit: Summit, { x, foot }: Grown, of: number, keepsToLand: boolean): Pen {
    const { scene: { side }, scale, box, width, height } = this;
    const middle = Math.round(x * side + summit.x / scale) - box.left;
    const ground = Math.round(foot * side + summit.foot / scale) - box.top;
    const put: Pen['put'] = (i, up, color, share) => {
      const at = (ground - up) * width + middle + i;
      if (this.isDark(at) || (keepsToLand && !this.isOnly(at, of))) return;
      this.standers[at] = of;
      this.hideLights(at, share);
      if (share < 1) this.blend(at, color, share);
      else this.set(at, color);
    };
    return { west: -middle, east: width - 1 - middle, low: ground - height + 1, high: ground, put };
  }

  /** Whether a pixel shows the land `of` and nothing that stands on another. */
  private isOnly(at: number, of: number): boolean {
    const { land, cells, standers, box, width } = this;
    return (standers[at] === NOBODY || standers[at] === of) && land.shownIn(cells[at], box.left + at % width, box.top + Math.floor(at / width)) === of;
  }

  /** Whether a pixel is in a cell never seen or off the grid. */
  private isDark(at: number): boolean {
    return this.cells[at] < 0 || this.scene.terrain[this.cells[at]] === UNSEEN;
  }

  /** Draws a thing of the land `of` with the upper left pixel of its picture at `corner`, on the pixels of the cells ever seen, or on all; with a `share` of itself only as strong as that, and clear of the markers. */
  private stamp(picture: Picture, corner: Corner, of: number, share?: number, onAll = false): void {
    const { data } = this.out;
    const { pixels } = picture;
    this.eachOf(pixels, corner, share, onAll, (at, from, alpha) => {
      this.standers[at] = of;
      this.hideLights(at, alpha);
      for (let k = 0; k < 3; k++) data[at * 4 + k] += (pixels.data[from + k] - data[at * 4 + k]) * alpha;
    });
    const light = this.isGuided ? picture.light : null;
    if (!light) return;
    const room = (light.width - pixels.width) / 2;
    this.eachOf(light, { left: corner.left - room, top: corner.top - room }, share, onAll, (at, from, alpha) => {
      layUpTo(this.lights ??= emptyPixels(this.width, this.height), at, light.data, alpha, from);
    });
  }

  /** Calls `visit` for every pixel of `pixels`, laid with the upper left one at `corner`, that is not empty and falls on a cell ever seen, or on any with `onAll`: with its index there, where its colour is in the data of `pixels`, and how much it hides. */
  private eachOf(pixels: Pixels, corner: Corner, share: number | undefined, onAll: boolean, visit: (at: number, from: number, alpha: number) => void): void {
    const left = corner.left - this.box.left;
    const top = corner.top - this.box.top;
    for (let j = Math.max(0, -top); j < Math.min(pixels.height, this.height - top); j++) {
      for (let i = Math.max(0, -left); i < Math.min(pixels.width, this.width - left); i++) {
        const from = (j * pixels.width + i) * 4;
        const at = (top + j) * this.width + left + i;
        if (pixels.data[from + 3] === 0 || (!onAll && this.isDark(at))) continue;
        visit(at, from, pixels.data[from + 3] / 255 * (share === undefined ? 1 : share * this.clearing(at, corner.left + i, corner.top + j)));
      }
    }
  }

  /** Draws the lines between the cells, then the dark of those never seen as it fades out into the ones beside them. */
  private fog(): void {
    const { scene, scene: { side, terrain }, cells, land } = this;
    const inSight = cellsReaching(scene, partOf(this.box, side), farthest([])).filter(cell => terrain[cell] !== UNSEEN);
    if (!scene.gridLines && !inSight.some(cell => land.around(cell).isByDark)) return;
    this.eachPixel((at, px, py) => {
      const cell = cells[at];
      if (cell < 0 || terrain[cell] === UNSEEN) return;
      const onLine = land.onLine(px, py);
      if (onLine) {
        this.blend(at, BLACK, LINE_SHARE);
        this.hideLights(at, LINE_SHARE);
      }
      const { dark, isByDark } = land.around(cell);
      if (!isByDark) return;
      const color = onLine ? FOG_LINE : FOG;
      const share = faded(land.shareOf(cell, px, py, dark) * waverAt(px, py, side), FOG_FADE) * this.clearing(at, px, py);
      this.blend(at, color, share);
      this.hideUnseen(at, color, share);
    });
  }

  /** How much of what covers a pixel is left there: less towards the middle of a cell with a marker. */
  private clearing(at: number, px: number, py: number): number {
    const cell = this.cells[at];
    return this.scene.marked.has(cell) ? faded(this.land.offCenter(cell, px, py), CLEARING) : 1;
  }

  private blend(at: number, color: Rgb, share: number): void {
    const { data } = this.out;
    for (let k = 0; k < 3; k++) data[at * 4 + k] += (color[k] - data[at * 4 + k]) * share;
  }

  // For each pixel: taking a colour apart as `[r, g, b]` goes through an iterator.
  private set(at: number, color: Rgb): void {
    const { data } = this.out;
    for (let k = 0; k < 3; k++) data[at * 4 + k] = color[k];
    data[at * 4 + 3] = 255;
  }

  /** Calls `visit` for every pixel of the box with its index there and its place in the picture. */
  private eachPixel(visit: (at: number, px: number, py: number) => void): void {
    const { left, top } = this.box;
    for (let j = 0; j < this.height; j++) {
      for (let i = 0; i < this.width; i++) visit(j * this.width + i, left + i, top + j);
    }
  }
}

/** `pixels` without those that are the same in `still`, a picture of the same size. */
function differing({ width, height, data }: Pixels, still: Uint8ClampedArray): Pixels {
  const kept = emptyPixels(width, height);
  for (let at = 0; at < data.length; at += 4) {
    if (data[at] === still[at] && data[at + 1] === still[at + 1] && data[at + 2] === still[at + 2]) continue;
    for (let k = 0; k < 4; k++) kept.data[at + k] = data[at + k];
  }
  return kept;
}

/** The colour of a bridge of planks at a point `along` it and `inside` its sides, in pixels at {@link CELL_SIDE} a cell. */
function plankAt(wood: Rgb, along: number, inside: number, scale: number): Rgb {
  // From further away neither the beams nor the gaps are as wide as a pixel.
  if (scale > PLANKS.every / 2) return mixed(wood, BLACK, PLANKS.darkGap / PLANKS.every);
  if (inside < PLANKS.beam) return mixed(wood, BLACK, PLANKS.darkBeam);
  const plank = Math.floor(along / PLANKS.every);
  if (along - plank * PLANKS.every < PLANKS.gap) return mixed(wood, BLACK, PLANKS.darkGap);
  return mixed(wood, WHITE, hash(plank, 0, SALT.planks) * PLANKS.vary);
}
