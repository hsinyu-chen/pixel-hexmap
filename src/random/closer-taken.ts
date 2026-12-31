import type { Grid } from './grid.js';

/** What a cell is taken by; what is taken by more gives way to nothing before it. */
export const TAKEN = { open: 0, houses: 1, ground: 2, river: 3, wall: 4, road: 5, building: 6 } as const;

/** Whether a building can stand on a cell, not beside another one. */
export function isFreeFor({ neighbours }: Grid, taken: Uint8Array, cell: number): boolean {
  return (taken[cell] === TAKEN.open || taken[cell] === TAKEN.houses || taken[cell] === TAKEN.ground) && !neighbours[cell].some(beside => taken[beside] === TAKEN.building);
}
