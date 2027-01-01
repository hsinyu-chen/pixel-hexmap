import type { Paint } from './paint.js';
import type { Drawing } from './pictures-to-keep.js';
import { toned, type RoomCanvas } from './room-canvas.js';

/** How deep a step is seen. */
export const TREAD = 5;

/** Steps that go away from who looks and get lighter on the way up, and darker on the way down. */
export function treads(canvas: RoomCanvas, x: number, y: number, width: number, count: number, isUp: boolean, { wood }: Paint): void {
  canvas.rect(x - 1, y, width + 2, count * TREAD + 1, toned(wood, 0.3));
  for (let step = 0; step < count; step++) {
    const light = isUp ? 1.28 - step * 0.05 : 0.38 + step * 0.085;
    const row = y + step * TREAD;
    canvas.rect(x, row, width, 3, toned(wood, light));
    canvas.rect(x, row, width, 1, toned(wood, light * 1.18));
    canvas.rect(x, row + 3, width, 2, toned(wood, light * 0.6));
  }
}

/** Stairs in a room, lower than those of a stairwell. */
export const CLIMBING = {
  stairsUp: (canvas, x, y, paint) => {
    const top = y - 31;
    canvas.rect(x + 2, y - 1, 24, 2, toned(paint.wood, 0.3), 0.5);
    treads(canvas, x + 3, top, 20, 6, true, paint);
    for (const at of [x, x + 23]) {
      canvas.plate(at, top - 1, 3, 31, toned(paint.wood, 1.05));
      canvas.plate(at, y - 8, 3, 8, toned(paint.wood, 1.25));
    }
  },
  stairsDown: (canvas, x, y, paint) => {
    const top = y - 18;
    treads(canvas, x + 3, top + 2, 20, 3, false, paint);
    for (const at of [x, x + 23]) canvas.plate(at, top, 3, 18, toned(paint.wood, 1.05));
    canvas.plate(x, top, 26, 3, toned(paint.wood, 1.15));
  },
} satisfies Record<string, Drawing>;
