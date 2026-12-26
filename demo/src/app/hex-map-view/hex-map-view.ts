import { Component, ElementRef, afterRenderEffect, computed, inject, input, signal, untracked, viewChild } from '@angular/core';
import type { HexMap } from 'pixel-hexmap';
import { HexCanvas, hexScene, pictureKey } from 'pixel-hexmap/draw';
import { KeptPictures } from '../kept-pictures';
import { Language } from '../language';

/** Whether `next` is `map` with a recipe somebody writes: nobody comes back to the picture of a single step. */
function isTouchedUp(map: HexMap, next: HexMap): boolean {
  return map.cols === next.cols && map.rows === next.rows && map.style === next.style && map.scale === next.scale && map.gridLines === next.gridLines;
}

/** The whole picture of a small map. */
@Component({
  selector: 'app-hex-map-view',
  templateUrl: './hex-map-view.html',
  styleUrl: './hex-map-view.css',
  host: { 'aria-hidden': 'true' },
})
export class HexMapView {
  readonly map = input.required<HexMap>();
  /** How many pixels of the page one of the picture takes across. */
  readonly zoom = input(1);

  protected readonly words = inject(Language).words;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  private readonly scene = computed(() => hexScene(this.map()));
  private readonly key = computed(() => pictureKey(this.scene()));
  private readonly pictures = inject(KeptPictures);
  /** The picture on the canvas; it `isWhole` once nothing of it is left to paint. */
  private picture: { readonly key: string; readonly map: HexMap; isWhole: boolean } | null = null;
  private readonly painter = computed(() => new HexCanvas(this.canvas().nativeElement));
  protected readonly failure = signal(false);

  constructor() {
    afterRenderEffect({
      write: () => {
        const [painter, key] = [this.painter(), this.key()];
        untracked(() => this.paint(painter, key));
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
}
