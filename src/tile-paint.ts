import { CELL_REACH, drawnCentre, type SheetPoint } from './hex-layout.js';
import { SHADES, UNSEEN } from './hex-map.js';
import { CORNER_SHARE, DARK, Land, type Standing } from './tile-land.js';
import { lookOf, type TileLook } from './tile-look.js';
import { hash, noise } from './tile-noise.js';
import { emptyPixels, mixed, type Pixels, type Rgb } from './tile-pixels.js';
import { TILE_SIDE, type TileRecipe } from './tile-recipe.js';
import { boxOf, type Grown } from './tile-relief.js';
import { RISES } from './tile-rises.js';
import { wholeBox, type PixelBox, type TileScene } from './tile-scene.js';
import { SHADOW as FOOT_SHADOW } from './tile-sprite.js';
import { summitsOf, type Rise } from './tile-summits.js';
import { clamp } from './tile-values.js';
import { cornerOf, type WallPiece } from './tile-wall.js';
import { WATER_FRAMES, swayed } from './tile-water.js';

const FOG: Rgb = [14, 15, 20];
const FOG_LINE: Rgb = mixed(FOG, [70, 78, 96], 0.28);
const BLACK: Rgb = [0, 0, 0];

/** Widths along a border, in pixels at {@link TILE_SIDE} a cell: the outline and the rim of the upper terrain, its shadow on the lower one, and the banks around a liquid. */
const OUTLINE = 1.1;
const RIM = 2.4;
const SHADOW = { near: 1.4, far: 2.6 };
const BANK = { wall: 1.6, foot: 2.6, foam: 3.8, thinFoam: 5.6 };
/** What a bridge casts on the water: the dark along it, and its shadow. */
const BRIDGE_SHADOW = { near: 1.2, far: 4 };
/** How far the thin foam washes in and out, in the same pixels, and how much its gaps close and open with it. */
const WASH = { width: 0.9, gaps: 0.15 };
/** Between which distances from the middle of a cell to keep clear the fog over it clears, in cells, so that a marker there is on clear ground. */
const CLEARING = { from: 0.18, to: 0.48 };
/** How dark the line between two cells is. */
const LINE_SHARE = 0.13;

/** Between which values of {@link Land.shareOfShade} the fog and a darker shade fade in; both are whole along the border of the darker cell. */
const FOG_FADE = { from: 0, to: CORNER_SHARE };
const SHADE_FADE = { from: 0.1, to: CORNER_SHARE };
/** How much further the fades reach where they reach furthest, and how often that turns in a cell. */
const FADE_WAVER = 0.6;
const FADE_FREQUENCY = 2.5;

/** How far the ground of a terrain with growing props darkens a cell further inside, from what depth on, and at most. */
const DEEPENING = { from: 0.5, perCell: 0.22, most: 0.55 };
const FOOT_SHADOW_SHARE = 0.3;

/** What {@link Painter.standers} has beside the lands: nothing standing there, and a wall, which no land of props has. */
const NOBODY = -1;
const WALL = -2;

const SALT = { foam: 8, fog: 12, wash: 77 } as const;

/** The whole picture of `scene`. */
export function paintMap(scene: TileScene): Pixels {
  return landPainter(new Land(scene))(wholeBox(scene));
}

/**
 * Paints parts of the picture of `land`: its terrains, each laid over the lower ones around it, their props from north to
 * south, and the fog. Pixels off the map stay empty. Any two parts agree where they meet.
 */
export function landPainter(land: Land): (box: PixelBox) => Pixels {
  return box => new Painter(land, box).picture();
}

/**
 * Paints parts of what moving water changes of the picture of `land`: for each frame after the first, the pixels that then
 * differ from it, the rest empty; null for a part without any. Any two parts agree where they meet.
 */
export function waterPainter(land: Land): (box: PixelBox) => readonly Pixels[] | null {
  return box => new Painter(land, box).water();
}

/** The side of the uniform land a sample is cut from, in cells, and of a sample with props that grow, which only show together. */
const SAMPLE_CELLS = 8;
const WIDE_SAMPLE_CELLS = 3;

/** What a sample of a wall stands on. */
const UNDER_WALL: TileRecipe = { height: 0, liquid: false, ground: { base: '#8d9a78', layers: [] }, props: [] };

