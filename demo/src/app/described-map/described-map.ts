import { Component, inject, viewChild } from '@angular/core';
import { Asker } from '../asker/asker';
import { Language } from '../language';
import { MapMaking } from './map-making';

/** A sentence to have a whole map laid out from. */
@Component({
  selector: 'app-described-map',
  imports: [Asker],
  templateUrl: './described-map.html',
  styleUrl: './described-map.css',
})
export class DescribedMap {
  protected readonly making = inject(MapMaking);
  protected readonly words = inject(Language).words;
  private readonly asker = viewChild.required(Asker);

  protected showWaiting(): void {
    this.making.showWaiting();
    // The button that was pressed goes.
    this.asker().focus();
  }
}
