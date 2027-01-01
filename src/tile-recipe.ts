import { COLOR_SCHEMA, SHOWN_MISTAKES, color, flag, isAbsent, list, mapping, named, oneByKind, oneOf, optional, own, someOf, text, whole, without, type Field, type FieldsOf, type Raw, type TileProblem } from './tile-fields.js';
import { TILE_PIECES, type TilePiece } from './tile-pieces.js';
import { ABOVE_WORDS, BRIDGE_ENDS, BRIDGE_FORMS, BRIDGE_MIDDLES, BRIDGE_PIERS, BUILDING_FORMS, FERRY_FORMS, FILLED_SHAPES, MAX_LEVEL, MIN_STRIP, TILE_LIMITS, TILE_PARAMS, TILE_PARAM_KEYS, TILE_PATTERNS, CELL_SIDE, type AboveKind, type AboveWord, type BoxShapeKind, type BridgeEnds, type BridgeForm, type BridgeMiddle, type BridgePiers, type BuildingForm, type FerryForm, type TileParams, type TilePattern } from './tile-terms.js';
import { isRecord } from './tile-values.js';

export type { TileProblem } from './tile-fields.js';
export * from './tile-terms.js';

/** A pattern of one colour over the ground. */
export interface TileLayer {
  readonly pattern: TilePattern;
  readonly color: string;
  /** The colour it has instead while a filter whose `lights` are 0.5 or more lies over the whole map, as at night. */
  readonly lit?: string;
  /** From 1, fine, to 16, coarse. */
  readonly size: number;
  /** From 1, sparse, to 9, dense. */
  readonly amount: number;
}

/** A shape that fills its box; a line goes from `x`, `y` to `x + w`, `y + h`. */
export interface BoxShape {
  readonly kind: BoxShapeKind;
  /** From the left of the canvas. */
  readonly x: number;
  /** From its top. */
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly color: string;
  /** Unshaded, with a little light around it. */
  readonly glow: boolean;
  /** The colour it shines in under a filter with `lights`, at night for one, with a glow around it. By day it has its `color`. */
  readonly shines?: string;
}

/** A mountain with its foot along the bottom of the box: its light, veins and outline come from `color`. */
export interface PeakShape extends Omit<BoxShape, 'kind' | 'glow' | 'shines'> {
  readonly kind: 'peak';
  /** What covers its tip, snow for one. */
  readonly top?: string;
}

/** A round, low hill with its foot along the bottom of the box, where it fades into the ground: its light, its shade and its outline come from `color`. One that grows is drawn only on its own land. */
export interface MoundShape extends Omit<BoxShape, 'kind' | 'glow' | 'shines'> {
  readonly kind: 'mound';
}

/** Pixels drawn as they are. */
export interface PixelShape extends Pick<BoxShape, 'x' | 'y'> {
  readonly kind: 'pixels';
  /** A character for each pixel; `.` and a space draw nothing. */
  readonly rows: readonly string[];
  /** The colour of each character. */
  readonly palette: Readonly<Record<string, string>>;
  /** The colour that some of these characters, lit windows for one, shine in under a filter with `lights`, at night for one, with a glow around them. By day they have that of the `palette`. */
  readonly shines?: Readonly<Record<string, string>>;
}

/** The shapes that rise into ranges when a prop of them grows. */
export type RiseShape = PeakShape | MoundShape;

export type TileShape = BoxShape | RiseShape | PixelShape;

/** A picture of shapes on a canvas. */
export interface TilePicture {
  /** Drawn one over the other, the first at the bottom. */
  readonly shapes: readonly TileShape[];
  /** The width of its canvas in pixels; a cell is 24. */
  readonly width: number;
  /** The height of its canvas in pixels. */
  readonly height: number;
}

/** Something small that stands on the terrain. */
export interface TileProp extends TilePicture {
  /** For whoever reads the look. */
  readonly name: string;
  /** From 1, one in many cells, to 9, several in each. */
  readonly amount: number;
  /**
   * It stands thicker and larger the further inside the terrain, as mountains do, and not along the edge: `width` and `height` are only its proportions.
   * Any other is spread evenly, at that size. Not with `pixels`.
   */
  readonly grows: boolean;
}

/** A prop that is a ready-made picture. */
export interface PieceProp extends Pick<TileProp, 'name' | 'amount'> {
  /** The name of a ready-made picture. */
  readonly part: TilePiece;
  /** The colour of its body; as it is drawn without one. */
  readonly color?: string;
}

