import { aboveLook, type AboveLook } from './tile-above.js';
import { BUILDING_RULES } from './building-forms.js';
import { CLOSE, type FarView } from './far-view.js';
import { planOf, type LanePlan, type LaneRule } from './tile-lanes.js';
import { DENSITY_SCALES, SIZE_SCALES, bridgeBuildOf, hasStraightEdges, inkOf, isClimbing, paramsOf, spillOf, stripOf } from './tile-params.js';
import { PATTERN_COVERS } from './tile-patterns.js';
import { BLACK, emptyPixels, lightness, mixed, rgbOf, type Ink, type Pixels, type Rgb } from './tile-pixels.js';
import { MAX_LEVEL, CELL_SIDE, type BoxShape, type LargeBridgeBuild, type RiseShape, type TileBuildings, type TileFence, type TileFerry, type TileGate, type TileParamValues, type TilePicture, type TilePlot, type TileProp, type TileRecipe, type TileStrip } from './tile-recipe.js';
import { RISES, isRise } from './tile-rises.js';
import type { SpillLook } from './tile-spill.js';
import { drawScaled, drawSized, withGlow, type PropSprite, type Sprite } from './tile-sprite.js';
import { TALLEST, type RiseRule } from './tile-summits.js';
import { remembered, shared } from './tile-values.js';

/** A recipe made ready to draw at one number of pixels a cell, for somebody that far away. */
export interface TileLook {
  readonly height: number;
  /** Which of two that meet lies over the other: the higher one, but one that spills lies over all that do not. A wall goes by its height alone. */
  readonly rank: number;
  readonly liquid: boolean;
  /** The band it lies in; null for a terrain that fills its cells. */
  readonly band: BandLook | null;
  /** It is a liquid with waves, which move. */
  readonly flows: boolean;
  /** How it spills over the land beside it; null for one that does not. */
  readonly spill: SpillLook | null;
  /** The colour of the outline where the terrain lies over a lower one, and of the lit rim inside it. */
  readonly line: Rgb;
  readonly rim: Rgb;
  /** The colours from the land into it where it is a liquid under a higher terrain. */
  readonly bank: { readonly wall: Rgb; readonly foot: Rgb; readonly foam: Rgb; readonly thinFoam: Rgb };
  /** The ground's colour at pixel `x`, `y` of the map at {@link CELL_SIDE} pixels a cell, in a frame of moving water. */
  readonly ground: (x: number, y: number, frame: number) => Rgb;
  /** That colour under all its patterns. */
  readonly base: Rgb;
  /** How strongly it shines as it is at such a pixel, from 0 to 1; null for a ground that does nowhere. */
  readonly shining: ((x: number, y: number) => number) | null;
  /** The colour it shines in. */
  readonly shine: Rgb;
  /** The props spread evenly, and how far apart they stand, in cells. */
  readonly props: readonly LookProp[];
  readonly spacing: number;
  /** How they stand: scattered, in rows, or one to a cell. */
  readonly layout: TileParamValues['layout'];
  /** What stands in the middle of each of its cells, where the strips beside it all go on to; null for a terrain that is no gate. */
  readonly gate: GateLook | null;
  /** The bridge that it is; null for a terrain that is none. */
  readonly bridge: BridgeLook | null;
  /** The ferry that it is, whose cells are those of the water beside it; null for a terrain that is none. */
  readonly ferry: FerryLook | null;
  /** The buildings that cover it, which its props stand among; null for a terrain that is no city. */
  readonly city: CityLook | null;
  /** The plots that it is parted into, which its props stand along; null for a terrain without any. */
  readonly plots: PlotsLook | null;
  /** The props that stand thicker and larger the further inside the terrain. */
  readonly growing: readonly GrowingProp[];
  /** What the ground of a terrain with {@link growing} props darkens to deep inside. */
  readonly deep: Rgb;
  /** It goes up where it runs between mountains. */
  readonly climbs: boolean;
  /** What floats over it; null for nothing. */
  readonly above: AboveLook | null;
  /** The same terrain with its patterns in their `lit` colours; null where none has one. */
  readonly lit: () => TileLook | null;
}

