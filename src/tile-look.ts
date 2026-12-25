import { DENSITY_SCALES, SIZE_SCALES, adjusted, hasStraightEdges, paramsOf } from './tile-params.js';
import { PATTERN_COVERS } from './tile-patterns.js';
import { TALLEST } from './tile-peak.js';
import { emptyPixels, lightness, mixed, rgbOf, type Rgb } from './tile-pixels.js';
import { TILE_SIDE, type BoxShape, type RiseShape, type TileGate, type TileParamValues, type TilePicture, type TileProp, type TileRecipe, type TileStrip } from './tile-recipe.js';
import { RISES, isRise, type RiseRule } from './tile-rises.js';
import { drawEnlarged, drawSprite, type Sprite } from './tile-sprite.js';
import type { Rise, Summit } from './tile-summits.js';

/** A recipe made ready to draw at one number of pixels a cell. */
export interface TileLook {
  readonly height: number;
  readonly liquid: boolean;
  /** The band it lies in; null for a terrain that fills its cells. */
  readonly band: BandLook | null;
  /** It is a liquid with waves, which move. */
  readonly flows: boolean;
  /** The colour of the outline where the terrain lies over a lower one, and of the lit rim inside it. */
  readonly line: Rgb;
  readonly rim: Rgb;
  /** The colours from the land into it where it is a liquid under a higher terrain. */
  readonly bank: { readonly wall: Rgb; readonly foot: Rgb; readonly foam: Rgb; readonly thinFoam: Rgb };
  /** The ground's colour at pixel `x`, `y` of the map at {@link TILE_SIDE} pixels a cell, in a frame of moving water. */
  readonly ground: (x: number, y: number, frame: number) => Rgb;
  /** The props spread evenly, and how far apart they stand, in cells. */
  readonly props: readonly LookProp[];
  readonly spacing: number;
  /** How they stand: scattered, in rows, or one to a cell. */
  readonly layout: TileParamValues['layout'];
  /** What stands in the middle of each of its cells, where the strips beside it all go on to; null for a terrain that is no gate. */
  readonly gate: GateLook | null;
  /** The props that stand thicker and larger the further inside the terrain. */
  readonly growing: readonly GrowingProp[];
  /** What the ground of a terrain with {@link growing} props darkens to deep inside. */
  readonly deep: Rgb;
}

/** How a terrain that lies in a band runs through its cells. */
export interface BandLook {
  /** Half its width, in cells. */
  readonly half: number;
  /** It keeps its width where it parts, and is a bridge over water; else it fills all between the sides it leaves a cell by. */
  readonly isStrip: boolean;
  /** Its edges wander; else they are straight, or curves where it turns. */
  readonly wanders: boolean;
  /** The colour of the lines along it, a broken one in its middle where it has no {@link lanes}; null for none, and for a wall. */
  readonly line: Rgb | null;
  /** Of a road with four lanes, whose middle line is unbroken: how far off that the broken line on either side is, and half its width, in cells. */
  readonly lanes: { readonly off: number; readonly half: number } | null;
  /** How it stands up as a wall; null for one that lies flat. */
  readonly wall: WallLook | null;
}

/** How a wall is drawn, its top being the ground of the terrain. */
export interface WallLook {
  /** How high it stands, in pixels at {@link TILE_SIDE} a cell. */
  readonly rises: number;
  /** Its front, the joints there, the outline around it, and the edges of its top. */
  readonly face: Rgb;
  readonly joint: Rgb;
  readonly outline: Rgb;
  readonly edge: Rgb;
  /** The line along its front; null for none. */
  readonly line: Rgb | null;
  /** How many battlements a cell has along each edge of its top; 0 for even edges. */
  readonly teeth: number;
  readonly tower: PropSprite | null;
}

/** How the wall that a gate is in runs: across the map, down it, or slanted, from the left up or down. */
export type GateLie = 'across' | 'down' | 'rising' | 'falling';
export type GateLook = Readonly<Record<GateLie, PropSprite>>;

/** A prop drawn at one size, and its width and height in cells. */
export interface PropSprite {
  readonly sprite: Sprite;
  readonly width: number;
  readonly height: number;
}

export interface LookProp extends PropSprite {
  /** Of all the terrain's props, the share that is this one or one before it. */
  readonly upTo: number;
}

/** A prop drawn at any size; lengths in pixels at {@link TILE_SIDE} a cell. */
export interface GrowingProp {
  /** Of all the terrain's growing props, the share that is this one or one before it. */
  readonly upTo: number;
  /** The width and height in the recipe, its proportions. */
  readonly width: number;
  readonly height: number;
  /** How high it stands deepest inside a large terrain. */
  readonly tallest: number;
  /** How it grows: as the first of its shapes that rises, or as a mountain without one. */
  readonly rule: RiseRule;
  /** How far apart they stand, 1 for overlapping by about half. */
  readonly gap: number;
  /** What it is drawn of, one over the other. */
  readonly parts: readonly GrowingPart[];
}

