import { TILE_PIECES, type TilePiece } from './tile-pieces.js';
import { clamp, isRecord } from './tile-values.js';

/** The side of a cell a recipe's sizes count on, in pixels. */
export const TILE_SIDE = 24;

export const TILE_PATTERNS = ['grains', 'blotches', 'waves', 'cracks', 'bricks', 'plates', 'stripes', 'dots'] as const;
export type TilePattern = typeof TILE_PATTERNS[number];

export const BOX_SHAPES = ['rect', 'ellipse', 'dome', 'triangle', 'triangle_down', 'diamond', 'line'] as const;
export type BoxShapeKind = typeof BOX_SHAPES[number];
const SHAPE_KINDS = [...BOX_SHAPES, 'peak', 'mound', 'pixels'] as const;

/** The most of each part a recipe keeps; what is over is left out. */
export const TILE_LIMITS = { layers: 6, props: 3, shapes: 12, side: TILE_SIDE, gateSide: 32, colors: 12 } as const;

export const MAX_LEVEL = 9;
const MAX_LAYER_SIZE = 16;
const LAYER_SIZE = 5;
const LAYER_AMOUNT = 4;
const PROP_AMOUNT = 5;
const MIN_PROP_SIDE = 3;
const HEIGHT = 5;
/** The widths of a strip and of one that stands up as a wall, in tenths of a cell; of a narrower one that lies flat hardly any ground would show. */
export const MIN_STRIP = 2;
const MIN_WALL = 1;
const STRIP_WIDTH = 6;
/** How high a wall stands, in pixels. */
const MIN_RISE = 3;
const MAX_RISE = 12;
const RISE = 8;

/** A pattern of one colour over the ground: `size` from 1, fine, to 16; `amount` from 1, sparse, to 9. */
export interface TileLayer {
  readonly pattern: TilePattern;
  readonly color: string;
  readonly size: number;
  readonly amount: number;
}

/** A shape filling the box `x`, `y`, `w`, `h` of its prop's canvas; a line goes from `x`, `y` to `x + w`, `y + h`. */
export interface BoxShape {
  readonly kind: BoxShapeKind;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly color: string;
  /** Drawn unshaded, with a little light around it. */
  readonly glow: boolean;
}

/** Pixels drawn as they are, a character of `rows` each: its colour in `palette`, or nothing where it has none. */
export interface PixelShape {
  readonly kind: 'pixels';
  readonly x: number;
  readonly y: number;
  readonly rows: readonly string[];
  readonly palette: Readonly<Record<string, string>>;
}

/** A mountain with its foot along the bottom of the box: its light, veins and outline come from `color`, and `top`, snow for one, covers its tip. */
export interface PeakShape {
  readonly kind: 'peak';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly color: string;
  readonly top?: string;
}

/** A round, low hill with its foot along the bottom of the box, where it fades into the ground: its light, its shade and its outline come from `color`. One that grows is drawn only on its own land. */
export interface MoundShape {
  readonly kind: 'mound';
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly color: string;
}

/** The shapes that rise into ranges when a prop of them grows. */
export type RiseShape = PeakShape | MoundShape;

export type TileShape = BoxShape | RiseShape | PixelShape;

/** Something small that stands on the terrain; `amount` from 1, one in many cells, to 9, several in each. */
export interface TileProp {
  readonly name: string;
  readonly amount: number;
  readonly width: number;
  readonly height: number;
  /**
   * It stands thicker and larger the further inside the terrain, none along the edge, and `width` and `height` are only its
   * proportions; otherwise it is spread evenly at that size. A prop with `pixels` never grows.
   */
  readonly grows: boolean;
  readonly shapes: readonly TileShape[];
}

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
export const TILE_PARAM_KEYS = ['density', 'size', 'layout', 'land', 'tone', 'edge', 'width', 'markings'] as const satisfies readonly TileParam[];

/** A picture of shapes on a canvas. */
export type TilePicture = Pick<TileProp, 'width' | 'height' | 'shapes'>;

