import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';
import { daylight, type MapFilter } from 'pixel-hexmap';

/** How long a day lasts here, and how often its light changes. */
const DAY_MS = 60_000;
const TICK_MS = 100;
/** Late enough that somebody who comes to the page soon sees it get dark. */
const FIRST_HOUR = 14;

const isSame = (a: MapFilter | null, b: MapFilter | null) => a?.color === b?.color && a?.share === b?.share && a?.lights === b?.lights;

/** The time of day on the map, which passes while the page shows. */
@Injectable({ providedIn: 'root' })
export class Day {
  private readonly document = inject(DOCUMENT);
  /** Off from the start where the system asks for less motion. */
  readonly passes = signal(!this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches);
  readonly hour = signal(FIRST_HOUR);
  /** What lies over the map at this hour; null for nothing. */
  readonly filter = computed(() => (this.passes() ? daylight(this.hour()) : null), { equal: isSame });

  constructor() {
    effect(onCleanup => {
      if (!this.passes()) return;
      const clock = setInterval(() => {
        if (!this.document.hidden) this.hour.update(hour => (hour + 24 * TICK_MS / DAY_MS) % 24);
      }, TICK_MS);
      onCleanup(() => clearInterval(clock));
    });
  }
}
