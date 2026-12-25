import { colorOf, lightness, mixed, rgbOf, type Rgb } from './tile-pixels.js';
import { MAX_LEVEL, MIN_STRIP, TILE_PARAM_KEYS, type PixelShape, type TileParam, type TileParamValues, type TileParams, type TilePicture, type TileRecipe, type TileShape, type TileStrip } from './tile-recipe.js';
import { scaledShape } from './tile-sprite.js';
import { clamp } from './tile-values.js';

/** The parameters of a recipe that names none, but for its markings, which follow its edges. */
const TILE_DEFAULTS: Omit<TileParamValues, 'markings'> = { density: 'normal', size: 'normal', layout: 'scattered', land: 'own', tone: 'normal', edge: 'normal', width: 'normal' };

/** What `recipe` is drawn with, each parameter it leaves out as well. */
export function paramsOf(recipe: TileParams): TileParamValues {
  return { ...TILE_DEFAULTS, markings: recipe.edge === 'straight' ? 'drawn' : 'none', ...recipe };
}

/** How many times as many props stand on the terrain. */
export const DENSITY_SCALES: Readonly<Record<TileParamValues['density'], number>> = { sparse: 0.5, normal: 1, dense: 1.8 };
/** How many times as large the props are. */
export const SIZE_SCALES: Readonly<Record<TileParamValues['size'], number>> = { small: 0.75, normal: 1, large: 1.5 };
/** How many times as wide a strip is that is no wall. */
const WIDTH_SCALES: Readonly<Record<TileParamValues['width'], number>> = { narrow: 2 / 3, normal: 1, wide: 1.5, highway: 7 / 3 };
/** A prop whose shorter side is at most this many pixels loses its shape when it is drawn smaller. */
const LEAST_SHRUNK_SIDE = 4;

/** What each tone makes of a colour. */
const TONES: Readonly<Record<TileParamValues['tone'], (color: Rgb) => Rgb>> = {
  normal: color => color,
  // A dark colour is darkened less, or it would look like a cell never seen.
  dark: color => mixed(color, [16, 14, 30], 0.38 * Math.min(1, lightness(color) / 70)),
  pale: color => {
    const grey = lightness(color);
    return mixed(mixed(color, [grey, grey, grey], 0.3), [238, 238, 232], 0.32);
  },
  warm: color => tinted(color, [235, 140, 62]),
  cold: color => tinted(color, [95, 155, 240]),
};

/** `color` drawn towards `tint` as light as itself. */
function tinted(color: Rgb, [r, g, b]: Rgb): Rgb {
  const light = lightness(color) / 150;
  return mixed(color, [r * light, g * light, b * light], 0.36);
}

/** Whether `recipe` has props that stand on whatever ground there is: not on water, along a strip, or where the ground rises with them. */
function canStandAround({ liquid, strip, props }: TileRecipe): boolean {
  return !liquid && !strip && props.length > 0 && props.every(({ grows }) => !grows);
}

/** Whether what stands on `recipe` stands on the land around the terrain, whose own ground then shows only where there is none. */
export function standsAround(recipe: TileRecipe): boolean {
  return paramsOf(recipe).land === 'around' && canStandAround(recipe);
}

/** Whether the edges of `recipe` run straight. Of what stands on the land around it they can neither show nor be picked, without any land beside it too. */
export function hasStraightEdges(recipe: TileRecipe): boolean {
  return (paramsOf(recipe).edge === 'straight' && !standsAround(recipe)) || recipe.strip?.wall !== undefined;
}

/** The parameters that make a difference to `recipe`. */
export function usefulParams(recipe: TileRecipe): readonly TileParam[] {
  const grows = recipe.props.some(prop => prop.grows);
  const isWay = recipe.strip !== undefined && !recipe.strip.wall;
  const matters: Readonly<Record<TileParam, boolean>> = {
    density: grows || (recipe.props.length > 0 && paramsOf(recipe).layout !== 'each'),
    size: recipe.props.length > 0 || recipe.gate !== undefined,
    layout: recipe.props.some(({ grows }) => !grows),
    land: canStandAround(recipe),
    tone: true,
    edge: !standsAround(recipe) && !recipe.strip?.wall && !recipe.gate,
    width: isWay,
    markings: isWay && recipe.strip.line !== undefined,
  };
  return TILE_PARAM_KEYS.filter(key => matters[key]);
}