/** How the buildings of a city are; lengths in pixels as close by, {@link CELL_SIDE} a cell. */
export interface CityLook {
  readonly rule: (typeof BUILDING_RULES)[TileBuildings['form']];
  readonly plan: LanePlan;
  /** Whether the buildings stand one to a cell, or joined in rows. */
  readonly isEach: boolean;
  readonly isJoined: boolean;
  /** How much larger than in the recipe all of a building is. */
  readonly scale: number;
  readonly storeys: number;
  /** The usual width, and the least and the most. */
  readonly width: number;
  readonly narrowest: number;
  readonly widest: number;
  /** How far in from the edge there can be fewer than elsewhere. */
  readonly fringe: number;
  readonly walls: readonly Rgb[];
  readonly roofs: readonly Rgb[];
  readonly beams: Rgb | null;
  readonly panels: Rgb | null;
  readonly windows: readonly Rgb[];
  /** What the lit windows shine in under a filter with lights. */
  readonly shines: readonly Rgb[];
  readonly signs: readonly Rgb[];
  readonly shops: readonly Rgb[];
  /** The colour of a pixel of its lanes and of the ground along them; null where that is the ground. */
  readonly paving: { readonly lane: TileLook['ground']; readonly edge: Rgb | null } | null;
  /** The light in the lanes, and the outlines. */
  readonly haze: readonly Rgb[];
  readonly line: Rgb;
  /** What stands in place of a building, and how often. */
  readonly props: readonly LookProp[];
  readonly propShare: number;
}

/** How a terrain is parted into plots. */
export interface PlotsLook {
  /** What lies on one, each as it is drawn and turned left to right. */
  readonly pictures: readonly LookProp[];
  /** How wide and high one is, in cells. */
  readonly span: number;
  /** The share of them that is taken. */
  readonly taken: number;
}

/** How a bridge is built in its size, its colours in ink; null for one that it does not have. */
export interface BridgeLook extends Pick<LargeBridgeBuild, 'form' | 'ends' | 'middle' | 'piers'> {
  readonly size: TileParamValues['size'];
  /** It is a large one with enough pixels a cell for all that such a one has on it to be told apart; else it has nothing at its ends, in its middle and on its piers. */
  readonly isGrand: boolean;
  readonly body: Rgb;
  readonly trim: Rgb;
  readonly roof: Rgb;
  readonly planks: Rgb | null;
  readonly lamp: Rgb | null;
  readonly inlay: Rgb | null;
  readonly shines: Rgb | null;
}

/** What a ferry has in its water, its colours in ink; null for one that it does not have. */
export interface FerryLook extends Pick<TileFerry, 'form'> {
  readonly body: Rgb;
  readonly trim: Rgb;
  readonly roof: Rgb;
  readonly sail: Rgb;
  readonly lamp: Rgb | null;
  readonly glass: Rgb | null;
  /** The planks of its jetties. */
  readonly jetty: Rgb;
}

/** Whether a terrain is a bridge or a ferry. */
export function isCrossing({ bridge, ferry }: TileLook): boolean {
  return bridge !== null || ferry !== null;
}

/** How a terrain that lies in a band runs through its cells. */
export interface BandLook {
  /** Half its width, in cells. */
  readonly half: number;
  /** It keeps its width where it parts, and is a bridge over water; else it fills all between the sides it leaves a cell by. */
  readonly isStrip: boolean;
  /** Its ground shows; else what is around it goes on under it. */
  readonly covers: boolean;
  /** Its edges wander; else they are straight, or curves where it turns. */
  readonly wanders: boolean;
  /** The colour of the lines along it, a broken one in its middle where it has no {@link lanes}; null for none, and for a wall. */
  readonly line: Rgb | null;
  /** Of a road with four lanes, whose middle line is unbroken: how far off that the broken line on either side is, and half its width, in cells. */
  readonly lanes: { readonly off: number; readonly half: number } | null;
  /** What it goes over water on; null where that is its ground. */
  readonly planks: Rgb | null;
  /** How it stands up as a wall; null for one that lies flat. */
  readonly wall: WallLook | null;
}

