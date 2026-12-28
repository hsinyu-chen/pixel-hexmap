import type { MapPart } from './hex-layout.js';
import { clamp } from './tile-values.js';

/** A colour laid over a map that is painted, over all of it or over some of its cells. */
export interface MapFilter {
  /** `#rrggbb`. */
  readonly color: string;
  /** How much of what is under it the colour hides, from 0 to 1. */
  readonly opacity: number;
  /** How bright what shines on the map is under it, from 0, as everything else, to 1. Around that it gives way, and so do the filters that come before it. Only for a filter over the whole map. */
  readonly lights?: number;
  /** The numbers of the cells it lies over, `row * cols + col`; it fades out into the cells beside them. The whole map without it. Keep the array to have the filter painted only once, and make a new one to change it. */
  readonly cells?: readonly number[];
}

/** A filter over some cells of a map that `HexView` shows in `levels`. Over a {@link HexMap} it is left out, as a {@link MapFilter} with `cells` is over `levels`. */
export interface PartFilter extends Omit<MapFilter, 'cells'> {
  /**
   * For each cell of `part`, `row * cols + col` from its own corner, 1 where the filter lies over it, else 0; `level` is the place of those cells among the `levels`. It is asked once for each part, and again where the map
   * is renewed or that was not needed for long. Keep the function to have the filter painted only once, and make a new one to change it: where that has no answer yet the one before stays. Land that comes, or becomes
   * another, and the filters over it wait for each other a second at most; it is then shown with the one before or without any.
   */
  readonly cells: (part: MapPart, level: number) => ArrayLike<number> | Promise<ArrayLike<number>>;
}

/** Filters to begin with. `remembered` is for the cells of a map that were seen but are not in sight. */
export const FILTERS = {
  dawn: { color: '#ffaa96', opacity: 0.2, lights: 0.3 },
  dusk: { color: '#d65434', opacity: 0.27, lights: 0.55 },
  night: { color: '#0e1648', opacity: 0.58, lights: 1 },
  remembered: { color: '#080a10', opacity: 0.36 },
} as const satisfies Record<string, MapFilter>;

/** What a time of day looks like, from its first hour to its last; between two of them the light changes evenly. */
const DAY: readonly { readonly from: number; readonly to: number; readonly filter: typeof FILTERS['dawn' | 'dusk' | 'night'] | null }[] = [
  { from: -4, to: 5, filter: FILTERS.night },
  { from: 6.5, to: 6.5, filter: FILTERS.dawn },
  { from: 8, to: 17, filter: null },
  { from: 18.5, to: 18.5, filter: FILTERS.dusk },
  { from: 20, to: 29, filter: FILTERS.night },
];

/** The filter for `hour`, from 0 to 24 and over again past either end; null by day. Hours close to each other look nearly the same. */
export function daylight(hour: number): MapFilter | null {
  if (!Number.isFinite(hour)) throw new Error(`The hour is ${hour}; it takes a number, from 0 to 24 for one day.`);
  const now = (hour % 24 + 24) % 24;
  const next = DAY.findIndex(({ to }) => now <= to);
  const { from, filter: after } = DAY[next];
  if (now >= from) return after;
  const { to, filter: before } = DAY[next - 1];
  const t = (now - to) / (from - to);
  const between = (a: number, b: number) => a + (b - a) * t;
  const [was, will] = [before ?? { opacity: 0, lights: 0 }, after ?? { opacity: 0, lights: 0 }];
  const opacity = between(was.opacity, will.opacity);
  // Each colour counts by how much of it there is, so that what is seen through the filter changes evenly.
  const parts = [1, 3, 5].map(at => {
    const [a, b] = [before, after].map(filter => (filter ? parseInt(filter.color.slice(at, at + 2), 16) * filter.opacity : 0));
    return Math.round(clamp(between(a, b) / opacity, 0, 255)).toString(16).padStart(2, '0');
  });
  return { color: `#${parts.join('')}`, opacity, lights: between(was.lights, will.lights) };
}

/** How bright the lights of a filter are from which on patterns have their `lit` colours. */
const LIT_FROM = 0.5;

/** Whether patterns have their `lit` colours under `filters`. */
export function areLitBy(filters: readonly Pick<MapFilter, 'lights'>[]): boolean {
  return filters.some(({ lights = 0 }) => lights >= LIT_FROM);
}

/** Those of `filters` that show something. Throws where one of them is wrong, saying how; cells off the map only with `count`, how many cells that has. */
export function shownFilters<Filter extends MapFilter | PartFilter>(filters: readonly (Filter | null)[], count: number | null = null): readonly Filter[] {
  filters.forEach((filter, i) => {
    if (filter) assertFilter(filter, i, count);
  });
  return filters.filter(filter => filter !== null).filter(({ cells }) => typeof cells === 'function' || cells?.length !== 0);
}

function assertFilter({ color, opacity, lights = 0, cells }: MapFilter | PartFilter, at: number, count: number | null): void {
  const name = (field: keyof MapFilter) => `\`${field}\` of filter ${at}`;
  if (!/^#[0-9a-f]{6}$/i.test(color)) throw new Error(`${name('color')} is ${String(color)}; it takes a colour written "#rrggbb".`);
  for (const [field, value] of [['opacity', opacity], ['lights', lights]] as const) {
    if (!(value >= 0 && value <= 1)) throw new Error(`${name(field)} is ${String(value)}; it takes a number from 0 to 1.`);
  }
  if (!cells) return;
  if (lights > 0) throw new Error(`Filter ${at} has both \`lights\` and \`cells\`: only one over the whole map lets things shine.`);
  if (typeof cells === 'function') return;
  for (const cell of cells) {
    if (!Number.isInteger(cell) || cell < 0) throw new Error(`${name('cells')} has ${String(cell)}; it takes the numbers of cells.`);
    if (count !== null && cell >= count) throw new Error(`${name('cells')} has the cell ${cell}; the cells of the map go from 0 to ${count - 1}.`);
  }
}