/** A plot with a home on it, seen from above: what is around it, the yards with what is in them, the house, and its piece of the lane along the bottom. */
export interface TilePlot extends TilePicture {
  /** For whoever reads the look. */
  readonly name: string;
  /** How common it is among the plots, from 1 to 9. */
  readonly amount: number;
}

/** How a strip stands up as a wall, with its ground on top. */
export interface TileWall {
  /** Its front; the ground, darker, without it. */
  readonly face?: string;
  /** The edges of its top; the ground, lighter, without it. */
  readonly edge?: string;
  /** What stands at its ends, corners and gates. */
  readonly tower?: TilePicture;
  /** How high it stands, in pixels. */
  readonly rises: number;
  /** How many battlements a cell has along each edge; 0 for even edges. */
  readonly teeth: number;
  /** Makes it a fence, one line on the ground that the land beside it goes on under, with no top, whatever its width. */
  readonly fence?: TileFence;
}

/** What a fence is made of. */
export interface TileFence {
  /** Every how many pixels a post stands, in the colour of the `face`; twice as far apart straight down the map, where they would run together. */
  readonly posts: number;
  /** How many rails or wires run from post to post, in the colour of the `edge`. */
  readonly rails: number;
}

/** How a terrain runs through its cells as a strip. */
export interface TileStrip {
  /** The colour of the markings along its middle, or of a line along the front of a `wall`. */
  readonly line?: string;
  /** The colour of the planks it goes over water on; its ground goes on there without it. Not for a `wall`. */
  readonly planks?: string;
  readonly wall?: TileWall;
  /** In tenths of a cell, from 2 to 9; from 1 with a `wall`. */
  readonly width: number;
}

/** What stands in the middle of each cell of a gate, by how the wall there runs. One left out is as `across`. */
export interface TileGate {
  /** Where the wall runs across the map. Under one narrower than a cell the way through and the land show, and a wall that runs another way goes on up to it. */
  readonly across: TilePicture;
  /** Where it runs down the map. */
  readonly down?: TilePicture;
  /** Where it runs from the lower left to the upper right; mirrored for the other way. */
  readonly slanted?: TilePicture;
}

/** What the lanes of a city are paved with. */
export interface TileLanes {
  readonly base: string;
  /** Patterns over the base, the last one on top. */
  readonly layers: readonly Omit<TileLayer, 'lit'>[];
  /** The colour of the ground along them, as a kerb; that of all the ground without it. */
  readonly edge?: string;
}

/** The buildings of a city, which cover all of its land but the lanes between them. */
export interface TileBuildings {
  /** `gabled`: with a pitched roof, about half of them their gable to the front. `curved`: with a tiled roof that is flatter towards its upturned eaves, some with a second one over it. `flat`: with a flat roof. `tower`: high, the more so the further inside, with a haze of light at the foot. `spire`: as high, but slender and dark at the foot, most of them running to a point. */
  readonly form: BuildingForm;
  /** The colours of the walls, one for each building by chance. */
  readonly walls: readonly string[];
  /** The colours of the roofs; made from those of the walls without them. Some quarters have more of the first half of them, others of the second. */
  readonly roofs?: readonly string[];
  /** The colour of the timbers in the walls; none without it. */
  readonly beams?: string;
  /** The colour of the solar panels that cover the roofs of `flat` buildings; none without it. */
  readonly panels?: string;
  /** The colours of lit windows; all are dark without them. */
  readonly windows?: readonly string[];
  /** The colours of the lit windows under a filter with `lights`, at night for one; those of `windows` without it. */
  readonly shines?: readonly string[];
  /** The colours of signs and shop fronts, and of the light in the lanes between towers, most of all the first three. */
  readonly signs?: readonly string[];
  /** The colours of the signs of shops, each a lit band over a bright glass front: about every fifth `flat` building has one for its ground floor, and most of the high ones among them. None without it. */
  readonly shops?: readonly string[];
  /** What the lanes between them are paved with; the ground, a little lighter between pitched roofs, without it. */
  readonly lanes?: TileLanes;
  /** About how many storeys a building has. */
  readonly storeys: number;
  /** About how wide a building is, in pixels; a cell is 24. */
  readonly width: number;
}