/** How a wall is drawn, its top being the ground of the terrain. */
export interface WallLook {
  /** How high it stands, in pixels at {@link CELL_SIDE} a cell. */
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
  readonly fence: TileFence | null;
  readonly tower: PropSprite | null;
}

/** How the wall that a gate is in runs: across the map, down it, or slanted, from the left up or down. */
export type GateLie = 'across' | 'down' | 'rising' | 'falling';
export type GateLook = Readonly<Record<GateLie, PropSprite>>;

export interface LookProp extends PropSprite {
  /** Of all the terrain's props, the share that is this one or one before it. */
  readonly upTo: number;
}

/** A prop drawn at any size; lengths in pixels at {@link CELL_SIDE} a cell. */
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
  /** The colour of the first of its shapes that rises; that of the ground without one. */
  readonly color: Rgb;
  /** Whether it is a mountain and not a hill. */
  readonly isPeak: boolean;
  /** Whether any of that shines. */
  readonly shines: boolean;
}

export type GrowingPart =
  | { readonly shape: RiseShape; readonly draw: ReturnType<RiseRule['drawer']> }
  /** The shapes between two that rise, `scale` times as large as in the recipe, where their canvas is `width` wide. */
  | { readonly drawnAt: (scale: number) => Sprite; readonly width: number };

/** The amount at which growing props stand 1 {@link GrowingProp.gap} apart, and how many steps of it double or halve that. */
const EVEN_AMOUNT = 6;
const STEPS_TO_DOUBLE = 5;

/** How many of a prop stand on a cell by its amount, from 1. */
const PER_CELL = [0.12, 0.25, 0.4, 0.6, 0.85, 1.4, 2.2, 3.4, 5];
/** The most of a cell its props cover, in cells squared, counted by their canvases; the terrain's density counts on top, so a full one can still be denser. */
const MOST_COVERED = 1.15;
const MIN_COVER = 0.05;
/** The first of the layers' salts, and the step between two layers'. */
const LAYER_SALT = 100;
const DEEP: Rgb = [20, 22, 40];
/** The share of the plots that is taken at a normal density. */
const TAKEN = 0.9;
/** About how many buildings a cell of a city has. */
const BUILDINGS_PER_CELL = 6;
/** The streets of a city in rows: how far apart they are down the map and across it, how wide the first are, and where in its strip a row has its foot. */
const STREETS = { block: 54, street: 5, row: 24, foot: 0.8 } as const;
/** How far in from the edge a city of normal density can be thinner. */
const FRINGE = 34;
/** The outlines of the buildings on ground of any colour. */
const LINE: Rgb = [28, 20, 28];
/** The width of the band of a terrain with straight edges that is no strip, in tenths of a cell. */
const FULL_WIDTH = 8.4;
/** The least width of a straight strip with four lanes, in tenths of a cell, how far off its middle the lines beside that are, in cells, and the fewest pixels a cell has for them to be told apart. */
const LANES = { width: 7, off: 4.5 / CELL_SIDE, side: CELL_SIDE / 2 } as const;
/** The fewest pixels a cell has for the bends of what climbs to be told from its edges. */
const CLIMB_SIDE = CELL_SIDE / 2;
/** The fewest pixels a cell has for all that a large bridge has on it. */
const GRAND_SIDE = CELL_SIDE / 2;
/** The fewest pixels a cell of the plan of a city has for the joints and the edge of a lane, lines of one of 24: with fewer they break into dots or cover all of it. */
const PAVING_SIDE = 20;
/** The fewest pixels a battlement and the gap after it take on a wall seen from far away: finer ones would be dark spots on it. */
const TOOTH = 3;
/** The ground under a gate, which it hides. */
const GATE_BAND: BandLook = { half: 0.2, isStrip: true, covers: true, wanders: false, line: null, lanes: null, planks: null, wall: null };
export const LIT: Rgb = [255, 255, 240];
/** A sail without a colour of its own. */
const CANVAS = '#f0e6cc';
const FROTH: Rgb = [240, 250, 250];
/** How much lighter than its liquid foam must be to show on it. */
const FOAM_CONTRAST = 35;
/** The banks of a liquid: earth, and stone where people lined it. */
const EARTH = { wall: rgbOf('#7a4a34'), foot: rgbOf('#56301f') };
const STONE = { wall: rgbOf('#7f7a73'), foot: rgbOf('#4f4b48') };

