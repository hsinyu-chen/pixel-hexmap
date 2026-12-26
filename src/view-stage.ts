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

/** How long a level takes to fade in over the one before, in ms. */
const FADE_MS = 250;
/** With how much left around what is in sight the picture there moves on, in what is in sight. */
const LEAST_ROOM = 0.1;

const NO_PICTURE: LitPicture = { size: { width: 0, height: 0 }, shines: false, layLights: () => undefined };

/**
 * The pictures of a map on the page, each with its water and the filters over it: that of the coarsest level under all others, over it that of the level which is looked at. When that is another one, the one before
 * stays until all in sight is there, and the new one then fades in over it. Over all of them lie the HDR lights of the one that shows most of what is in sight.
 */
export class ViewStage {
  private coarse: ChunkSheet | null = null;
  /** Those that the one looked at comes in place of, from the lowest up; all but the first are still fading in. */
  private older: readonly ChunkSheet[] = [];
  private fine: ChunkSheet | null = null;
  /** The one looked at does not show yet: not all of it in sight is there. */
  private isWaiting = false;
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

  /** Shows `level` of a map of `size` in a frame of the size `frame`, with `part` of the map in sight and a cell `side` pixels of the screen wide. */
  show(size: GridSize, level: number, { part, frame, side }: { readonly part: Box; readonly frame: PictureSize; readonly side: number }): void {
    this.isSeen = true;
    const { ownerDocument: document } = this.frame;
    this.coarse ??= this.added(new ChunkSheet(document, COARSEST, size));
    if (level !== this.fine?.level) {
      if (this.isWaiting) this.fine?.dispose();
      else if (this.fine) this.older = [...this.older, this.fine];
      this.fine = this.added(new ChunkSheet(document, level, size));
      this.isWaiting = this.older.length > 0;
      if (this.isWaiting) this.fine.root.style.opacity = '0';
    }
    this.move(this.coarse, boxAround(part, COARSEST, size, 0), () => coarseAround(part, size));
    this.move(this.fine, boxAround(part, level, size, LEAST_ROOM), () => boxAround(part, level, size, NEAR));
    for (const sheet of this.sheets()) sheet.fit(frame, sheet !== this.coarse && isSharpAt(sheet.level, side));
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

  /** All in sight is there: has the level which is looked at fade in, and lets go of those before once it is. */
  settle(): void {
    const { fine } = this;
    if (!this.isWaiting || !fine) return;
    this.isWaiting = false;
    fine.root.style.opacity = '';
    const fade = fine.root.animate?.({ opacity: [0, 1] }, { duration: FADE_MS, easing: 'ease-in-out' });
    if (fade) fade.onfinish = () => this.uncover(fine);
    else this.uncover(fine);
  }

  /** Lets go of all that `sheet` lies over. */
  private uncover(sheet: ChunkSheet): void {
    const all = this.fine ? [...this.older, this.fine] : [];
    const at = all.indexOf(sheet);
    if (at < 0) return;
    for (const under of all.slice(0, at)) under.dispose();
    this.older = this.older.slice(at);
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
    this.coarse = this.fine = null;
    this.older = [];
    this.isWaiting = false;
    this.follow();
  }

  dispose(): void {
    this.clear();
    this.hdr.dispose();
    this.glow?.remove();
  }

  private sheets(): readonly ChunkSheet[] {
    return [this.coarse, ...this.older, this.fine].filter(sheet => sheet !== null);
  }

  private added(sheet: ChunkSheet): ChunkSheet {
    sheet.take(this.filters);
    sheet.showWave(this.wave);
    this.frame.insertBefore(sheet.root, this.glow);
    return sheet;
  }

  /** Has the lights lie over the picture that shows, and its water move. */
  private follow(): void {
    const lit = this.older[0] ?? this.fine ?? this.coarse;
    const isOther = lit !== this.lit;
    this.lit = lit;
    if (this.glow) lit?.layLike(this.glow);
    if (isOther) this.hdr.draw();
    this.beat.run(this.isSeen && this.sheets().some(({ flows }) => flows) ? this.frame.ownerDocument.defaultView : null);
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
