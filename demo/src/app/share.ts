import { MAP_SCALES, type GridSize, type MapScale } from 'pixel-hexmap';
import { BUILTIN_BLOCKS, placedOn, readBlocks, type Placed } from './blocks';
import { isPageStyleId, type PageStyleId } from './map-state';
import { madeOf, readRandom, whenMade, type RandomSettings } from './random-map';
import { isReadyMapId, whenReady, type ReadyMap, type ReadyMapId } from './ready-maps';

/** A map with all that decides how it looks, as a link carries it. */
export interface SharedMap extends GridSize, Placed {
  /** What it was made with before somebody painted on it; a link carries that and what was painted instead of every cell. */
  readonly random?: RandomSettings;
  /** The ready-made map that somebody painted on, of which a link carries as little. */
  readonly ready?: ReadyMap;
  readonly style: PageStyleId;
  readonly scale: MapScale;
  readonly gridLines: boolean;
  readonly fog: boolean;
  /** The cells somebody walked over, the last one where they are. */
  readonly walked: readonly number[];
}

/** Of a link that carries every cell, of one that carries the settings of a random map, and of one to a ready-made map. */
const VERSION = 3;
const RANDOM_VERSION = 4;
const READY_VERSION = 5;
const MOST_CELLS = 10_000;
/** The most bytes of a map once it is unpacked: a short link can hold a very long text. */
const MOST_TEXT = 200_000;

/** `map` as text for the end of a link; null for one that is too long to be read back. */
export async function packed(map: SharedMap): Promise<string | null> {
  const whole = new TextEncoder().encode(JSON.stringify(map.random ? ofRandom(map, map.random) : map.ready ? ofReady(map, map.ready) : { v: VERSION, ...map }));
  if (whole.length > MOST_TEXT) return null;
  const bytes = await through(whole, new CompressionStream('deflate-raw'));
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** The map that {@link packed} made `text` of; null for any other text. Throws where the ready-made map that it was painted over cannot be fetched. */
export async function unpacked(text: string): Promise<SharedMap | null> {
  const raw = await parsed(text);
  const random = randomOf(raw);
  if (random) await whenMade(random);
  const ready = readyOf(raw);
  return readShared(raw, random, ready && await whenReady(ready));
}

async function parsed(text: string): Promise<unknown> {
  try {
    const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(await through(bytes, new DecompressionStream('deflate-raw'))));
  } catch {
    return null;
  }
}

async function through(bytes: Uint8Array<ArrayBuffer>, change: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  let length = 0;
  const reader = new Blob([bytes]).stream().pipeThrough(change).getReader();
  for (let part = await reader.read(); !part.done; part = await reader.read()) {
    parts.push(part.value);
    length += part.value.length;
    if (length > MOST_TEXT) throw new Error('Too long.');
  }
  const whole = new Uint8Array(length);
  let at = 0;
  for (const part of parts) {
    whole.set(part, at);
    at += part.length;
  }
  return whole;
}

function ofRandom(map: SharedMap, random: RandomSettings): object {
  return { v: RANDOM_VERSION, ...paintedOver(cellsOf(random), map) };
}

function ofReady(map: SharedMap, { id, looks, cells }: ReadyMap): object {
  const places = placesOf(looks.length, cells, map.cells);
  return { v: READY_VERSION, ...paintedOver(Array.from(cells, look => places[look]), map), ready: id, places };
}

/** `map` with what was painted over `before`, a cell and its place each, instead of its cells. */
function paintedOver(before: readonly number[], map: SharedMap): object {
  // JSON leaves out what is undefined.
  return { ...map, cols: undefined, rows: undefined, cells: undefined, painted: map.cells.flatMap((place, cell) => (place === before[cell] ? [] : [cell, place])) };
}