/** Half of how wide a fence is on the ground, in pixels: a line of one. */
const THIN = 0.5;

export function lookOf(recipe: TileRecipe, side: number, view: FarView = CLOSE): TileLook {
  const { height, liquid, ground, props, gate, buildings, plots, above } = recipe;
  const { density, size, layout } = paramsOf(recipe);
  const isStraight = hasStraightEdges(recipe);
  const strip = stripOf(recipe);
  const spill = spillOf(recipe);
  const ink = inkOf(recipe);
  const { grows, rises, widens } = view;
  const crowding = DENSITY_SCALES[density];
  const base = ink(ground.base);
  const picture = (drawn: TilePicture, scale: number) => drawSized(drawn, base, side, ink, scale);
  const spread = props.filter(({ grows }) => !grows).map(prop => ({ ...picture(prop, SIZE_SCALES[size] * grows), count: PER_CELL[prop.amount - 1] }));
  const counts = spread.map(({ count }) => count);
  const total = sum(counts);
  const placed = shared(spread, counts);
  const city = buildings ? cityOf(buildings, base, ink, { density: crowding, size: SIZE_SCALES[size], layout, grows, isFine: side * grows >= PAVING_SIDE }, placed, total) : null;
  const soil = soilOf(ground, ink);
  const covered = sum(spread.map(({ count, width, height }) => count * width * height));
  let lit: TileLook | null = null;
  return {
    height,
    rank: spill ? height + MAX_LEVEL + 1 : height,
    liquid,
    band: gate ? { ...GATE_BAND, covers: gate.across.width >= CELL_SIDE } : strip || isStraight ? {
      half: strip?.wall?.fence ? THIN / side : Math.min(0.5, (strip?.width ?? FULL_WIDTH) / 20 * widens),
      isStrip: strip !== undefined,
      covers: !strip?.wall?.fence,
      wanders: !isStraight,
      line: strip?.line === undefined || strip.wall ? null : ink(strip.line),
      lanes: strip && isStraight && strip.width >= LANES.width && side >= LANES.side ? { off: LANES.off * widens, half: 0.5 / side } : null,
      planks: strip?.planks === undefined || strip.wall ? null : ink(strip.planks),
      wall: strip ? wallOf(strip, base, ink, picture, side, widens) : null,
    } : null,
    flows: liquid && ground.layers.some(({ pattern }) => pattern === 'waves'),
    spill,
    line: mixed(base, BLACK, 0.5),
    rim: mixed(base, [255, 255, 215], 0.3),
    bank: { ...(isStraight ? STONE : EARTH), ...foamOver(base, ground.layers, ink) },
    ground: city && !city.isEach ? pavedOver(soil, city, grows) : liquid ? soil : (x, y) => soil(x, y, 0),
    base,
    shining: ground.shines ? () => 1 : shiningLanes(city, grows),
    shine: buildings?.lanes && !ground.shines ? ink(buildings.lanes.base) : base,
    props: city ? [] : placed,
    spacing: grows / Math.sqrt(total * Math.min(1, MOST_COVERED * grows * grows / covered) * crowding),
    layout: plots ? 'scattered' : layout,
    gate: gate ? gateOf(gate, drawn => picture(drawn, SIZE_SCALES[size] * widens)) : null,
    bridge: bridgeOf(recipe, ink, side),
    ferry: recipe.ferry ? ferryOf(recipe.ferry, ink) : null,
    city,
    plots: plots ? plotsOf(plots, prop => picture(prop, SIZE_SCALES[size] * grows), SIZE_SCALES[size] * grows, crowding) : null,
    growing: growingProps(props.filter(({ grows }) => grows), base, ink, side, SIZE_SCALES[size] * rises, crowding),
    deep: mixed(base, DEEP, 0.4),
    climbs: isClimbing(recipe) && side >= CLIMB_SIDE,
    above: above && view.floats ? aboveLook(above, ink, side) : null,
    // Made only once somebody has it get dark. V8 looks every field of an object with a getter up by its name, and the looks are read for each pixel.
    lit: () => lit ??= ground.layers.some(layer => layer.lit !== undefined) ? lookOf(litRecipe(recipe), side, view) : null,
  };
}