/** How a bridge is built. */
export interface BridgeBuild {
  /** `planks`: a deck of planks on posts. `rope`: planks that hang on ropes. `boats`: planks on boats. `arches`: arches of stone. `beams`: a level deck on piers. `truss`: a deck between two trusses. `cables`: one that hangs on a curved cable between pylons. `stays`: one on straight cables from the tops of its pylons. */
  readonly form: BridgeForm;
  /** The colour of what it is built of. */
  readonly color: string;
  /** The colour of its rails, ropes, trusses or cables, or of the boats that carry it; one that goes with what it is built of without it. */
  readonly trim?: string;
  /** The colour of the planks one goes over it on; the ground of the terrain without it, but for `planks`, `rope` and `boats`, whose planks have the `color`. */
  readonly planks?: string;
}

/** How a large bridge is built. */
export interface LargeBridgeBuild extends BridgeBuild {
  /** The colour of its roofs and banners; that of its trim without it. */
  readonly roof?: string;
  /** The colour of its lamps, which shine under a filter with `lights`, at night for one; none without it. */
  readonly lamp?: string;
  /** The colour of the strip along the middle of the way over it; none without it. */
  readonly inlay?: string;
  /** The colour that the edges and the cables of one with `cables` or `stays` have, and shine in under a filter with `lights`, at night for one. */
  readonly shines?: string;
  /** What stands at both sides of its ends. Not for one with `cables` or `stays`. */
  readonly ends?: BridgeEnds;
  /** What stands in its middle where it is long enough: a `pavilion` or a `kiosk` on one with `arches`, or `signs` on one with `cables` or `stays`. */
  readonly middle?: BridgeMiddle;
  /** What stands on its piers where it is long enough. For one with `arches` or a `truss`. */
  readonly piers?: BridgePiers;
}

/** A bridge by its `size`; one that is left out is built as the nearest of the others. The ground of the terrain is what one goes over it on. */
export interface TileBridge {
  /** A narrow one, for people on foot. */
  readonly small?: BridgeBuild;
  /** One as wide as a road. */
  readonly normal?: BridgeBuild;
  /** One about twice as wide. */
  readonly large?: LargeBridgeBuild;
}

/** What a ferry has in its water. */
export interface TileFerry {
  /** Its boat. `sail`: with a square sail. `lateen`: with a slanted one. `canopy`: under a round canopy. `pavilion`: under a roof on posts. `steam`: a steamer with paddle wheels. `raft`: a raft with a hut. `motor`: a motor boat with a cabin. `gondola`: a slender one with a high bow. `pod`: a round one under a dome. */
  readonly form: FerryForm;
  /** The colour of the hull. */
  readonly color: string;
  /** The colour of the band along the hull; one that goes with that without it. */
  readonly trim?: string;
  /** The colour of the roof, the canopy or the dome, and of the stripes on a square sail; that of the trim without it. */
  readonly roof?: string;
  /** The colour of the sail; a pale one without it. */
  readonly sail?: string;
  /** The colour of the lamps, which shine under a filter with `lights`, at night for one, and the windows with them; none do without it. */
  readonly lamp?: string;
  /** The colour of the windows by day; that of the lamps without it. */
  readonly glass?: string;
  /** The colour of the planks of its jetties; that of the hull without it. */
  readonly jetty?: string;
}

/** What floats over a terrain and a little past it. */
export interface TileAbove {
  /** What it is, and with it how it is drawn and how far past the terrain it goes. */
  readonly kind: AboveKind;
  /** From 1, few, to 9, many. */
  readonly amount: number;
  /** One to four, from its light to its shade. */
  readonly colors: readonly string[];
}

