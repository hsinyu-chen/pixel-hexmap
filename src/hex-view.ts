import { ChunkCrew, type ChunkOrder, type CrewOptions, type Reply } from './chunk-crew.js';
import { DAY, LIT, packed, waterOf, type Answer, type PackedMap, type Region } from './chunk-painter.js';
import type { ShownChunk } from './chunk-sheet.js';
import { ChunkStore } from './chunk-store.js';
import { assertBrightness } from './hdr-lights.js';
import { mapSpan, type GridSize } from './hex-layout.js';
import { assertHexMap, type HexMap } from './hex-map.js';
import { recipeOf } from './hex-scene.js';
import { areLitBy, shownFilters, type MapFilter } from './map-filter.js';
import { assertStyle } from './styles.js';
import { COARSEST, chunksIn, levelFor, type ChunkSpot } from './view-levels.js';
import { WHYS, boxAround, chunksWanted, type Course, type Wanted } from './view-plan.js';
import { SightWatcher } from './view-sight.js';
import { ViewStage } from './view-stage.js';

/** How a {@link HexView} paints. */
export interface HexViewOptions extends CrewOptions {
  /** How many pixels of what is painted are kept, each of 4 bytes, the lights and the dark among them; 16 million without it. What is in sight and right around that is kept in any case, and so is the map as it looks from the farthest. */
  readonly mostPixels?: number;
}

const MOST_PIXELS = 16_000_000;
/** For how long nothing goes on until it counts as still. */
const STILL_MS = 200;
const SIDES = ['left', 'top', 'right', 'bottom'] as const;

/** What shows of a map beside the colours over all of it: whether patterns have their `lit` colours, and the filters over some cells. */
interface Look {
  readonly isLit: boolean;
  readonly regions: readonly Region[];
}

const mapOf = ({ isLit }: Look) => (isLit ? LIT : DAY);
const partsOf = (look: Look) => [mapOf(look), ...look.regions.map(({ name }) => name)];

/**
 * Shows a map of any size in `box`, an element as large as the map is to look, in whatever scrolls on the page. Give the box another width and height to zoom, and scroll as on any page: only what is in sight is
 * painted, and some of what is around it, in workers. From close by a cell is painted 24 pixels wide, from further off fewer. What is there stays until what comes in its place is painted.
 *
 * Its canvases lie under all else in the box and take no clicks. The box gets `position: relative` where it has none, and `isolation: isolate`, so that a `z-index` in it counts only there. It is as wide and as high as `mapSpan` says in cells, so `cellAt` and `centerOf` tell where a cell is in it.
 */
export class HexView {
  private readonly frame: HTMLElement;
  private readonly sight: SightWatcher;
  private readonly crew: ChunkCrew;
  private readonly store = new ChunkStore();
  private readonly stage: ViewStage;
  private readonly mostPixels: number;

  /** The size and the version of the map that is painted, and the first version since all of it was begun anew. */
  private size: GridSize | null = null;
  private version = 0;
  private since = 0;
  private hasLit = false;
  /** The last map, until the one before is compared. */
  private asked: { readonly map: PackedMap; readonly hasLit: boolean } | null = null;
  private isComparing = false;
  private hasFailed = false;
  private showing: { readonly resolve: (isShown: boolean) => void; readonly reject: (error: unknown) => void } | null = null;

  private filters: readonly MapFilter[] = [];
  /** What shows, and what does once all of that in sight is painted. */
  private look: Look = { isLit: false, regions: [] };
  private nextLook = this.look;
  private regionCount = 0;
  private movesWater = false;
  private readonly lessMotion: MediaQueryList | undefined;
  private readonly over = new AbortController();

  private seen: readonly ChunkSpot[] = [];
  private wanted: readonly Wanted[] = [];
  private course: Course & { readonly at: number } | null = null;
  private changedAt = -Infinity;
  private waking: ReturnType<typeof setTimeout> | undefined;
  private isDisposed = false;