/** How a strip stands up as a wall, with its ground on top. */
export interface TileWall {
  /** How high it stands, in pixels. */
  readonly rises: number;
  /** The colours of its front and of the edges of its top; the ground darker and lighter without them. */
  readonly face?: string;
  readonly edge?: string;
  /** How many battlements a cell has along each edge; 0 for even edges. */
  readonly teeth: number;
  /** What stands at its ends, its corners and its gates. */
  readonly tower?: TilePicture;
}

/** How a terrain runs through its cells as a strip: its `width` in tenths of a cell, and the colour of its `line`: of the markings along its middle, or of a whole line along the front of a `wall`. */
export interface TileStrip {
  readonly width: number;
  readonly line?: string;
  readonly wall?: TileWall;
}

/**
 * What stands in the middle of each cell of a gate, by how the wall there runs: across the map, down it, or `slanted`, from the lower left to the
 * upper right and mirrored for the other way. One left out is as `across`.
 */
export interface TileGate {
  readonly across: TilePicture;
  readonly down?: TilePicture;
  readonly slanted?: TilePicture;
}

/** How a terrain looks. Colours are `#rrggbb`, every number is in its range and no list is over its limit. */
export interface TileRecipe extends TileParams {
  /** From 0 to 9: where two terrains meet, the higher one lies over the lower one. */
  readonly height: number;
  /** Where another terrain lies over it, a bank and a rim of foam show; the foam and its `waves` move. */
  readonly liquid: boolean;
  readonly ground: { readonly base: string; readonly layers: readonly TileLayer[] };
  readonly props: readonly TileProp[];
  /** The land beside its cells fills what the strip leaves of them. No liquid has one. */
  readonly strip?: TileStrip;
  /** The strips beside its cells all go on to the middle of them, where this stands, and the land there fills the rest. Neither a liquid nor a strip has one, and nothing else stands on it. */
  readonly gate?: TileGate;
}

/** A prop that is a ready-made picture: its body in `color`, or in the colours it is drawn in without one. */
export interface PieceProp {
  readonly name: string;
  readonly amount: number;
  readonly part: TilePiece;
  readonly color?: string;
}

/** A recipe as it is written, where a prop can name its picture. */
export interface WrittenRecipe extends Omit<TileRecipe, 'props'> {
  readonly props: readonly (TileProp | PieceProp)[];
}

/** One thing wrong with a recipe, at `path` inside it. */
export interface TileProblem {
  readonly path: readonly (string | number)[];
  readonly message: string;
}

type Raw = Readonly<Record<string, unknown>>;
type Path = TileProblem['path'];

const RECIPE_KEYS = ['height', 'liquid', 'ground', 'props', 'strip', 'gate', ...TILE_PARAM_KEYS];
const STRIP_KEYS = ['width', 'line', 'wall'];
const WALL_KEYS = ['rises', 'face', 'edge', 'teeth', 'tower'];
const PICTURE_KEYS = ['width', 'height', 'shapes'];
const GATE_KEYS = ['across', 'down', 'slanted'] as const satisfies readonly (keyof TileGate)[];
const GROUND_KEYS = ['base', 'layers'];
const LAYER_KEYS = ['pattern', 'color', 'size', 'amount'];
const PROP_KEYS = ['name', 'amount', 'width', 'height', 'grows', 'shapes', 'part'];
const PIECE_KEYS = ['part', 'color', 'amount', 'name'];
const MOUND_KEYS = ['kind', 'x', 'y', 'w', 'h', 'color'];
const BOX_KEYS = [...MOUND_KEYS, 'glow'];
const PEAK_KEYS = [...MOUND_KEYS, 'top'];
const PIXELS_KEYS = ['kind', 'x', 'y', 'rows', 'palette'];
/** The keys of the shapes that have others than {@link BOX_KEYS}. */
const OTHER_KEYS: Readonly<Partial<Record<TileShape['kind'], readonly string[]>>> = { pixels: PIXELS_KEYS, peak: PEAK_KEYS, mound: MOUND_KEYS };
/** The most unknown keys of one mapping that are reported. */
const SHOWN_KEYS = 5;

