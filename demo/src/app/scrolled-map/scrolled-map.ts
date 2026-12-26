import { Component, ElementRef, afterRenderEffect, computed, inject, input, output, signal } from '@angular/core';
import type { HexMap, MapFilter } from 'pixel-hexmap';
import { HexView } from 'pixel-hexmap/draw';
import { Language } from '../language';

/** A map as large as the element is, with moving water, filters over it and HDR lights, of which only what is in sight is painted. */
@Component({
  selector: 'app-scrolled-map',
  templateUrl: './scrolled-map.html',
  styleUrl: './scrolled-map.css',
  host: { 'aria-hidden': 'true' },
})
export class ScrolledMap {
  readonly map = input.required<HexMap>();
  readonly filters = input<readonly (MapFilter | null)[]>([]);

  readonly waterMoves = input(false);
  /** Its lights are to be brighter than white. */
  readonly hdrLights = input(false);
  /** Tells whether they are, each time they are to be. */
  readonly hdrWorks = output<boolean>();

  protected readonly words = inject(Language).words;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly view = computed(() => new HexView(this.host.nativeElement));
  protected readonly failure = signal(false);

  constructor() {
    // Before the effect that shows the map, so that the filters come with it.
    afterRenderEffect({ write: () => this.view().setFilters(this.filters()) });
    afterRenderEffect({
      write: onCleanup => {
        let isLast = true;
        onCleanup(() => isLast = false);
        this.view().show(this.map()).then(() => isLast && this.failure.set(false), (e: unknown) => {
          console.error('The map could not be painted.', e);
          if (isLast) this.failure.set(true);
        });
      },
    });
    afterRenderEffect({ write: () => this.view().moveWater(this.waterMoves()) });
    afterRenderEffect({
      write: onCleanup => {
        if (!this.hdrLights()) return;
        const view = this.view();
        let isOver = false;
        onCleanup(() => {
          isOver = true;
          void view.setHdrLights(false);
        });
        view.setHdrLights(true).then(works => {
          if (!isOver) this.hdrWorks.emit(works);
        }, (e: unknown) => console.error('The HDR lights could not be shown.', e));
      },
    });
    afterRenderEffect({
      write: onCleanup => {
        const view = this.view();
        onCleanup(() => view.dispose());
      },
    });
  }
}