  constructor(private readonly box: HTMLElement, { mostPixels = MOST_PIXELS, ...options }: HexViewOptions = {}) {
    this.mostPixels = mostPixels;
    this.frame = box.ownerDocument.createElement('div');
    this.frame.style.cssText = 'position: absolute; inset: 0; overflow: clip; pointer-events: none; z-index: -1';
    // Else that would be under what the box itself lies on.
    box.style.isolation = 'isolate';
    box.prepend(this.frame);
    this.stage = new ViewStage(this.frame, spot => this.shownOf(spot));
    this.lessMotion = box.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
    this.lessMotion?.addEventListener('change', () => this.followWater(), { signal: this.over.signal });
    this.crew = new ChunkCrew(reply => this.hear(reply), options);
    this.sight = new SightWatcher(this.frame, () => this.watch());
  }

  /**
   * Shows `map` in place of the one before, and paints only what differs from that. Resolves to whether all of it that is in sight is there, with its filters: not once another map comes, nor after {@link dispose}.
   * Rejects with nothing changed where the map does not hold together, and where it could not be painted; the next one is then painted all of it.
   */
  async show(map: HexMap): Promise<boolean> {
    if (this.isDisposed) return false;
    assertHexMap(map);
    assertStyle(map);
    const hasLit = map.looks.some((look, i) => recipeOf(look, map, i).ground.layers.some(({ lit }) => lit !== undefined));
    this.asked = { map: packed(map), hasLit };
    this.showing?.resolve(false);
    return new Promise((resolve, reject) => {
      this.showing = { resolve, reject };
      this.takeMap();
    });
  }

  /**
   * Lays `filters` over this map and every one after it in place of those before, the first at the bottom; a null among them is passed over. Those over the whole map lie there at once, those over some `cells` once
   * they are painted for all that is in sight, and so do the `lit` colours of patterns; keep the array of the cells to have it painted only once. Throws with nothing changed where a filter is wrong. Cells that the map does not have count for nothing.
   */
  setFilters(filters: readonly (MapFilter | null)[]): void {
    this.filters = shownFilters(filters);
    if (this.isDisposed) return;
    this.takeFilters();
    this.stage.take(this.filters);
    this.goOn();
  }

  /**
   * Has the water move or stand still, as it does without this. It moves where a cell is at least 12 pixels wide, once it is painted, which begins when the map has stayed as it is for a moment; where the map
   * changes it stands still until that is painted anew. It never moves for somebody whose system asks for less motion.
   */
  moveWater(isMoving: boolean): void {
    this.movesWater = isMoving;
    if (!this.isDisposed) this.followWater();
  }

  /**
   * Makes what shines on the map brighter than white, as far as the screen can, or no more: lit windows, neon, lava. `brightness`, from 1, is how many times as much light a lamp gives as without. The lights stay for all
   * maps and filters after that, and are there where a filter has `lights`. Resolves to whether they are HDR now, and goes by the screen from then on, both as `setHdrLights` of {@link HexCanvas} does, which also tells whom to offer them.
   * Rejects, with nothing changed, where `brightness` is wrong.
   */
  async setHdrLights(isOn: boolean, { brightness = 3 }: { readonly brightness?: number } = {}): Promise<boolean> {
    if (this.isDisposed) return false;
    assertBrightness(brightness);
    return this.stage.light(isOn, brightness);
  }

  /** Takes the map off the page for good, stops the workers and gives all memory back. A {@link show} that is still open resolves to false, as does every later one. */
  dispose(): void {
    this.isDisposed = true;
    clearTimeout(this.waking);
    this.sight.end();
    this.crew.end();
    this.over.abort();
    this.clear();
    this.stage.dispose();
    this.frame.remove();
    this.size = this.asked = null;
    this.finish(false);
  }

  private clear(): void {
    this.stage.clear();
    this.store.clear();
    this.seen = this.wanted = [];
  }

  private get flows(): boolean {
    return this.movesWater && !this.lessMotion?.matches;
  }

