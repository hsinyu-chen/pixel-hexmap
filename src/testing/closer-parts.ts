import { cellAt, centerOf, type MapPart, type MapPoint } from '../hex-layout.js';
import { UNSEEN, type HexMap } from '../hex-map.js';
import type { TerrainLook } from '../looks.js';
import { closerCells, furnished } from '../random/closer-cells.js';
import { closerWorld, type CloserWorld, type CloserWorldSettings } from '../random/closer-world.js';
import { TAKEN } from '../random/closer-taken.js';
import { gridOf } from '../random/grid.js';
import { worldMap } from '../random/world-map.js';
import type { World } from '../random/world.js';

/** A country by the sea with two walled cities, a castle, a town and a village. */
const WORLD: World = {
  sea: ['west'], ways: 'paved_near_cities', width: 300, height: 260,
  places: [
    { name: 'A', at: { x: 0, y: 0 }, kind: 'city', walled: true, bySea: true }, { name: 'B', at: { x: 90, y: 40 }, kind: 'city', walled: true }, { name: 'C', at: { x: 60, y: -70 }, kind: 'castle' },
    { name: 'D', at: { x: 110, y: 80 }, kind: 'town' }, { name: 'E', at: { x: 130, y: -40 }, kind: 'village' },
  ],
  grounds: [{ at: { x: 100, y: -60 }, radius: 60, height: 0.95 }, { at: { x: 60, y: 60 }, radius: 60, height: 0.1, fields: 0.6 }],
  lakes: [{ name: 'L', at: { x: 50, y: 90 }, radius: 14 }],
  rivers: [{ name: 'R', through: [{ x: 120, y: -90 }, { x: 90, y: 38 }, { x: 0, y: 4 }] }],
};
export const { map, places } = worldMap({ world: WORLD, cellSize: 5, seed: 'closer' });
export const [CAPITAL, SECOND, CASTLE] = places;

export const kindIn = ({ looks, cells }: HexMap, cell: number) => {
  const look = cells[cell] === UNSEEN ? null : looks[cells[cell]];
  return typeof look === 'string' ? look : look && 'kind' in look ? look.kind : null;
};

export interface Settings extends CloserWorldSettings {
  readonly at: MapPoint;
  readonly cols: number;
  readonly rows: number;
}
/** The part of a closer map around a point of it, `cols` × `rows` cells as far as it goes. */
export const partAt = (world: CloserWorld, { x, y }: MapPoint, cols: number, rows: number): MapPart => {
  const [wide, high] = [Math.min(cols, world.cols), Math.min(rows, world.rows)];
  const from = (middle: number, size: number, whole: number) => Math.min(whole - size, Math.max(0, Math.round(middle - size / 2)));
  const north = from(y, high, world.rows);
  return { west: from(x, wide, world.cols), north: north - north % 2, cols: wide, rows: high };
};
export const cellsIn = (world: CloserWorld, part: MapPart) => {
  const { cells, within, quarters } = closerCells(world.job(part));
  return { part, cells: [...cells], within: [...within], quarters: [...quarters] };
};
/** The cells of a part that are streets, and no square among the houses. */
export const streetsIn = (world: CloserWorld, part: MapPart) => {
  const { taken, isInPart, spotAt } = furnished(world.job(part));
  return new Set([...taken.keys()].filter(cell => isInPart(cell) && taken[cell] === TAKEN.road).map(cell => { const [col, row] = spotAt(cell); return (row - part.north) * part.cols + col - part.west; }));
};
/** The cell of a part that a point of the closer map is in; null off it. */
export const cellOn = (world: CloserWorld, { west, north, cols, rows }: MapPart, point: MapPoint | null): number | null => {
  const cell = point && cellAt(world, point);
  if (cell === null) return null;
  const [col, row] = [cell % world.cols - west, Math.floor(cell / world.cols) - north];
  return col >= 0 && row >= 0 && col < cols && row < rows ? row * cols + col : null;
};
/** A part of a closer map around a point of the first one, with the cells that the middles of that are on. */
export const partOf = ({ at, cols, rows, ...settings }: Settings) => {
  const world = closerWorld(settings);
  const { part, cells, within, quarters } = cellsIn(world, partAt(world, world.closer(at), cols, rows));
  const middles = new Map([...new Set(within)].flatMap(cell => { const on = cellOn(world, part, world.closer(centerOf(settings.map, cell))); return on === null ? [] : [[cell, on] as const]; }));
  return { world, part, within, quarters, middles, map: { cols: part.cols, rows: part.rows, cells, looks: world.looks, style: settings.map.style } satisfies HexMap };
};
export type Part = ReturnType<typeof partOf>;
export const near = (cell: number, more: Partial<Settings> = {}) => partOf({ map, cellSize: 5, at: centerOf(map, cell), cols: 72, rows: 58, seed: 'near', ...more });
/** A map from rows of letters. */
export const drawn = (rows: string, looks: Readonly<Record<string, TerrainLook>>): HexMap => {
  const lines = rows.trim().split('\n').map(row => row.trim().split(' '));
  const letters = Object.keys(looks);
  return { cols: lines[0].length, rows: lines.length, looks: Object.values(looks), cells: lines.flat().map(letter => (letter === '?' ? UNSEEN : letters.indexOf(letter))) };
};

