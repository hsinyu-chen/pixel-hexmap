import { Component, ElementRef, afterRenderEffect, computed, inject, input, signal } from '@angular/core';
import type { HexMap, MapFilter } from 'pixel-hexmap';
import { HexView } from 'pixel-hexmap/draw';
import { Language } from '../language';

/** A map as large as the element is, with filters over it, of which only what is in sight is painted. */
@Component({
  selector: 'app-scrolled-map',
  templateUrl: './scrolled-map.html',
  styleUrl: './scrolled-map.css',
  host: { 'aria-hidden': 'true' },
})
export class ScrolledMap {
  readonly map = input.required<HexMap>();
  readonly filters = input<readonly (MapFilter | null)[]>([]);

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
    afterRenderEffect({
      write: onCleanup => {
        const view = this.view();
        onCleanup(() => view.dispose());
      },
    });
  }
}
