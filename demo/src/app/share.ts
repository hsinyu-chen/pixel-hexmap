import { BUILTIN_TILE_IDS, TILE_SCALES, readTerrainTile, type BuiltinTileId, type TileScale } from 'pixel-hexmap';
import { isStyleId, type Changes, type StyleId } from './map-state';
import { OWN, type StartMap } from './start-maps';

/** A map with all that decides how it looks, as a link carries it. */
export interface SharedMap extends StartMap {
  readonly style: StyleId;
  readonly changes: Readonly<Partial<Record<BuiltinTileId, Changes>>>;
  /** The text of the look of one's own. */
  readonly own: string;
  readonly gridLines: boolean;
  readonly fog: boolean;
}

const VERSION = 1;
const MOST_CELLS = 10_000;
/** The most bytes of a map once it is unpacked: a short link can hold a very long text. */
const MOST_TEXT = 200_000;

/** `map` as text for the end of a link; null for one that is too long to be read back. */
export async function packed(map: SharedMap): Promise<string | null> {
  const whole = new TextEncoder().encode(JSON.stringify({ v: VERSION, ...map, cells: map.cells.map(look => look.toString(36)).join('') }));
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
  const { v, cols, rows, cells, style, scale, changes, own, gridLines, fog, walked } = raw as Readonly<Record<string, unknown>>;
  if (v !== VERSION || !isCount(cols) || !isCount(rows) || cols * rows > MOST_CELLS || typeof cells !== 'string' || typeof own !== 'string' || !isStyleId(style)) return null;
  const count = cols * rows;
  const looks = [...cells].map(char => parseInt(char, 36));
  if (looks.length !== count || !looks.every(look => look >= 0 && look <= OWN)) return null;
  const steps = Array.isArray(walked) ? walked.filter((cell): cell is number => Number.isInteger(cell) && cell >= 0 && cell < count).slice(-200) : [];
  return {
    cols, rows, cells: looks, style, own,
    scale: TILE_SCALES.find((known): known is TileScale => known === scale) ?? 'region',
    changes: readChanges(changes),
    gridLines: gridLines === true,
    fog: fog === true,
    walked: steps.length > 0 ? steps : [0],
  };
}

function readChanges(raw: unknown): SharedMap['changes'] {
  const given = typeof raw === 'object' && raw !== null ? raw as Readonly<Record<string, unknown>> : {};
  return Object.fromEntries(BUILTIN_TILE_IDS.filter(kind => Object.hasOwn(given, kind)).flatMap(kind => {
    const change = given[kind];
    const { tile } = readTerrainTile({ ...(typeof change === 'object' ? change : {}), kind });
    if (!tile || !('kind' in tile)) return [];
    const { kind: _kind, ...changes } = tile;
    return [[kind, changes]];
  }));
}

function isCount(value: unknown): value is number {
  return Number.isInteger(value) && (value as number) > 0;
}
