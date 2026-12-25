import { COLOR_SCHEMA, SHOWN_MISTAKES, color, flag, isAbsent, list, mapping, named, oneByKind, oneOf, optional, own, someOf, text, whole, type Field, type Optional, type Raw, type Read } from './tile-fields.js';
import { TILE_PIECES } from './tile-pieces.js';
import { isRecord } from './tile-values.js';

/** The side of a cell a recipe's sizes count on, in pixels. */
export const TILE_SIDE = 24;

export const TILE_PATTERNS = ['grains', 'blotches', 'waves', 'cracks', 'bricks', 'plates', 'stripes', 'dots'] as const;
export type TilePattern = typeof TILE_PATTERNS[number];

const FILLED_SHAPES = ['rect', 'ellipse', 'dome', 'triangle', 'triangle_down', 'diamond'] as const;
export const BOX_SHAPES = [...FILLED_SHAPES, 'line'] as const;
export type BoxShapeKind = typeof BOX_SHAPES[number];

/** The most of each part a recipe keeps; what is over is left out. */
export const TILE_LIMITS = { layers: 6, props: 3, shapes: 12, side: TILE_SIDE, gateSide: 32, colors: 12 } as const;

export const MAX_LEVEL = 9;
/** The least width of a strip that lies flat, in tenths of a cell: of a narrower one hardly any ground would show. */
export const MIN_STRIP = 2;

/** A pattern of one colour over the ground. */
const LAYER = mapping('A layer', {
  pattern: oneOf(TILE_PATTERNS),
  color: color(),
  size: whole(1, 16, 5, 'From fine to coarse.'),
  amount: whole(1, MAX_LEVEL, 4, 'From sparse to dense.'),
});
export type TileLayer = Read<typeof LAYER>;

/** The characters of a pixel row that draw nothing. */
const BLANK = '. ';

