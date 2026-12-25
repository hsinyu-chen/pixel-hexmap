import { CELL_REACH, drawnCentre, hexDistance, type SheetPoint } from './hex-layout.js';
import type { TileScene } from './tile-scene.js';

/** How far a cell reaches off its centre, across and down, in cells, with the gaps at the edge of the map that count to it. */
export const REACH = { aside: 1, up: drawnCentre(0, 0).y - CELL_REACH.north };

/**
 * The points of a grid, its lines `across` and `down` cells apart, that can lie in the cell whose middle is `centre`, row by row. `pointAt` gives the
 * one of a column and a row, from a quarter of a step before where these cross to less than a whole one after it.
 */
export function pointsAround<P extends SheetPoint>(centre: SheetPoint, [across, down]: readonly [across: number, down: number], pointAt: (i: number, j: number) => P): P[] {
  const { aside, up } = REACH;
  const points: P[] = [];
  for (let j = Math.floor((centre.y - up) / down) - 1; j <= (centre.y + up) / down + 0.25; j++) {
    for (let i = Math.floor((centre.x - aside) / across) - 1; i <= (centre.x + aside) / across + 0.25; i++) points.push(pointAt(i, j));
  }
  return points;
}

/** How far a point is from the nearest cell that `isIt` holds for, by its number, null off the map; at most `most`, and 0 in one. */
export function distanceTo({ cols, rows }: TileScene, { x, y }: SheetPoint, most: number, isIt: (cell: number | null) => boolean): number {
  let nearest = most;
  // A hexagon further off than this along a row or across them is further off than `most`.
  const along = most + 0.5;
  const across = most * 1.21 + 0.67;
  for (let row = Math.floor(y - 0.75 - across); row <= y - 0.75 + across; row++) {
    for (let col = Math.floor(x - 1 - along); col <= x - 0.5 + along; col++) {
      if (!isIt(row >= 0 && col >= 0 && row < rows && col < cols ? row * cols + col : null)) continue;
      const centre = drawnCentre(col, row);
      nearest = Math.min(nearest, hexDistance(x - centre.x, y - centre.y));
    }
  }
  return Math.max(0, nearest);
}
