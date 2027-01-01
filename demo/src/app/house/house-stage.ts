import { Component, DOCUMENT, DestroyRef, ElementRef, afterNextRender, afterRenderEffect, computed, inject, signal, viewChild } from '@angular/core';
import { putPixels } from 'pixel-hexmap/draw';
import { FloorLights, drawFloor, type PlannedRoom } from 'pixel-hexmap/rooms';
import { Hdr } from '../hdr';
import { HdrSwitch } from '../hdr-switch/hdr-switch';
import { Language } from '../language';
import { Houses } from './houses';
import { RoomNames } from './room-names';

/** How many pixels of the page one of the picture takes at most, and how many in a file. */
const [LARGEST, IN_FILE] = [4, 3];
/** How far a pointer goes, in pixels of the page, before it drags a room. */
const SLACK = 4;
/** How far an arrow key moves a room: a metre, in pixels of the plan. */
const METRE = 16;
const ARROWS: Readonly<Record<string, readonly [x: number, y: number]>> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

interface Drag {
  readonly id: string;
  readonly pointer: number;
  readonly x: number;
  readonly y: number;
  readonly right: number;
  readonly down: number;
}

/** A floor of the house, as large as it fits by whole numbers, with its rooms to pick and to drag. */
@Component({
  selector: 'app-house-stage',
  imports: [HdrSwitch],
  templateUrl: './house-stage.html',
  styleUrl: './house-stage.css',
})
export class HouseStage {
  protected readonly houses = inject(Houses);
  protected readonly hdr = inject(Hdr);
  private readonly names = inject(RoomNames);
  protected readonly words = inject(Language).words;
  private readonly document = inject(DOCUMENT);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly glow = viewChild<ElementRef<HTMLCanvasElement>>('glow');
  private readonly lights = new FloorLights();
  private readonly view = viewChild.required<ElementRef<HTMLElement>>('view');
  private readonly room = signal({ width: 0, height: 0 });

  private readonly picture = computed(() => drawFloor(this.houses.plan(), this.houses.floor(), {
    here: this.houses.here() ?? undefined, hidden: this.houses.hidden(), chosen: this.houses.chosen() ?? undefined, noJokes: this.houses.noJokes(),
  }));
  protected readonly scale = computed(() => {
    const [{ width, height }, { pixels }] = [this.room(), this.picture()];
    return Math.min(LARGEST, Math.max(1, Math.floor(Math.min(width / pixels.width, height / pixels.height))));
  });
  protected readonly size = computed(() => ({ width: this.picture().pixels.width * this.scale(), height: this.picture().pixels.height * this.scale() }));
  private readonly drag = signal<Drag | null>(null);
  /** The click that ends a drag picks nothing. */
  private hasDragged = false;

  /** The rooms that have a name, and where each is on the page. */
  protected readonly rooms = computed(() => {
    const [{ west, north }, scale, drag] = [this.picture(), this.scale(), this.drag()];
    return this.houses.rooms().flatMap(room => {
      if (room.id === null) return [];
      const [right, down] = drag?.id === room.id ? [drag.right, drag.down] : [0, 0];
      return [{ ...room, id: room.id, left: (room.x - west) * scale + right, top: (room.y - north) * scale + down, across: room.width * scale, deep: room.height * scale, isDragged: right !== 0 || down !== 0, name: this.names.of(room.id, room.kind), isHidden: this.houses.hidden().includes(room.id) }];
    });
  });

  constructor() {
    const measure = () => {
      const { clientWidth, clientHeight } = this.view().nativeElement;
      this.room.set({ width: clientWidth, height: clientHeight });
    };
    const measuring = new ResizeObserver(measure);
    inject(DestroyRef).onDestroy(() => {
      measuring.disconnect();
      this.lights.dispose();
    });
    afterNextRender(() => {
      measure();
      measuring.observe(this.view().nativeElement);
    });
    afterRenderEffect({
      write: () => {
        const [canvas, { pixels }] = [this.canvas().nativeElement, this.picture()];
        [canvas.width, canvas.height] = [pixels.width, pixels.height];
        putPixels(canvas, pixels, 0, 0);
      },
    });
    afterRenderEffect({ write: () => this.lights.show(this.picture()) });
    afterRenderEffect({
      write: () => {
        this.lights.setHdrLights(this.glow()?.nativeElement ?? null).catch((e: unknown) => console.error('The HDR lights could not be shown.', e));
      },
    });
  }

  protected pick(id: string): void {
    if (!this.hasDragged) this.houses.chosen.set(id);
    this.hasDragged = false;
  }

  protected hold(event: PointerEvent, id: string): void {
    this.hasDragged = false;
    // A finger scrolls, and drags only the room that is picked.
    if (event.button !== 0 || event.pointerType === 'touch' && this.houses.chosen() !== id) return;
    (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
    this.drag.set({ id, pointer: event.pointerId, x: event.clientX, y: event.clientY, right: 0, down: 0 });
  }

  protected pull({ pointerId, clientX, clientY }: PointerEvent): void {
    const drag = this.drag();
    if (drag?.pointer !== pointerId) return;
    const [right, down] = [clientX - drag.x, clientY - drag.y];
    this.hasDragged ||= Math.hypot(right, down) > SLACK;
    if (this.hasDragged) this.drag.set({ ...drag, right, down });
  }

  protected drop(room: PlannedRoom): void {
    const drag = this.drag();
    this.drag.set(null);
    if (!drag || !this.hasDragged) return;
    this.houses.chosen.set(drag.id);
    this.houses.move(drag.id, { x: Math.round(room.x + drag.right / this.scale()), y: Math.round(room.y + drag.down / this.scale()) });
  }

  protected letGo(): void {
    this.drag.set(null);
    this.hasDragged = false;
  }

  protected push(event: KeyboardEvent, { id, x, y }: PlannedRoom): void {
    const arrow = ARROWS[event.key];
    if (!arrow || id === null) return;
    event.preventDefault();
    this.houses.chosen.set(id);
    this.houses.move(id, { x: x + arrow[0] * METRE, y: y + arrow[1] * METRE });
  }

  /** The floor as a PNG file; null where the browser cannot make one. */
  png(): Promise<Blob | null> {
    const { width, height } = this.picture().pixels;
    const large = this.document.createElement('canvas');
    [large.width, large.height] = [width * IN_FILE, height * IN_FILE];
    const context = large.getContext('2d');
    if (!context) return Promise.resolve(null);
    context.imageSmoothingEnabled = false;
    context.drawImage(this.canvas().nativeElement, 0, 0, large.width, large.height);
    return new Promise(resolve => large.toBlob(resolve, 'image/png'));
  }
}