export type GrowingPart =
  | { readonly shape: RiseShape; readonly drawn: (summit: Summit, scale: number) => Rise }
  /** The shapes between two that rise, `scale` times as large as in the recipe. */
  | { readonly drawnAt: (scale: number) => Sprite };

/** The amount at which growing props stand 1 {@link GrowingProp.gap} apart, and how many steps of it double or halve that. */
const EVEN_AMOUNT = 6;
const STEPS_TO_DOUBLE = 5;

/** How many of a prop stand on a cell by its amount, from 1. */
const PER_CELL = [0.12, 0.25, 0.4, 0.6, 0.85, 1.4, 2.2, 3.4, 5];
const MOST_AMOUNT = 9;
/** The most of a cell its props cover, in cells squared, counted by their canvases; the terrain's density counts on top, so a full one can still be denser. */
const MOST_COVERED = 1.15;
const MIN_COVER = 0.05;
/** The first of the layers' salts, and the step between two layers'. */
const LAYER_SALT = 100;
const DEEP: Rgb = [20, 22, 40];
/** The width of the band of a terrain with straight edges that is no strip, in tenths of a cell. */
const FULL_WIDTH = 8.4;
/** The least width of a straight strip with four lanes, in tenths of a cell, how far off its middle the lines beside that are, in cells, and the fewest pixels a cell has for them to be told apart. */
const LANES = { width: 7, off: 4.5 / TILE_SIDE, side: TILE_SIDE / 2 } as const;
/** The ground under a gate, which it hides. */
const GATE_BAND: BandLook = { half: 0.2, isStrip: true, wanders: false, line: null, lanes: null, wall: null };
const BLACK: Rgb = [0, 0, 0];
const LIT: Rgb = [255, 255, 240];
const FROTH: Rgb = [240, 250, 250];
/** How much lighter than its liquid foam must be to show on it. */
const FOAM_CONTRAST = 35;
/** The banks of a liquid: earth, and stone where people lined it. */
const EARTH = { wall: rgbOf('#7a4a34'), foot: rgbOf('#56301f') };
const STONE = { wall: rgbOf('#7f7a73'), foot: rgbOf('#4f4b48') };

export function lookOf(recipe: TileRecipe, side: number): TileLook {
  const { height, liquid } = recipe;
  const { density, size, layout } = paramsOf(recipe);
  const isStraight = hasStraightEdges(recipe);
  const { ground, props, strip, gate } = adjusted(recipe);
  const crowding = DENSITY_SCALES[density];
  const base = rgbOf(ground.base);
  const layers = ground.layers.map(({ pattern, color, size, amount }, i) => {
    const covers = PATTERN_COVERS[pattern];
    const cover = Math.max(MIN_COVER, amount / MOST_AMOUNT);
    const salt = LAYER_SALT * (i + 1);
    return { color: rgbOf(color), covers: (x: number, y: number, frame: number) => covers(x, y, size, cover, salt, frame) };
  }).reverse();
  const spread = props.filter(({ grows }) => !grows);
  const counts = spread.map(({ amount }) => PER_CELL[amount - 1]);
  const total = sum(counts);
  const covered = sum(spread.map(({ width, height }, i) => counts[i] * width * height / TILE_SIDE ** 2));
  return {
    height,
    liquid,
    band: gate ? GATE_BAND : strip || isStraight ? {
      half: (strip?.width ?? FULL_WIDTH) / 20,
      isStrip: strip !== undefined,
      wanders: !isStraight,
      line: strip?.line === undefined || strip.wall ? null : rgbOf(strip.line),
      lanes: strip && isStraight && strip.width >= LANES.width && side >= LANES.side ? { off: LANES.off, half: 0.5 / side } : null,
      wall: strip ? wallOf(strip, base, side) : null,
    } : null,
    flows: liquid && ground.layers.some(({ pattern }) => pattern === 'waves'),
    line: mixed(base, BLACK, 0.5),
    rim: mixed(base, [255, 255, 215], 0.3),
    bank: { ...(isStraight ? STONE : EARTH), ...foamOver(base, ground.layers) },
    ground: (x, y, frame) => {
      const moved = liquid ? frame : 0;
      for (const { covers, color } of layers) {
        if (covers(x, y, moved)) return color;
      }
      return base;
    },
    props: spread.map((prop, i) => ({ ...propSprite(prop, base, side), upTo: sum(counts.slice(0, i + 1)) / total })),
    spacing: 1 / Math.sqrt(total * Math.min(1, MOST_COVERED / covered) * crowding),
    layout,
    gate: gate ? gateOf(gate, base, side) : null,
    growing: growingProps(props.filter(({ grows }) => grows), base, SIZE_SCALES[size], crowding),
    deep: mixed(base, DEEP, 0.4),
  };
}

