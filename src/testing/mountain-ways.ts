import { ClimbCells } from '../climb-cells.js';
import { ClimbMountains } from '../climb-mountains.js';
import type { FlatLand } from '../climb-pieces.js';
import { ClimbWays, type Stop } from '../climb-ways.js';
import { colIn, numberIn, rowIn } from '../hex-layout.js';
import { UNSEEN, type HexMap } from '../hex-map.js';
import type { HexScene } from '../hex-scene.js';
import type { Look, TerrainLook } from '../looks.js';
import { partOf } from '../scene-part.js';
import { Bands } from '../tile-bands.js';
import { hash, noise } from '../tile-noise.js';
import { CELL_SIDE } from '../tile-recipe.js';
import { letterMap } from './letter-map.js';

/** Mountains, and higher ones; hills as high as they get; ways, waters and what they meet, `s` and `l` flat ones with the ground of `r` and `n`; a way with peaks of its own. */
export const MOUNTAIN_LOOKS: Readonly<Record<string, Look>> = {
  m: 'mountain', M: { kind: 'mountain', size: 'large' }, h: { kind: 'hills', size: 'large' }, g: 'grass',
  r: { kind: 'road', climb: 'natural' }, s: { kind: 'road', climb: 'level' }, t: { kind: 'track', climb: 'natural' },
  w: { kind: 'river', climb: 'natural' }, l: 'lake', n: { kind: 'lake', climb: 'natural' }, x: 'wall', G: 'gate',
  p: { ground: { base: '#806040', layers: [] }, height: 3, liquid: false, strip: { width: 4 }, climb: 'natural', props: [{ name: 'heap', amount: 4, width: 24, height: 20, grows: true, shapes: [{ kind: 'peak', x: 0, y: 0, w: 24, h: 20, color: '#707070' }] }] },
};

/** No flat land under what climbs that anybody has seen. */
export const DARK_LAND: FlatLand = { terrainAt: () => UNSEEN, showsWater: () => false, isMarked: () => false };

export const cellsOf = (scene: HexScene): ClimbCells => ClimbCells.of(scene, Bands.of(scene))!;

/** All that is known of what climbs in `scene`. */
export function climbsOf(scene: HexScene): { readonly cells: ClimbCells; readonly ways: ClimbWays; readonly mountains: ClimbMountains } {
  const bands = Bands.of(scene);
  const cells = ClimbCells.of(scene, bands)!;
  const ways = new ClimbWays(scene, cells, bands);
  return { cells, ways, mountains: new ClimbMountains(scene, cells, ways) };
}

/** The mountains along what climbs in a cell, with what tells the steps in them apart. */
export function plainHostsOf(mountains: Pick<ClimbMountains, 'hostsOf'>, cell: number): readonly unknown[] {
  return mountains.hostsOf(cell).map(host => ({ ...host, cut: host.cut?.key }));
}

/** Mountains with much running through them that turns, meets and ends at every second cell or so, and a wall, a lake and a dark cell here and there. */
export function wildMountains(seed: number, cols: number, rows: number): HexMap {
  const letterAt = (cell: number) => {
    const [col, row] = [cell % cols, Math.floor(cell / cols)];
    if (hash(cell, 1, seed) < 0.45 * noise(col / 6, row / 6, seed) + 0.1) return 'rrrrrrwwwwwwwwtsslnxxG'[Math.floor(hash(cell, 2, seed) * 22)];
    return hash(cell, 3, seed) < 0.78 ? 'mM'[Math.floor(hash(cell, 4, seed) * 2)] : 'gh.'[Math.floor(hash(cell, 5, seed) * 3)];
  };
  return letterMap(Array.from({ length: rows }, (_, row) => Array.from({ length: cols }, (_, col) => letterAt(row * cols + col)).join('')), MOUNTAIN_LOOKS);
}

/** Mountains with ways and rivers through them, but nothing else that stands up, and nothing in the dark. */
export function wildWays(seed: number, color: string, cols = 34, rows = 28): HexMap {
  const map = wildMountains(seed, cols, rows);
  const letters = Object.keys(MOUNTAIN_LOOKS);
  const way: TerrainLook = { ground: { base: color, layers: [] }, height: 3, liquid: false, strip: { width: 4 }, climb: 'natural', props: [] };
  const [road, river, mountain] = ['r', 'w', 'm'].map(letter => letters.indexOf(letter));
  const others = ['s', 't', 'l', 'n', 'x', 'G'].map(letter => letters.indexOf(letter));
  return { ...map, looks: map.looks.map((look, i) => (i === road ? way : look)), cells: Array.from(map.cells, (look, cell) => {
    if (Math.floor(cell / map.cols) % 7 === 3) return road;
    return cell % map.cols % 8 === 4 ? river : look === UNSEEN || others.includes(look) ? mountain : look;
  }) };
}

/** How far something with its foot at `x`, `foot`, `high` pixels high and `half` as wide to either side, reaches over a stop, in cells to the side; below 0 where that is beside it or over its top. */
export function overlap(x: number, foot: number, high: number, half: number, stop: Stop): number {
  const up = high / CELL_SIDE - (foot - stop.y);
  return up > 0 && foot > stop.y ? half * up - Math.abs(x - stop.x) : -Infinity;
}

/** The part of `scene` around a cell with `room` cells to each side of it, and the number that the cell has there. */
export function partAround(scene: HexScene, cell: number, room: number): readonly [part: HexScene, cell: number] {
  const [col, row] = [colIn(scene, cell), rowIn(scene, cell)];
  const part = partOf(scene, { west: col - room, north: row - room, east: col + room, south: row + room });
  return [part, numberIn(part, col, row)];
}
