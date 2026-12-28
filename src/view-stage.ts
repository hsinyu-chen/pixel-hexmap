import { ChunkSheet, type ShownChunk } from './chunk-sheet.js';
import { HdrLights, type LitPicture } from './hdr-lights.js';
import type { PixelBox } from './hex-scene.js';
import type { PictureSize } from './map-canvases.js';
import type { MapFilter, PartFilter } from './map-filter.js';
import type { Box } from './tile-box.js';
import type { ChunkSpot, ViewLevels } from './view-levels.js';
import { NEAR, boxAround, coarseAround } from './view-plan.js';
import { WaterBeat } from './water-beat.js';

/** How long a level takes to fade in over the one before, in ms. */
const FADE_MS = 250;
/** With how much left around what is in sight the picture there moves on, in what is in sight. */
const LEAST_ROOM = 0.1;

const NO_PICTURE: LitPicture = { size: { width: 0, height: 0 }, shines: false, layLights: () => undefined };

/** The picture of a level that is looked at, or was. */
interface Looked {
  readonly sheet: ChunkSheet;
  /** It fades in, or has. */
  isShown: boolean;
  hasFaded: boolean;
  /** All of it in sight is there, or was when another came. */
  isWhole: boolean;
}

/**
 * The pictures of a map on the page, each with its water and the filters over it: those of the levels that lie under all others, over them that of the level which is looked at. When that is another one, the one before
 * stays until all in sight is there, or until {@link ViewStage.reveal}, and the new one then fades in over it. Over all of them lie the HDR lights of the one that shows most of what is in sight.
 */
export class ViewStage {
  /** From the lowest up. */
  private under: readonly ChunkSheet[] = [];
  /** The levels that lie under the one looked at. */
  private needed: readonly number[] = [];
  /** Those that the one looked at comes in place of, from the lowest up. */
  private older: readonly Looked[] = [];
  private fine: Looked | null = null;
  private filters: readonly (MapFilter | PartFilter)[] = [];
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

  /** Shows a level of a map in a frame of the size `frame`, with `part` of the map in sight and a cell `side` pixels of the screen wide. */
  show(levels: ViewLevels, level: number, { part, frame, side }: { readonly part: Box; readonly frame: PictureSize; readonly side: number }): void {
    this.isSeen = true;
    const { ownerDocument: document } = this.frame;
    if (level !== this.fine?.sheet.level) {
      this.leave();
      const isFirst = this.older.length === 0;
      const sheet = this.added(new ChunkSheet(document, level, levels));
      if (!isFirst) sheet.root.style.opacity = '0';
      this.fine = { sheet, isShown: isFirst, hasFaded: isFirst, isWhole: false };
    }
    this.needed = levels.under(level);
    for (const lower of this.needed) {
      if (this.under.some(sheet => sheet.level === lower)) continue;
      // A level farther away has a higher index.
      const at = this.under.filter(sheet => sheet.level > lower).length;
      const sheet = this.added(new ChunkSheet(document, lower, levels), this.under[at] ?? this.older[0]?.sheet ?? this.fine!.sheet);
      this.under = [...this.under.slice(0, at), sheet, ...this.under.slice(at)];
    }
    this.dropUnder();
    for (const sheet of this.under) this.move(sheet, boxAround(part, sheet.level, levels, 0), () => coarseAround(part, sheet.level, levels));
    this.move(this.fine!.sheet, boxAround(part, level, levels, LEAST_ROOM), () => boxAround(part, level, levels, NEAR));
    for (const sheet of this.sheets()) sheet.fit(frame, !this.under.includes(sheet) && levels.isSharpAt(sheet.level, side));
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
  take(filters: readonly (MapFilter | PartFilter)[]): void {
    const isFirst = this.filters.length === 0 && filters.length > 0;
    this.filters = filters;
    for (const sheet of this.sheets()) sheet.take(filters);
    // Without filters nothing of what they need is there.
    if (isFirst) this.fill();
    else this.hdr.draw();
  }

  /** The level which is looked at does not show yet. */
  get isWaiting(): boolean {
    return this.fine !== null && !this.fine.isShown;
  }

  /** All in sight was there of a level that the one looked at comes in place of. */
  get hasWhole(): boolean {
    return this.older.some(({ isWhole }) => isWhole);
  }

  /** Has the level which is looked at fade in with what there is of it, those before staying where it has nothing. */
  reveal(): void {
    const { fine } = this;
    if (!fine || fine.isShown) return;
    fine.isShown = true;
    fine.sheet.root.style.opacity = '';
    const fade = fine.sheet.root.animate?.({ opacity: [0, 1] }, { duration: FADE_MS, easing: 'ease-in-out' });
    const end = () => {
      fine.hasFaded = true;
      this.uncover(fine);
    };
    if (fade) fade.onfinish = end;
    else end();
  }

  /** All in sight is there: has the level which is looked at fade in, and lets go of those before once it is. */
  settle(): void {
    const { fine } = this;
    if (!fine || fine.isWhole) return;
    fine.isWhole = true;
    this.reveal();
    this.uncover(fine);
  }

  /** Has the level that was looked at stay for as long as another one is not there; one that never showed anything goes at once. */
  private leave(): void {
    const { fine } = this;
    this.fine = null;
    if (!fine) return;
    if (!fine.isShown) return fine.sheet.dispose();
    // However many levels come one after the other with something missing, only the last of them stays, over the last that was whole.
    const isGone = (one: Looked) => !fine.isWhole && !one.isWhole && this.older.indexOf(one) > 0;
    for (const one of this.older.filter(isGone)) one.sheet.dispose();
    this.older = [...this.older.filter(one => !isGone(one)), fine];
  }

  /** Lets go of all that `looked` lies over, if that shows all over it. */
  private uncover(looked: Looked): void {
    if (!looked.isWhole || !looked.hasFaded) return;
    const all = this.fine ? [...this.older, this.fine] : [];
    const at = all.indexOf(looked);
    if (at < 0) return;
    for (const { sheet } of all.slice(0, at)) sheet.dispose();
    this.older = this.older.slice(at);
    this.dropUnder();
    this.follow();
  }

  /** Lets go of what lies under another level than the one looked at, once that is all that shows. */
  private dropUnder(): void {
    if (this.older.length > 0) return;
    const isNeeded = ({ level }: ChunkSheet) => this.needed.includes(level);
    for (const sheet of this.under) if (!isNeeded(sheet)) sheet.dispose();
    this.under = this.under.filter(isNeeded);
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
    this.under = this.older = [];
    this.fine = null;
    this.follow();
  }

  dispose(): void {
    this.clear();
    this.hdr.dispose();
    this.glow?.remove();
  }

  private sheets(): readonly ChunkSheet[] {
    return [...this.under, ...this.older.map(({ sheet }) => sheet), ...(this.fine ? [this.fine.sheet] : [])];
  }

  /** Puts `sheet` on the page under `over`, or over all others. */
  private added(sheet: ChunkSheet, over?: ChunkSheet): ChunkSheet {
    sheet.take(this.filters);
    sheet.showWave(this.wave);
    this.frame.insertBefore(sheet.root, over?.root ?? this.glow);
    return sheet;
  }

  /** Has the lights lie over the picture that shows, and its water move. */
  private follow(): void {
    const lit = this.older[0]?.sheet ?? this.fine?.sheet ?? this.under[this.under.length - 1] ?? null;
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