/** A recipe as it is written, where a prop can name its picture, and a word what floats over it or what its wall is made of. */
export interface WrittenRecipe extends Omit<TileParams, 'above'> {
  readonly ground: {
    readonly base: string;
    /** Patterns over the base, the last one on top. */
    readonly layers: readonly TileLayer[];
    /** It shines in its own colours under a filter with `lights`, as lava does at night. */
    readonly shines?: boolean;
  };
  /** From 0 to 9: where two terrains meet, the higher one lies over the lower one. */
  readonly height: number;
  /** It has a bank and foam where another terrain lies over it, and its `waves` move. */
  readonly liquid: boolean;
  /** It runs through its cells as a strip, as roads and walls do, and the land beside them fills the rest. Not for a liquid. */
  readonly strip?: TileStrip;
  /** What stands in the middle of each cell of a gate, where the strips beside it go on to; the land there fills the rest. Not for a liquid or a strip. */
  readonly gate?: TileGate;
  /** The buildings of a city, whose props take the place of one now and then. Not for a liquid, a strip or a gate, nor with props that grow. */
  readonly buildings?: TileBuildings;
  /**
   * The plots of a quarter of homes, side by side in rows, each row half a plot off the next, as they are drawn or turned left to right. One fills a cell with a canvas of 24 × 24 pixels, the most it can have.
   * Each lies on the map whole or not at all; the `props` stand along their edges, and more of them where none lies. Not for a liquid, a strip, a gate or a city, nor with props that grow.
   */
  readonly plots?: readonly TilePlot[];
  /** It is a bridge: what is around its cells, water most of all, goes on under it. One that says how it is built and not for which `size` is a normal one. Not for a liquid, a strip, a gate, a city or plots. */
  readonly bridge?: TileBridge | BridgeBuild;
  /** It is a ferry: a cell of the water beside it, with a jetty at each shore there and a boat. Only for a liquid, whose own ground shows where there is no water beside it. */
  readonly ferry?: TileFerry;
  /** What stands on it. Nothing does on a wall, in a gate, on a bridge or in the water of a ferry. */
  readonly props: readonly (TileProp | PieceProp)[];
  /** What floats over it: a word for how the style of the map draws that, or how it is drawn. */
  readonly above?: AboveWord | TileAbove;
}

/** How a terrain looks. Colours are `#rrggbb`, every number is in its range and no list is over its limit. */
export interface TileRecipe extends Omit<WrittenRecipe, 'material'> {
  /** It is a bridge: what is around its cells, water most of all, goes on under it. */
  readonly bridge?: TileBridge;
  /** What stands on it. Nothing does on a wall, in a gate, on a bridge or in the water of a ferry. */
  readonly props: readonly TileProp[];
  /** What floats over it. */
  readonly above?: TileAbove;
}

const LANE_LAYER = mapping<Omit<TileLayer, 'lit'>>('A layer', {
  pattern: oneOf(TILE_PATTERNS),
  color: color(),
  size: whole(1, 16, 5),
  amount: whole(1, MAX_LEVEL, 4),
});
const LAYER = mapping<TileLayer>('A layer', { ...LANE_LAYER.fields, lit: optional(color()) });

/** The characters of a pixel row that draw nothing. */
const BLANK = '. ';

/** A colour for each of some characters. */
const PALETTE: Field<PixelShape['palette']> = {
  schema: {
    type: 'object',
    maxProperties: TILE_LIMITS.colors,
    propertyNames: { type: 'string', pattern: '^[!-\\-/-\\uD7FF\\uE000-\\uFFFF]$' },
    additionalProperties: color().schema,
  },
  read: (raw, path, report) => {
    if (!isRecord(raw)) {
      report(path, 'The colours of characters must be a mapping.');
      return null;
    }
    const keys = Object.keys(raw);
    if (keys.length > TILE_LIMITS.colors) report(path, `At most ${TILE_LIMITS.colors} colours count; the rest is left out.`);
    return Object.fromEntries(keys.slice(0, TILE_LIMITS.colors).flatMap(key => {
      if (key.length === 1 && !BLANK.includes(key)) {
        const value = color().read(raw[key], [...path, key], report);
        return value === null ? [] : [[key, value]];
      }
      report(path, 'A palette key must be one character other than `.` and a space.');
      return [];
    }));
  },
};

