import { DOCUMENT, Injectable, InjectionToken, computed, effect, inject, signal } from '@angular/core';
import { centerOf, type MapPoint } from 'pixel-hexmap';
import { Language } from '../language';
import { MapState } from '../map-state';
import type { NearMap } from './near-map';

/** A phone, also one that lies on its side: it has little memory for workers. */
const PHONE = '(pointer: coarse) and (max-width: 800px), (pointer: coarse) and (max-height: 500px)';

/** Who makes a map from close up and paints it. */
export interface NearCrew {
  readonly makers: number;
  readonly painters: number;
  readonly startMaker: () => Worker;
}

export const NEAR_CREW = new InjectionToken<NearCrew>('NEAR_CREW', {
  factory: () => {
    const window = inject(DOCUMENT).defaultView;
    const isPhone = window?.matchMedia(PHONE).matches;
    const cores = window?.navigator.hardwareConcurrency ?? 1;
    return {
      makers: isPhone ? 1 : Math.min(3, Math.max(1, cores - 1)), painters: isPhone ? 2 : 3,
      startMaker: () => new Worker(new URL('./near-map.worker', import.meta.url), { type: 'module' }),
    };
  },
});

/** The name of something, in cells of the map from close up; of what is in or around a place where it is no `place` itself. */
export interface NearName {
  readonly at: MapPoint;
  readonly text: string;
  readonly isPlace: boolean;
}

/** The map from close up of the ready-made map there is, for one that has such. */
@Injectable({ providedIn: 'root' })
export class NearMaps {
  private readonly state = inject(MapState);
  private readonly language = inject(Language);
  private readonly crew = inject(NEAR_CREW);

  private readonly there = signal<NearMap | null>(null);
  /** Null for a map without one, and until it is there. */
  readonly map = this.there.asReadonly();
  readonly hasFailed = signal(false);
  readonly isOpening = computed(() => this.state.near() !== null && this.map() === null && !this.hasFailed());

  /** The names on it, those of places first. */
  readonly names = computed((): readonly NearName[] => {
    const [near, map, language] = [this.state.near(), this.map(), this.language.id()];
    if (!near || !map) return [];
    const things = map.things();
    const places = near.places.map(({ cell, name, town }) => ({ at: town === undefined ? map.closer(centerOf(near.settings.map, cell)) : map.towns[town].middle, text: name[language], isPlace: true }));
    const within = (['quarters', 'buildings', 'grounds'] as const).flatMap(kind => near.places.flatMap(({ town, ...place }) => (place[kind] ?? []).flatMap(({ name }, i) => {
      const at = town === undefined ? null : things[town]?.[kind][i];
      return name && at ? [{ at, text: name[language], isPlace: false }] : [];
    })));
    return [...places, ...within];
  });

  constructor() {
    effect(onCleanup => {
      const near = this.state.near();
      this.there.set(null);
      this.hasFailed.set(false);
      if (!near) return;
      const closing = new AbortController();
      onCleanup(() => closing.abort());
      const { startMaker, makers } = this.crew;
      import('./near-map').then(({ NearMap }) => NearMap.open(near.settings, startMaker, makers, closing.signal)).then(map => this.there.set(map), (e: unknown) => {
        if (closing.signal.aborted) return;
        console.error('The map from close up could not be begun.', e);
        this.hasFailed.set(true);
      });
    });
  }
}
