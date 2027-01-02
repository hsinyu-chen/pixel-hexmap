import type { MapOfLevels } from './cell-source.js';
import { ChunkCrew, type ChunkOrder, type CrewOptions, type Reply } from './chunk-crew.js';
import { DAY, LIT, NOTHING, isWater, packed, waterOf, type Answer, type ChunkPart, type PackedMap } from './chunk-painter.js';
import type { ShownChunk } from './chunk-sheet.js';
import { ChunkStore } from './chunk-store.js';
import { assertBrightness } from './hdr-lights.js';
import { mapSpan, type MapPart } from './hex-layout.js';
import { assertHexMap, type HexMap } from './hex-map.js';
import { recipeOf } from './hex-scene.js';
import { areLitBy, shownFilters, type MapFilter, type PartFilter } from './map-filter.js';
import { LATE_MS, PartedMap } from './parted-map.js';
import { assertStyle } from './styles.js';
import { ViewLevels, chunksIn, keyOf, type ChunkSpot } from './view-levels.js';
import { WHYS, boxAround, chunksWanted, type Course, type Wanted } from './view-plan.js';
import { SightWatcher } from './view-sight.js';
import { ViewStage } from './view-stage.js';

/** What a {@link HexView} is at: `zooming` while it still shows a picture from another distance, which was whole, until that from this one is there, or for a map of `levels` for a second at most; `painting` for all else in sight that is not there as it is. */
export type ViewWork = 'painting' | 'zooming';

/** How a {@link HexView} paints. */
export interface HexViewOptions extends CrewOptions {
  /** How many pixels of what is painted are kept, each of 4 bytes, the lights and the dark among them; 16 million without it. What is in sight and right around that is kept in any case, and so is the rough picture under it. */
  readonly mostPixels?: number;
  /** Called each time that what the view is at becomes another, with null once all in sight is there with its filters, or no more of it comes. It is not called after {@link HexView.dispose}, whatever it told last. Moving water, and what is painted ahead around the window, are not told of. */
  readonly onWork?: (work: ViewWork | null) => void;
}

const MOST_PIXELS = 16_000_000;
/** For how long nothing goes on until it counts as still. */
const STILL_MS = 200;
const SIDES = ['left', 'top', 'right', 'bottom'] as const;

/** A filter over some cells, painted under a name of its own. */
interface Region {
  readonly name: string;
  readonly filter: MapFilter | PartFilter;
  /** The names of those whose pictures show in its place where it is not there yet, the last one first. */
  readonly before: readonly string[];
}

/** What shows of a map beside the colours over all of it: whether patterns have their `lit` colours, and the filters over some cells. */
interface Look {
  readonly isLit: boolean;
  readonly regions: readonly Region[];
  /** The first version of the map since it is laid. */
  readonly since: number;
}

