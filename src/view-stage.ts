import { ChunkSheet, type ShownChunk } from './chunk-sheet.js';
import { HdrLights, type LitPicture } from './hdr-lights.js';
import type { GridSize } from './hex-layout.js';
import type { PixelBox } from './hex-scene.js';
import type { PictureSize } from './map-canvases.js';
import type { MapFilter } from './map-filter.js';
import type { Box } from './tile-box.js';
import { COARSEST, isSharpAt, type ChunkSpot } from './view-levels.js';
import { NEAR, boxAround, coarseAround } from './view-plan.js';
import { WaterBeat } from './water-beat.js';

/** With how much left around what is in sight the picture there moves on, in what is in sight. */
const LEAST_ROOM = 0.1;

const NO_PICTURE: LitPicture = { size: { width: 0, height: 0 }, shines: false, layLights: () => undefined };

/**
 * The pictures of a map on the page, each with its water and the filters over it: that of the coarsest level under all others, over it that of the level which is looked at, and between them that of the one before
 * until all in sight is there. Over all of them lie the HDR lights of the one that shows most of what is in sight.
 */
export class ViewStage {
  private coarse: ChunkSheet | null = null;
  private older: ChunkSheet | null = null;
  /** null while the coarsest level is looked at. */
  private fine: ChunkSheet | null = null;
  private filters: readonly MapFilter[] = [];
  private wave = 0;
  /** Something of the map is in sight. */
  private isSeen = false;
  private readonly beat = new WaterBeat(frame => {
    this.wave = frame;
    for (const sheet of this.sheets()) sheet.showWave(frame);
  });

  private glow: HTMLCanvasElement | null = null;
  /** The one whose lights are drawn. */
  private lit: ChunkSheet | null = null;
  private readonly hdr: HdrLights;

  /** `shownOf` gives what shows of a chunk; null where not all of that is there. */
  constructor(private readonly frame: HTMLElement, private readonly shownOf: (spot: ChunkSpot) => ShownChunk | null) {
    const litOne = () => this.lit ?? NO_PICTURE;
    this.hdr = new HdrLights({
      get size() { return litOne().size; },
      get shines() { return litOne().shines; },
      layLights: (canvas, box) => litOne().layLights(canvas, box),
    });
  }

  /** Shows `level` of a map of `size` in a frame of the size `frame`, with `part` of the map in sight and a cell `side` pixels of the screen wide; `isWhole` tells whether all in sight was there until now. */
  show(size: GridSize, level: number, { part, frame, side, isWhole }: { readonly part: Box; readonly frame: PictureSize; readonly side: number; readonly isWhole: boolean }): void {
    this.isSeen = true;
    const { ownerDocument: document } = this.frame;
    const isCoarse = level === COARSEST;
    this.coarse ??= this.added(new ChunkSheet(document, COARSEST, size));
    if (level !== (this.fine?.level ?? COARSEST)) {
      if (isWhole) this.settle();
      if (this.older) this.fine?.dispose();
      else this.older = this.fine;
      this.fine = isCoarse ? null : this.added(new ChunkSheet(document, level, size));
    }
    this.move(this.coarse, boxAround(part, COARSEST, size, 0), () => coarseAround(part, size));
    if (this.fine) this.move(this.fine, boxAround(part, level, size, LEAST_ROOM), () => boxAround(part, level, size, NEAR));
    for (const sheet of this.sheets()) sheet.fit(frame, (isCoarse || sheet !== this.coarse) && isSharpAt(sheet.level, side));
    this.follow();
  }

  /** Nothing of the map is in sight. */
  rest(): void {
    this.isSeen = false;
    this.follow();
  }

  /** Puts a chunk in its place, once all that shows of it is there. */
  put(spot: ChunkSpot): void {
    for (const sheet of this.sheets()) if (sheet.level === spot.level && this.putOn(sheet, spot)) this.lay(sheet, sheet.pieceOf(spot));
    this.follow();
  }

  /** Puts everything in its place that is there. */
  fill(): void {
    for (const sheet of this.sheets()) this.fillSheet(sheet);
    this.follow();
  }

  /** Lays `filters` over all there is; those over some cells by the pictures of those before until {@link put} and {@link fill} bring others. */
  take(filters: readonly MapFilter[]): void {
    const isFirst = this.filters.length === 0 && filters.length > 0;
    this.filters = filters;
    for (const sheet of this.sheets()) sheet.take(filters);
    // Without filters nothing of what they need is there.
    if (isFirst) this.fill();
    else this.hdr.draw();
  }

  /** Lets go of the picture of the level before. */
  settle(): void {
    this.older?.dispose();
    this.older = null;
    this.follow();
  }

  /** Draws HDR lights, or none; as {@link HdrLights.take}. */
  light(isOn: boolean, brightness: number): Promise<boolean> {
    if (isOn && !this.glow) {
      this.glow = this.frame.ownerDocument.createElement('canvas');
      Object.assign(this.glow.style, { position: 'absolute', left: '0', top: '0', transformOrigin: '0 0' });
      this.frame.append(this.glow);
      this.lit?.layLike(this.glow);
    }
    const lighting = this.hdr.take(isOn ? this.glow : null, brightness);
    if (!isOn) {
      this.glow?.remove();
      this.glow = null;
    }
    return lighting;
  }

  /** Takes all of the map off the page. */
  clear(): void {
    for (const sheet of this.sheets()) sheet.dispose();
    this.coarse = this.older = this.fine = null;
    this.follow();
  }

  dispose(): void {
    this.clear();
    this.hdr.dispose();
    this.glow?.remove();
  }

  private sheets(): readonly ChunkSheet[] {
    return [this.coarse, this.older, this.fine].filter(sheet => sheet !== null);
  }

  private added(sheet: ChunkSheet): ChunkSheet {
    sheet.take(this.filters);
    sheet.showWave(this.wave);
    for (const canvas of sheet.canvases) this.frame.insertBefore(canvas, this.glow);
    return sheet;
  }

  /** Has the lights lie over the picture that shows, and its water move. */
  private follow(): void {
    const lit = this.older ?? this.fine ?? this.coarse;
    const isOther = lit !== this.lit;
    this.lit = lit;
    if (this.glow) lit?.layLike(this.glow);
    if (isOther) this.hdr.draw();
    this.beat.run(this.isSeen && this.sheets().some(({ flows }) => flows));
  }

  /** Moves `sheet` on once it does not cover `least` any more. */
  private move(sheet: ChunkSheet, least: PixelBox, goal: () => PixelBox): void {
    if (sheet.covers(least)) return;
    sheet.place(goal());
    this.fillSheet(sheet);
  }

  private fillSheet(sheet: ChunkSheet): void {
    sheet.dropWaves();
    for (const spot of sheet.spots) this.putOn(sheet, spot);
    this.lay(sheet);
  }

  private lay(sheet: ChunkSheet, box?: PixelBox): void {
    sheet.lay(box);
    if (sheet === this.lit) this.hdr.draw(box);
  }

  private putOn(sheet: ChunkSheet, spot: ChunkSpot): boolean {
    const shown = sheet.has(spot) ? this.shownOf(spot) : null;
    if (shown) sheet.put(spot, shown);
    return shown !== null;
  }
}
