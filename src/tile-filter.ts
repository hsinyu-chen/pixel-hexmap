import { UNSEEN } from './hex-map.js';
import type { PixelBox } from './hex-scene.js';
import { shownFilters, type MapFilter } from './map-filter.js';
import { CORNER_SHARE, type Land } from './tile-land.js';
import { LIGHT_CLEARS } from './tile-lights.js';
import { noise } from './tile-noise.js';
import { emptyPixels, padded, rgbOf, type Pixels, type Rgb } from './tile-pixels.js';
import type { Sprite } from './tile-sprite.js';
import { clamp, remembered } from './tile-values.js';

/** Between which values something fades in. */
interface Fade {
  readonly from: number;
  readonly to: number;
}

/** Between which values of {@link Land.shareOf} the filter of the cells beside one fades in; it is whole along their border. */
const REGION_FADE: Fade = { from: 0.1, to: CORNER_SHARE };
/** How much further the fades reach where they reach furthest, and how often that turns in a cell. */
const FADE_WAVER = 0.6;
const FADE_FREQUENCY = 2.5;
const FADE_SALT = 12;

/** 0 up to `from`, 1 past `to`, and an even rise between them, which shows as the widest fade. */
export function faded(value: number, { from, to }: Fade): number {
  return clamp((value - from) / (to - from), 0, 1);
}

/** How much further than elsewhere what fades in from the cells beside one reaches at a pixel, 1 for no further. */
export function waverAt(px: number, py: number, side: number): number {
  return 1 + noise(px / side * FADE_FREQUENCY, py / side * FADE_FREQUENCY, FADE_SALT) * FADE_WAVER;
}

/** What the filters over a map need beside its picture, as large as that; null for what it has none of. */
export interface FilterGuides {
  /** What shines, with the glow around it, in its own colours. */
  readonly lights: Pixels | null;
  /** By its alpha, how strongly the ground shines as it is; its colour is that of the ground under all patterns. */
  readonly shining: Pixels | null;
  /** The dark of the cells never seen, fading out into those beside them. */
  readonly unseen: Pixels | null;
}

/**
 * Paints parts of the picture of a filter over some cells of `land`: its colour, as strong as it is there; null for a part it is not in. Any two parts agree
 * where they meet. It fades out into the cells beside its own, but neither into the dark nor off the map; cells the map does not have do not count.
 */
export function regionPainter(land: Land, { color, opacity, cells = [] }: MapFilter): (box: PixelBox) => Pixels | null {
  const { side, terrain } = land.scene;
  const own = new Set(cells);
  const rgb = rgbOf(color);
  /** For the sides of a cell, what {@link Land.shareOf} takes; null for one with none of the filter's beside it. */
  const besideOf = remembered(cell => {
    const { beside } = land.around(cell);
    const isIn = beside.map(at => at >= 0 && terrain[at] !== UNSEEN && own.has(at));
    return { counts: isIn.includes(true) ? beside.map((at, i) => (at < 0 || terrain[at] === UNSEEN ? -1 : isIn[i] ? 1 : 0)) : null };
  });
  const shareAt = (px: number, py: number): number => {
    const cell = land.cellAt(px, py);
    if (cell < 0 || terrain[cell] === UNSEEN) return 0;
    if (own.has(cell)) return 1;
    const { counts } = besideOf(cell);
    return counts ? faded(land.shareOf(cell, px, py, counts) * waverAt(px, py, side), REGION_FADE) : 0;
  };
  return ({ left, top, right, bottom }) => {
    let region: Pixels | null = null;
    const width = right - left;
    for (let at = 0; at < width * (bottom - top); at++) {
      const strength = shareAt(left + at % width, top + Math.floor(at / width));
      if (strength === 0) continue;
      region ??= emptyPixels(width, bottom - top);
      for (let k = 0; k < 3; k++) region.data[at * 4 + k] = rgb[k];
      region.data[at * 4 + 3] = strength * opacity * 255;
    }
    return region;
  };
}

/** What is laid over a pixel: the parts of its colour times how much of the pixel it hides, which comes last. */
type Layer = Float64Array;

/** Hides `strength` of `layer` under the colour that `from` has from the index `at` on. */
function lay(layer: Layer, from: ArrayLike<number>, at: number, strength: number): void {
  for (let k = 0; k < 4; k++) layer[k] = layer[k] * (1 - strength) + (k < 3 ? from[at + k] : 1) * strength;
}