/** {@link PixelShape} on a canvas of up to `side` pixels. */
const pixelsWithin = (side: number) => {
  const row: Field<string> = {
    schema: { type: 'string', maxLength: side },
    read: (raw, path, report) => {
      if (typeof raw !== 'string') report(path, 'A row of pixels must be a string.');
      else if (raw.length > side) report(path, `A row has at most ${side} pixels; the rest is left out.`);
      return typeof raw === 'string' ? raw.slice(0, side) : '';
    },
  };
  const { schema, read: readRows } = list(row, side);
  const pixels = mapping<PixelShape>('A shape', {
    kind: oneOf(['pixels']),
    x: whole(-side, side, 0),
    y: whole(-side, side, 0),
    rows: { schema: { ...schema, minItems: 1 }, read: readRows },
    palette: PALETTE,
    shines: optional(PALETTE),
  });
  const read: typeof pixels.read = (raw, path, report) => {
    const [rows, palette] = isRecord(raw) ? [own(raw, 'rows'), own(raw, 'palette')] : [];
    if (!Array.isArray(rows) || rows.length === 0 || !isRecord(palette)) {
      if (!isAbsent(rows)) readRows(rows, [...path, 'rows'], report);
      report(path, '`pixels` needs `rows`, a list of strings, and `palette`, a mapping of characters to colours.');
      return null;
    }
    const shape = pixels.read(raw, path, report);
    if (!shape) return null;
    const missing = new Set([...shape.rows.join('')].filter(char => !BLANK.includes(char) && !Object.hasOwn(shape.palette, char)));
    if (missing.size > 0) report([...path, 'rows'], `Characters without a colour in \`palette\` draw nothing: ${[...missing].slice(0, SHOWN_MISTAKES).join(' ')}`);
    const { shines = {}, ...rest } = shape;
    const [known, unknown] = [true, false].map(isKnown => Object.keys(shines).filter(char => Object.hasOwn(shape.palette, char) === isKnown));
    if (unknown.length === 0) return shape;
    report([...path, 'shines'], `Characters without a colour in \`palette\` do not shine: ${unknown.slice(0, SHOWN_MISTAKES).join(' ')}`);
    return { ...rest, ...(known.length > 0 && { shines: Object.fromEntries(known.map(char => [char, shines[char]])) }) };
  };
  return { ...pixels, read };
};

/** Every shape on a canvas of up to `side` pixels, each in the box `x`, `y`, `w`, `h` of it. */
const shapesWithin = (side: number) => {
  const box = (least: number) => ({
    x: whole(-side, side, 0),
    y: whole(-side, side, 0),
    color: color(),
    w: whole(least, side, 1),
    h: whole(least, side, 1),
  });
  const light = { glow: flag(), shines: optional(color()) };
  return {
    filled: mapping<BoxShape>('A shape', { kind: oneOf(FILLED_SHAPES), ...box(1), ...light }),
    line: mapping<BoxShape>('A shape', { kind: oneOf(['line']), ...box(-side), ...light }),
    peak: mapping<PeakShape>('A shape', { kind: oneOf(['peak']), ...box(1), top: optional(color()) }),
    mound: mapping<MoundShape>('A shape', { kind: oneOf(['mound']), ...box(1) }),
    pixels: pixelsWithin(side),
  };
};
const shapeOf = ({ filled, line, peak, mound, pixels }: ReturnType<typeof shapesWithin>) => oneByKind<TileShape>('A shape', [filled, line, peak, mound, pixels]);
const [SHAPE, GATE_SHAPE] = [TILE_LIMITS.side, TILE_LIMITS.gateSide].map(side => shapeOf(shapesWithin(side)));

/** The canvas of `what`, up to `side` pixels wide and high, and what is drawn on it. */
const canvas = (what: string, side: number, shape: Field<TileShape>) => ({
  shapes: someOf(shape, TILE_LIMITS.shapes, `The ${what} has no shape to draw, so it is left out.`),
  width: whole(3, side, CELL_SIDE),
  height: whole(3, side, CELL_SIDE),
});
const TOWER = mapping<TilePicture>('A tower', canvas('tower', TILE_LIMITS.side, named('shape', SHAPE)));
const GATE_PICTURE = mapping<TilePicture>('A picture', canvas('picture', TILE_LIMITS.gateSide, GATE_SHAPE));

const NAME_AND_AMOUNT = { name: text(), amount: whole(1, MAX_LEVEL, 5) };
const SHAPED_PROP = mapping<TileProp>('A prop', { ...NAME_AND_AMOUNT, ...canvas('prop', TILE_LIMITS.side, named('shape', SHAPE)), grows: flag() });
const PIECE_PROP = mapping<PieceProp>('A prop', { part: oneOf(TILE_PIECES), color: optional(color()), ...NAME_AND_AMOUNT }, 'Left out: beside `part` a prop takes only color, amount and name.');
const PROP: Field<TileProp | PieceProp> = {
  schema: { oneOf: [PIECE_PROP.schema, SHAPED_PROP.schema] },
  read: (raw, path, report) => {
    if (isRecord(raw) && !isAbsent(own(raw, 'part'))) return PIECE_PROP.read(raw, path, report);
    const prop = SHAPED_PROP.read(isRecord(raw) ? without(raw, 'part') : raw, path, report);
    if (!prop?.grows || prop.shapes.every(({ kind }) => kind !== 'pixels')) return prop;
    report([...path, 'grows'], 'A prop with `pixels` cannot be drawn larger, so it is spread evenly instead.');
    return { ...prop, grows: false };
  },
};

