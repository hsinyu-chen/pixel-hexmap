import type { GridSize, SheetPoint } from './hex-layout.js';
import type { HexMap } from './hex-map.js';
import { KIND_SUBJECTS, MOST_THINGS, SHAPE_RULES, STYLE_SUBJECTS, kindNamed } from './map-prompts.js';
import { cellsOf, type MapStep } from './map-steps.js';
import { assertWhole, clamp, isRecord } from './tile-values.js';

/**
 * The most points of one thing that are read, many more than the prompt allows: a model that repeats itself is not to take the page's time. On a map of
 * 200 × 200 cells all things with this many take a second or two.
 */
const MOST_POINTS = 50;

/** A map as a model laid it out. */
export interface PlannedMap {
  /** In the style the model picked, or in none where that is not one of the prompt. */
  readonly map: HexMap & { readonly cells: readonly number[] };
  /** What lies where on it, in the words of the model; empty where it wrote none. */
  readonly plan: string;
}

/**
 * The map of `cols` × `rows` cells that `answer`, the parsed answer of a model asked with `mapPrompt` for one of this size, describes. What cannot be
 * read is left out, and points off the map are moved to its edge. Null where the terrain under it all cannot be read, or nothing that is put on it can.
 */
export function mapFromAnswer(answer: unknown, { cols, rows }: GridSize): PlannedMap | null {
  assertWhole({ cols, rows }, 1);
  if (!isRecord(answer)) return null;
  const { plan, style, base, things } = answer;
  const steps = Array.isArray(things) ? things.flatMap(thing => stepOf(thing, { cols, rows })).slice(0, MOST_THINGS) : [];
  if (!isKeyOf(KIND_SUBJECTS, base) || steps.length === 0) return null;
  const kinds = cellsOf({ cols, rows }, kindNamed(base), steps);
  const looks = [...new Set(kinds)];
  return {
    map: { cols, rows, cells: kinds.map(kind => looks.indexOf(kind)), looks, ...(isKeyOf(STYLE_SUBJECTS, style) && { set: style }) },
    plan: typeof plan === 'string' ? plan.trim() : '',
  };
}

/** What `thing` puts on the map; nothing without a terrain, a shape and a point that can be read. */
function stepOf(thing: unknown, size: GridSize): MapStep[] {
  if (!isRecord(thing)) return [];
  const { terrain, shape, points } = thing;
  const read = Array.isArray(points) ? points.slice(0, MOST_POINTS).flatMap(point => pointOf(point, size)) : [];
  return isKeyOf(KIND_SUBJECTS, terrain) && isKeyOf(SHAPE_RULES, shape) && read.length > 0 ? [{ terrain: kindNamed(terrain), shape, points: read }] : [];
}

function pointOf(point: unknown, { cols, rows }: GridSize): SheetPoint[] {
  if (!isRecord(point)) return [];
  const { x, y } = point;
  if (typeof x !== 'number' || typeof y !== 'number' || Number.isNaN(x + y)) return [];
  return [{ x: clamp(Math.round(x), 0, cols - 1), y: clamp(Math.round(y), 0, rows - 1) }];
}

function isKeyOf<K extends string>(words: Readonly<Record<K, string>>, value: unknown): value is K {
  return typeof value === 'string' && Object.hasOwn(words, value);
}
