import type { MapPoint } from '../hex-layout.js';
import { cellsWhere, isOff, nearestTo, piecesOf } from './grid.js';
import { reach, wayBack } from './reach.js';
import type { Stage } from './stages.js';
import type { Around, OfCell } from './world-land.js';

/** The sea of a world, from 0 to 1 by cell. */
export interface Sea {
  readonly depth: OfCell;
  /** How much a cell is in the bay of a place. */
  readonly bay: OfCell;
  /** Whether it is what keeps an island apart. */
  readonly isStrait: (cell: number) => boolean;
}

/** How far one step through the sea is by those on land, and how much farther where it is deep and in a bay. */
const OVER = { sea: 4, depth: 4, bay: 40 } as const;
/** How far a cape goes to each side at its end, in cells, how much more for each step from there, and at most by the shorter side of the map. */
const CAPE = { end: 2.5, more: 0.3, most: 1 / 16 } as const;
/** How uneven the coast of a cape is, and how much of what is around its middle is land. */
const COAST = { uneven: 0.4, from: 0.5 } as const;

/**
 * Puts land in `isLand`, by cell, out to each of `things` that the sea cuts off from the mainland, which is the largest land that is no island: capes, narrow at the thing and wider toward the mainland.
 * What the map had before it grew stays as it was: a thing that came to it since can stay cut off.
 */
export function putCapes(stages: readonly Stage[], isLand: Uint8Array, things: readonly MapPoint[], { depth, bay, isStrait }: Sea, around: Around): void {
  const { grid } = stages[stages.length - 1];
  const spots = things.filter(at => !isOff(grid, at)).map(at => nearestTo(grid, at, cell => isLand[cell] === 1));
  const widest = Math.max(CAPE.end, grid.span * CAPE.most);
  let onMain: number | undefined;
  stages.forEach((stage, i) => {
    const pieceOf = piecesOf(grid, cell => isLand[cell] === 1 && stage.has(cell));
    onMain ??= inLargest(pieceOf, cell => !isStrait(cell));
    const main = onMain === undefined ? -1 : pieceOf[onMain];
    const cutOff = spots.filter(spot => pieceOf[spot] >= 0 && pieceOf[spot] !== main);
    if (main < 0 || cutOff.length === 0) return;
    const isOpen = (cell: number) => stage.has(cell) && !isStrait(cell) && (isLand[cell] === 1 || i === 0 || !stages[i - 1].has(cell));
    const farOver = (cell: number) => (isLand[cell] === 1 ? 1 : OVER.sea + OVER.depth * depth(cell) + OVER.bay * bay(cell));
    const ways = reach(grid, cellsWhere(grid, cell => pieceOf[cell] === main), (far, next) => (isOpen(next) ? far + farOver(next) : Infinity));
    // One of each land: of two things on it, one can be in a strait that no cape goes to.
    const ends = new Map(cutOff.filter(spot => ways.startOf[spot] >= 0).map(spot => [pieceOf[spot], spot]));
    const capes = [...ends.values()].map(spot => wayBack(ways, spot).filter(cell => isLand[cell] === 0));
    for (const cape of capes) {
      const lands = cape.map((cell, step) => around(grid.centres[cell], Math.min(CAPE.end + CAPE.more * step, widest), COAST.uneven));
      const raised = new Set([...cape, ...cape.flatMap(cell => grid.neighbours[cell])].filter(isOpen));
      for (const cell of raised) {
        isLand[cell] = 1;
        for (const next of grid.neighbours[cell]) if (!raised.has(next) && isOpen(next) && lands.some(land => land(next) * (1 - bay(next)) > COAST.from)) raised.add(next);
      }
    }
  });
}

/** A cell of the piece that has the most cells `is` holds for; undefined where it holds for none. */
function inLargest(pieceOf: Int32Array, is: (cell: number) => boolean): number | undefined {
  const sizes = new Map<number, { readonly cell: number; size: number }>();
  pieceOf.forEach((piece, cell) => {
    if (piece < 0 || !is(cell)) return;
    const one = sizes.get(piece);
    if (one) one.size++;
    else sizes.set(piece, { cell, size: 1 });
  });
  return [...sizes.values()].reduce<{ readonly cell: number; size: number } | undefined>((best, one) => (best && best.size >= one.size ? best : one), undefined)?.cell;
}