function propSprite(picture: TilePicture, ground: Rgb, side: number): PropSprite {
  return { sprite: drawSprite(picture, ground, side), width: picture.width / TILE_SIDE, height: picture.height / TILE_SIDE };
}

function gateOf({ across, down = across, slanted = across }: TileGate, ground: Rgb, side: number): GateLook {
  const pictures = new Map([across, down, slanted].map(picture => [picture, propSprite(picture, ground, side)]));
  const front = pictures.get(across)!;
  const rising = pictures.get(slanted)!;
  return { across: front, down: pictures.get(down)!, rising, falling: rising === front ? front : mirrored(rising) };
}

function mirrored(prop: PropSprite): PropSprite {
  const { pixels: { width, height, data }, rim } = prop.sprite;
  const pixels = emptyPixels(width, height);
  for (let at = 0; at < width * height; at++) {
    const from = at + width - 1 - 2 * (at % width);
    pixels.data.set(data.subarray(from * 4, from * 4 + 4), at * 4);
  }
  return { ...prop, sprite: { pixels, rim } };
}

function wallOf({ wall, line }: TileStrip, top: Rgb, side: number): WallLook | null {
  if (!wall) return null;
  const face = wall.face === undefined ? mixed(top, BLACK, 0.2) : rgbOf(wall.face);
  return {
    rises: wall.rises,
    face,
    joint: mixed(face, BLACK, 0.16),
    outline: mixed(face, BLACK, 0.62),
    edge: wall.edge === undefined ? mixed(top, LIT, 0.45) : rgbOf(wall.edge),
    line: line === undefined ? null : rgbOf(line),
    teeth: wall.teeth,
    tower: wall.tower ? propSprite(wall.tower, top, side) : null,
  };
}

/** The foam of a liquid of the colour `base`: the colour of its waves gone pale, so that lava glows, or darker than the liquid where that would not show. */
function foamOver(base: Rgb, layers: TileRecipe['ground']['layers']): Pick<TileLook['bank'], 'foam' | 'thinFoam'> {
  const waves = layers.find(({ pattern }) => pattern === 'waves');
  const crest = waves ? rgbOf(waves.color) : base;
  const pale = mixed(crest, FROTH, 0.65);
  const foam = lightness(pale) - lightness(base) < FOAM_CONTRAST ? mixed(base, DEEP, 0.3) : pale;
  return { foam, thinFoam: mixed(base, foam, 0.6) };
}

/** `props` on ground of the colour `ground`, `scale` times as large and `crowding` times as many. */
function growingProps(props: readonly TileProp[], ground: Rgb, scale: number, crowding: number): GrowingProp[] {
  const counts = props.map(({ amount }) => PER_CELL[amount - 1]);
  return props.map(({ width, height, amount, shapes }, i) => {
    const rule = RISES[shapes.find(isRise)?.kind ?? 'peak'];
    return {
      upTo: sum(counts.slice(0, i + 1)) / sum(counts),
      width,
      height,
      tallest: Math.min(TALLEST, rule.widest * height / width) * scale,
      rule,
      gap: 2 ** ((EVEN_AMOUNT - amount) / STEPS_TO_DOUBLE) / Math.sqrt(crowding),
      parts: partsOf(shapes, { width, height }, ground),
    };
  });
}

/** `shapes` in their order, those between two that rise drawn together. */
function partsOf(shapes: TileProp['shapes'], canvas: { readonly width: number; readonly height: number }, ground: Rgb): GrowingPart[] {
  const parts: GrowingPart[] = [];
  let boxes: BoxShape[] = [];
  const close = () => {
    if (boxes.length > 0) parts.push({ drawnAt: drawnOnce(boxes, canvas) });
    boxes = [];
  };
  for (const shape of shapes) {
    if (isRise(shape)) {
      close();
      parts.push({ shape, drawn: RISES[shape.kind].drawer(shape, ground) });
    } else if (shape.kind !== 'pixels') boxes.push(shape);
  }
  close();
  return parts;
}

/** Draws `shapes` once for each size, to a whole pixel of the canvas's height. */
function drawnOnce(shapes: readonly BoxShape[], canvas: { readonly width: number; readonly height: number }): (scale: number) => Sprite {
  const drawn = new Map<number, Sprite>();
  return scale => {
    const height = Math.max(1, Math.round(canvas.height * scale));
    let sprite = drawn.get(height);
    if (!sprite) drawn.set(height, sprite = drawEnlarged(shapes, canvas, height / canvas.height));
    return sprite;
  };
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
