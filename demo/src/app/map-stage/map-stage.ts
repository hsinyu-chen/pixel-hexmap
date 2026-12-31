import { Component, DOCUMENT, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, computed, effect, inject, signal, untracked, viewChild } from '@angular/core';
import { cellAt, centerOf, halfHeightAt, mapSpan, type HexMap } from 'pixel-hexmap';
import type { ViewWork } from 'pixel-hexmap/draw';
import { MapGestures, type ScreenPoint } from 'pixel-hexmap/gestures';
import { Hdr } from '../hdr';
import { Language } from '../language';
import { pngOf } from '../map-png';
import { MapState } from '../map-state';
import { NEAR_CREW, NearMaps } from '../near-map/near-maps';
import type { Sight } from '../near-map/near-map';
import { ScrolledMap, type GrowingMap } from '../scrolled-map/scrolled-map';

/** The corners of a hexagon around its centre, in cells. */
const CORNERS = [[0, -1], [0.5, -1], [0.5, 1], [0, 1], [-0.5, 1], [-0.5, -1]].map(([x, side]) => `${x},${side * halfHeightAt(x)}`).join(' ');

const STEPS: Readonly<Record<string, readonly [cols: number, rows: number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

/** How many pixels of the page a cell can be wide: each a whole number of pixels for every one of the picture. */
const SIDES = [1, 2, 4, 6, 12, 24, 48, 72, 96];
/** The same for a map that shows its land from close up, whose cells are {@link FARTHEST} times as wide from far away. */
const NEAR_SIDES = [1 / 15, 2 / 15, 4 / 15, 2 / 5, 4 / 5, 6 / 5, 2, 4, 6, 12, 24, 48];
const FARTHEST = 15;
/** From which size on the streets of a town show, and with them the names of what is in it. */
const STREETS_SIDE = 4;
/** How high a name on the map is with some room, and how wide it is about, in pixels of the page. */
const NAME_HIGH = 24;
function widthOf(name: string): number {
  return 16 + [...name].reduce((sum, char) => sum + (char > '\u2e80' ? 14 : 7.5), 0);
}
/** Where the middle of a name is from what it names, in its own width and height: under that, over it, or at a side. */
const BESIDE = [[0, 0.8], [0, -0.8], [0.6, 0], [-0.6, 0]] as const;
/** How much of the window an arrow key moves such a map by. */
const KEY_SHARE = 0.25;
/** How long the map takes from one size to the next, in ms. */
const GLIDE_MS = 200;
/** The one a cell has at first, the same in every window, whatever of the map shows in it. */
const FIRST_SIDE = 48;
/** The largest that is of use only for a map which does not fit into the window. */
const FAR_SIDE = 6;

/** The map with a mark on the cell under the pointer or the one the arrow keys went to, painted on or walked over. */
@Component({
  selector: 'app-map-stage',
  imports: [ScrolledMap],
  templateUrl: './map-stage.html',
  styleUrl: './map-stage.css',
  host: { '(window:resize)': 'look()' },
})
export class MapStage {
  protected readonly state = inject(MapState);
  private readonly language = inject(Language);
  protected readonly words = this.language.words;
  private readonly document = inject(DOCUMENT);
  private readonly destroyed = inject(DestroyRef);
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');
  protected readonly hdr = inject(Hdr);
  protected readonly near = inject(NearMaps);
  protected readonly painters = inject(NEAR_CREW).painters;

  /** What is on the page: the map there is, or its land from close up once that is there. */
  protected readonly pictured = computed((): HexMap | GrowingMap => {
    const near = this.near.map();
    return near ? { levels: near.levels, ...this.state.style(), onBetter: listener => near.onBetter(listener) } : this.state.map();
  });
  /** The last map that showed, and which of {@link MapState.opened} that was. */
  private readonly shown = signal<{ readonly map: HexMap | GrowingMap; readonly opened: object } | null>(null);
  /** There is nothing to see yet since the last map was opened: for a large one that takes far longer than to fetch it. */
  protected readonly isOpening = computed(() => this.near.isOpening() || (this.near.map() ? !this.isGrowing(this.shown()?.map) : this.shown()?.opened !== this.state.opened()));
  private readonly sight = signal<Sight | null>(null);
  /** What is painted still of what is in the window. */
  protected readonly work = signal<ViewWork | null>(null);
  /** What is still being done for what is in the window; null for nothing, and while the large sign tells of a map that is not there yet. */
  protected readonly doing = computed(() => {
    if (this.state.isMaking() || this.isOpening()) return null;
    const [words, near, sight, work] = [this.words(), this.near.map(), this.sight(), this.work()];
    // It is painted bit by bit as its land comes: that would have the sign change all the time.
    if (near && sight && near.lacks(sight)) return words.gettingBetter;
    return work && words[work];
  });

  /** How many pixels of the page a cell is wide; none of {@link SIDES} while two fingers are on the map. */
  protected readonly side = signal(FIRST_SIDE);
  protected readonly corners = CORNERS;
  protected readonly span = computed(() => mapSpan(this.near.map()?.levels[0] ?? this.state.size()));
  protected readonly viewBox = computed(() => `0 0 ${this.span().width} ${this.span().height}`);

  /** The cell with the mark; null for none. */
  private readonly marked = signal<number | null>(null);
  protected readonly mark = computed(() => {
    const cell = this.marked();
    return cell !== null && !this.state.near() && cell < this.state.cells().length ? this.centerOf(cell) : null;
  });
  /** What has a name on the land from close up, beside what it names, but where others that come before it take all the room there. */
  protected readonly names = computed(() => {
    const side = this.side();
    const names: { readonly text: string; readonly isPlace: boolean; readonly x: number; readonly y: number; readonly wide: number }[] = [];
    for (const { at, text, isPlace } of this.near.names()) {
      if (!isPlace && side < STREETS_SIDE) continue;
      const wide = widthOf(text);
      const spots = BESIDE.map(([right, down]) => ({ x: at.x * side + right * wide, y: at.y * side + down * NAME_HIGH }));
      const free = spots.find(({ x, y }) => names.every(other => Math.abs(other.x - x) > (other.wide + wide) / 2 || Math.abs(other.y - y) > NAME_HIGH));
      if (free) names.push({ text, isPlace, ...free, wide });
    }
    return names;
  });
  /** What the map is called, for whoever does not see it. */
  protected readonly label = computed(() => {
    const [ready, words] = [this.state.ready(), this.words()];
    return ready ? words.mapOf(words.readyMaps[ready.id].name) : words.map;
  });
  protected readonly walker = computed(() => (this.state.fog() ? this.centerOf(this.state.here()) : null));
  protected readonly told = computed(() => {
    const cell = this.marked();
    if (cell === null || this.state.near() || cell >= this.state.cells().length) return '';
    const { cols } = this.state.size();
    const block = this.state.blockAt(cell);
    return this.words().cell(cell % cols + 1, Math.floor(cell / cols) + 1, block ? this.language.nameOf(block) : this.words().unseen);
  });
  protected readonly task = computed(() => (this.state.tool() === 'explore' ? this.words().goThere : this.words().paintWith(this.language.nameOf(this.state.block()))));

  private gestures: MapGestures | null = null;
  /** The stroke going on, and whether it changed anything yet. */
  private stroke: { hasPainted: boolean } | null = null;
  /** What two fingers have hold of, and how wide a cell was then. */
  private pinch: { readonly spot: ScreenPoint; readonly side: number } | null = null;
  /** The size there was before a map that opened from far away. */
  private sideBefore: number | null = null;
  /** To what size of a cell the map glides. */
  private gliding: { readonly side: number; readonly frame: number } | null = null;
  /** The mouse holds the map to drag it. */
  protected readonly isHeld = signal(false);
  /** What of the map is to be where in the window, as shares of its width and height; without `at` it `opens`, with that in the middle. */
  private readonly place = signal<{ readonly spot: ScreenPoint; readonly at?: ScreenPoint }>({ spot: { x: 0.5, y: 0.5 } });

  constructor() {
    afterNextRender({ write: () => this.listen() });
    // Before the map is rendered: at another size first, that would be painted for nothing.
    effect(() => {
      const { isFar } = this.state.opened();
      this.near.map();
      untracked(() => {
        this.endGliding();
        this.stand(isFar);
      });
    });
    // Comes before the effect that sets the place, so that it runs again once the map has its new size.
    afterRenderEffect({
      read: () => {
        this.side();
        const { spot, at } = this.place();
        const now = this.pointAt(spot);
        const to = at ?? this.middle();
        this.box().nativeElement.scrollBy(now.x - to.x, now.y - to.y);
        if (!at) untracked(() => this.showWalker());
      },
    });
    afterRenderEffect({
      read: () => {
        this.span();
        untracked(() => this.endGliding());
        this.place.set({ spot: { x: 0.5, y: 0.5 } });
      },
    });
    afterRenderEffect({
      read: () => {
        this.side();
        this.place();
        const near = this.near.map();
        if (near) untracked(() => this.look());
        else this.sight.set(null);
      },
    });
    afterRenderEffect({
      read: () => {
        this.state.opened();
        this.state.fog();
        untracked(() => this.showWalker());
      },
    });
  }

  /** Has the map glide to so many sizes larger, or smaller below 0, with what is at `at` of the window staying there. */
  zoomBy(steps: number, at = this.middle()): void {
    const sides = this.sides();
    const next = Math.min(Math.max(sides.indexOf(nearestOf(sides, this.gliding?.side ?? this.side())) + steps, 0), sides.length - 1);
    this.glideTo(sides[next], this.spotAt(at), at);
  }

  png(): Promise<Blob | null> {
    return pngOf(this.document, this.state.map(), this.state.filters());
  }

  /** Ends the stroke or lets go of the map, and what comes of the mouse until the next press changes nothing. */
  release(): void {
    this.gestures?.stop();
    this.isHeld.set(false);
  }

  /** Takes note of what of the land from close up is in the window. */
  protected look(): void {
    const near = this.near.map();
    if (!near) return;
    const box = this.box().nativeElement;
    const { left, top } = box.getBoundingClientRect();
    const [side, scale] = [this.side(), this.document.defaultView?.devicePixelRatio ?? 1];
    const [from, to] = [this.spotAt({ x: left, y: top }), this.spotAt({ x: left + box.clientWidth, y: top + box.clientHeight })];
    const { width, height } = this.span();
    const { rows } = near.levels[0];
    near.look({ x: (from.x + to.x) / 2 * width, y: (from.y + to.y) / 2 * height });
    this.sight.set({ west: from.x * width, east: to.x * width, north: from.y * rows, south: to.y * rows, pixels: side * scale });
  }

  protected noteShown(map: HexMap | GrowingMap): void {
    // The one before can still be told of after another was opened.
    if (map === this.pictured()) this.shown.set({ map, opened: this.state.opened() });
  }

  private isGrowing(map: HexMap | GrowingMap | undefined): boolean {
    return map !== undefined && 'levels' in map && map.levels === this.near.map()?.levels;
  }

  private listen(): void {
    const box = this.box().nativeElement;
    const gestures = new MapGestures(box, {
      touchScrolls: true,
      onDrag: ({ x, y }) => box.scrollBy(-x, -y),
      onZoom: (steps, at) => this.zoomBy(steps, at),
      onPinch: (times, from, to) => {
        const { spot, side } = this.pinch ??= { spot: this.spotAt(from), side: this.side() };
        const sides = this.sides();
        this.zoomTo(Math.min(Math.max(side * times, sides[0]), sides[sides.length - 1]), spot, to);
      },
      onPinchEnd: at => {
        if (this.pinch) this.glideTo(nearestOf(this.sides(), this.side()), this.pinch.spot, at);
        this.pinch = null;
      },
      onStroke: points => this.draw(points),
      onStrokeEnd: () => {
        this.stroke = null;
      },
    });
    // Also on a map that is only to look at, so that the same button moves every map.
    gestures.press = 'stroke';
    this.gestures = gestures;
    this.destroyed.onDestroy(() => {
      gestures.dispose();
      this.stopGliding();
    });
  }

  private draw(points: readonly ScreenPoint[]): void {
    if (this.state.near()) return;
    const isFirst = this.stroke === null;
    this.stroke ??= { hasPainted: false };
    // Whoever explores goes where they press, and no farther.
    const along = this.state.tool() === 'paint' ? points.slice(1).flatMap((to, i) => this.cellsAlong(points[i], to)) : [];
    const cells = isFirst ? [this.cellAt(points[0]), ...along] : along;
    this.use(cells.filter(cell => cell !== null));
  }

  protected press({ pointerType, button }: PointerEvent): void {
    this.isHeld.set(pointerType === 'mouse' && button !== 0);
  }

  protected move(event: PointerEvent): void {
    // Before it is dragged, no event tells that a button was let go of outside.
    if (event.buttons === 0) this.isHeld.set(false);
    if (event.pointerType === 'mouse') this.marked.set(this.cellAt(pointOf(event)));
  }

  protected leave(): void {
    this.marked.set(null);
  }

  /** A finger or a pen scrolls the map, and paints with a tap; what the mouse does is a stroke, after which no click comes. */
  protected tap(event: MouseEvent): void {
    const cell = this.cellAt(pointOf(event));
    this.marked.set(cell);
    if (cell !== null) this.use([cell]);
  }

  protected key(event: KeyboardEvent): void {
    const { cols, rows } = this.state.size();
    const at = this.marked() ?? this.state.here();
    const step = STEPS[event.key];
    if (this.state.near()) {
      if (!step) return;
      const { clientWidth, clientHeight } = this.box().nativeElement;
      this.box().nativeElement.scrollBy({ left: step[0] * clientWidth * KEY_SHARE, top: step[1] * clientHeight * KEY_SHARE });
    } else if (step) {
      const [col, row] = [at % cols + step[0], Math.floor(at / cols) + step[1]];
      if (col >= 0 && row >= 0 && col < cols && row < rows) this.marked.set(row * cols + col);
      this.scrollToMark();
    } else if (event.key === 'Enter' || event.key === ' ') {
      this.marked.set(at);
      this.use([at]);
    } else return;
    event.preventDefault();
  }

  protected focus(event: FocusEvent): void {
    if (event.target instanceof HTMLElement && event.target.matches(':focus-visible')) this.marked.update(cell => cell ?? this.state.here());
  }

  /** Does with `cells`, touched at once, what the tool does. */
  private use(cells: readonly number[]): void {
    if (cells.length === 0 || this.state.near()) return;
    if (this.state.tool() === 'explore') return this.state.walk(cells[cells.length - 1]);
    const hasPainted = this.state.paint(cells, !this.stroke?.hasPainted);
    if (this.stroke && hasPainted) this.stroke.hasPainted = true;
  }

  /** The cells on the way from one point of the window to another, without a gap and without the one it starts in; null for one off the map. */
  private cellsAlong(from: ScreenPoint, to: ScreenPoint): readonly (number | null)[] {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / this.surface().nativeElement.getBoundingClientRect().width * this.span().width * 3));
    return Array.from({ length: steps }, (_, i) => this.cellAt({ x: from.x + (to.x - from.x) * (i + 1) / steps, y: from.y + (to.y - from.y) * (i + 1) / steps }));
  }

  /** The sizes there are for this map and this screen, on which nothing smaller than two of its pixels tells a cell. */
  private sides(): readonly number[] {
    const { width, height } = this.span();
    const { clientWidth, clientHeight } = this.box().nativeElement;
    const scale = this.document.defaultView?.devicePixelRatio ?? 1;
    const fits = (side: number) => width * side <= clientWidth && height * side <= clientHeight;
    if (this.near.map()) return NEAR_SIDES.filter((side, i) => side * scale * FARTHEST >= 2 && !fits(NEAR_SIDES[i + 1]));
    return SIDES.filter((side, i) => side * scale >= 2 && (side > FAR_SIDE || !fits(SIDES[i + 1])));
  }

  /** Goes as far away as can be, or back to where that was from. */
  private stand(isFar: boolean): void {
    if (isFar) this.sideBefore ??= this.side();
    const side = isFar ? this.sides()[0] : this.sideBefore;
    if (!isFar) this.sideBefore = null;
    if (side !== null) this.side.set(side);
  }

  private zoomTo(side: number, spot: ScreenPoint, at: ScreenPoint): void {
    this.stopGliding();
    this.side.set(side);
    this.place.set({ spot, at });
  }

  /** As {@link zoomTo}, but bit by bit, unless the system asks for less motion. */
  private glideTo(side: number, spot: ScreenPoint, at: ScreenPoint): void {
    const window = this.document.defaultView;
    if (!window?.requestAnimationFrame || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return this.zoomTo(side, spot, at);
    this.stopGliding();
    const [from, start] = [this.side(), performance.now()];
    const step = (now: number) => {
      const done = Math.min(Math.max((now - start) / GLIDE_MS, 0), 1);
      if (done === 1) return this.zoomTo(side, spot, at);
      this.side.set(from * (side / from) ** (1 - (1 - done) ** 3));
      this.place.set({ spot, at });
      this.gliding = { side, frame: window.requestAnimationFrame(step) };
    };
    this.gliding = { side, frame: window.requestAnimationFrame(step) };
  }

  /** Goes at once where the map glides to. */
  private endGliding(): void {
    const goal = this.gliding;
    this.stopGliding();
    if (goal) this.side.set(goal.side);
  }

  private stopGliding(): void {
    if (this.gliding) this.document.defaultView?.cancelAnimationFrame(this.gliding.frame);
    this.gliding = null;
  }

  private centerOf(cell: number): ScreenPoint {
    return centerOf(this.state.size(), cell);
  }

  /** The cell at `at` of the window; null off the map. */
  private cellAt(at: ScreenPoint): number | null {
    const [{ x, y }, { width, height }] = [this.spotAt(at), this.span()];
    return cellAt(this.state.size(), { x: x * width, y: y * height });
  }

  /** What of the map is at `at` of the window, as shares of its width and height. */
  private spotAt(at: ScreenPoint): ScreenPoint {
    const { left, top, width, height } = this.surface().nativeElement.getBoundingClientRect();
    return { x: (at.x - left) / width, y: (at.y - top) / height };
  }

  /** Where in the window `spot` of the map is. */
  private pointAt({ x, y }: ScreenPoint): ScreenPoint {
    const { left, top, width, height } = this.surface().nativeElement.getBoundingClientRect();
    return { x: left + x * width, y: top + y * height };
  }

  /** The middle of what shows, in the window. */
  private middle(): ScreenPoint {
    const box = this.box().nativeElement;
    const { left, top } = box.getBoundingClientRect();
    return { x: left + box.clientWidth / 2, y: top + box.clientHeight / 2 };
  }

  private scrollToMark(): void {
    const mark = this.mark();
    if (mark) this.box().nativeElement.scrollBy(this.wayTo(mark, 72));
  }

  /** Puts the walker, if there is one, in the middle of what shows, unless their cell shows already. */
  private showWalker(): void {
    const at = this.walker();
    if (!at) return;
    const { left, top } = this.wayTo(at, this.side() / 2);
    if (left === 0 && top === 0) return;
    const box = this.box().nativeElement;
    const { x, y } = this.placeOf(at);
    box.scrollTo(x - box.clientWidth / 2, y - box.clientHeight / 2);
  }

  /** How far to scroll until `at` shows, with `room` pixels around it. */
  private wayTo(at: ScreenPoint, room: number): { readonly left: number; readonly top: number } {
    const box = this.box().nativeElement;
    const { x, y } = this.placeOf(at);
    const shift = (to: number, from: number, length: number) => Math.min(0, to - room - from) + Math.max(0, to + room - from - length);
    return { left: shift(x, box.scrollLeft, box.clientWidth), top: shift(y, box.scrollTop, box.clientHeight) };
  }

  /** Where `at` lies in what can be scrolled, in pixels. */
  private placeOf({ x, y }: ScreenPoint): ScreenPoint {
    const surface = this.surface().nativeElement;
    return { x: surface.offsetLeft + x / this.span().width * surface.offsetWidth, y: surface.offsetTop + y / this.span().height * surface.offsetHeight };
  }
}

function pointOf({ clientX, clientY }: MouseEvent): ScreenPoint {
  return { x: clientX, y: clientY };
}

function nearestOf(sides: readonly number[], side: number): number {
  return sides.reduce((best, one) => (Math.abs(Math.log(one / side)) < Math.abs(Math.log(best / side)) ? one : best));
}