const PLOT = mapping<TilePlot>('A plot', { ...NAME_AND_AMOUNT, ...canvas('plot', TILE_LIMITS.side, named('shape', SHAPE)) });

const FENCE = mapping<TileFence>('`fence`', { posts: whole(2, MAX_LEVEL, 6), rails: whole(0, 4, 2) });
const WALL = mapping<TileWall>('`wall`', { face: optional(color()), edge: optional(color()), tower: optional(TOWER), rises: whole(3, 12, 8), teeth: whole(0, MAX_LEVEL, 0), fence: optional(FENCE) });

const FLAT_STRIP = mapping<TileStrip>('`strip`', { line: optional(color()), planks: optional(color()), wall: optional(named('wall', WALL)), width: whole(MIN_STRIP, MAX_LEVEL, 6) });
const WALLED_STRIP = mapping<TileStrip & { readonly wall: TileWall }>('`strip`', { ...FLAT_STRIP.fields, wall: named('wall', WALL), width: whole(1, MAX_LEVEL, 6) });
const STRIP: Field<TileStrip> = {
  schema: { anyOf: [FLAT_STRIP.schema, WALLED_STRIP.schema] },
  read: (raw, path, report) => {
    const strip = (isRecord(raw) && isRecord(own(raw, 'wall')) ? WALLED_STRIP : FLAT_STRIP).read(raw, path, report);
    if (strip?.wall?.fence && (strip.line !== undefined || strip.wall.teeth > 0)) report(path, 'A `fence` has neither a `line` nor `teeth`, so they do nothing.');
    if (strip?.wall && strip.planks !== undefined) report(path, 'A `wall` has no `planks`, so they do nothing.');
    return strip;
  },
};

const ACROSS: Field<TilePicture> = {
  schema: named('gatePicture', GATE_PICTURE).schema,
  read: (raw, path, report) => {
    const picture = isAbsent(raw) ? null : GATE_PICTURE.read(raw, path, report);
    if (!picture) report(path, 'A gate needs a picture `across`, so `gate` is left out.');
    return picture;
  },
};
/** `across` is read last: without it nothing after it is read, and what is wrong in the others is to be told too. */
const GATE = mapping<TileGate>('`gate`', { down: optional(named('gatePicture', GATE_PICTURE)), slanted: optional(named('gatePicture', GATE_PICTURE)), across: ACROSS });

const colors = (none: string) => someOf(color(), TILE_LIMITS.colors, none);
const PAVING = mapping<TileLanes>('`lanes`', { base: color(), layers: list(LANE_LAYER, TILE_LIMITS.layers), edge: optional(color()) });
const BUILDINGS = mapping<TileBuildings>('`buildings`', {
  form: oneOf(BUILDING_FORMS),
  walls: colors('Buildings need a colour for their `walls`, so `buildings` is left out.'),
  roofs: optional(colors('`roofs` has no colour, so the roofs go by the walls.')),
  beams: optional(color()),
  panels: optional(color()),
  windows: optional(colors('`windows` has no colour, so they are dark.')),
  shines: optional(colors('`shines` has no colour, so the windows shine as they look by day.')),
  signs: optional(colors('`signs` has no colour, so there are none.')),
  shops: optional(colors('`shops` has no colour, so there are none.')),
  lanes: optional(PAVING),
  storeys: whole(1, 12, 2),
  width: whole(4, 16, 9),
});

