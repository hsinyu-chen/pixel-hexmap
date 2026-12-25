import { Component, computed, inject, viewChild } from '@angular/core';
import { Asker } from '../asker/asker';
import { Language } from '../language';
import { BuiltIn } from '../models/built-in';
import { SavedModels } from '../models/saved-models';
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
  private readonly models = inject(SavedModels);
  private readonly builtIn = inject(BuiltIn);
  private readonly asker = viewChild.required(Asker);

  /** The model in the browser is the one that would be asked, or the only one there is. */
  protected readonly needsAnother = computed(() => this.builtIn.isChosen() || (this.models.hasBuiltIn() === true && this.models.all().length === 0));

  protected showDrawn(): void {
    this.making.showDrawn();
    // The button that was pressed goes.
    this.asker().focus();
  }
}