const mapOf = ({ isLit }: Look) => (isLit ? LIT : DAY);
const partsOf = (look: Look) => [mapOf(look), ...look.regions.map(({ name }) => name)];
const isCalledOff = (error: unknown) => (error as { name?: unknown } | null | undefined)?.name === 'AbortError';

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
  private readonly onWork: ((work: ViewWork | null) => void) | undefined;

  /** The levels and the version of the map that is painted, and the first version since all of it was begun anew. */
  private levels: ViewLevels | null = null;
  private version = 0;
  private since = 0;
  private hasLit = false;
  /** The map that is painted where it comes a part at a time; null for one that is there as a whole. */
  private parted: PartedMap | null = null;
  /** Something of it, or of the filters over it, failed, and somebody was told. */
  private hasTold = false;
  /** The last map, until the one before is compared. */
  private asked: { readonly map: PackedMap; readonly hasLit: boolean } | null = null;
  private isComparing = false;
  private hasFailed = false;
  private showing: { readonly resolve: (isShown: boolean) => void; readonly reject: (error: unknown) => void } | null = null;

  /** Tell whoever showed the map that something of it shows, and that something does everywhere in sight; null once they did. */
  private onFirst: (() => void) | null = null;
  private onRough: (() => void) | null = null;
  /** What it is at, and what of that was told last. */
  private work: ViewWork | null = null;
  private toldWork: ViewWork | null = null;

  private filters: readonly (MapFilter | PartFilter)[] = [];
  /** What shows, and what does once all of that in sight is painted. */
  private look: Look = { isLit: false, regions: [], since: 0 };
  private nextLook = this.look;
  /** What comes after that: the filters as they are laid by now. */
  private lastLook = this.look;
  private regionCount = 0;
  /** The next look is late: it then shows where it is there. */
  private isLate = false;
  /** A map that comes a part at a time can be another than when the next look was laid. */
  private isOther = false;
  private turning: ReturnType<typeof setTimeout> | undefined;
  private movesWater = false;
  private readonly lessMotion: MediaQueryList | undefined;
  private readonly over = new AbortController();

  private seen: readonly ChunkSpot[] = [];
  /** The chunks in sight of the levels that lie under the one looked at. */
  private under: readonly ChunkSpot[] = [];
  /** The level looked at, and whether it waited long enough for all in sight. */
  private leveled: { readonly level: number; isLate: boolean } | null = null;
  private revealing: ReturnType<typeof setTimeout> | undefined;
  private wanted: readonly Wanted[] = [];
  private course: Course & { readonly at: number } | null = null;
  private changedAt = -Infinity;
  private waking: ReturnType<typeof setTimeout> | undefined;
  private isDisposed = false;

  constructor(private readonly box: HTMLElement, { mostPixels = MOST_PIXELS, onWork, ...options }: HexViewOptions = {}) {
    this.mostPixels = mostPixels;
    this.onWork = onWork;
    this.frame = box.ownerDocument.createElement('div');
    this.frame.style.cssText = 'position: absolute; inset: 0; overflow: clip; pointer-events: none; z-index: -1';
    // Else that would be under what the box itself lies on.
    box.style.isolation = 'isolate';
    box.prepend(this.frame);
    this.stage = new ViewStage(this.frame, spot => this.shownOf(spot));
    this.lessMotion = box.ownerDocument.defaultView?.matchMedia('(prefers-reduced-motion: reduce)');
    this.lessMotion?.addEventListener('change', () => this.followWater(), { signal: this.over.signal });
    this.crew = new ChunkCrew(reply => this.hear(reply), () => this.levels && this.goOn(), options);
    this.sight = new SightWatcher(this.frame, () => this.watch());
  }

  /**
   * Shows `map` in place of the one before, and paints only what differs from that. Resolves to whether all of it that is in sight is there, with its filters: not once another map comes, nor after {@link dispose}.
   * Rejects with nothing changed where the map does not hold together, and where it could not be painted; the next one is then painted all of it.
   *
   * A map of `levels` is asked for its cells as they are needed, 256 × 256 at a time and four of these at once at most from each level, and shows what the next level has where they are not there yet. Where some
   * cannot be had, or not be painted, it stays like that: the rest goes on, and they are asked for again once somebody sees them anew. The first time this rejects, also where it is the cells of a filter. The box is as large as its first level is.
   *
   * What is there of a map shows piece by piece as long as nothing of it was whole before; where the box gets another size while it is painted, from a second after that on. Under a map that is there as a whole lies a rough
   * picture of it, which is painted before all else. `onFirst` is called once, as soon as the first piece shows, be it of that one, of one of the farther levels or of the map as large before this one: for a map that is
   * out of sight or in a box without a size only once that is no more so, after this resolves. `onRough` is called once, before this resolves, as soon as something shows everywhere in sight. Neither is once another map
   * comes. Where this rejects for a part of a map of `levels`, they can still be called after that.
   */
  async show(map: HexMap | MapOfLevels, { onFirst = null, onRough = null }: { readonly onFirst?: (() => void) | null; readonly onRough?: (() => void) | null } = {}): Promise<boolean> {
    if (this.isDisposed) return false;
    const take = 'levels' in map ? this.partedTaker(map) : this.wholeTaker(map);
    this.showing?.resolve(false);
    return new Promise((resolve, reject) => {
      this.showing = { resolve, reject };
      // One of its own for each map: the same function can be given again.
      this.onFirst = onFirst && (() => onFirst());
      this.onRough = onRough && (() => onRough());
      take();
    });
  }

  /**
   * Has `part` of the first of the `levels` that are shown asked for again, and all that the others make of it. What there is stays until something else is painted, and is not painted anew where that is the same.
   * Throws while a map is shown that is no map of levels.
   */
  renew(part: MapPart): void {
    if (this.isDisposed) return;
    if (!this.parted) throw new Error('Only a map of `levels` is renewed; show the changed map in place of another one.');
    this.parted.renew(part);
    this.isOther = true;
    this.goOn();
  }

  /**
   * Lays `filters` over this map and every one after it in place of those before, the first at the bottom; a null among them is passed over. Those over the whole map lie there at once, those over some `cells` once
   * they are painted for all that is in sight, and so do the `lit` colours of patterns; keep the array of the cells to have it painted only once. A {@link PartFilter} lies over a map of `levels`, a {@link MapFilter} with `cells` over any other; what does not fit the map that is shown is left out. Throws with nothing changed where a filter is wrong. Cells that the map does not have count for nothing.
   * Once `show` is through, `reportError` tells the first error after that and after each change of the filters over some cells, be it of the map or of a filter, but for an `AbortError`: whoever gives the cells has called those off.
   */
  setFilters(filters: readonly (MapFilter | PartFilter | null)[]): void {
    this.filters = shownFilters(filters);
    if (this.isDisposed) return;
    const before = this.lastLook;
    this.takeLast();
    this.takeFilters();
    this.stage.take(this.staged);
    if (this.parted && this.lastLook !== before) this.stage.fill();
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

  /** Takes the map off the page for good and gives all memory back, and stops the workers unless another view has them paint. A {@link show} that is still open resolves to false, as does every later one. */
  dispose(): void {
    this.isDisposed = true;
    clearTimeout(this.waking);
    clearTimeout(this.revealing);
    clearTimeout(this.turning);
    this.sight.end();
    this.crew.end();
    this.over.abort();
    this.clear();
    this.stage.dispose();
    this.frame.remove();
    this.parted?.end();
    this.levels = this.asked = this.onFirst = this.onRough = null;
    this.finish(false);
  }

  private clear(): void {
    this.stage.clear();
    this.store.clear();
    this.seen = this.under = this.wanted = [];
    this.leveled = null;
  }

  private get flows(): boolean {
    return this.movesWater && !this.lessMotion?.matches;
  }

  private followWater(): void {
    if (!this.flows) this.store.keep([DAY, LIT, ...this.regions.flatMap(({ name, before }) => [name, ...before])].map(name => [name]));
    this.stage.fill();
    this.watch();
  }

  /** The version from which on the map, or a region, is as it is now on a chunk. */
  private neededOf(spot: ChunkSpot, region?: string): number {
    return this.parted?.changedAt(spot, region) ?? this.version;
  }

  /**
   * What shows of a chunk; null while that is not there. A map that comes a part at a time shows as soon as that is there, under all of the filters that were laid last when it was painted, or of those that show by now
   * if they were laid since: some of the one and some of the other could show what both hide. For one that is not there the one before lies there, or nothing.
   */
  private partsIn(spot: ChunkSpot): readonly ChunkPart[] | null {
    const { look, nextLook, lastLook, store } = this;
    if (!this.parted) return store.partsOf(spot, partsOf(look));
    const firstOf = (names: readonly string[]) => names.find(name => store.versionOf(spot, name) >= 0);
    const map = firstOf([mapOf(look), mapOf(nextLook), DAY, LIT]);
    if (map === undefined) return null;
    const isPainted = ({ regions, since }: Look) => [map, ...regions.filter(region => look.regions.includes(region)).map(({ name }) => name)].some(name => store.versionOf(spot, name) >= since);
    const { regions: laid } = [lastLook, nextLook].find(isPainted) ?? look;
    const regions = this.regions.map(region => {
      const name = laid.includes(region) ? firstOf([region.name, ...region.before]) : undefined;
      return name === undefined ? NOTHING : store.partsOf(spot, [name])![0];
    });
    return [...store.partsOf(spot, [map])!, ...regions];
  }

  private shownOf(spot: ChunkSpot): ShownChunk | null {
    const { look, store } = this;
    const [map, water] = [mapOf(look), waterOf(mapOf(look))];
    const parts = this.partsIn(spot);
    if (!parts) return null;
    const [painted, moving] = [map, water].map(name => store.versionOf(spot, name));
    // Of another version of the map it would not fit the picture, unless nothing changed there.
    const fits = moving === painted || (moving >= 0 && Math.min(moving, painted) >= this.neededOf(spot));
    return { parts, water: fits ? store.partsOf(spot, [water])?.[0] ?? null : null };
  }

  private finish(isShown: boolean): void {
    this.showing?.resolve(isShown);
    this.showing = null;
  }

  private wholeTaker(map: HexMap): () => void {
    assertHexMap(map);
    assertStyle(map);
    const hasLit = map.looks.some((look, i) => recipeOf(look, map, i).ground.layers.some(({ lit }) => lit !== undefined));
    return () => {
      this.asked = { map: packed(map), hasLit };
      this.takeMap();
    };
  }

  /** Has the last map that is there as a whole painted, once the one before is compared: whoever changes it faster than that sees it change all the same. */
  private takeMap(): void {
    if (!this.asked || this.isComparing) return;
    const { map, hasLit } = this.asked;
    this.asked = null;
    this.hasLit = hasLit;
    this.version++;
    this.crew.tell({ kind: 'map', version: this.version, map });
    const size = this.levels?.all[0].size;
    const isAnew = this.hasFailed || this.parted !== null || size?.cols !== map.cols || size.rows !== map.rows;
    this.parted?.end();
    this.parted = null;
    if (isAnew) this.begin(ViewLevels.ofMap(map));
    else {
      const { length } = this.levels!.all;
      this.isComparing = true;
      this.crew.compare([...new Set([length - 1, ...this.seen.slice(0, 1).map(({ level }) => level)])], this.look.isLit);
      this.changedAt = performance.now();
    }
    this.retake(isAnew);
  }

  private partedTaker(map: MapOfLevels): () => void {
    const before = this.parted;
    const next = new PartedMap(map, {
      version: () => this.version,
      newVersion: () => ++this.version,
      onAnswer: () => this.goOn(),
      measure: level => this.crew.measure(level),
    }, before);
    return () => {
      this.asked = null;
      this.isComparing = this.hasTold = false;
      this.hasLit = next.hasLit;
      this.parted = next;
      this.isOther = true;
      this.cover();
      if (!before || !next.isDrawnAs(before)) {
        before?.end();
        this.crew.tell({ kind: 'sources', version: this.version, sources: next.sources });
      }
      const isAnew = !before || !next.isAsLarge(before);
      if (isAnew) this.begin(next.levels);
      this.retake(isAnew);
    };
  }

  /** Has nothing of the map before stay. */
  private begin(levels: ViewLevels): void {
    this.clear();
    this.levels = levels;
    this.since = this.version;
    this.hasFailed = false;
    this.look = this.nextLook;
    this.stage.take(this.staged);
  }

  private retake(isAnew: boolean): void {
    this.takeLast();
    this.takeFilters();
    // Nothing is there that could stay until the next look is.
    if (isAnew) this.look = this.nextLook;
    this.watch();
  }

  /** The filters that this kind of map can lie under. */
  private get laid(): readonly (MapFilter | PartFilter)[] {
    return this.filters.filter(({ cells }) => !cells || (typeof cells === 'function') === (this.parted !== null));
  }

  /** All regions that something is painted for, or may be: those that are laid by now, and then those that still show. */
  private get regions(): readonly Region[] {
    // One that is laid twice lies there twice.
    return [this.nextLook, this.look].reduce((all, { regions }) => [...all, ...regions.filter(region => !all.includes(region))], this.lastLook.regions);
  }

  /** The filters that the stage has pictures for: over a map that comes a part at a time those that still show too. */
  private get staged(): readonly (MapFilter | PartFilter)[] {
    return this.parted ? [...this.laid, ...this.regions.slice(this.lastLook.regions.length).map(({ filter }) => filter)] : this.laid;
  }

  /** Takes the filters as they are laid by now. */
  private takeLast(): void {
    const { regions: known, lastLook, laid, parted } = this;
    const overCells = laid.filter(({ cells }) => cells);
    const kept = overCells.map(filter => known.find(({ filter: { cells, color, opacity } }) => cells === filter.cells && color === filter.color && opacity === filter.opacity));
    const isKnown = (name: string) => this.store.hasAny(name) || [this.look, this.nextLook].some(({ regions }) => regions.some(region => region.name === name));
    const regions = overCells.map((filter, i): Region => {
      if (kept[i]) return kept[i];
      const old = parted ? lastLook.regions[i] : undefined;
      const before = old && !kept.includes(old) ? [old.name, ...old.before].filter(isKnown) : [];
      return { name: `region ${this.regionCount++}`, filter, before };
    });
    const next: Look = { isLit: this.hasLit && areLitBy(laid), regions, since: parted ? this.version + 1 : 0 };
    if (partsOf(next).join() === partsOf(lastLook).join()) return;
    if (parted) this.version++;
    this.lastLook = next;
  }

  /** Has what the filters need painted, once that is there which those before do: whoever changes them faster than that sees them change all the same, unless the map becomes another meanwhile. */
  private takeFilters(): void {
    const { look, lastLook: next, parted } = this;
    if (partsOf(next).join() === partsOf(this.nextLook).join()) return;
    const isWaiting = this.nextLook !== look;
    // Under filters that are not laid any more the map as it is by now could show what those that are hide.
    if (isWaiting && !(parted && this.isOther)) return;
    this.isOther = false;
    this.nextLook = next;
    this.hasTold = false;
    this.cover();
    if (isWaiting) {
      this.stage.take(this.staged);
      this.stage.fill();
    } else clearTimeout(this.turning);
    // What comes a part at a time can take for ever.
    if (parted && !isWaiting) {
      this.turning = setTimeout(() => {
        this.isLate = this.nextLook !== this.look;
        this.goOn();
      }, LATE_MS);
    }
    this.crew.tell({ kind: 'regions', regions: [...look.regions, ...next.regions].map(({ name, filter: { color, opacity, cells } }) => ({ name, filter: { color, opacity, ...(typeof cells === 'function' ? {} : { cells }) } })) });
  }

  /** Has a map in parts know the cells that the regions are over. */
  private cover(): void {
    this.parted?.cover(this.regions, partsOf(this.nextLook));
  }

  private hear(reply: Reply): void {
    const { levels, parted } = this;
    if (!levels) return;
    if (reply.version < (reply.kind === 'failed' && !parted ? this.version : this.since)) return this.goOn();
    if (reply.kind === 'failed') {
      if (!parted) return this.fail(reply.error);
      const { question, error, version } = reply;
      if (question.kind === 'room') parted.measured(question.level, version, { error });
      if (question.kind === 'paint') parted.fail(question.spot, version, error);
    } else if (reply.kind === 'chunk') this.keep(reply);
    else if (reply.kind === 'room') parted?.measured(reply.level, reply.version, reply.room);
    else {
      this.isComparing = false;
      this.store.confirm(reply.version - 1, reply.boxes, levels);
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
      this.showing = this.onFirst = this.onRough = null;
    } else if (!this.showing) reportError(error);
    this.takeMap();
    if (this.hasFailed) this.tellWork(null);
  }

  private keep({ spot, parts, version }: Extract<Answer, { readonly kind: 'chunk' }>): void {
    const known = [...this.regions.flatMap(({ name, before }) => [name, ...before]), ...[this.look, this.nextLook].map(mapOf).flatMap(name => [name, ...(this.flows ? [waterOf(name)] : [])])];
    for (const [name, part] of parts) if (known.includes(name) && this.store.versionOf(spot, name) < version) this.store.add(spot, name, part, version);
    if (![...parts.keys()].every(isWater)) this.parted?.painted(spot);
    this.stage.put(spot);
    this.store.trim(this.mostPixels, this.wanted.map(wanted => wanted.spot));
  }

  /** Looks what is in sight now. */
  private watch(): void {
    const { levels } = this;
    if (!levels) return;
    if (getComputedStyle(this.box).position === 'static') this.box.style.position = 'relative';
    const before = this.course?.part ?? null;
    const { part, size: frame, width } = this.sight.look();
    if (part) {
      const side = width / mapSpan(levels.all[0].size).width;
      const level = levels.levelFor(side);
      this.course = this.courseTo(part);
      this.stage.show(levels, level, { part, frame, side });
      const before = new Set([...this.seen, ...this.under].map(keyOf));
      this.seen = chunksIn(boxAround(part, level, levels, 0), level);
      this.wanted = chunksWanted(this.course, level, levels, this.flows);
      this.under = levels.under(level).flatMap(lower => chunksIn(boxAround(part, lower, levels, 0), lower));
      this.see(level, before);
    } else {
      this.course = null;
      this.stage.rest();
      this.seen = this.under = this.wanted = [];
    }
    this.goOn();
    clearTimeout(this.waking);
    const isStill = SIDES.every(side => part?.[side] === before?.[side]);
    if (!isStill || !this.isCalm) this.waking = setTimeout(() => this.watch(), STILL_MS);
  }

  /** Has what comes into sight, which was not `before`, tried again where that failed, with another level all of it, and that level shown after a while even if not all of it is there. */
  private see(level: number, before: ReadonlySet<string>): void {
    const isOther = level !== this.leveled?.level;
    for (const spot of [...this.seen, ...this.under]) if (isOther || !before.has(keyOf(spot))) this.parted?.retry(spot);
    if (!isOther) return;
    const leveled = { level, isLate: false };
    this.leveled = leveled;
    clearTimeout(this.revealing);
    this.revealing = setTimeout(() => {
      leveled.isLate = true;
      this.goOn();
    }, LATE_MS);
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

  /** Whether all in sight shows, whatever version of the map it is of, or nothing comes of the rest. */
  private get isWhole(): boolean {
    return this.seen.every(spot => this.partsIn(spot) ?? this.parted?.isGivenUp(spot));
  }

  /** Whether something is there of the level looked at. */
  private get hasFirst(): boolean {
    return this.seen.some(spot => this.partsIn(spot));
  }

  /** Whether something shows in sight, of whatever level. */
  private get showsFirst(): boolean {
    const { hasWhole, isWaiting } = this.stage;
    return this.seen.length > 0 && (hasWhole || (this.hasFirst && !isWaiting) || this.under.some(spot => this.partsIn(spot)));
  }

  /** Whether something shows everywhere in sight, of whatever level. */
  private get isRough(): boolean {
    const spots = [...this.seen, ...this.under];
    return spots.length === 0 || spots.some(({ level }) => spots.every(spot => spot.level !== level || this.partsIn(spot)));
  }

  /** Whether the next look is there for all in sight, and for what shows right around that, which can be scrolled into sight at once, or is late. */
  private get isReady(): boolean {
    const { store, parted, nextLook } = this;
    if (this.isLate) return true;
    const isThere = (spot: ChunkSpot) => (parted ? this.isDone(spot, nextLook) : partsOf(nextLook).every(name => store.partsOf(spot, [name])));
    // Where nothing shows nothing is lost.
    const canGo = (spot: ChunkSpot) => !this.partsIn(spot) || isThere(spot);
    return this.seen.every(parted ? canGo : isThere) && this.under.every(canGo) && this.wanted.every(({ spot, why }) => why !== 'near' || canGo(spot));
  }

  /** Whether a chunk is as the map is now, as far as it can be, with all that a look needs. */
  private isDone(spot: ChunkSpot, look = this.look): boolean {
    if (this.parted?.isGivenUp(spot)) return true;
    return !this.parted?.isWaiting(spot) && this.store.missing(spot, partsOf(look), name => this.neededOf(spot, name)).every(name => this.parted?.isLost(spot, name));
  }

  /** Shows what is there now, and has the next chunks painted. */
  private goOn(): void {
    for (this.takeFilters(); this.nextLook !== this.look && this.isReady; this.takeFilters()) this.turn();
    // Out of sight nothing says whether anything is there.
    if (this.seen.length > 0 && this.isWhole) this.stage.settle();
    // All of a map that is there as a whole comes, and a picture without gaps is worth the wait.
    else if (this.leveled?.isLate && (this.parted || !this.stage.hasWhole) && this.hasFirst) this.stage.reveal();
    this.tellSeen();
    if (this.hasFailed) return this.tellWork(null);
    this.ask();
    this.tell();
    const isThere = !this.asked && !this.isComparing && this.nextLook === this.look && this.seen.every(spot => this.isDone(spot));
    if (isThere) this.finish(true);
    this.tellWork(isThere || this.seen.length === 0 ? null : this.stage.isWaiting && this.stage.hasWhole ? 'zooming' : 'painting');
  }

  /** Has whoever made this view know what it is at; as {@link tellSeen}, not before the page goes on, and only what is so by then. */
  private tellWork(work: ViewWork | null): void {
    if (work === this.work) return;
    this.work = work;
    queueMicrotask(() => {
      if (this.isDisposed || this.work === this.toldWork) return;
      this.toldWork = this.work;
      this.onWork?.(this.work);
    });
  }

  /** Has whoever showed the map know what there is to see; not before the page goes on, as they can do anything then, and be wrong. */
  private tellSeen(): void {
    if (this.asked) return;
    const { isRough, onFirst, onRough } = this;
    if (onFirst && this.showsFirst) {
      queueMicrotask(() => {
        if (this.onFirst !== onFirst) return;
        this.onFirst = null;
        onFirst();
      });
    }
    if (onRough && isRough) {
      queueMicrotask(() => {
        if (this.onRough !== onRough) return;
        this.onRough = null;
        onRough();
      });
    }
  }

  /** Shows the next look. */
  private turn(): void {
    clearTimeout(this.turning);
    this.isLate = false;
    this.look = this.nextLook;
    const map = mapOf(this.look);
    if (this.parted) this.stage.take(this.staged);
    this.stage.fill();
    this.store.keep([this.parted ? [map, DAY, LIT] : [map], [waterOf(map)], ...this.regions.map(({ name, before }) => [name, ...before])]);
    this.cover();
  }

  /** Tells the first time since the last map or the last filters that something in sight cannot be had. */
  private tell(): void {
    if (!this.parted || this.hasTold) return;
    const { parted, showing } = this;
    const failure = this.seen.flatMap(spot => parted.failuresOf(spot)).find(({ error }) => showing || !isCalledOff(error));
    if (!failure) return;
    this.hasTold = true;
    if (showing) showing.reject(failure.error);
    else reportError(failure.error);
    this.showing = null;
  }

  private ask(): void {
    // Water painted for this map would not fit a picture that is still that of the one before.
    const hasTime = this.isCalm && !this.isComparing;
    for (const why of WHYS) {
      const isUrgent = why === 'under' || why === 'seen' || why === 'near';
      const hasRoom = this.crew.hasRoom(isUrgent);
      // What a map in parts lacks of what somebody waits for is asked for all the same.
      if ((!hasRoom && !(this.parted && isUrgent)) || (!isUrgent && !hasTime) || (why === 'ahead' && this.store.pixels >= this.mostPixels)) return;
      const parts = why === 'water' ? [waterOf(mapOf(this.nextLook))] : partsOf(this.nextLook);
      const orders = this.wanted.filter(wanted => wanted.why === why).flatMap(({ spot }) => {
        const order = this.orderOf(spot, parts, isUrgent);
        return order && !this.crew.isPainting(spot, order.parts) ? [order] : [];
      });
      this.crew.paint(orders, isUrgent);
    }
  }

  /** What is to be painted of the `parts` of a chunk; null for nothing, or nothing yet. */
  private orderOf(spot: ChunkSpot, parts: readonly string[], isUrgent: boolean): ChunkOrder | null {
    // What is there of the map before can turn out to be the same.
    const missing = this.store.missing(spot, parts, name => (this.isComparing ? 0 : this.neededOf(spot, name)));
    if (!this.parted) return missing.length > 0 ? { spot, parts: missing, block: this.levels!.blockOf(spot) } : null;
    if (missing.length === 0 && !parts.every(isWater)) this.parted.settle(spot);
    return this.parted.orderOf(spot, missing, isUrgent);
  }
}
