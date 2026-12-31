import { Component, ElementRef, afterRenderEffect, computed, inject, input, output, signal } from '@angular/core';
import type { HexMap, MapFilter, MapOfLevels, MapPart } from 'pixel-hexmap';
import { HexView, type ViewWork } from 'pixel-hexmap/draw';
import { Language } from '../language';

/** A map in several distances that gets better while it shows. */
export interface GrowingMap extends MapOfLevels {
  /** Calls `listener` with a part of the first level that is another now, or that something from farther away goes by, until the function it gives is called. */
  readonly onBetter: (listener: (part: MapPart) => void) => () => void;
}

/** A map as large as the element is, with moving water, filters over it and HDR lights, of which only what is in sight is painted. */
@Component({
  selector: 'app-scrolled-map',
  templateUrl: './scrolled-map.html',
  styleUrl: './scrolled-map.css',
  host: { 'aria-hidden': 'true' },
})
export class ScrolledMap {
  readonly map = input.required<HexMap | GrowingMap>();
  /** How many workers paint; as many as the package has without it. */
  readonly painters = input<number>();
  /** Tells that the first piece of a map shows, or that it cannot be painted. */
  readonly shown = output<HexMap | GrowingMap>();
  /** Tells what is still painted of what is in sight, each time that becomes another; null for nothing. */
  readonly work = output<ViewWork | null>();
  readonly filters = input<readonly (MapFilter | null)[]>([]);

  readonly waterMoves = input(false);
  /** Its lights are to be brighter than white. */
  readonly hdrLights = input(false);
  /** Tells whether they are, each time they are to be. */
  readonly hdrWorks = output<boolean>();

  protected readonly words = inject(Language).words;
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly view = computed(() => new HexView(this.host.nativeElement, { workers: this.painters(), onWork: work => this.work.emit(work) }));
  protected readonly failure = signal(false);

  constructor() {
    // Before the effect that shows the map, so that the filters come with it.
    afterRenderEffect({ write: () => this.view().setFilters(this.filters()) });
    afterRenderEffect({
      write: onCleanup => {
        const [view, map] = [this.view(), this.map()];
        let isLast = true;
        view.show(map, { onFirst: () => this.shown.emit(map) }).then(() => isLast && this.failure.set(false), (e: unknown) => {
          console.error('The map could not be painted.', e);
          if (!isLast) return;
          this.failure.set(true);
          this.shown.emit(map);
        });
        const stop = 'levels' in map ? map.onBetter(part => view.renew(part)) : null;
        onCleanup(() => {
          isLast = false;
          stop?.();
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