const ONLY_LARGE = 'Left out: only a `large` bridge has more than a form, a color, a trim and planks.';
const BUILD = mapping<BridgeBuild>('A bridge', { form: oneOf(BRIDGE_FORMS), color: color(), trim: optional(color()), planks: optional(color()) }, ONLY_LARGE);
const LARGE_BUILD = mapping<LargeBridgeBuild>('A bridge', {
  ...BUILD.fields,
  roof: optional(color()),
  lamp: optional(color()),
  inlay: optional(color()),
  shines: optional(color()),
  ends: optional(oneOf(BRIDGE_ENDS)),
  middle: optional(oneOf(BRIDGE_MIDDLES)),
  piers: optional(oneOf(BRIDGE_PIERS)),
});
const HANGING: readonly BridgeForm[] = ['cables', 'stays'];
/** The forms of a large bridge that have a place for what only some do. */
const PLACES: Readonly<Record<'inlay' | 'shines' | 'ends' | 'middle' | 'piers', (build: LargeBridgeBuild) => readonly BridgeForm[]>> = {
  // The boards of `clocks` have it, whatever the way over the bridge is.
  inlay: ({ ends }) => (ends === 'clocks' ? BRIDGE_FORMS : ['arches', 'truss', ...HANGING]),
  shines: () => HANGING,
  ends: () => BRIDGE_FORMS.filter(form => !HANGING.includes(form)),
  middle: ({ middle }) => (middle === 'signs' ? HANGING : ['arches']),
  piers: () => ['arches', 'truss'],
};
const LARGE: Field<LargeBridgeBuild> = {
  schema: LARGE_BUILD.schema,
  read: (raw, path, report) => {
    const build = LARGE_BUILD.read(raw, path, report);
    if (!build) return build;
    for (const key of Object.keys(PLACES) as (keyof typeof PLACES)[]) {
      const forms = PLACES[key](build);
      if (build[key] !== undefined && !forms.includes(build.form)) report([...path, key], `Only a bridge of ${forms.join(' or ')} has a place for this, so it does nothing.`);
    }
    return build;
  },
};
const SIZES = mapping<TileBridge>('`bridge`', { small: optional(named('bridgeBuild', BUILD)), normal: optional(named('bridgeBuild', BUILD)), large: optional(LARGE) });
const BRIDGE: Field<TileBridge | BridgeBuild> = {
  schema: { anyOf: [{ ...SIZES.schema, minProperties: 1 }, named('bridgeBuild', BUILD).schema] },
  read: (raw, path, report) => {
    const sizes = Object.keys(SIZES.fields);
    if (isRecord(raw) && !isAbsent(own(raw, 'form')) && sizes.every(size => isAbsent(own(raw, size)))) return BUILD.read(without(raw, ...sizes), path, report);
    const bridge = SIZES.read(raw, path, report);
    if (!bridge || Object.keys(bridge).length > 0) return bridge;
    report(path, 'A bridge needs `small`, `normal` or `large`, so `bridge` is left out.');
    return null;
  },
};

/** `bridge` by its sizes. */
export function bySize(bridge: TileBridge | BridgeBuild): TileBridge {
  return 'form' in bridge ? { normal: bridge } : bridge;
}

const FERRY = mapping<TileFerry>('`ferry`', {
  form: oneOf(FERRY_FORMS), color: color(), trim: optional(color()), roof: optional(color()), sail: optional(color()), lamp: optional(color()), glass: optional(color()), jetty: optional(color()),
});

const PARAMS = Object.fromEntries(TILE_PARAM_KEYS.map(key => [key, optional(oneOf(TILE_PARAMS[key], '; it is left out'))])) as unknown as FieldsOf<TileParams>;

const ABOVE = mapping<TileAbove>('`above`', {
  kind: oneOf(Object.keys(ABOVE_WORDS) as AboveKind[]),
  amount: whole(1, MAX_LEVEL, 5),
  colors: someOf(color(), 4, 'It needs a colour, so `above` is left out.'),
});
const WORD_OR_ABOVE: Field<AboveWord | TileAbove> = {
  schema: { oneOf: [PARAMS.above.schema, ABOVE.schema] },
  read: (raw, path, report) => (isRecord(raw) ? ABOVE : PARAMS.above).read(raw, path, report),
};

const RECIPE = mapping<WrittenRecipe>('A tile recipe', {
  ground: mapping<WrittenRecipe['ground']>('`ground`', { base: color(), layers: list(LAYER, TILE_LIMITS.layers), shines: optional(flag()) }),
  height: whole(0, MAX_LEVEL, 5),
  liquid: flag(),
  strip: optional(STRIP),
  gate: optional(GATE),
  buildings: optional(BUILDINGS),
  plots: optional(someOf(PLOT, TILE_LIMITS.plots, '`plots` has none, so it is left out.')),
  bridge: optional(BRIDGE),
  ferry: optional(FERRY),
  props: list(PROP, TILE_LIMITS.props),
  ...PARAMS,
  above: optional(WORD_OR_ABOVE),
});

/**
 * The recipe `raw`, plain data, describes, with what is wrong in it: a part that cannot be read is left out and a number
 * out of its range moved to the nearest one in it. Null when it has no ground to draw.
 */