/** A square piece, {@link TILE_SIDE} pixels a side, of land that looks like `recipe`: where the props that show whole cover the most, or around the largest of those that grow; of a wall, its end. */
export function paintSample(recipe: TileRecipe): Pixels {
  if (recipe.strip?.wall) return paintWallEnd(recipe);
  const wide = recipe.props.some(({ grows }) => grows);
  const across = wide ? WIDE_SAMPLE_CELLS : 1;
  const side = TILE_SIDE / across;
  const count = SAMPLE_CELLS * SAMPLE_CELLS;
  const land = sampleLand([recipe], side, { cols: SAMPLE_CELLS, terrain: new Int16Array(count) });
  const standing = Array.from({ length: count }, (_, cell) => [
    ...land.propsOf(cell).map(({ prop: { width, height }, x, foot }) => ({ width, height, x, y: foot - height / 2 })),
    ...(land.relief?.standingOn(cell) ?? []).map(({ prop, x, foot, height: tall }) => {
      const height = tall / TILE_SIDE;
      return { width: height * prop.width / prop.height, height, x, y: foot - height / 2 };
    }),
  ]).flat();
  const margin = (across + 1) / 2;
  const inner = standing.filter(({ x, y }) => Math.min(x, y) > margin && Math.max(x, y) < SAMPLE_CELLS - margin);
  let shown: SheetPoint = { x: SAMPLE_CELLS / 2, y: SAMPLE_CELLS / 2 };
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
  return landPainter(land)({ left, top, right: left + TILE_SIDE, bottom: top + TILE_SIDE });
}

/** A map seen all over of the terrains that look like `recipes`, by their indexes in the cells of `terrain`, row by row. */
function sampleLand(recipes: readonly TileRecipe[], side: number, { cols, terrain }: { readonly cols: number; readonly terrain: Int16Array }): Land {
  const looks = recipes.map(recipe => lookOf(recipe, side));
  return new Land({ cols, rows: terrain.length / cols, side, looks, keys: looks.map(() => ''), groundKeys: looks.map(() => ''), terrain, land: terrain, ground: terrain, shade: new Uint8Array(terrain.length), marked: new Set(), gridLines: false });
}

