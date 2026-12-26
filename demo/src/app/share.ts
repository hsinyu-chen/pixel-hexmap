import { MAP_SCALES, type GridSize, type MapScale } from 'pixel-hexmap';
import { BUILTIN_BLOCKS, placedOn, readBlocks, type Placed } from './blocks';
import { isPageStyleId, type PageStyleId } from './map-state';
import { madeOf, readRandom, whenMade, type RandomSettings } from './random-map';

/** A map with all that decides how it looks, as a link carries it. */
export interface SharedMap extends GridSize, Placed {
  /** What it was made with before somebody painted on it; a link carries that and what was painted instead of every cell. */
  readonly random?: RandomSettings;
  readonly style: PageStyleId;
  readonly scale: MapScale;
  readonly gridLines: boolean;
  readonly fog: boolean;
  /** The cells somebody walked over, the last one where they are. */
  readonly walked: readonly number[];
}

/** Of a link that carries every cell, and of one that carries the settings of a random map. */
const VERSION = 3;
const RANDOM_VERSION = 4;
const MOST_CELLS = 10_000;
/** The most bytes of a map once it is unpacked: a short link can hold a very long text. */
const MOST_TEXT = 200_000;

/** `map` as text for the end of a link; null for one that is too long to be read back. */
export async function packed(map: SharedMap): Promise<string | null> {
  const whole = new TextEncoder().encode(JSON.stringify(map.random ? ofRandom(map, map.random) : { v: VERSION, ...map }));
  if (whole.length > MOST_TEXT) return null;
  const bytes = await through(whole, new CompressionStream('deflate-raw'));
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** The map that {@link packed} made `text` of; null for any other text. */
export async function unpacked(text: string): Promise<SharedMap | null> {
  try {
    const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
    const raw: unknown = JSON.parse(new TextDecoder().decode(await through(bytes, new DecompressionStream('deflate-raw'))));
    const random = randomOf(raw);
    if (random) await whenMade(random);
    return readShared(raw, random);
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
  const before = cellsOf(random);
  // JSON leaves out what is undefined.
  return { v: RANDOM_VERSION, ...map, cols: undefined, rows: undefined, cells: undefined, random, painted: map.cells.flatMap((place, cell) => (place === before[cell] ? [] : [cell, place])) };
}

/** The places of the blocks in a random map: it names nothing but kinds, which have the same place in every list. */
function cellsOf(random: RandomSettings): readonly number[] {
  return placedOn(BUILTIN_BLOCKS, madeOf(random))!.cells;
}

/** The settings of the random map that `raw` was painted over; null where it is none. */
function randomOf(raw: unknown): RandomSettings | null {
  return typeof raw === 'object' && raw !== null && 'random' in raw ? readRandom(raw.random) : null;
}

/** The map `raw` is, which anybody can have written; null where it does not hold together. */
export function readShared(raw: unknown, random = randomOf(raw)): SharedMap | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { v, blocks: list, style, scale, gridLines, fog, walked, ...rest } = raw as Readonly<Record<string, unknown>>;
  const blocks = readBlocks(list);
  if (!blocks || !isPageStyleId(style)) return null;
  const grid = v === VERSION ? readCells(rest, blocks.length) : v === RANDOM_VERSION ? readPainted(rest, random, blocks.length) : null;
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

type Grid = Pick<SharedMap, 'cols' | 'rows' | 'cells' | 'random'>;

function readCells({ cols, rows, cells }: Readonly<Record<string, unknown>>, blockCount: number): Grid | null {
  if (!isCount(cols) || !isCount(rows) || cols * rows > MOST_CELLS) return null;
  return Array.isArray(cells) && cells.length === cols * rows && cells.every(isBelow(blockCount)) ? { cols, rows, cells } : null;
}

function readPainted({ painted }: Readonly<Record<string, unknown>>, random: RandomSettings | null, blockCount: number): Grid | null {
  if (!random || !Array.isArray(painted) || painted.length % 2 !== 0) return null;
  const { cols, rows } = madeOf(random);
  const cells = [...cellsOf(random)];
  for (let i = 0; i < painted.length; i += 2) {
    const [cell, place]: readonly unknown[] = painted.slice(i, i + 2);
    if (!isBelow(cells.length)(cell) || !isBelow(blockCount)(place)) return null;
    cells[cell] = place;
  }
  return { cols, rows, cells, random };
}

function isBelow(count: number): (value: unknown) => value is number {
  return (value): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < count;
}

function isCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}