/** Takes `share` of `layer` away. */
function clear(layer: Layer, share: number): void {
  for (let k = 0; k < 4; k++) layer[k] *= 1 - share;
}

/** A filter over the whole map, ready to be laid. */
interface WholeFilter {
  readonly rgb: Rgb;
  readonly opacity: number;
  readonly lights: number;
}

const wholeOf = ({ color, opacity, lights = 0 }: MapFilter): WholeFilter => ({ rgb: rgbOf(color), opacity, lights });

/** Lays a filter over the pixel whose data begins at `at`. What shines there clears it, and all that lies under it, away; the light around that does as well, and lies over what is left. */
function layWhole(layer: Layer, { rgb, opacity, lights: strength }: WholeFilter, at: number, { lights, shining }: Pick<FilterGuides, 'lights' | 'shining'>): void {
  lay(layer, rgb, 0, opacity);
  if (shining) clear(layer, strength * shining.data[at + 3] / 255);
  if (lights) layLight(layer, lights, at, strength);
}

/** Lays the light at a pixel over what is left of `layer` there once it is cleared. */
function layLight(layer: Layer, { data }: Pixels, at: number, strength: number): void {
  const light = strength * data[at + 3] / 255;
  if (light === 0) return;
  for (let i = 0; i < LIGHT_CLEARS; i++) clear(layer, light);
  lay(layer, data, at, light);
}

/** Lays `filters` over `picture`, in its own pixels, the first at the bottom; `regionOf` gives the picture of one over some cells. The dark of the cells never seen lies over all of them. */
export function applyFilters({ data }: Pixels, guides: FilterGuides, filters: readonly MapFilter[], regionOf: (filter: MapFilter) => Pixels | null): void {
  if (filters.length === 0) return;
  const { unseen } = guides;
  const steps = filters.map(filter => ({ whole: filter.cells ? null : wholeOf(filter), region: filter.cells ? regionOf(filter) : null }));
  const layer: Layer = new Float64Array(4);
  for (let at = 0; at < data.length; at += 4) {
    layer.fill(0);
    for (const { whole, region } of steps) {
      if (whole) layWhole(layer, whole, at, guides);
      else if (region) lay(layer, region.data, at, region.data[at + 3] / 255);
    }
    const dark = unseen ? unseen.data[at + 3] / 255 : 0;
    for (let k = 0; k < 3; k++) {
      const over = layer[k] * (1 - dark) + (unseen ? unseen.data[at + k] * dark * layer[3] : 0);
      data[at + k] = data[at + k] * (1 - layer[3]) + over;
    }
  }
}

/**
 * `sprite`, the picture of a place for one, as it looks under `filters` that lie over the whole of a map: darker at night, with its windows lit. What is empty stays
 * empty but for the glow of its lights, which makes the picture larger, and its `rim` with it. An edge put around it afterwards keeps its colours.
 */
export function filterSprite(sprite: Sprite, filters: readonly (MapFilter | null)[]): Sprite {
  const shown = shownFilters(filters);
  if (shown.some(({ cells }) => cells)) throw new Error('A picture of its own takes only filters over the whole map, without `cells`.');
  const { pixels, rim, light } = sprite;
  const lit = light && shown.some(({ lights }) => lights) ? light : null;
  const room = lit ? (lit.width - pixels.width) / 2 : 0;
  const out = padded(pixels, room);
  const { data } = out;
  const whole = shown.map(wholeOf);
  const [layer, glow]: [Layer, Layer] = [new Float64Array(4), new Float64Array(4)];
  for (let at = 0; at < data.length; at += 4) {
    const own = data[at + 3] / 255;
    layer.fill(0);
    glow.fill(0);
    for (const filter of whole) {
      if (own > 0) layWhole(layer, filter, at, { lights: lit, shining: null });
      if (!lit || own === 1) continue;
      for (let k = 0; k < 3; k++) glow[k] += (filter.rgb[k] * glow[3] - glow[k]) * filter.opacity;
      layLight(glow, lit, at, filter.lights);
    }
    // Where the picture is empty, or only a shadow, nothing but the glow is laid on what the page has under it.
    const alpha = own + glow[3] * (1 - own);
    if (alpha === 0) continue;
    for (let k = 0; k < 3; k++) data[at + k] = ((data[at + k] * (1 - layer[3]) + layer[k]) * own + glow[k] * (1 - own)) / alpha;
    data[at + 3] = alpha * 255;
  }
  return { pixels: out, rim: rim + room };
}