  private followWater(): void {
    if (!this.flows) this.store.keep([...partsOf(this.look), ...partsOf(this.nextLook)]);
    this.stage.fill();
    this.watch();
  }

  private shownOf(spot: ChunkSpot): ShownChunk | null {
    const { look, store } = this;
    const [map, water] = [mapOf(look), waterOf(mapOf(look))];
    const parts = store.partsOf(spot, partsOf(look));
    // Of another version of the map it would not fit the picture.
    return parts && { parts, water: store.versionOf(spot, water) === store.versionOf(spot, map) ? store.partsOf(spot, [water])![0] : null };
  }

  private finish(isShown: boolean): void {
    this.showing?.resolve(isShown);
    this.showing = null;
  }

  /** Has the last map painted, once the one before is compared: whoever changes it faster than that sees it change all the same. */
  private takeMap(): void {
    if (!this.asked || this.isComparing) return;
    const { map, hasLit } = this.asked;
    const { cols, rows } = map;
    this.asked = null;
    this.hasLit = hasLit;
    this.version++;
    this.crew.tell({ kind: 'map', version: this.version, map });
    const isAnew = this.hasFailed || this.size?.cols !== cols || this.size.rows !== rows;
    if (isAnew) {
      this.clear();
      this.size = { cols, rows };
      this.since = this.version;
      this.hasFailed = false;
      this.look = this.nextLook;
    } else {
      this.isComparing = true;
      this.crew.compare([...new Set([COARSEST, ...this.seen.slice(0, 1).map(({ level }) => level)])], this.look.isLit);
      this.changedAt = performance.now();
    }
    this.takeFilters();
    // Nothing is there that could stay until the next look is.
    if (isAnew) this.look = this.nextLook;
    this.watch();
  }

  /** Has what the filters need painted, once that is there which those before do: whoever changes them faster than that sees them change all the same. */
  private takeFilters(): void {
    if (this.nextLook !== this.look) return;
    const { look, filters } = this;
    const regions = filters.filter(({ cells }) => cells).map((filter): Region => (
      look.regions.find(({ filter: { cells, color, opacity } }) => cells === filter.cells && color === filter.color && opacity === filter.opacity) ?? { name: `region ${this.regionCount++}`, filter }
    ));
    const next: Look = { isLit: this.hasLit && areLitBy(filters), regions };
    if (partsOf(next).join() === partsOf(look).join()) return;
    this.nextLook = next;
    this.crew.tell({ kind: 'regions', regions: [...look.regions, ...regions] });
  }

  private hear(reply: Reply): void {
    if (!this.size) return;
    if (reply.version < (reply.kind === 'failed' ? this.version : this.since)) return this.goOn();
    if (reply.kind === 'failed') return this.fail(reply.error);
    if (reply.kind === 'chunk') this.keep(reply);
    else {
      this.isComparing = false;
      this.store.confirm(reply.version - 1, reply.boxes, this.size);
      this.takeMap();
    }
    this.goOn();
  }

  private fail(error: unknown): void {
    if (this.hasFailed) return;
    this.hasFailed = true;
    this.isComparing = false;
    if (this.showing && !this.asked) {
      this.showing.reject(error);
      this.showing = null;
    } else if (!this.showing) reportError(error);
    this.takeMap();
  }

  private keep({ spot, parts, version }: Extract<Answer, { readonly kind: 'chunk' }>): void {
    const known = [this.look, this.nextLook].flatMap(look => [...partsOf(look), ...(this.flows ? [waterOf(mapOf(look))] : [])]);
    for (const [name, part] of parts) if (known.includes(name) && this.store.missing(spot, [name], version).length > 0) this.store.add(spot, name, part, version);
    this.stage.put(spot);
    this.store.trim(this.mostPixels, this.wanted.map(wanted => wanted.spot));
  }

