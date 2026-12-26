import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';
import { daylight, type MapFilter } from 'pixel-hexmap';

/** The hours between which `daylight` stays the same: at dawn, by day, at dusk and at night. */
const TIMES = [[6.5, 6.5], [8, 17], [18.5, 18.5], [20, 29]] as const;
/** How long each of them lasts here, and which part of that it stays before it turns into the next. */
const TIME_MS = 15_000;
const STAYS = 0.6;
const DAY_MS = TIMES.length * TIME_MS;
/** How often the light changes. */
const TICK_MS = 100;

function hourAfter(ms: number): number {
  const at = Math.floor(ms / TIME_MS);
  const passed = ms / TIME_MS - at;
  const [from, to] = TIMES[at];
  if (passed < STAYS) return (from + (to - from) * passed / STAYS) % 24;
  const next = TIMES[(at + 1) % TIMES.length][0];
  return (to + (next + (next < to ? 24 : 0) - to) * (passed - STAYS) / (1 - STAYS)) % 24;
}

const isSame = (a: MapFilter | null, b: MapFilter | null) => a?.color === b?.color && a?.opacity === b?.opacity && a?.lights === b?.lights;

/** The time of day on the map, which passes while the page shows. */
@Injectable({ providedIn: 'root' })
export class Day {
  private readonly document = inject(DOCUMENT);
  /** Off from the start where the system asks for less motion. */
  readonly passes = signal(!this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches);
  /** Since a dawn, in ms; from a morning on, so that somebody who comes to the page soon sees it get dark. */
  private readonly passed = signal(TIME_MS);
  readonly hour = computed(() => hourAfter(this.passed()));
  /** What lies over the map at this hour; null for nothing. */
  readonly filter = computed(() => (this.passes() ? daylight(this.hour()) : null), { equal: isSame });

  constructor() {
    effect(onCleanup => {
      if (!this.passes()) return;
      const clock = setInterval(() => {
        if (!this.document.hidden) this.passed.update(ms => (ms + TICK_MS) % DAY_MS);
      }, TICK_MS);
      onCleanup(() => clearInterval(clock));
    });
  }
}
