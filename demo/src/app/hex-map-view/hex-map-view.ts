import { Component, DOCUMENT, ElementRef, afterRenderEffect, computed, inject, input, output, signal, untracked, viewChild, viewChildren } from '@angular/core';
import type { HexMap, MapFilter } from 'pixel-hexmap';
import { HexCanvas, WATER_CANVASES, hexScene, pictureKey, type PixelBox } from 'pixel-hexmap/draw';
import { KeptPictures } from '../kept-pictures';
import { Language } from '../language';

/** Whether `next` is `map` painted on, walked over or with a recipe somebody writes: nobody comes back to the picture of a single step. */
function isTouchedUp(map: HexMap, next: HexMap): boolean {
  return map.cols === next.cols && map.rows === next.rows && map.style === next.style && map.scale === next.scale && map.gridLines === next.gridLines;
}

/** The picture of a map, with the later frames of its water and its filters over it. */
@Component({
  selector: 'app-hex-map-view',
  templateUrl: './hex-map-view.html',
  styleUrls: ['../../../../examples/moving-water.css', './hex-map-view.css'],
  host: { 'aria-hidden': 'true' },
})
export class HexMapView {
  readonly map = input.required<HexMap>();
  readonly filters = input<readonly (MapFilter | null)[]>([]);
  readonly waterMoves = input(false);
  /** Its lights are to be brighter than white. */
  readonly hdrLights = input(false);
  /** Tells whether they are, each time they are to be. */
  readonly hdrWorks = output<boolean>();
  /** How many pixels of the page one of the picture takes across. */
  readonly zoom = input(1);

  private readonly document = inject(DOCUMENT);
  protected readonly words = inject(Language).words;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly filterCanvas = viewChild.required<ElementRef<HTMLCanvasElement>>('filter');
  private readonly glow = viewChild<ElementRef<HTMLCanvasElement>>('glow');
  private readonly waves = viewChildren<ElementRef<HTMLCanvasElement>>('wave');
  protected readonly frames = Array.from({ length: WATER_CANVASES }, (_, i) => i + 1);

  private readonly scene = computed(() => hexScene(this.map()));
  private readonly key = computed(() => pictureKey(this.scene()));
  private readonly pictures = inject(KeptPictures);
  /** The picture on the canvas; it `isWhole` once nothing of it is left to paint. */
  private picture: { readonly key: string; readonly map: HexMap; isWhole: boolean } | null = null;
  private readonly painter = computed(() => new HexCanvas(this.canvas().nativeElement, { onWater: box => this.waterBox.set(box) }));
  /** Where water can move on the last map that was painted to its end; null for nowhere. */
  private readonly waterBox = signal<PixelBox | null>(null);
  protected readonly movingBox = computed(() => (this.waterMoves() ? this.waterBox() : null));
  /** All frames of the water are painted. */
  protected readonly flows = signal(false);
  protected readonly failure = signal(false);

  constructor() {
    // Before the effect that paints the map, so that the filters come with it.
    afterRenderEffect({
      write: () => {
        this.painter().setFilters(this.filterCanvas().nativeElement, this.filters()).catch((e: unknown) => console.error('The filters could not be laid.', e));
      },
    });
    afterRenderEffect({
      write: () => {
        const [painter, key] = [this.painter(), this.key()];
        untracked(() => this.paint(painter, key));
      },
    });
    afterRenderEffect({
      write: onCleanup => {
        const glow = this.glow();
        if (!glow) return;
        const painter = this.painter();
        let isOver = false;
        onCleanup(() => {
          isOver = true;
          void painter.setHdrLights(null);
        });
        painter.setHdrLights(glow.nativeElement).then(works => {
          if (!isOver) this.hdrWorks.emit(works);
        }, (e: unknown) => console.error('The HDR lights could not be shown.', e));
      },
    });
    afterRenderEffect({
      write: onCleanup => {
        const box = this.movingBox();
        const canvases = this.waves().map(({ nativeElement }) => nativeElement);
        this.flows.set(false);
        if (!box || canvases.length < WATER_CANVASES) return;
        const painter = this.painter();
        onCleanup(() => painter.clearWater());
        painter.paintWater(canvases).then(done => {
          if (done) this.flows.set(true);
        }, (e: unknown) => console.error('The water could not be painted.', e));
      },
    });
    afterRenderEffect({
      write: onCleanup => {
        const painter = this.painter();
        onCleanup(() => {
          // Once it is disposed of there is no picture to keep.
          this.keep(painter);
          painter.dispose();
        });
      },
    });
  }

  private paint(painter: HexCanvas, key: string): void {
    const [map, scene] = [this.map(), this.scene()];
    if (this.picture && !isTouchedUp(this.picture.map, map)) this.keep(painter);
    const kept = this.pictures.find(key);
    const picture = this.picture = { key, map, isWhole: kept !== undefined };
    const showing = kept ? painter.restore(scene, kept) : painter.show(scene);
    showing.then(isWhole => {
      picture.isWhole ||= isWhole;
      this.failure.set(false);
    }, (e: unknown) => {
      console.error('The map could not be painted.', e);
      this.failure.set(true);
    });
  }

  private keep(painter: HexCanvas): void {
    if (this.picture?.isWhole) this.pictures.keep(this.picture.key, painter);
  }

  /** The picture as a PNG file, as the map is now, with what lies over it. */
  async png(): Promise<Blob | null> {
    const [canvas, over] = [this.document.createElement('canvas'), this.document.createElement('canvas')];
    const painter = new HexCanvas(canvas);
    try {
      await painter.setFilters(over, this.filters());
      await painter.show(this.scene());
    } finally {
      painter.dispose();
    }
    canvas.getContext('2d')?.drawImage(over, 0, 0);
    return new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
  }
}