/** The colour of each character of the rows of pixels. */
const PALETTE: Field<Readonly<Record<string, string>>> = {
  schema: {
    type: 'object',
    maxProperties: TILE_LIMITS.colors,
    propertyNames: { type: 'string', pattern: '^[!-\\-/-\\uD7FF\\uE000-\\uFFFF]$' },
    additionalProperties: color().schema,
    description: 'The colour of each character.',
  },
  read: (raw, path, report) => {
    if (!isRecord(raw)) return null;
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

/** Pixels drawn as they are, a character of `rows` each: its colour in `palette`, or nothing where it has none. */
const pixelsWithin = (side: number) => {
  const row: Field<string> = {
    schema: { type: 'string', maxLength: side },
    read: (raw, path, report) => {
      if (typeof raw !== 'string') report(path, 'A row of pixels must be a string.');
      else if (raw.length > side) report(path, `A row has at most ${side} pixels; the rest is left out.`);
      return typeof raw === 'string' ? raw.slice(0, side) : '';
    },
  };
  const { schema, read: readRows } = list(row, side, 'A character for each pixel; `.` and a space draw nothing.');
  const pixels = mapping('A shape', {
    kind: oneOf(['pixels']),
    x: whole(-side, side, 0),
    y: whole(-side, side, 0),
    rows: { schema: { ...schema, minItems: 1 }, read: readRows },
    palette: PALETTE,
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
    return shape;
  };
  return { ...pixels, read };
};

/** Every shape on a canvas of up to `side` pixels, each in the box `x`, `y`, `w`, `h` of it. */
const shapesWithin = (side: number) => {
  const box = (least: number) => ({
    x: whole(-side, side, 0, 'From the left of the canvas.'),
    y: whole(-side, side, 0, 'From its top.'),
    color: color(),
    w: whole(least, side, 1),
    h: whole(least, side, 1),
  });
  const glow = flag('Unshaded, with a little light around it.');
  return {
    filled: mapping('A shape', { kind: oneOf(FILLED_SHAPES), ...box(1), glow }),
    line: mapping('A shape', { kind: oneOf(['line']), ...box(-side), glow }, 'It goes from `x`, `y` to `x + w`, `y + h`.'),
    /** Its light, veins and outline come from `color`. */
    peak: mapping('A shape', { kind: oneOf(['peak']), ...box(1), top: optional(color('What covers its tip, snow for one.')) }, 'A mountain with its foot along the bottom of the box.'),
    /** Its light, its shade and its outline come from `color`, and at its foot it fades into the ground. */
    mound: mapping('A shape', { kind: oneOf(['mound']), ...box(1) }, 'A round, low hill with its foot along the bottom of the box. One that grows is drawn only on its own land.'),
    pixels: pixelsWithin(side),
  };
};
const shapeOf = ({ filled, line, peak, mound, pixels }: ReturnType<typeof shapesWithin>) => oneByKind('A shape', [filled, line, peak, mound, pixels]);
const SHAPES = shapesWithin(TILE_LIMITS.side);
const [SHAPE, GATE_SHAPE] = [shapeOf(SHAPES), shapeOf(shapesWithin(TILE_LIMITS.gateSide))];
export type BoxShape = Read<typeof SHAPES.filled | typeof SHAPES.line>;
export type PeakShape = Read<typeof SHAPES.peak>;
export type MoundShape = Read<typeof SHAPES.mound>;
export type PixelShape = Read<typeof SHAPES.pixels>;
/** The shapes that rise into ranges when a prop of them grows. */
export type RiseShape = PeakShape | MoundShape;
export type TileShape = BoxShape | RiseShape | PixelShape;

/** The canvas of `what`, up to `side` pixels wide and high, and what is drawn on it. */
const canvas = (what: string, side: number, shape: Field<TileShape>) => ({
  shapes: someOf(shape, TILE_LIMITS.shapes, `The ${what} has no shape to draw, so it is left out.`, 'Drawn one over the other, the first at the bottom.'),
  width: whole(3, side, TILE_SIDE, `The width of its canvas in pixels; a cell is ${TILE_SIDE}.`),
  height: whole(3, side, TILE_SIDE),
});
const TOWER = mapping('A tower', canvas('tower', TILE_LIMITS.side, named('shape', SHAPE)));
const GATE_PICTURE = mapping('A picture', canvas('picture', TILE_LIMITS.gateSide, GATE_SHAPE));
/** A picture of shapes on a canvas. */
export type TilePicture = Read<typeof TOWER>;

const NAME_AND_AMOUNT = { name: text('For whoever reads the look.'), amount: whole(1, MAX_LEVEL, 5, 'From one in many cells to several in each.') };
/** Something small that stands on the terrain. */
const SHAPED_PROP = mapping('A prop', {
  ...NAME_AND_AMOUNT,
  ...canvas('prop', TILE_LIMITS.side, named('shape', SHAPE)),
  /** One that grows has none of it along the edge, and `width` and `height` are only its proportions; any other is spread evenly at that size. */
  grows: flag('It stands thicker and larger the further inside the terrain, as mountains do. Not with `pixels`.'),
});
export type TileProp = Read<typeof SHAPED_PROP>;
const PIECE_PROP = mapping('A prop', {
  part: oneOf(TILE_PIECES, 'The name of a ready-made picture.'),
  color: optional(color('The colour of its body; as it is drawn without one.')),
  ...NAME_AND_AMOUNT,
}, 'A prop that is a ready-made picture.', 'Left out: beside `part` a prop takes only color, amount and name.');
/** A prop that is a ready-made picture: its body in `color`, or in the colours it is drawn in without one. */
export type PieceProp = Read<typeof PIECE_PROP>;
const PROP: Field<TileProp | PieceProp> = {
  schema: { oneOf: [PIECE_PROP.schema, SHAPED_PROP.schema] },
  read: (raw, path, report) => {
    const { part, ...shaped } = isRecord(raw) ? raw : {};
    if (!isAbsent(part)) return PIECE_PROP.read(raw, path, report);
    const prop = SHAPED_PROP.read(isRecord(raw) ? shaped : raw, path, report);
    if (!prop?.grows || prop.shapes.every(({ kind }) => kind !== 'pixels')) return prop;
    report([...path, 'grows'], 'A prop with `pixels` cannot be drawn larger, so it is spread evenly instead.');
    return { ...prop, grows: false };
  },
};

/** How a strip stands up as a wall, with its ground on top. */
const WALL = mapping('`wall`', {
  /** The ground darker for its front and lighter for the edges, without these. */
  face: optional(color('Its front.')),
  edge: optional(color('The edges of its top.')),
  tower: optional(TOWER, 'What stands at its ends, corners and gates.'),
  rises: whole(3, 12, 8, 'How high it stands, in pixels.'),
  teeth: whole(0, MAX_LEVEL, 0, 'How many battlements a cell has.'),
});
export type TileWall = Read<typeof WALL>;

const FLAT_STRIP = mapping('`strip`', {
  line: optional(color('The colour of the markings along its middle, or of a line along the front of a `wall`.')),
  wall: optional(named('wall', WALL)),
  width: whole(MIN_STRIP, MAX_LEVEL, 6, 'In tenths of a cell; from 1 with a `wall`.'),
});
const WALLED_STRIP = mapping('`strip`', { ...FLAT_STRIP.fields, wall: named('wall', WALL), width: whole(1, MAX_LEVEL, 6) });
/** How a terrain runs through its cells as a strip. */
export type TileStrip = Read<typeof FLAT_STRIP>;
const STRIP: Field<TileStrip> = {
  schema: { anyOf: [FLAT_STRIP.schema, WALLED_STRIP.schema] },
  read: (raw, path, report) => (isRecord(raw) && isRecord(own(raw, 'wall')) ? WALLED_STRIP : FLAT_STRIP).read(raw, path, report),
};

const GATE = mapping('`gate`', {
  across: optional(named('gatePicture', GATE_PICTURE), 'Where the wall runs across the map.'),
  down: optional(named('gatePicture', GATE_PICTURE), 'Where it runs down the map.'),
  slanted: optional(named('gatePicture', GATE_PICTURE), 'Where it runs from the lower left to the upper right; mirrored for the other way.'),
});
/** What stands in the middle of each cell of a gate, by how the wall there runs. One left out is as `across`. */
export type TileGate = Read<typeof GATE> & { readonly across: TilePicture };

/**
 * What can be changed of any look with a word: how many props stand on it, how large they are, whether they are scattered, in rows or one to a cell, whether
 * they stand on the land around the terrain or on its own ground, the tone of all its colours, whether its edges run straight or wander, how wide
 * a strip is that is no wall, and whether the lines along it are drawn.
 */
export const TILE_PARAMS = {
  density: ['sparse', 'normal', 'dense'],
  size: ['small', 'normal', 'large'],
  layout: ['scattered', 'rows', 'each'],
  land: ['around', 'own'],
  tone: ['normal', 'dark', 'pale', 'warm', 'cold'],
  edge: ['normal', 'straight'],
  width: ['narrow', 'normal', 'wide', 'highway'],
  markings: ['none', 'drawn'],
} as const;
export type TileParam = keyof typeof TILE_PARAMS;
export type TileParamValues = { readonly [P in TileParam]: typeof TILE_PARAMS[P][number] };
/** One left out is as the look has it, and as `paramsOf` says where that leaves it out too. */
export type TileParams = Partial<TileParamValues>;
export const TILE_PARAM_KEYS = Object.keys(TILE_PARAMS) as readonly TileParam[];
const PARAM_DESCRIPTIONS: Readonly<Partial<Record<TileParam, string>>> = { markings: 'Whether the lines along a road show; without it they do where its edges are straight.' };
const PARAMS = Object.fromEntries(TILE_PARAM_KEYS.map(key => [key, optional(oneOf(TILE_PARAMS[key], PARAM_DESCRIPTIONS[key], '; it is left out'))])) as unknown as {
  readonly [P in TileParam]: Field<TileParamValues[P]> & Optional;
};

const RECIPE = mapping('A tile recipe', {
  ground: mapping('`ground`', { base: color(), layers: list(LAYER, TILE_LIMITS.layers, 'Patterns over the base, the last one on top.') }),
  height: whole(0, MAX_LEVEL, 5, 'Where two terrains meet, the higher one lies over the lower one.'),
  liquid: flag('It has a bank and foam where another terrain lies over it, and its `waves` move.'),
  /** The land beside its cells fills what the strip leaves of them. */
  strip: optional(STRIP, 'It runs through its cells as a strip, as roads and walls do. Not for a liquid.'),
  /** The strips beside its cells all go on to the middle of them, where this stands, and the land there fills the rest. */
  gate: optional({ ...GATE, schema: { ...GATE.schema, required: ['across'] } }, 'What stands in the middle of each cell of a gate. Not for a liquid or a strip.'),
  props: list(PROP, TILE_LIMITS.props, 'What stands on it. Nothing does on a wall and in a gate.'),
  ...PARAMS,
});
/** A recipe as it is written, where a prop can name its picture. */
export type WrittenRecipe = Omit<Read<typeof RECIPE>, 'gate'> & { readonly gate?: TileGate };
/** How a terrain looks. Colours are `#rrggbb`, every number is in its range and no list is over its limit. */
export type TileRecipe = Omit<WrittenRecipe, 'props'> & { readonly props: readonly TileProp[] };

/** One thing wrong with a recipe, at `path` inside it. */
export interface TileProblem {
  readonly path: readonly (string | number)[];
  readonly message: string;
}

/**
 * The recipe `raw`, plain data, describes, with what is wrong in it: a part that cannot be read is left out and a number
 * out of its range moved to the nearest one in it. Null when it has no ground to draw.
 */
export function readTileRecipe(raw: unknown): { readonly recipe: WrittenRecipe | null; readonly problems: readonly TileProblem[] } {
  const problems: TileProblem[] = [];
  const report = (path: TileProblem['path'], message: string) => void problems.push({ path, message });
  const read = RECIPE.read(raw, [], report);
  if (!read) return { recipe: null, problems };
  const { strip, gate, props, ...rest } = read;
  const runs = strip && !rest.liquid ? strip : null;
  const opens = gate?.across && !rest.liquid && !runs ? { ...gate, across: gate.across } : null;
  if (strip && !runs) report(['strip'], 'A liquid cannot run as a strip, so `strip` is left out.');
  if (gate && (rest.liquid || runs)) report(['gate'], 'Neither a liquid nor a strip can be a gate, so `gate` is left out.');
  else if (gate && !opens) report(['gate', 'across'], 'A gate needs a picture `across`, so `gate` is left out.');
  const isBare = opens !== null || runs?.wall !== undefined;
  if (isBare && props.length > 0) report(['props'], opens ? 'Nothing stands in a gate but its own pictures, so `props` is left out.' : 'Nothing stands on a wall but its tower, so `props` is left out.');
  return { recipe: { ...rest, props: isBare ? [] : props, ...(runs && { strip: runs }), ...(opens && { gate: opens }) }, problems };
}

/** What `recipe.schema.json` says; `npm run schema` writes it. */
export const RECIPE_SCHEMA = {
  $schema: 'https://json-schema.org/draft/2020-12/schema',
  title: 'A look of pixel-hexmap',
  description: 'How a terrain looks. `readTileRecipe` takes a little more: it rounds fractions, and null is as good as nothing.',
  ...RECIPE.schema,
  allOf: [
    { if: { required: ['liquid'], properties: { liquid: { const: true } } }, then: { properties: { strip: false, gate: false } } },
    { if: { required: ['strip'] }, then: { properties: { gate: false } } },
    { if: { anyOf: [{ required: ['gate'] }, { required: ['strip'], properties: { strip: { required: ['wall'] } } }] }, then: { properties: { props: { maxItems: 0 } } } },
  ],
  $defs: { color: COLOR_SCHEMA, shape: SHAPE.schema, wall: WALL.schema, gatePicture: GATE_PICTURE.schema },
};

const PARAMS_ALONE = mapping('A tile', PARAMS, undefined, `Left out: beside \`kind\` a tile takes only set, ${TILE_PARAM_KEYS.join(', ')}.`);

/** The parameters of a look named by the `kind` of `raw`, with what is wrong in them; beside `kind` and `set`, which are not read here, nothing else counts. */
export function readTileParams(raw: Raw): { readonly params: TileParams; readonly problems: readonly TileProblem[] } {
  const problems: TileProblem[] = [];
  const others = Object.fromEntries(Object.entries(raw).filter(([key]) => key !== 'kind' && key !== 'set'));
  return { params: PARAMS_ALONE.read(others, [], (path, message) => void problems.push({ path, message })) ?? {}, problems };
}

/** The parameters of `params` that say something: `normal` is what a look has without one. */
export function changingParams(params: TileParams): TileParams {
  return Object.fromEntries(TILE_PARAM_KEYS.filter(key => (params[key] ?? 'normal') !== 'normal').map(key => [key, params[key]]));
}
