import { DOCUMENT, Injectable, computed, effect, inject, signal } from '@angular/core';
import { daylight, type MapFilter } from 'pixel-hexmap';

/** The hours between which `daylight` stays the same. */
const HOURS = { dawn: [6.5, 6.5], day: [8, 17], dusk: [18.5, 18.5], night: [20, 29] } as const;
type TimeOfDay = keyof typeof HOURS;
const TIMES = Object.keys(HOURS) as TimeOfDay[];
/** What the time on the map can be: all of a day in turn, or one time that stays. */
export type MapTime = 'passing' | TimeOfDay;
export const MAP_TIMES: readonly MapTime[] = ['passing', ...TIMES];

/** How long each of them lasts here, and which part of that it stays before it turns into the next. */
const TIME_MS = 15_000;
const STAYS = 0.6;
const DAY_MS = TIMES.length * TIME_MS;
/** How often the light changes. */
const TICK_MS = 100;

function hourAfter(ms: number): number {
  const at = Math.floor(ms / TIME_MS);
  const passed = ms / TIME_MS - at;
  const [from, to] = HOURS[TIMES[at]];
  if (passed < STAYS) return (from + (to - from) * passed / STAYS) % 24;
  const [next] = HOURS[TIMES[(at + 1) % TIMES.length]];
  return (to + (next + (next < to ? 24 : 0) - to) * (passed - STAYS) / (1 - STAYS)) % 24;
}

const isSame = (a: MapFilter | null, b: MapFilter | null) => a?.color === b?.color && a?.opacity === b?.opacity && a?.lights === b?.lights;

/** The time of day on the map, which can pass while the page shows. */
@Injectable({ providedIn: 'root' })
export class Day {
  private readonly document = inject(DOCUMENT);
  /** It does not pass from the start where the system asks for less motion. */
  private readonly chosen = signal<MapTime>(this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'day' : 'passing');
  readonly time = this.chosen.asReadonly();
  /** Since a dawn, in ms; from a morning on, so that somebody who comes to the page soon sees it get dark. */
  private readonly passed = signal(TIMES.indexOf('day') * TIME_MS);
  readonly hour = computed(() => hourAfter(this.passed()));
  /** What lies over the map at this hour; null for nothing. */
  readonly filter = computed(() => daylight(this.hour()), { equal: isSame });

  constructor() {
    effect(onCleanup => {
      if (this.chosen() !== 'passing') return;
      const clock = setInterval(() => {
        if (!this.document.hidden) this.passed.update(ms => (ms + TICK_MS) % DAY_MS);
      }, TICK_MS);
      onCleanup(() => clearInterval(clock));
    });
  }

  /** Sets the time; it passes on from the one that was set before. */
  choose(time: MapTime): void {
    this.chosen.set(time);
    if (time !== 'passing') this.passed.set(TIMES.indexOf(time) * TIME_MS);
  }
}
