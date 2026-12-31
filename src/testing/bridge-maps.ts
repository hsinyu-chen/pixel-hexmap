import { SIDES, centerAt, pastSide, type MapPoint } from '../hex-layout.js';
import type { HexMap } from '../hex-map.js';
import type { TerrainLook } from '../looks.js';
import { hash } from '../tile-noise.js';
import { letterMap } from './letter-map.js';
import { MOUNTAIN_LOOKS } from './mountain-ways.js';

/** What there is on a {@link mapWithBridges}, each by the letter for it. */
export const BRIDGE_LOOKS: Readonly<Record<string, TerrainLook>> = { g: 'grass', w: 'river', s: 'sea', r: 'road', b: 'bridge', B: { kind: 'bridge', size: 'large' }, f: 'forest', t: 'town', h: 'fence' };
const LETTERS = Object.keys(BRIDGE_LOOKS);

/** Rivers and lakes with bridges of two sizes over them, long and short, beside each other and in patches, among towns, fences and roads. */
export function mapWithBridges(seed: number, cols: number, rows: number): HexMap {
  const letterAt = (col: number, row: number) => {
    const patch = (by: number, salt: number) => hash(Math.floor(col / by), Math.floor(row / by), seed + salt);
    if (row % 17 === 5 || (row % 17 === 6 && patch(20, 5) < 0.5)) return patch(9, 1) < 0.7 ? (patch(20, 6) < 0.5 ? 'b' : 'B') : 'r';
    if (patch(7, 2) < 0.1) return 'b';
    if (col % 13 === 4) return 'w';
    return row % 23 === 12 ? 'h' : 'gsgftg'[Math.floor(patch(5, 3) * 6)];
  };
  return { cols, rows, looks: Object.values(BRIDGE_LOOKS), cells: Array.from({ length: cols * rows }, (_, cell) => LETTERS.indexOf(letterAt(cell % cols, Math.floor(cell / cols)))) };
}

/** What there is on a {@link mapWithFerries}, each by the letter for it. */
export const FERRY_LOOKS: Readonly<Record<string, TerrainLook>> = { ...BRIDGE_LOOKS, F: 'ferry', E: { kind: 'ferry', style: 'eastern' }, m: 'mountain', c: 'city', W: { kind: 'river', climb: 'natural' } };

/** Rivers, a sea and roads with ferries alone, beside each other and in small patches, also on land and beside bridges, among towns, woods, mountains and cities. */
export function mapWithFerries(seed: number, cols: number, rows: number): HexMap {
  const letters = Object.keys(FERRY_LOOKS);
  const letterAt = (col: number, row: number) => {
    const chance = (by: number, salt: number) => hash(Math.floor(col / by), Math.floor(row / by), seed + salt);
    const isWet = col % 11 === 4 || row % 19 === 9 || chance(6, 1) < 0.15;
    if (chance(3, 2) < 0.03) return 'F';
    if (isWet && hash(col, row, seed) < 0.2) return hash(col, row, seed + 3) < 0.7 ? 'F' : 'E';
    if (row % 9 === 5) return isWet ? (chance(4, 4) < 0.3 ? 'b' : col % 11 === 4 ? 'W' : 'F') : 'r';
    if (chance(6, 1) < 0.15) return 's';
    if (isWet) return 'W';
    return 'gmcftmg'[Math.floor(chance(7, 5) * 7)];
  };
  return { cols, rows, looks: Object.values(FERRY_LOOKS), cells: Array.from({ length: cols * rows }, (_, cell) => letters.indexOf(letterAt(cell % cols, Math.floor(cell / cols)))) };
}

/** By which side a way that begins with `first` leaves each of `count` cells: straight on; or straight down the map, by turns to the east and to the west. */
export const straightOn = (count: number, first: number): readonly number[] => Array<number>(count).fill(first);
export const straightDown = (count: number): readonly number[] => Array.from({ length: count }, (_, i) => 1 + i % 2);
/** One that turns at random, but never back. */
export function turning(count: number, first: number, seed: number): readonly number[] {
  let off = 0;
  return Array.from({ length: count }, (_, i) => {
    if (hash(i, seed, 1) < 0.35) off += off > 0 ? -1 : off < 0 ? 1 : hash(i, seed, 2) < 0.5 ? 1 : -1;
    return (first + off + SIDES.length) % SIDES.length;
  });
}

/** What makes what {@link bridgeAlong} has a bridge in the mountains, whose ways and rivers climb. */
export const inMountains = (map: HexMap): HexMap => ({ ...map, looks: ['mountain', { kind: 'river', climb: 'natural' }, { kind: 'road', climb: 'natural' }, map.looks[3]] });

/** Roads of two cells on two `shore`s, and a `bridge` over the sea between them, on a way that leaves its cells by `sides`; `shift` cells further east on the map. */
export function bridgeAlong(sides: readonly number[], bridge: TerrainLook, { style, shift = 0, shore = 'grass' }: Pick<HexMap, 'style'> & { readonly shift?: number; readonly shore?: TerrainLook } = {}): HexMap {
  const [land, sea, road, over] = [0, 1, 2, 3];
  const way: (readonly [col: number, row: number])[] = [[0, 0]];
  for (const side of sides) way.push(pastSide(...way[way.length - 1], side));
  const [west, north, east, south] = [Math.min(...way.map(([col]) => col)) - 4 - shift, 2 * Math.floor(Math.min(...way.map(([, row]) => row)) / 2) - 4, Math.max(...way.map(([col]) => col)) + 4, Math.max(...way.map(([, row]) => row)) + 4];
  const places = way.map(([col, row]) => centerAt(col - west, row - north));
  const [cols, rows] = [east - west + 1, south - north + 1];
  const isLand = ({ x, y }: MapPoint) => [[1, 2], [way.length - 2, way.length - 3]].some(([from, to]) => {
    const [ax, ay] = [places[to].x - places[from].x, places[to].y - places[from].y];
    return (x - places[from].x) * ax + (y - places[from].y) * ay < 0.25;
  });
  const cells = Array.from({ length: cols * rows }, (_, cell) => (isLand(centerAt(cell % cols, Math.floor(cell / cols))) ? land : sea));
  way.forEach(([col, row], i) => { cells[(row - north) * cols + col - west] = i < 2 || i >= way.length - 2 ? road : over; });
  return { cols, rows, cells, looks: [shore, 'sea', 'road', bridge], ...(style && { style }) };
}

/** High mountains with a river of `wide` cells through their middle, and a `bridge` over that from ways of the letter `way` in {@link MOUNTAIN_LOOKS}: across the map or down it, `off` cells further east. */
export function bridgeInMountains(way: 'r' | 's' | 'm', wide: number, isAcross: boolean, bridge: TerrainLook, { off = 0, style }: Pick<HexMap, 'style'> & { readonly off?: number } = {}): HexMap {
  const [cols, rows] = [19, 20];
  const [middle, first] = isAcross ? [rows >> 1, (cols >> 1) + off] : [(cols >> 1) + off, rows >> 1];
  const letterAt = (col: number, row: number) => {
    const [along, aside] = isAcross ? [col, row] : [row, col];
    const isWet = along >= first && along < first + wide;
    if (aside === middle) return isWet ? 'b' : way;
    return isWet ? 'w' : 'M';
  };
  const letters = Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (_, col) => letterAt(col, row)).join(''));
  return { ...letterMap(letters, { ...MOUNTAIN_LOOKS, b: bridge }), ...(style && { style }) };
}