/** The ground, the props, the strip and the gate of `recipe` in its tone, the evenly spread props and the gate in its size, and the strip in its width, with a line where that is drawn. */
export function adjusted(recipe: TileRecipe): Pick<TileRecipe, 'ground' | 'props' | 'strip' | 'gate'> {
  const { ground, props, strip, gate } = recipe;
  const { size, tone, width, markings } = paramsOf(recipe);
  const toned = (color: string) => colorOf(TONES[tone](rgbOf(color)));
  const picture = <T extends TilePicture>(drawn: T): T => ({ ...drawn, shapes: drawn.shapes.map(shape => recolored(shape, toned)) });
  const sized = <T extends TilePicture>(drawn: T): T => picture(resized(drawn, SIZE_SCALES[size]));
  return {
    ground: { base: toned(ground.base), layers: ground.layers.map(layer => ({ ...layer, color: toned(layer.color) })) },
    props: props.map(prop => (prop.grows ? picture(prop) : sized(prop))),
    ...(strip && { strip: recoloredStrip(strip.wall ? strip : laid(strip, WIDTH_SCALES[width], markings), toned) }),
    ...(gate && { gate: { across: sized(gate.across), ...(gate.down && { down: sized(gate.down) }), ...(gate.slanted && { slanted: sized(gate.slanted) }) } }),
  };
}

/** The strip of a way at `scale` of its width. */
function laid({ width, line }: TileStrip, scale: number, markings: TileParamValues['markings']): TileStrip {
  return { width: clamp(Math.round(width * scale), MIN_STRIP, MAX_LEVEL), ...(line !== undefined && markings === 'drawn' && { line }) };
}

function recoloredStrip({ width, line, wall }: TileStrip, toned: (color: string) => string): TileStrip {
  const coloured = <K extends string>(key: K, color: string | undefined) => (color === undefined ? {} : { [key]: toned(color) } as Record<K, string>);
  return {
    width,
    ...coloured('line', line),
    ...(wall && { wall: {
      ...wall,
      ...coloured('face', wall.face),
      ...coloured('edge', wall.edge),
      ...(wall.tower && { tower: { ...wall.tower, shapes: wall.tower.shapes.map(shape => recolored(shape, toned)) } }),
    } }),
  };
}

function recolored(shape: TileShape, toned: (color: string) => string): TileShape {
  if (shape.kind === 'pixels') return { ...shape, palette: Object.fromEntries(Object.entries(shape.palette).map(([char, color]) => [char, toned(color)])) };
  if (shape.kind === 'peak' && shape.top !== undefined) return { ...shape, color: toned(shape.color), top: toned(shape.top) };
  return { ...shape, color: toned(shape.color) };
}

function resized<T extends TilePicture>(prop: T, scale: number): T {
  if (scale === 1 || (scale < 1 && Math.min(prop.width, prop.height) <= LEAST_SHRUNK_SIDE)) return prop;
  return {
    ...prop,
    width: Math.round(prop.width * scale),
    height: Math.round(prop.height * scale),
    shapes: prop.shapes.map(shape => (shape.kind === 'pixels' ? resizedPixels(shape, scale) : scaledShape(shape, scale))),
  };
}

/** `shape` at `scale` of its size, each pixel the one nearest to it. */
function resizedPixels(shape: PixelShape, scale: number): PixelShape {
  const [across, down] = [Math.max(...shape.rows.map(row => row.length)), shape.rows.length];
  const [width, height] = [across, down].map(length => Math.round(length * scale));
  const nearest = (at: number, from: number, to: number) => Math.floor((at + 0.5) / to * from);
  const rows = Array.from({ length: height }, (_, y) => {
    const row = shape.rows[nearest(y, down, height)];
    return Array.from({ length: width }, (_, x) => row[nearest(x, across, width)] ?? '.').join('');
  });
  return { ...shape, x: Math.round(shape.x * scale), y: Math.round(shape.y * scale), rows };
}
