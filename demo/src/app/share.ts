import { MAP_SCALES, type GridSize, type MapScale } from 'pixel-hexmap';
import { readBlocks, type Placed } from './blocks';
import { isPageStyleId, type PageStyleId } from './map-state';

/** A map with all that decides how it looks, as a link carries it. */
export interface SharedMap extends GridSize, Placed {
  readonly style: PageStyleId;
  readonly scale: MapScale;
  readonly gridLines: boolean;
  readonly fog: boolean;
  /** The cells somebody walked over, the last one where they are. */
  readonly walked: readonly number[];
}

const VERSION = 3;
const MOST_CELLS = 10_000;
/** The most bytes of a map once it is unpacked: a short link can hold a very long text. */
const MOST_TEXT = 200_000;

/** `map` as text for the end of a link; null for one that is too long to be read back. */
export async function packed(map: SharedMap): Promise<string | null> {
  const whole = new TextEncoder().encode(JSON.stringify({ v: VERSION, ...map }));
  if (whole.length > MOST_TEXT) return null;
  const bytes = await through(whole, new CompressionStream('deflate-raw'));
  return btoa(Array.from(bytes, byte => String.fromCharCode(byte)).join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** The map that {@link packed} made `text` of; null for any other text. */
export async function unpacked(text: string): Promise<SharedMap | null> {
  try {
    const bytes = Uint8Array.from(atob(text.replaceAll('-', '+').replaceAll('_', '/')), char => char.charCodeAt(0));
    return readShared(JSON.parse(new TextDecoder().decode(await through(bytes, new DecompressionStream('deflate-raw')))));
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

/** The map `raw` is, which anybody can have written; null where it does not hold together. */
export function readShared(raw: unknown): SharedMap | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { v, cols, rows, cells, blocks: list, style, scale, gridLines, fog, walked } = raw as Readonly<Record<string, unknown>>;
  if (v !== VERSION || !isCount(cols) || !isCount(rows) || cols * rows > MOST_CELLS || !isPageStyleId(style)) return null;
  const blocks = readBlocks(list);
  const isBelow = (count: number) => (value: unknown): value is number => Number.isInteger(value) && (value as number) >= 0 && (value as number) < count;
  if (!blocks || !Array.isArray(cells) || cells.length !== cols * rows || !cells.every(isBelow(blocks.length))) return null;
  const steps = Array.isArray(walked) ? walked.filter(isBelow(cells.length)).slice(-200) : [];
  return {
    cols, rows, cells, blocks, style,
    scale: MAP_SCALES.find(known => known === scale) ?? 'region',
    gridLines: gridLines === true,
    fog: fog === true,
    walked: steps.length > 0 ? steps : [0],
  };
}

function isCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}
