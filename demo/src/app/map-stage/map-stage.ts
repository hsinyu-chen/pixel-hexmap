import { Component, ElementRef, afterRenderEffect, computed, inject, signal, untracked, viewChild } from '@angular/core';
import { drawnCellAt, drawnCentre, halfHeightAt, sheetSpan } from 'pixel-hexmap';
import { pixelsPerCell } from 'pixel-hexmap/draw';
import { HexMapView } from '../hex-map-view/hex-map-view';
import { Language } from '../language';
import { MapState } from '../map-state';

/** The corners of a hexagon around its centre, in cells. */
const CORNERS = [[0, -1], [0.5, -1], [0.5, 1], [0, 1], [-0.5, 1], [-0.5, -1]].map(([x, side]) => `${x},${side * halfHeightAt(x)}`).join(' ');

const STEPS: Readonly<Record<string, readonly [cols: number, rows: number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const ZOOMS = [0.5, 1, 2, 3, 4];

interface Point {
  readonly x: number;
  readonly y: number;
}

/** The map with a mark on the cell under the pointer or the one the arrow keys went to, painted on or walked over. */
@Component({
  selector: 'app-map-stage',
  imports: [HexMapView],
  templateUrl: './map-stage.html',
  styleUrl: './map-stage.css',
})
export class MapStage {
  protected readonly state = inject(MapState);
  private readonly language = inject(Language);
  protected readonly words = this.language.words;
  private readonly view = viewChild.required(HexMapView);
  private readonly surface = viewChild.required<ElementRef<HTMLElement>>('surface');
  private readonly box = viewChild.required<ElementRef<HTMLElement>>('box');

  protected readonly zoom = signal(1);
  protected readonly corners = CORNERS;
  protected readonly span = computed(() => sheetSpan(this.state.size()));
  protected readonly side = computed(() => pixelsPerCell(this.state.size()));
  protected readonly viewBox = computed(() => `0 0 ${this.span().width} ${this.span().height}`);

  /** The cell with the mark; null for none. */
  private readonly marked = signal<number | null>(null);
  protected readonly mark = computed(() => {
    const cell = this.marked();
    return cell !== null && cell < this.state.cells().length ? this.centreOf(cell) : null;
  });
  protected readonly walker = computed(() => (this.state.fog() ? this.centreOf(this.state.here()) : null));
  protected readonly told = computed(() => {
    const cell = this.marked();
    if (cell === null || cell >= this.state.cells().length) return '';
    const { cols } = this.state.size();
    const block = this.state.blockAt(cell);
    return this.words().cell(cell % cols + 1, Math.floor(cell / cols) + 1, block ? this.language.nameOf(block) : this.words().unseen);
  });
  protected readonly task = computed(() => (this.state.tool() === 'explore' ? this.words().goThere : this.words().paintWith(this.language.nameOf(this.state.block()))));

  /** The stroke drawn with the mouse: where it is, and whether it changed anything yet; null while none is. */
  private stroke: { at: Point; hasPainted: boolean } | null = null;
  /** Where the pointer and the scrolled map were added up when the right button took hold of the map; null while it does not. */
  protected readonly hold = signal<Point | null>(null);
  /** The last press was not one of the mouse. */
  private isTouched = false;
  /** The point of the map in the middle of what shows, as shares of its width and height; the visitor has not chosen it for a map that `opens`. */
  private readonly middle = signal<Point & { readonly opens: boolean }>({ x: 0.5, y: 0.5, opens: true });

  constructor() {
    // Comes before the effect that sets the zoom, so that it runs again once the map has its new size.
    afterRenderEffect({
      read: () => {
        this.zoom();
        const { x, y, opens } = this.middle();
        const box = this.box().nativeElement;
        box.scrollTo(x * box.scrollWidth - box.clientWidth / 2, y * box.scrollHeight - box.clientHeight / 2);
        if (opens) untracked(() => this.showWalker());
      },
    });
    afterRenderEffect({
      read: () => {
        const side = this.side();
        const box = this.box().nativeElement;
        const { width, height } = this.span();
        const fits = Math.min(box.clientWidth / (width * side), box.clientHeight / (height * side));
        this.zoom.set(Math.max(...ZOOMS.filter(zoom => zoom <= Math.max(1, fits))));
        this.middle.set({ x: 0.5, y: 0.5, opens: true });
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

  /** Shows the map the next size larger, or smaller for -1. */
  zoomBy(step: 1 | -1): void {
    const box = this.box().nativeElement;
    this.middle.set({ x: (box.scrollLeft + box.clientWidth / 2) / box.scrollWidth, y: (box.scrollTop + box.clientHeight / 2) / box.scrollHeight, opens: false });
    this.zoom.update(zoom => ZOOMS[ZOOMS.indexOf(zoom) + step] ?? zoom);
  }

  png(): Promise<Blob | null> {
    return this.view().png();
  }

  /** Ends the stroke or lets go of the map, and what comes of the mouse until the next press changes nothing. */
  release(): void {
    this.stroke = null;
    this.hold.set(null);
  }

  protected press(event: PointerEvent): void {
    // A finger or a pen scrolls the map; it paints with a tap, which comes as a click.
    this.isTouched = event.pointerType !== 'mouse';
    if (this.isTouched || (event.button !== 0 && event.button !== 2)) return;
    this.surface().nativeElement.setPointerCapture(event.pointerId);
    if (event.button === 2) {
      const { scrollLeft, scrollTop } = this.box().nativeElement;
      this.hold.set({ x: event.clientX + scrollLeft, y: event.clientY + scrollTop });
      return;
    }
    const at = this.pointOf(event);
    if (this.state.tool() === 'paint') this.stroke = { at, hasPainted: false };
    this.useAlong(at, at);
  }

  protected move(event: PointerEvent): void {
    if (event.pointerType !== 'mouse') return;
    const hold = this.hold();
    // With another button held, letting go of the first one comes as a move.
    if ((event.buttons & (hold ? 2 : 1)) === 0) this.release();
    else if (hold) return this.box().nativeElement.scrollTo(hold.x - event.clientX, hold.y - event.clientY);
    const at = this.pointOf(event);
    this.marked.set(this.cellAt(at));
    if (!this.stroke) return;
    this.useAlong(this.stroke.at, at);
    this.stroke.at = at;
  }

  protected leave(): void {
    if (!this.stroke) this.marked.set(null);
  }

  protected tap(event: MouseEvent): void {
    if (!this.isTouched) return;
    const cell = this.cellAt(this.pointOf(event));
    this.marked.set(cell);
    if (cell !== null) this.use([cell]);
  }

  protected key(event: KeyboardEvent): void {
    const { cols, rows } = this.state.size();
    const at = this.marked() ?? this.state.here();
    const step = STEPS[event.key];
    if (step) {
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
    if (this.state.tool() === 'explore') return this.state.walk(cells[cells.length - 1]);
    const hasPainted = this.state.paint(cells, !this.stroke?.hasPainted);
    if (this.stroke && hasPainted) this.stroke.hasPainted = true;
  }

  private useAlong(from: Point, to: Point): void {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) * 3));
    const cells = Array.from({ length: steps + 1 }, (_, i) => this.cellAt({ x: from.x + (to.x - from.x) * i / steps, y: from.y + (to.y - from.y) * i / steps })).filter(cell => cell !== null);
    if (cells.length > 0) this.use(cells);
  }

  private centreOf(cell: number): Point {
    const { cols } = this.state.size();
    return drawnCentre(cell % cols, Math.floor(cell / cols));
  }

  private cellAt(point: Point): number | null {
    return drawnCellAt(this.state.size(), point);
  }

  private pointOf({ clientX, clientY }: MouseEvent): Point {
    const { left, top, width, height } = this.surface().nativeElement.getBoundingClientRect();
    const span = this.span();
    return { x: (clientX - left) / width * span.width, y: (clientY - top) / height * span.height };
  }

  private scrollToMark(): void {
    const mark = this.mark();
    if (mark) this.box().nativeElement.scrollBy(this.wayTo(mark, 72));
  }

  /** Puts the walker, if there is one, in the middle of what shows, unless their cell shows already. */
  private showWalker(): void {
    const at = this.walker();
    if (!at) return;
    const { left, top } = this.wayTo(at, this.side() * this.zoom() / 2);
    if (left === 0 && top === 0) return;
    const box = this.box().nativeElement;
    const { x, y } = this.placeOf(at);
    box.scrollTo(x - box.clientWidth / 2, y - box.clientHeight / 2);
  }

  /** How far to scroll until `at` shows, with `room` pixels around it. */
  private wayTo(at: Point, room: number): { readonly left: number; readonly top: number } {
    const box = this.box().nativeElement;
    const { x, y } = this.placeOf(at);
    const shift = (to: number, from: number, length: number) => Math.min(0, to - room - from) + Math.max(0, to + room - from - length);
    return { left: shift(x, box.scrollLeft, box.clientWidth), top: shift(y, box.scrollTop, box.clientHeight) };
  }

  /** Where `at` lies in what can be scrolled, in pixels. */
  private placeOf({ x, y }: Point): Point {
    const surface = this.surface().nativeElement;
    return { x: surface.offsetLeft + x / this.span().width * surface.offsetWidth, y: surface.offsetTop + y / this.span().height * surface.offsetHeight };
  }
}
