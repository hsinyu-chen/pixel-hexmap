import type { HexMap } from '../hex-map.js';
import type { TerrainLook } from '../looks.js';
import { hash } from '../tile-noise.js';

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