/** The end of a wall that looks like `recipe` and comes from the west, with its tower. */
function paintWallEnd(recipe: TileRecipe): Pixels {
  const cols = 3;
  const end = cols + 1;
  const land = sampleLand([UNDER_WALL, recipe], TILE_SIDE, { cols, terrain: Int16Array.of(0, 0, 0, 1, 1, 0, 0, 0, 0) });
  const [tower] = land.towersOf(end);
  const { x, y } = drawnCentre(end % cols, 1);
  const right = Math.round((tower ? tower.x + tower.prop.width / 2 : x + 0.5) * TILE_SIDE) + 2;
  const bottom = Math.round((tower ? tower.foot : y + 0.3) * TILE_SIDE) + 2;
  return landPainter(land)({ left: right - TILE_SIDE, top: bottom - TILE_SIDE, right, bottom });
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

class Painter {
  private readonly out: Pixels;
  private readonly scene: TileScene;
  private readonly width: number;
  private readonly height: number;
  /** By pixel: the row-major index of the cell it is in, or -1 off the grid. */
  private readonly cells: Int32Array;
  /** By pixel: the land of the cell of the last thing drawn there, one of {@link TileScene.land}, or {@link NOBODY}, or {@link WALL}. */
  private readonly standers: Int16Array;
  /** Pixels at {@link TILE_SIDE} a cell to one pixel of the picture. */
  private readonly scale: number;

  constructor(private readonly land: Land, private readonly box: PixelBox) {
    const { scene } = land;
    this.scene = scene;
    this.width = box.right - box.left;
    this.height = box.bottom - box.top;
    this.out = emptyPixels(this.width, this.height);
    this.scale = TILE_SIDE / scene.side;
    this.cells = new Int32Array(this.width * this.height);
    this.standers = new Int16Array(this.width * this.height);
    this.eachPixel((at, px, py) => {
      this.cells[at] = land.cellAt(px, py);
    });
  }

  picture(): Pixels {
    this.ground();
    this.cover();
    return this.out;
  }

  water(): readonly Pixels[] | null {
    const { out, cells, land, box, width } = this;
    const flowing: number[] = [];
    cells.forEach((cell, at) => {
      if (cell >= 0 && this.scene.terrain[cell] !== UNSEEN && land.around(cell).flows) flowing.push(at);
    });
    if (flowing.length === 0) return null;
    this.ground();
    const ground = out.data.slice();
    this.cover();
    const still = out.data.slice();
    return Array.from({ length: WATER_FRAMES - 1 }, (_, i) => {
      out.data.set(ground);
      for (const at of flowing) this.set(at, this.landAt(cells[at], box.left + at % width, box.top + Math.floor(at / width), i + 1));
      this.cover();
      return differing(out, still);
    });
  }

  private ground(): void {
    const { scene: { terrain }, cells, land } = this;
    this.eachPixel((at, px, py) => {
      const cell = cells[at];
      if (cell < 0) return;
      if (terrain[cell] === UNSEEN) this.set(at, land.onLine(px, py) ? FOG_LINE : FOG);
      else this.set(at, this.landAt(cell, px, py, 0));
    });
  }

  /** Draws what lies over the ground. */
  private cover(): void {
    this.props();
    this.fog();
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
    const lip = border.lip * TILE_SIDE;
    const inside = border.inside * TILE_SIDE;
    const color = this.groundAt(cell, border.terrain, px, py, x, y, frame);
    if (border.onLine && look.band?.line) return look.band.line;
    if (look.liquid && border.isUnderBridge) return lip < BRIDGE_SHADOW.far ? mixed(color, BLACK, lip < BRIDGE_SHADOW.near ? 0.6 : 0.32) : color;
    if (look.liquid) return bank(look.bank, lip, px, py, frame) ?? color;
    if (lip < SHADOW.near) return mixed(color, BLACK, 0.3);
    if (lip < SHADOW.far) return mixed(color, BLACK, 0.14);
    if (inside < Math.max(OUTLINE, this.scale)) return look.line;
    return inside < RIM ? look.rim : color;
  }

  private props(): void {
    const { scene: { cols, rows, side, terrain, land: lands }, box, land } = this;
    const { relief, propReach: { drawn } } = land;
    const reaches = relief ? [drawn, relief.reach] : [drawn];
    const [aside, up, down] = [Math.max(...reaches.map(reach => reach.side)), Math.max(...reaches.map(reach => reach.up)), Math.max(...reaches.map(reach => reach.down))];
    const first = Math.max(0, Math.floor(box.top / side - down - CELL_REACH.south));
    const last = Math.min(rows - 1, Math.floor(box.bottom / side + up - CELL_REACH.north));
    const west = Math.max(0, Math.floor(box.left / side - aside - CELL_REACH.east));
    const east = Math.min(cols - 1, Math.floor(box.right / side + aside - CELL_REACH.west));
    const standing: { readonly of: number; readonly thing: Standing | Grown | WallPiece }[] = [];
    for (let row = first; row <= last; row++) {
      for (let col = west; col <= east; col++) {
        const cell = row * cols + col;
        if (terrain[cell] === UNSEEN) continue;
        for (const thing of [...land.propsOf(cell), ...relief?.standingOn(cell) ?? []]) standing.push({ of: lands[cell], thing });
        for (const thing of [...land.wallsOf(cell), ...land.towersOf(cell)]) standing.push({ of: WALL, thing });
      }
    }
    this.standers.fill(NOBODY);
    for (const { of, thing } of standing.sort((a, b) => a.thing.foot - b.thing.foot)) {
      if ('form' in thing) this.grown(thing, of);
      else if ('pixels' in thing) this.stamp(thing.pixels, thing, of);
      else this.stamp(thing.prop.sprite.pixels, cornerOf(thing, side), of);
    }
  }

  /** Draws a grown prop of the land `of` part by part at its own size. */
  private grown(grown: Grown, of: number): void {
    const { prop, x, foot, height, form } = grown;
    const { side } = this.scene;
    const box = boxOf(grown, side);
    if (box.right * side < this.box.left || box.left * side > this.box.right || box.bottom * side < this.box.top || box.top * side > this.box.bottom) return;
    const scale = height / prop.height;
    for (const part of prop.parts) {
      if ('drawnAt' in part) {
        const { pixels, rim } = part.drawnAt(scale / this.scale);
        this.stamp(pixels, { left: Math.round(x * side - pixels.width / 2), top: Math.round(foot * side) - pixels.height + rim }, of);
        continue;
      }
      const { keepsToLand } = RISES[part.shape.kind];
      for (const summit of summitsOf(part.shape, prop, scale, form)) this.rise(part.drawn(summit, 1 / this.scale), x * side + summit.x / this.scale, foot * side + summit.foot / this.scale, of, keepsToLand);
    }
  }

  /** Draws `rise` of the land `of` with the middle of its foot at `x`, `foot`, on the pixels of the cells ever seen; one that keeps to its land neither on other ground nor over what stands on that. */
  private rise(rise: Rise, x: number, foot: number, of: number, keepsToLand: boolean): void {
    const middle = Math.round(x) - this.box.left;
    const top = Math.round(foot) - rise.rows + 1 - this.box.top;
    for (let row = Math.max(0, -top); row < Math.min(rise.rows, this.height - top); row++) {
      for (let i = Math.max(-middle, -rise.west[row]); i <= Math.min(this.width - 1 - middle, rise.east[row]); i++) {
        const at = (top + row) * this.width + middle + i;
        if (this.isDark(at) || (keepsToLand && !this.isOnly(at, of))) continue;
        this.standers[at] = of;
        const isShadow = row === rise.rows - 1;
        const color = isShadow ? FOOT_SHADOW : rise.colorAt(i, row);
        const share = isShadow ? FOOT_SHADOW_SHARE : rise.shareAt(i, row);
        if (share < 1) this.blend(at, color, share);
        else this.set(at, color);
      }
    }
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

  /** Draws `pixels` of a thing of the land `of` with their upper left one at `corner`, on the pixels of the cells ever seen. */
  private stamp(pixels: Pixels, corner: { readonly left: number; readonly top: number }, of: number): void {
    const left = corner.left - this.box.left;
    const top = corner.top - this.box.top;
    const { data } = this.out;
    for (let j = Math.max(0, -top); j < Math.min(pixels.height, this.height - top); j++) {
      for (let i = Math.max(0, -left); i < Math.min(pixels.width, this.width - left); i++) {
        const from = (j * pixels.width + i) * 4;
        const alpha = pixels.data[from + 3] / 255;
        const at = (top + j) * this.width + left + i;
        if (alpha === 0 || this.isDark(at)) continue;
        this.standers[at] = of;
        for (let k = 0; k < 3; k++) data[at * 4 + k] += (pixels.data[from + k] - data[at * 4 + k]) * alpha;
      }
    }
  }

  /** Draws the lines between the cells, then dims each cell seen by its shade, fading into it from the darker cells beside it. */
  private fog(): void {
    const { scene: { side, terrain, shade, marked }, cells, land } = this;
    this.eachPixel((at, px, py) => {
      const cell = cells[at];
      if (cell < 0 || terrain[cell] === UNSEEN) return;
      const onLine = land.onLine(px, py);
      if (onLine) this.blend(at, BLACK, LINE_SHARE);
      const { darkest } = land.around(cell);
      const own = shade[cell];
      const waver = darkest > own ? 1 + noise(px / side * FADE_FREQUENCY, py / side * FADE_FREQUENCY, SALT.fog) * FADE_WAVER : 1;
      for (let level = SHADES.faded; level <= SHADES.old; level++) {
        if (own >= level) this.dim(at, 1);
        else if (darkest >= level) this.dim(at, faded(land.shareOfShade(cell, px, py, level, SHADES.old) * waver, SHADE_FADE));
      }
      if (darkest !== DARK) return;
      const clearing = marked.has(cell) ? faded(land.offCentre(cell, px, py), CLEARING) : 1;
      this.blend(at, onLine ? FOG_LINE : FOG, faded(land.shareOfShade(cell, px, py, DARK, DARK) * waver, FOG_FADE) * clearing);
    });
  }

  /** Greys and darkens a pixel by one shade, or by `share` of it. */
  private dim(at: number, share: number): void {
    const { data } = this.out;
    const grey = (data[at * 4] + data[at * 4 + 1] + data[at * 4 + 2]) / 3;
    this.blend(at, [0, 1, 2].map(k => (data[at * 4 + k] * 0.62 + grey * 0.38) * 0.74 + FOG[k] * 0.1) as [number, number, number], share);
  }

  private blend(at: number, color: Rgb, share: number): void {
    const { data } = this.out;
    for (let k = 0; k < 3; k++) data[at * 4 + k] += (color[k] - data[at * 4 + k]) * share;
  }

  private set(at: number, [r, g, b]: Rgb): void {
    const { data } = this.out;
    data[at * 4] = r;
    data[at * 4 + 1] = g;
    data[at * 4 + 2] = b;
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

/** 0 up to `from`, 1 past `to`, and an even rise between them, which shows as the widest fade. */
function faded(value: number, { from, to }: { readonly from: number; readonly to: number }): number {
  return clamp((value - from) / (to - from), 0, 1);
}

/** The colour of a liquid with the bank `colors`, `lip` pixels from the terrain over it, its thin foam washing in and out by the frame; null away from it. */
function bank(colors: TileLook['bank'], lip: number, px: number, py: number, frame: number): Rgb | null {
  if (lip < BANK.wall) return colors.wall;
  if (lip < BANK.foot) return colors.foot;
  if (lip < BANK.foam) return colors.foam;
  if (lip >= BANK.thinFoam + 2 * WASH.width) return null;
  const wash = frame === 0 ? 0 : swayed(frame, (hash(px >> 4, py >> 4, SALT.wash) - 0.5) / 2);
  return lip < BANK.thinFoam + wash * WASH.width && hash(px >> 2, py >> 1, SALT.foam) > 0.4 - wash * WASH.gaps ? colors.thinFoam : null;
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