  /** Looks what is in sight now. */
  private watch(): void {
    const { size } = this;
    if (!size) return;
    if (getComputedStyle(this.box).position === 'static') this.box.style.position = 'relative';
    const before = this.course?.part ?? null;
    const { part, size: frame, width } = this.sight.look();
    if (part) {
      const side = width / mapSpan(size).width;
      const level = levelFor(side);
      this.course = this.courseTo(part);
      this.stage.show(size, level, { part, frame, side });
      this.seen = chunksIn(boxAround(part, level, size, 0), level);
      this.wanted = chunksWanted(this.course, level, size, this.flows);
    } else {
      this.course = null;
      this.stage.rest();
      this.seen = this.wanted = [];
    }
    this.goOn();
    clearTimeout(this.waking);
    const isStill = SIDES.every(side => part?.[side] === before?.[side]);
    if (!isStill || !this.isCalm) this.waking = setTimeout(() => this.watch(), STILL_MS);
  }

  /** `part` of the map in sight, with how fast its middle went there from what was before; one that is somewhere else at once did not go there. */
  private courseTo(part: Course['part']): Course & { readonly at: number } {
    const [at, before] = [performance.now(), this.course];
    const ms = at - (before?.at ?? -Infinity);
    if (!before || ms >= STILL_MS) return { part, dx: 0, dy: 0, at };
    const [x, y] = [part.left + part.right - before.part.left - before.part.right, part.top + part.bottom - before.part.top - before.part.bottom].map(twice => twice / 2);
    const isJump = Math.abs(x) > part.right - part.left || Math.abs(y) > part.bottom - part.top;
    return ms === 0 ? { ...before, part } : { part, dx: isJump ? 0 : x / ms, dy: isJump ? 0 : y / ms, at };
  }

  /** Nobody changes the map. */
  private get isCalm(): boolean {
    return performance.now() - this.changedAt >= STILL_MS;
  }

  /** Whether all of `look` is there of what is in sight, whatever version of the map it is of. */
  private hasAll(look: Look): boolean {
    return this.seen.every(spot => this.store.partsOf(spot, partsOf(look)));
  }

  /** Whether the next look is there for all in sight, and for what shows right around that, which can be scrolled into sight at once. */
  private get isReady(): boolean {
    const [shown, next] = [this.look, this.nextLook].map(partsOf);
    return this.hasAll(this.nextLook) && this.wanted.every(({ spot, why }) => why !== 'near' || !this.store.partsOf(spot, shown) || this.store.partsOf(spot, next));
  }

  /** Shows what is there now, and has the next chunks painted. */
  private goOn(): void {
    if (this.nextLook !== this.look && this.isReady) {
      this.look = this.nextLook;
      this.stage.fill();
      this.store.keep([...partsOf(this.look), waterOf(mapOf(this.look))]);
      this.takeFilters();
    }
    if (this.hasAll(this.look)) this.stage.settle();
    if (this.hasFailed) return;
    this.ask();
    const isDone = !this.asked && !this.isComparing && this.nextLook === this.look && this.seen.every(spot => this.store.missing(spot, partsOf(this.look), this.version).length === 0);
    if (isDone) this.finish(true);
  }

  private ask(): void {
    // Water painted for this map would not fit a picture that is still that of the one before.
    const hasTime = this.isCalm && !this.isComparing;
    for (const why of WHYS) {
      const isUrgent = why === 'seen' || why === 'near';
      if (!this.crew.hasRoom(isUrgent) || (!isUrgent && !hasTime) || (why === 'ahead' && this.store.pixels >= this.mostPixels)) return;
      const parts = why === 'water' ? [waterOf(mapOf(this.nextLook))] : partsOf(this.nextLook);
      const orders = this.wanted.filter(wanted => wanted.why === why).flatMap(({ spot }): readonly ChunkOrder[] => {
        // What is there of the map before can turn out to be the same.
        const missing = this.store.missing(spot, parts, this.isComparing ? 0 : this.version);
        return missing.length > 0 && !this.crew.isPainting(spot, missing) ? [{ spot, parts: missing }] : [];
      });
      this.crew.paint(orders, isUrgent);
    }
  }
}
