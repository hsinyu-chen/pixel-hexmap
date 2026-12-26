import type { ChunkPart } from './chunk-painter.js';
import { ChunkSheet } from './chunk-sheet.js';
import type { GridSize } from './hex-layout.js';
import type { PixelBox } from './hex-scene.js';
import type { PictureSize } from './map-canvases.js';
import type { MapFilter } from './map-filter.js';
import type { Box } from './tile-box.js';
import { COARSEST, type ChunkSpot } from './view-levels.js';
import { NEAR, boxAround, coarseAround } from './view-plan.js';

/** With how much left around what is in sight the picture there moves on, in what is in sight. */
const LEAST_ROOM = 0.1;

/** The pictures of a map on the page, each with the filters over it: that of the coarsest level under all others, over it that of the level which is looked at, and between them that of the one before until all in sight is there. */
export class ViewStage {
  private coarse: ChunkSheet | null = null;
  private older: ChunkSheet | null = null;
  /** null while the coarsest level is looked at. */
  private fine: ChunkSheet | null = null;
  private filters: readonly MapFilter[] = [];

  /** `partsOf` gives what shows of a chunk; null where not all of that is there. */
  constructor(private readonly frame: HTMLElement, private readonly partsOf: (spot: ChunkSpot) => readonly ChunkPart[] | null) {}

  /** Shows `level` of a map of `size` in a frame of the size `frame`, with `part` of the map in sight, `isSharp` or with its pixels run into each other; `isWhole` tells whether all in sight was there until now. */
  show(size: GridSize, level: number, { part, frame, isSharp, isWhole }: { readonly part: Box; readonly frame: PictureSize; readonly isSharp: boolean; readonly isWhole: boolean }): void {
    const isCoarse = level === COARSEST;
    this.coarse ??= new ChunkSheet(this.frame, COARSEST, size);
    if (level !== (this.fine?.level ?? COARSEST)) {
      if (isWhole) this.settle();
      if (this.older) this.fine?.dispose();
      else this.older = this.fine;
      this.fine = isCoarse ? null : new ChunkSheet(this.frame, level, size);
    }
    this.coarse.isSharp = isCoarse && isSharp;
    this.move(this.coarse, boxAround(part, COARSEST, size, 0), () => coarseAround(part, size));
    if (this.fine) {
      this.fine.isSharp = isSharp;
      this.move(this.fine, boxAround(part, level, size, LEAST_ROOM), () => boxAround(part, level, size, NEAR));
    }
    for (const sheet of this.sheets()) sheet.fit(frame);
  }

  /** Puts a chunk in its place, once all that shows of it is there. */
  put(spot: ChunkSpot): void {
    for (const sheet of this.sheets()) if (sheet.level === spot.level && this.putOn(sheet, spot)) sheet.lay(this.filters, spot);
  }

  /** Puts everything in its place that is there. */
  fill(): void {
    for (const sheet of this.sheets()) this.fillSheet(sheet);
  }

  /** Lays `filters` over all there is; those over some cells by the pictures of those before until {@link put} and {@link fill} bring others. */
  lay(filters: readonly MapFilter[]): void {
    const isFirst = this.filters.length === 0 && filters.length > 0;
    this.filters = filters;
    // Without filters nothing of what they need is there.
    if (isFirst) this.fill();
    else for (const sheet of this.sheets()) sheet.lay(filters);
  }

  /** Lets go of the picture of the level before. */
  settle(): void {
    this.older?.dispose();
    this.older = null;
  }

  clear(): void {
    for (const sheet of this.sheets()) sheet.dispose();
    this.coarse = this.older = this.fine = null;
  }

  private sheets(): readonly ChunkSheet[] {
    return [this.coarse, this.older, this.fine].filter(sheet => sheet !== null);
  }

  /** Moves `sheet` on once it does not cover `least` any more. */
  private move(sheet: ChunkSheet, least: PixelBox, goal: () => PixelBox): void {
    if (sheet.covers(least)) return;
    sheet.place(goal());
    this.fillSheet(sheet);
  }

  private fillSheet(sheet: ChunkSheet): void {
    for (const spot of sheet.spots) this.putOn(sheet, spot);
    sheet.lay(this.filters);
  }

  private putOn(sheet: ChunkSheet, spot: ChunkSpot): boolean {
    const parts = sheet.has(spot) ? this.partsOf(spot) : null;
    if (parts) sheet.put(spot, parts, this.filters.length > 0);
    return parts !== null;
  }
}