export const LETTERS: Readonly<Record<string, TerrainLook>> = { g: 'grass', c: 'city', r: 'river', '=': 'road', '#': 'wall', G: 'gate', b: 'beach', s: 'sea', l: 'lake' };
/** Countries with a town that has some land between itself and the water: the sea behind a beach, the same beside a river, and a lake. Each has a cell of the town. */
export const COASTS = {
  beach: [drawn(`
    g g g g g g g g g g g g
    g g g g g g g b b s s s
    g g g = = g g b b s s s
    g g = c c g g b s s s s
    = = = c c c g b s s s s
    g g g c c g g b s s s s
    g g g g g g b b s s s s
    g g g g g g b s s s s s
    g g g g g g b s s s s s`, LETTERS), 52],
  mouth: [drawn(`
    g g g g g g g g g g g g
    g g g g g g g b b s s s
    g g g g g g g b s s s s
    g g g g c c g b s s s s
    g g g g c c g b s s s s
    r r r r r r r r s s s s
    g g g g g g g b b s s s
    g g g g g g g b s s s s
    g g g g g g g b s s s s`, LETTERS), 52],
  lake: [drawn(`
    g g g g g g g g g g g
    g g g g g g g g g g g
    g g g g g c g g g g g
    g g g g c c g g g g g
    g g g g g g g g g g g
    g g g g l l l g g g g
    g g g l l l l g g g g
    g g g g l l g g g g g
    g g g g g g g g g g g
    g g g g g g g g g g g`, LETTERS), 38],
} as const;

/** The pieces that the cells of `kinds` hang together in, each cell of them with the first one of its own; of those that `are` alone. */
export const piecesOf = (one: HexMap, kinds: readonly string[], are: (cell: number) => boolean = () => true) => {
  const grid = gridOf(one);
  const isOf = Array.from(one.cells, (_, cell) => kinds.includes(kindIn(one, cell) ?? '') && are(cell));
  const pieces = new Map<number, number>();
  isOf.forEach((is, start) => {
    if (!is || pieces.has(start)) return;
    const piece = new Set([start]);
    for (const cell of piece) for (const next of grid.neighbours[cell]) if (isOf[next]) piece.add(next);
    for (const cell of piece) pieces.set(cell, start);
  });
  return pieces;
};
export const countOf = (one: HexMap, ...kinds: readonly string[]) => Array.from(one.cells).filter((_, cell) => kinds.includes(kindIn(one, cell) ?? '')).length;
/** So many buildings in a row through a town. */
export const rowOf = (count: number) => Array.from({ length: count }, (_, i) => ({ at: { x: 2 * i / (count - 1) - 1, y: 0 } }));
/** The `cols` × `rows` cells from a corner of a larger list of them. */
export const cutFrom = (list: ArrayLike<number>, of: MapPart, { west, north, cols, rows }: MapPart) => Array.from({ length: cols * rows }, (_, cell) => list[(north - of.north + Math.floor(cell / cols)) * of.cols + west - of.west + cell % cols]);