/** For each of `count` looks the place that most of its cells, as they `were`, have in `cells`: that of its block, whichever were added or removed and whatever was painted. */
function placesOf(count: number, were: ArrayLike<number>, cells: readonly number[]): number[] {
  const counts = Array.from({ length: count }, () => new Map<number, number>());
  for (const [cell, place] of cells.entries()) counts[were[cell]].set(place, (counts[were[cell]].get(place) ?? 0) + 1);
  return counts.map(places => [...places].reduce((most, one) => (one[1] > most[1] ? one : most), [0, 0])[0]);
}

/** The places of the blocks in a random map: it names nothing but kinds, which have the same place in every list. */
function cellsOf(random: RandomSettings): readonly number[] {
  return placedOn(BUILTIN_BLOCKS, madeOf(random))!.cells;
}

/** The settings of the random map that `raw` was painted over; null where it is none. */
function randomOf(raw: unknown): RandomSettings | null {
  return typeof raw === 'object' && raw !== null && 'random' in raw ? readRandom(raw.random) : null;
}

function readyOf(raw: unknown): ReadyMapId | null {
  return typeof raw === 'object' && raw !== null && 'ready' in raw && isReadyMapId(raw.ready) ? raw.ready : null;
}

/** The map `raw` is, which anybody can have written, painted over `random` or `ready` where it says so; null where it does not hold together. */
export function readShared(raw: unknown, random = randomOf(raw), ready: ReadyMap | null = null): SharedMap | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { v, blocks: list, style, scale, gridLines, fog, walked, ...rest } = raw as Readonly<Record<string, unknown>>;
  const read = readBlocks(list);
  if (!read || !isPageStyleId(style)) return null;
  const { blocks, places } = read;
  const grid = v === VERSION ? readCells(rest, places)
    : v === RANDOM_VERSION ? readPainted(rest, random && gridOf(random), places)
    : v === READY_VERSION ? readPainted(rest, ready && placedReady(rest, ready, places), places)
    : null;
  if (!grid) return null;
  const steps = Array.isArray(walked) ? walked.filter(isBelow(grid.cells.length)).slice(-200) : [];
  return {
    ...grid, blocks, style,
    scale: MAP_SCALES.find(known => known === scale) ?? 'region',
    gridLines: gridLines === true,
    fog: fog === true,
    walked: steps.length > 0 ? steps : [0],
  };
}

type Grid = Pick<SharedMap, 'cols' | 'rows' | 'cells' | 'random' | 'ready'>;

function gridOf(random: RandomSettings): Grid {
  const { cols, rows } = madeOf(random);
  return { cols, rows, cells: cellsOf(random), random };
}

function placedReady({ places: written }: Readonly<Record<string, unknown>>, ready: ReadyMap, places: readonly number[]): Grid | null {
  const { cols, rows, cells, looks } = ready;
  if (!Array.isArray(written) || written.length !== looks.length || !written.every(isBelow(places.length))) return null;
  return { cols, rows, cells: Array.from(cells, look => places[written[look]]), ready };
}

/** The map with every cell in it, by the place that its block had in the list it came with; `places` has the one of each now. */
function readCells({ cols, rows, cells }: Readonly<Record<string, unknown>>, places: readonly number[]): Grid | null {
  if (!isCount(cols) || !isCount(rows) || cols * rows > MOST_CELLS) return null;
  return Array.isArray(cells) && cells.length === cols * rows && cells.every(isBelow(places.length)) ? { cols, rows, cells: cells.map(place => places[place]) } : null;
}

function readPainted({ painted }: Readonly<Record<string, unknown>>, before: Grid | null, places: readonly number[]): Grid | null {
  if (!before || !Array.isArray(painted) || painted.length % 2 !== 0) return null;
  const cells = [...before.cells];
  for (let i = 0; i < painted.length; i += 2) {
    const [cell, place]: readonly unknown[] = painted.slice(i, i + 2);
    if (!isBelow(cells.length)(cell) || !isBelow(places.length)(place)) return null;
    cells[cell] = places[place];
  }
  return { ...before, cells };
}

function isBelow(count: number): (value: unknown) => value is number {
  return (value): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < count;
}

function isCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}