export function readTileRecipe(raw: unknown): { readonly recipe: WrittenRecipe | null; readonly problems: readonly TileProblem[] } {
  const problems: TileProblem[] = [];
  const report = (path: TileProblem['path'], message: string) => void problems.push({ path, message });
  const read = RECIPE.read(raw, [], report);
  if (!read) return { recipe: null, problems };
  const { strip, gate, buildings, plots, bridge, ferry, props, ...rest } = read;
  const runs = strip && !rest.liquid ? strip : null;
  const opens = gate && !rest.liquid && !runs ? gate : null;
  if (strip && !runs) report(['strip'], 'A liquid cannot run as a strip, so `strip` is left out.');
  if (gate && !opens) report(['gate'], 'Neither a liquid nor a strip can be a gate, so `gate` is left out.');
  const isLevel = !rest.liquid && !runs && !opens && !props.some(prop => 'grows' in prop && prop.grows);
  const isCity = buildings && isLevel;
  if (buildings && !isCity) report(['buildings'], 'Buildings stand neither in a liquid, on a strip, in a gate nor among props that grow, so `buildings` is left out.');
  const isParted = plots && isLevel && !isCity;
  if (plots && !isParted) report(['plots'], 'Plots lie neither in a liquid, on a strip, in a gate, in a city nor among props that grow, so `plots` is left out.');
  const spans = bridge && !rest.liquid && !runs && !opens && !isCity && !isParted ? bySize(bridge) : null;
  if (bridge && !spans) report(['bridge'], 'Neither a liquid, a strip, a gate, a city nor plots can be a bridge, so `bridge` is left out.');
  const sails = ferry && rest.liquid ? ferry : null;
  if (ferry && !sails) report(['ferry'], 'Only a liquid can be a ferry, so `ferry` is left out.');
  const bare = opens ? 'in a gate but its own pictures' : runs?.wall ? 'on a wall but its tower' : spans ? 'on a bridge' : sails && 'in the water of a ferry';
  if (bare && props.length > 0) report(['props'], `Nothing stands ${bare}, so \`props\` is left out.`);
  return { recipe: { ...rest, props: bare ? [] : props, ...(runs && { strip: runs }), ...(opens && { gate: opens }), ...(isCity && { buildings }), ...(isParted && { plots }), ...(spans && { bridge: spans }), ...(sails && { ferry: sails }) }, problems };
}

/** What `recipe.schema.json` holds a recipe to; `npm run schema` writes it, with what the types here say of each field. */
export const RECIPE_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'A look of pixel-hexmap',
  description: 'How a terrain looks. `readTileRecipe` takes a little more: it rounds fractions, and null is as good as nothing.',
  ...RECIPE.schema,
  allOf: [
    { if: { required: ['liquid'], properties: { liquid: { const: true } } }, then: { properties: { strip: false, gate: false } } },
    { if: { required: ['strip'] }, then: { properties: { gate: false } } },
    { if: { anyOf: [{ required: ['gate'] }, { required: ['strip'], properties: { strip: { required: ['wall'] } } }] }, then: { properties: { props: { maxItems: 0 } } } },
    { if: { required: ['bridge'] }, then: { properties: { liquid: { const: false }, strip: false, gate: false, buildings: false, plots: false, props: { maxItems: 0 } } } },
    { if: { required: ['ferry'] }, then: { properties: { liquid: { const: true }, props: { maxItems: 0 } } } },
    { if: { required: ['buildings'] }, then: { properties: { liquid: { const: false }, strip: false, gate: false, props: { items: { properties: { grows: { const: false } } } } } } },
    { if: { required: ['plots'] }, then: { properties: { liquid: { const: false }, strip: false, gate: false, buildings: false, props: { items: { properties: { grows: { const: false } } } } } } },
  ],
  $defs: { color: COLOR_SCHEMA, shape: SHAPE.schema, wall: WALL.schema, gatePicture: GATE_PICTURE.schema, bridgeBuild: BUILD.schema },
};

const PARAMS_ALONE = mapping<TileParams>('A look', PARAMS, `Left out: beside \`kind\` a look takes only style, ${TILE_PARAM_KEYS.join(', ')}, and a \`structure\` a \`building\`.`);

/** The parameters of a look named by the `kind` of `raw`, with what is wrong in them; beside `kind`, `style` and `building`, which are not read here, nothing else counts. */
export function readTileParams(raw: Raw): { readonly params: TileParams; readonly problems: readonly TileProblem[] } {
  const problems: TileProblem[] = [];
  return { params: PARAMS_ALONE.read(without(raw, 'kind', 'style', 'building'), [], (path, message) => void problems.push({ path, message })) ?? {}, problems };
}