const COLOR = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
/** The characters of a pixel row that draw nothing. */
const BLANK = '. ';

/**
 * The recipe `raw`, plain data, describes, with what is wrong in it: a part that cannot be read is left out and a number
 * out of its range moved to the nearest one in it. Null when it has no ground to draw.
 */
export function readTileRecipe(raw: unknown): { readonly recipe: WrittenRecipe | null; readonly problems: readonly TileProblem[] } {
  const reader = new RecipeReader();
  return { recipe: reader.recipe(raw), problems: reader.problems };
}

/** The parameters of a look named by the `kind` of `raw`, with what is wrong in them; beside `kind` and `set`, which are not read here, nothing else counts. */
export function readTileParams(raw: Raw): { readonly params: TileParams; readonly problems: readonly TileProblem[] } {
  const reader = new RecipeReader();
  reader.unknownKeys(raw, [], ['kind', 'set', ...TILE_PARAM_KEYS], `Left out: beside \`kind\` a tile takes only set, ${TILE_PARAM_KEYS.join(', ')}.`);
  return { params: reader.params(raw), problems: reader.problems };
}

/** The parameters of `params` that say something: `normal` is what a look has without one. */
export function changingParams(params: TileParams): TileParams {
  return Object.fromEntries(TILE_PARAM_KEYS.filter(key => (params[key] ?? 'normal') !== 'normal').map(key => [key, params[key]]));
}

class RecipeReader {
  readonly problems: TileProblem[] = [];

  recipe(raw: unknown): WrittenRecipe | null {
    const fields = this.mapping(raw, [], 'A tile recipe', RECIPE_KEYS);
    if (!fields) return null;
    const ground = this.mapping(own(fields, 'ground'), ['ground'], '`ground`', GROUND_KEYS);
    const base = ground && this.color(ground, 'base', ['ground']);
    if (!ground || base === null) return null;
    const height = this.whole(fields, 'height', [], 0, MAX_LEVEL, HEIGHT);
    const liquid = this.flag(fields, 'liquid', []);
    const layers = this.list(ground, 'layers', ['ground'], TILE_LIMITS.layers, (item, path) => this.layer(item, path));
    const strip = this.strip(fields, liquid);
    const gate = this.gate(fields, liquid || strip !== null);
    const props = this.list(fields, 'props', [], TILE_LIMITS.props, (item, path) => this.prop(item, path));
    const isWall = strip?.wall !== undefined;
    if (isWall && props.length > 0) this.report(['props'], 'Nothing stands on a wall but its tower, so `props` is left out.');
    if (gate && props.length > 0) this.report(['props'], 'Nothing stands in a gate but its own pictures, so `props` is left out.');
    return {
      height,
      liquid,
      ground: { base, layers },
      props: isWall || gate ? [] : props,
      ...(strip && { strip }),
      ...(gate && { gate }),
      ...this.params(fields),
    };
  }

  /** The parameters `fields` gives a value there is. */
  params(fields: Raw): TileParams {
    return Object.fromEntries(TILE_PARAM_KEYS.flatMap(key => {
      const raw = own(fields, key);
      if (isAbsent(raw)) return [];
      const value = TILE_PARAMS[key].find(candidate => candidate === raw);
      if (value === undefined) this.report([key], `\`${key}\` must be one of ${TILE_PARAMS[key].join(', ')}; it is left out.`);
      return value === undefined ? [] : [[key, value]];
    }));
  }