function bridgeOf(recipe: TileRecipe, ink: Ink, side: number): BridgeLook | null {
  const build = bridgeBuildOf(recipe);
  if (!build) return null;
  const { size } = paramsOf(recipe);
  const isGrand = size === 'large' && side >= GRAND_SIDE;
  const { form, color, ends, middle, piers } = build;
  const inked = (part: 'trim' | 'planks' | 'roof' | 'lamp' | 'inlay' | 'shines') => (build[part] === undefined ? null : ink(build[part]));
  const trim = inked('trim') ?? mixed(ink(color), LIT, 0.4);
  return { form, size, isGrand, body: ink(color), trim, roof: inked('roof') ?? trim, planks: inked('planks'), lamp: inked('lamp'), inlay: inked('inlay'), shines: inked('shines'), ...(isGrand && { ends, middle, piers }) };
}

function ferryOf({ form, color, trim, roof, sail, lamp, glass, jetty = color }: TileFerry, ink: Ink): FerryLook {
  const inked = (one: string | undefined) => (one === undefined ? null : ink(one));
  const body = ink(color);
  const band = inked(trim) ?? mixed(body, BLACK, 0.35);
  return { form, body, trim: band, roof: inked(roof) ?? band, sail: ink(sail ?? CANVAS), lamp: inked(lamp), glass: inked(glass), jetty: ink(jetty) };
}

function plotsOf(plots: readonly TilePlot[], picture: (drawn: TilePicture) => PropSprite, span: number, density: number): PlotsLook {
  const pictures = plots.map(picture).flatMap(one => [one, mirrored(one)]);
  return { pictures: shared(pictures, plots.flatMap(({ amount }) => [amount, amount])), span, taken: Math.min(1, TAKEN * density) };
}

/** `recipe` with the `lit` colours of its patterns for their colours. */
function litRecipe(recipe: TileRecipe): TileRecipe {
  const { ground } = recipe;
  return { ...recipe, ground: { ...ground, layers: ground.layers.map(({ lit, ...layer }) => (lit === undefined ? layer : { ...layer, color: lit })) } };
}

/** The ground of `base` with its patterns over it. */
function soilOf({ base, layers }: Pick<TileRecipe['ground'], 'base' | 'layers'>, ink: Ink): TileLook['ground'] {
  const color = ink(base);
  const over = layers.map(({ pattern, color: drawn, size, amount }, i) => ({
    color: ink(drawn),
    covers: PATTERN_COVERS[pattern](size, Math.max(MIN_COVER, amount / MAX_LEVEL), LAYER_SALT * (i + 1)),
  })).reverse();
  return (x, y, frame) => {
    for (const { covers, color: drawn } of over) {
      if (covers(x, y, frame)) return drawn;
    }
    return color;
  };
}

/** The ground `soil` of `city` with its lanes. */
function pavedOver(soil: TileLook['ground'], city: CityLook, grows: number): TileLook['ground'] {
  const { plan, paving, rule } = city;
  return (x, y) => {
    const [atX, atY] = [Math.floor(x / grows), Math.floor(y / grows)];
    const isLane = plan.isLane(atX, atY);
    const own = isLane ? paving?.lane(x, y, 0) : paving?.edge && plan.isBesideLane(atX, atY) ? paving.edge : null;
    return rule.pave(own ?? soil(x, y, 0), atX, atY, isLane, city);
  };
}

