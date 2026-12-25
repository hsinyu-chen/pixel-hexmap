import { Component, ElementRef, afterRenderEffect, input, viewChild } from '@angular/core';
import type { TileRecipe } from 'pixel-hexmap';
import { paintSample, putPixels } from 'pixel-hexmap/draw';

/** A square sample of a look. */
@Component({
  selector: 'app-tile-sample',
  templateUrl: './tile-sample.html',
  styleUrl: './tile-sample.css',
  host: { 'aria-hidden': 'true' },
})
export class TileSample {
  readonly recipe = input.required<TileRecipe>();
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');

  constructor() {
    afterRenderEffect({
      write: () => {
        const canvas = this.canvas().nativeElement;
        const pixels = paintSample(this.recipe());
        [canvas.width, canvas.height] = [pixels.width, pixels.height];
        putPixels(canvas, pixels, 0, 0);
      },
    });
  }
}
