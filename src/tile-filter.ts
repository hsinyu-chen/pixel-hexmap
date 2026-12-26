import { UNSEEN } from './hex-map.js';
import type { PixelBox } from './hex-scene.js';
import { shownFilters, type MapFilter } from './map-filter.js';
import { CORNER_SHARE, type Land } from './tile-land.js';
import { noise } from './tile-noise.js';
import { emptyPixels, layOver, padded, rgbOf, type Pixels } from './tile-pixels.js';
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
  /** By its alpha, how strongly the ground shines as it is. */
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

/** Lays `filters` over `picture`, in its own pixels, the first at the bottom; `regionOf` gives the picture of one over some cells. The dark of the cells never seen lies over all of them. */
export function applyFilters({ data }: Pixels, { lights, shining, unseen }: FilterGuides, filters: readonly MapFilter[], regionOf: (filter: MapFilter) => Pixels | null): void {
  if (filters.length === 0) return;
  const steps = filters.map(filter => ({ opacity: filter.opacity, lights: filter.lights ?? 0, rgb: rgbOf(filter.color), region: filter.cells ? regionOf(filter) : null, isWhole: !filter.cells }));
  // The colour laid over a pixel so far, times how much of that it hides, which comes last.
  const layer = new Float64Array(4);
  const lay = (from: ArrayLike<number>, at: number, strength: number) => {
    for (let k = 0; k < 4; k++) layer[k] = layer[k] * (1 - strength) + (k < 3 ? from[at + k] : 1) * strength;
  };
  for (let at = 0; at < data.length; at += 4) {
    layer.fill(0);
    for (const { opacity, lights: strength, rgb, region, isWhole } of steps) {
      if (region) lay(region.data, at, region.data[at + 3] / 255);
      if (!isWhole) continue;
      lay(rgb, 0, opacity);
      if (shining) for (let k = 0; k < 4; k++) layer[k] *= 1 - strength * shining.data[at + 3] / 255;
      if (lights) lay(lights.data, at, strength * lights.data[at + 3] / 255);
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
  for (const { color, opacity, lights = 0 } of shown) {
    const rgb = rgbOf(color);
    for (let at = 0; at < out.width * out.height; at++) {
      if (out.data[at * 4 + 3] > 0) for (let k = 0; k < 3; k++) out.data[at * 4 + k] += (rgb[k] - out.data[at * 4 + k]) * opacity;
      if (lit) layOver(out, at, lit.data, lights * lit.data[at * 4 + 3] / 255, at * 4);
    }
  }
  return { pixels: out, rim: rim + room };
}