/** How strongly the light in the lanes of `city` shines; null for one without. */
function shiningLanes(city: CityLook | null, grows: number): TileLook['shining'] {
  if (!city || city.isEach) return null;
  const { plan, signs, rule: { shining } } = city;
  return shining && signs.length > 0 ? ((x, y) => {
    const [atX, atY] = [Math.floor(x / grows), Math.floor(y / grows)];
    return shining(atX, atY, plan.isLane(atX, atY), city);
  }) : null;
}

/** The city of `buildings` on ground of the colour `ground`, with `props` among them, `perCell` of which would stand on a cell. */
function cityOf(
  { form, walls, roofs, beams, panels, windows, shines = windows, signs, shops, lanes, storeys, width }: TileBuildings,
  ground: Rgb,
  ink: Ink,
  { density, size, layout, grows, isFine }: { readonly density: number; readonly size: number; readonly layout: TileParamValues['layout']; readonly grows: number; readonly isFine: boolean },
  props: readonly LookProp[],
  perCell: number,
): CityLook {
  const rule = BUILDING_RULES[form];
  const [inWalls, inSigns] = [walls, signs ?? []].map(colors => colors.map(ink));
  return {
    rule,
    plan: planOf(lanesOf(rule.lanes, density, size, layout)),
    isEach: layout === 'each',
    isJoined: layout === 'rows',
    scale: size,
    storeys,
    width: width * size,
    narrowest: Math.max(3, Math.round(width * size * 0.55)),
    widest: Math.round(width * size * 1.55),
    fringe: FRINGE / density / grows,
    walls: inWalls,
    roofs: roofs ? roofs.map(ink) : inWalls.map(wall => mixed(wall, LIT, 0.25)),
    beams: beams === undefined ? null : ink(beams),
    panels: panels === undefined ? null : ink(panels),
    windows: (windows ?? []).map(ink),
    shines: (shines ?? []).map(ink),
    signs: inSigns,
    shops: (shops ?? []).map(ink),
    paving: lanes ? { lane: soilOf(isFine ? lanes : { base: lanes.base, layers: [] }, ink), edge: lanes.edge === undefined || !isFine ? null : ink(lanes.edge) } : null,
    haze: inSigns.length > 0 ? inSigns.slice(0, 3).map(sign => mixed(sign, ground, 0.55)) : [ground],
    line: mixed(LINE, ground, 0.2),
    props,
    propShare: Math.min(0.5, perCell / BUILDINGS_PER_CELL),
  };
}

/** The lanes of a city: the denser it is, the more of them are shut and the narrower they are. */
function lanesOf({ quarter, closed, widest, squares }: (typeof BUILDING_RULES)[TileBuildings['form']]['lanes'], density: number, size: number, layout: TileParamValues['layout']): LaneRule {
  const open = 1 / Math.sqrt(density);
  if (layout === 'rows') {
    const row = Math.round(STREETS.row * size * (1 + open) / 2);
    return { way: 'streets', block: STREETS.block * size, street: Math.round(STREETS.street * open), row, foot: Math.round(row * STREETS.foot) };
  }
  return { way: 'net', quarter: quarter * size, closed: closed * density, widest: widest * open, squares };
}

function gateOf({ across, down, slanted }: TileGate, picture: (drawn: TilePicture) => PropSprite): GateLook {
  const front = picture(across);
  const rising = slanted ? picture(slanted) : front;
  return { across: front, down: down ? picture(down) : front, rising, falling: slanted ? mirrored(rising) : front };
}

function mirrored(prop: PropSprite): PropSprite {
  const { pixels, rim, light } = prop.sprite;
  return { ...prop, sprite: { pixels: turned(pixels), rim, ...(light && { light: turned(light) }) } };
}

/** `pixels` with left and right the other way round. */
function turned({ width, height, data }: Pixels): Pixels {
  const pixels = emptyPixels(width, height);
  for (let at = 0; at < width * height; at++) {
    const from = at + width - 1 - 2 * (at % width);
    pixels.data.set(data.subarray(from * 4, from * 4 + 4), at * 4);
  }
  return pixels;
}