  private strip(fields: Raw, liquid: boolean): TileStrip | null {
    const raw = own(fields, 'strip');
    const strip = isAbsent(raw) ? null : this.mapping(raw, ['strip'], '`strip`', STRIP_KEYS);
    if (!strip) return null;
    if (liquid) {
      this.report(['strip'], 'A liquid cannot run as a strip, so `strip` is left out.');
      return null;
    }
    const line = this.optionalColor(strip, 'line', ['strip']);
    const wall = this.wall(strip, ['strip', 'wall']);
    return { width: this.whole(strip, 'width', ['strip'], wall ? MIN_WALL : MIN_STRIP, MAX_LEVEL, STRIP_WIDTH), ...(line !== null ? { line } : {}), ...(wall && { wall }) };
  }

  private wall(strip: Raw, path: Path): TileWall | null {
    const raw = own(strip, 'wall');
    const fields = isAbsent(raw) ? null : this.mapping(raw, path, '`wall`', WALL_KEYS);
    if (!fields) return null;
    const [face, edge] = [this.optionalColor(fields, 'face', path), this.optionalColor(fields, 'edge', path)];
    const tower = this.picture(own(fields, 'tower'), [...path, 'tower'], 'tower', TILE_LIMITS.side);
    return {
      rises: this.whole(fields, 'rises', path, MIN_RISE, MAX_RISE, RISE),
      ...(face !== null ? { face } : {}),
      ...(edge !== null ? { edge } : {}),
      teeth: this.whole(fields, 'teeth', path, 0, MAX_LEVEL, 0),
      ...(tower && { tower }),
    };
  }

  private gate(fields: Raw, isFlatOrStrip: boolean): TileGate | null {
    const raw = own(fields, 'gate');
    const gate = isAbsent(raw) ? null : this.mapping(raw, ['gate'], '`gate`', GATE_KEYS);
    if (!gate) return null;
    if (isFlatOrStrip) {
      this.report(['gate'], 'Neither a liquid nor a strip can be a gate, so `gate` is left out.');
      return null;
    }
    const [across, down, slanted] = GATE_KEYS.map(key => this.picture(own(gate, key), ['gate', key], 'picture', TILE_LIMITS.gateSide));
    if (!across) this.report(['gate', 'across'], 'A gate needs a picture `across`, so `gate` is left out.');
    return across && { across, ...(down && { down }), ...(slanted && { slanted }) };
  }

  private picture(raw: unknown, path: Path, what: string, most: number): TilePicture | null {
    const fields = isAbsent(raw) ? null : this.mapping(raw, path, `A ${what}`, PICTURE_KEYS);
    const shapes = fields && this.shapes(fields, path, what, most);
    return shapes && { ...this.canvas(fields, path, most), shapes };
  }

  private layer(raw: unknown, path: Path): TileLayer | null {
    const fields = this.mapping(raw, path, 'A layer', LAYER_KEYS);
    if (!fields) return null;
    const pattern = this.oneOf(fields, 'pattern', path, TILE_PATTERNS);
    const color = this.color(fields, 'color', path);
    if (pattern === null || color === null) return null;
    return {
      pattern,
      color,
      size: this.whole(fields, 'size', path, 1, MAX_LAYER_SIZE, LAYER_SIZE),
      amount: this.whole(fields, 'amount', path, 1, MAX_LEVEL, LAYER_AMOUNT),
    };
  }

  private prop(raw: unknown, path: Path): TileProp | PieceProp | null {
    const fields = this.record(raw, path, 'A prop');
    if (!fields) return null;
    return isAbsent(own(fields, 'part')) ? this.shapedProp(fields, path) : this.piece(fields, path);
  }

  private piece(fields: Raw, path: Path): PieceProp | null {
    this.unknownKeys(fields, path, PIECE_KEYS, 'Left out: beside `part` a prop takes only color, amount and name.');
    const part = this.oneOf(fields, 'part', path, TILE_PIECES);
    if (part === null) return null;
    const color = this.optionalColor(fields, 'color', path);
    return { ...this.nameAndAmount(fields, path), part, ...(color !== null ? { color } : {}) };
  }

