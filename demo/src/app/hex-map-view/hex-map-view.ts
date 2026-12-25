import { Component, DOCUMENT, ElementRef, afterRenderEffect, computed, inject, input, signal, viewChild, viewChildren } from '@angular/core';
import type { HexMap } from 'pixel-hexmap';
import { HexCanvas, WATER_CANVASES, hexScene, type PixelBox } from 'pixel-hexmap/draw';
import { Language } from '../language';

/** The picture of a map, with the later frames of its water over it. */
@Component({
  selector: 'app-hex-map-view',
  templateUrl: './hex-map-view.html',
  styleUrls: ['../../../../examples/moving-water.css', './hex-map-view.css'],
  host: { 'aria-hidden': 'true' },
})
export class HexMapView {
  readonly map = input.required<HexMap>();
  readonly waterMoves = input(false);
  /** How many pixels of the page one of the picture takes across. */
  readonly zoom = input(1);

  private readonly document = inject(DOCUMENT);
  protected readonly words = inject(Language).words;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly waves = viewChildren<ElementRef<HTMLCanvasElement>>('wave');
  protected readonly frames = Array.from({ length: WATER_CANVASES }, (_, i) => i + 1);

  private readonly scene = computed(() => hexScene(this.map()));
  private readonly painter = computed(() => new HexCanvas(this.canvas().nativeElement, box => this.waterBox.set(box)));
  /** Where water can move on the picture; null while that is being painted, too. */
  private readonly waterBox = signal<PixelBox | null>(null);
  protected readonly movingBox = computed(() => (this.waterMoves() ? this.waterBox() : null));
  /** All frames of the water are painted. */
  protected readonly flows = signal(false);
  protected readonly failure = signal(false);

  constructor() {
    afterRenderEffect({
      write: () => {
        this.painter().show(this.scene()).then(() => this.failure.set(false), (e: unknown) => {
          console.error('The map could not be painted.', e);
          this.failure.set(true);
        });
      },
    });
    afterRenderEffect({
      write: onCleanup => {
        const box = this.movingBox();
        const canvases = this.waves().map(({ nativeElement }) => nativeElement);
        this.flows.set(false);
        if (!box || canvases.length < WATER_CANVASES) return;
        const painter = this.painter();
        onCleanup(() => painter.stopWater());
        painter.moveWater(canvases).then(done => {
          if (done) this.flows.set(true);
        }, (e: unknown) => console.error('The water could not be painted.', e));
      },
    });
    afterRenderEffect({
      write: onCleanup => {
        const painter = this.painter();
        onCleanup(() => painter.stop());
      },
    });
  }

  /** The picture as a PNG file, as the map is now. */
  async png(): Promise<Blob | null> {
    const canvas = this.document.createElement('canvas');
    await new HexCanvas(canvas).show(this.scene());
    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  }
}