function wallOf({ wall, line }: TileStrip, top: Rgb, ink: Ink, picture: (drawn: TilePicture, scale: number) => PropSprite, side: number, widens: number): WallLook | null {
  if (!wall) return null;
  const face = wall.face === undefined ? mixed(top, BLACK, 0.2) : ink(wall.face);
  return {
    rises: wall.rises * widens,
    face,
    joint: mixed(face, BLACK, 0.16),
    outline: mixed(face, BLACK, 0.62),
    edge: wall.edge === undefined ? mixed(top, LIT, 0.45) : ink(wall.edge),
    line: line === undefined ? null : ink(line),
    teeth: widens > 1 && wall.teeth * TOOTH > side ? 0 : wall.teeth,
    fence: wall.fence ?? null,
    tower: wall.tower ? picture(wall.tower, widens) : null,
  };
}

/** The foam of a liquid of the colour `base`: the colour of its waves gone pale, so that lava glows, or darker than the liquid where that would not show. */
function foamOver(base: Rgb, layers: TileRecipe['ground']['layers'], ink: Ink): Pick<TileLook['bank'], 'foam' | 'thinFoam'> {
  const waves = layers.find(({ pattern }) => pattern === 'waves');
  const crest = waves ? ink(waves.color) : base;
  const pale = mixed(crest, FROTH, 0.65);
  const foam = lightness(pale) - lightness(base) < FOAM_CONTRAST ? mixed(base, DEEP, 0.3) : pale;
  return { foam, thinFoam: mixed(base, foam, 0.6) };
}

/** `props` on ground of the colour `ground`, on a map of `side` pixels a cell, `scale` times as large and `crowding` times as many. */
function growingProps(props: readonly TileProp[], ground: Rgb, ink: Ink, side: number, scale: number, crowding: number): GrowingProp[] {
  return shared(props, props.map(({ amount }) => PER_CELL[amount - 1])).map(({ width, height, amount, shapes, upTo }) => {
    const rising = shapes.find(isRise);
    const rule = RISES[rising?.kind ?? 'peak'];
    return {
      upTo,
      width,
      height,
      tallest: Math.min(TALLEST, rule.widest * height / width) * scale,
      rule,
      gap: 2 ** ((EVEN_AMOUNT - amount) / STEPS_TO_DOUBLE) / Math.sqrt(crowding),
      parts: partsOf(shapes, { width, height }, ground, ink, side),
      color: rising ? ink(rising.color) : ground,
      isPeak: shapes.some(({ kind }) => kind === 'peak'),
      shines: shapes.some(shape => 'shines' in shape && shape.shines !== undefined),
    };
  });
}

/** `shapes` in their order, those between two that rise drawn together. */
function partsOf(shapes: TileProp['shapes'], canvas: { readonly width: number; readonly height: number }, ground: Rgb, ink: Ink, side: number): GrowingPart[] {
  const parts: GrowingPart[] = [];
  let boxes: BoxShape[] = [];
  const close = () => {
    if (boxes.length > 0) parts.push({ drawnAt: drawnOnce(boxes, canvas, ground, ink, side), width: canvas.width });
    boxes = [];
  };
  for (const shape of shapes) {
    if (isRise(shape)) {
      close();
      parts.push({ shape, draw: RISES[shape.kind].drawer(shape, ground, ink) });
    } else if (shape.kind !== 'pixels') boxes.push(shape);
  }
  close();
  return parts;
}

/** Draws `shapes` once for each size, to a whole pixel of the canvas's height, on a map of `side` pixels a cell. */
function drawnOnce(shapes: readonly BoxShape[], canvas: { readonly width: number; readonly height: number }, ground: Rgb, ink: Ink, side: number): (scale: number) => Sprite {
  const drawn = remembered(height => withGlow(drawScaled({ ...canvas, shapes }, ground, ink, height / canvas.height), side));
  return scale => drawn(Math.max(1, Math.round(canvas.height * scale)));
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}