  private nameAndAmount(fields: Raw, path: Path): Pick<TileProp, 'name' | 'amount'> {
    const name = own(fields, 'name');
    return { name: typeof name === 'string' ? name : '', amount: this.whole(fields, 'amount', path, 1, MAX_LEVEL, PROP_AMOUNT) };
  }

  private shapedProp(fields: Raw, path: Path): TileProp | null {
    this.unknownKeys(fields, path, PROP_KEYS);
    const shapes = this.shapes(fields, path, 'prop', TILE_LIMITS.side);
    if (!shapes) return null;
    const asked = this.flag(fields, 'grows', path);
    const grows = asked && shapes.every(({ kind }) => kind !== 'pixels');
    if (asked && !grows) this.report([...path, 'grows'], 'A prop with `pixels` cannot be drawn larger, so it is spread evenly instead.');
    return {
      ...this.nameAndAmount(fields, path),
      ...this.canvas(fields, path, TILE_LIMITS.side),
      grows,
      shapes,
    };
  }

  private shapes(fields: Raw, path: Path, what: string, side: number): readonly TileShape[] | null {
    const shapes = this.list(fields, 'shapes', path, TILE_LIMITS.shapes, (item, at) => this.shape(item, at, side));
    if (shapes.length > 0) return shapes;
    this.report([...path, 'shapes'], `The ${what} has no shape to draw, so it is left out.`);
    return null;
  }

  private canvas(fields: Raw, path: Path, most: number): Pick<TilePicture, 'width' | 'height'> {
    const side = (key: 'width' | 'height') => this.whole(fields, key, path, MIN_PROP_SIDE, most, TILE_LIMITS.side);
    return { width: side('width'), height: side('height') };
  }

  private shape(raw: unknown, path: Path, side: number): TileShape | null {
    const fields = this.record(raw, path, 'A shape');
    if (!fields) return null;
    const kind = this.oneOf(fields, 'kind', path, SHAPE_KINDS);
    if (kind === null) return null;
    this.unknownKeys(fields, path, OTHER_KEYS[kind] ?? BOX_KEYS);
    const at = { x: this.whole(fields, 'x', path, -side, side, 0), y: this.whole(fields, 'y', path, -side, side, 0) };
    if (kind === 'pixels') return this.pixels(fields, path, at, side);
    const color = this.color(fields, 'color', path);
    if (color === null) return null;
    const least = kind === 'line' ? -side : 1;
    const box = { ...at, w: this.whole(fields, 'w', path, least, side, 1), h: this.whole(fields, 'h', path, least, side, 1), color };
    if (kind === 'mound') return { kind, ...box };
    if (kind !== 'peak') return { kind, ...box, glow: this.flag(fields, 'glow', path) };
    const top = this.optionalColor(fields, 'top', path);
    return { kind, ...box, ...(top !== null ? { top } : {}) };
  }

  private pixels(raw: Raw, path: Path, at: { readonly x: number; readonly y: number }, side: number): PixelShape | null {
    const { colors } = TILE_LIMITS;
    const rows = this.list(raw, 'rows', path, side, (row, rowPath) => {
      if (typeof row !== 'string') this.report(rowPath, 'A row of pixels must be a string.');
      else if (row.length > side) this.report(rowPath, `A row has at most ${side} pixels; the rest is left out.`);
      return typeof row === 'string' ? row.slice(0, side) : '';
    });
    const given = own(raw, 'palette');
    if (rows.length === 0 || !isRecord(given)) {
      this.report(path, '`pixels` needs `rows`, a list of strings, and `palette`, a mapping of characters to colours.');
      return null;
    }
    const keys = Object.keys(given);
    if (keys.length > colors) this.report([...path, 'palette'], `At most ${colors} colours count; the rest is left out.`);
    const palette = new Map<string, string>();
    for (const key of keys.slice(0, colors)) {
      if (key.length !== 1 || BLANK.includes(key)) this.report([...path, 'palette'], 'A palette key must be one character other than `.` and a space.');
      else {
        const color = this.color(given, key, [...path, 'palette']);
        if (color !== null) palette.set(key, color);
      }
    }
    const missing = new Set([...rows.join('')].filter(char => !BLANK.includes(char) && !palette.has(char)));
    if (missing.size > 0) this.report([...path, 'rows'], `Characters without a colour in \`palette\` draw nothing: ${[...missing].slice(0, SHOWN_KEYS).join(' ')}`);
    return { kind: 'pixels', ...at, rows, palette: Object.fromEntries(palette) };
  }

