import { Component, DOCUMENT, computed, inject, output } from '@angular/core';
import { CLIMATES, LANDS } from 'pixel-hexmap/random';
import { Choice } from '../choice/choice';
import { Language } from '../language';
import { MapState } from '../map-state';
import { CLIMATE_NAMES, LONGEST_SEED, MAP_SIZES, MAP_SIZE_NAMES, codeOf, resized, type MapSize, type RandomSettings } from '../random-map';
import { Slider, type Slide } from '../slider/slider';

const SLIDERS = [
  { key: 'temperature', step: 0.05 },
  { key: 'moisture', step: 0.05 },
  { key: 'mountains', step: 0.05 },
  { key: 'towns', step: 1 },
] as const;
export type SliderKey = typeof SLIDERS[number]['key'];

/** The ways to a new map. */
@Component({
  selector: 'app-map-maker',
  imports: [Choice, Slider],
  templateUrl: './map-maker.html',
  styleUrl: './map-maker.css',
})
export class MapMaker {
  protected readonly state = inject(MapState);
  protected readonly words = inject(Language).words;
  private readonly document = inject(DOCUMENT);
  /** Something was done that is to be told. */
  readonly told = output<string>();

  protected readonly sizes = MAP_SIZE_NAMES;
  protected readonly lands = LANDS;
  protected readonly climates: readonly RandomSettings['climate'][] = [...CLIMATE_NAMES, 'own'];
  protected readonly sliders = SLIDERS;
  protected readonly mostTowns = computed(() => MAP_SIZES[this.state.random().size].mostTowns);
  protected readonly longestSeed = LONGEST_SEED;
  protected readonly code = computed(() => codeOf(this.state.random()));

  protected setSize(size: MapSize): void {
    this.state.makeRandom(resized(this.state.random(), size));
  }

  protected setClimate(climate: RandomSettings['climate']): void {
    this.state.makeRandom({ climate, ...(climate === 'own' ? {} : CLIMATES[climate]) });
  }

  protected slide(key: SliderKey, { value, turn }: Slide): void {
    this.state.makeRandom({ ...(key === 'towns' ? {} : { climate: 'own' }), [key]: value }, turn);
  }

  protected sow(field: HTMLInputElement): void {
    const seed = field.value.trim();
    if (!seed) this.state.another();
    else if (seed !== this.state.random().seed) this.state.makeRandom({ seed });
    field.value = this.state.random().seed;
  }

  /** Makes the map of the seed even where that is the one there is: the page may show another map, or this one painted over. */
  protected sowAgain(field: HTMLInputElement, event: Event): void {
    const { isComposing, keyCode } = event as KeyboardEvent;
    // This Enter only ends a word of Chinese or Japanese; Safari says so by nothing but the 229.
    if (isComposing || keyCode === 229) return;
    const seed = field.value.trim();
    if (seed !== this.state.random().seed) return this.sow(field);
    this.state.makeRandom({});
    field.value = seed;
  }

  protected async copyCode(): Promise<void> {
    try {
      await this.document.defaultView!.navigator.clipboard.writeText(this.code());
      this.told.emit(this.words().codeCopied);
    } catch {
      this.told.emit(this.words().codeNotCopied);
    }
  }
}