  private mapping(raw: unknown, path: Path, what: string, keys: readonly string[]): Raw | null {
    const fields = this.record(raw, path, what);
    if (fields) this.unknownKeys(fields, path, keys);
    return fields;
  }

  private record(raw: unknown, path: Path, what: string): Raw | null {
    if (isRecord(raw)) return raw;
    this.report(path, `${what} must be a mapping.`);
    return null;
  }

  unknownKeys(raw: Raw, path: Path, keys: readonly string[], message = 'Unknown key.'): void {
    for (const key of Object.keys(raw).filter(key => !keys.includes(key)).slice(0, SHOWN_KEYS)) this.report([...path, key], message);
  }

  private list<T>(fields: Raw, key: string, path: Path, most: number, read: (item: unknown, path: Path) => T | null): T[] {
    const raw = own(fields, key);
    if (isAbsent(raw)) return [];
    if (!Array.isArray(raw)) {
      this.report([...path, key], `\`${key}\` must be a list.`);
      return [];
    }
    if (raw.length > most) this.report([...path, key], `At most ${most} entries count; the rest is left out.`);
    return raw.slice(0, most).map((item, i) => read(item, [...path, key, i])).filter(item => item !== null);
  }

  /** The whole number nearest to the one under `key` that is in range; `absent` without one. */
  private whole(fields: Raw, key: string, path: Path, min: number, max: number, absent: number): number {
    const raw = own(fields, key);
    if (isAbsent(raw)) return absent;
    if (typeof raw !== 'number' || !Number.isFinite(raw)) {
      this.report([...path, key], `\`${key}\` must be a number from ${min} to ${max}; ${absent} is taken.`);
      return absent;
    }
    const value = clamp(Math.round(raw), min, max);
    if (raw < min || raw > max) this.report([...path, key], `\`${key}\` is from ${min} to ${max}; ${value} is taken.`);
    return value;
  }

  private flag(fields: Raw, key: string, path: Path): boolean {
    const raw = own(fields, key);
    if (!isAbsent(raw) && typeof raw !== 'boolean') this.report([...path, key], `\`${key}\` must be true or false.`);
    return raw === true;
  }

  private color(fields: Raw, key: string, path: Path): string | null {
    const raw = own(fields, key);
    if (typeof raw === 'string' && COLOR.test(raw)) {
      const digits = raw.slice(1).toLowerCase();
      return `#${digits.length === 3 ? [...digits].map(digit => digit + digit).join('') : digits}`;
    }
    this.report([...path, key], `\`${key}\` must be a quoted colour written "#rrggbb".`);
    return null;
  }

  private optionalColor(fields: Raw, key: string, path: Path): string | null {
    return isAbsent(own(fields, key)) ? null : this.color(fields, key, path);
  }

  private oneOf<T extends string>(fields: Raw, key: string, path: Path, values: readonly T[]): T | null {
    const raw = own(fields, key);
    const value = values.find(candidate => candidate === raw);
    if (value === undefined) this.report([...path, key], `\`${key}\` must be one of ${values.join(', ')}.`);
    return value ?? null;
  }

  private report(path: Path, message: string): void {
    this.problems.push({ path, message });
  }
}

/** The value of `fields` under its own `key`, never one it inherits. */
function own(fields: Raw, key: string): unknown {
  return Object.hasOwn(fields, key) ? fields[key] : undefined;
}

function isAbsent(value: unknown): boolean {
  return value === undefined || value === null;
}
