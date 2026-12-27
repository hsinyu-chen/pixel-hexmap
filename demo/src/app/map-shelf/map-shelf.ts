import { Component, inject, output } from '@angular/core';
import { Language } from '../language';
import { MAP_DATA, READY_MAP_IDS, type ReadyMapId } from '../ready-maps';

/** The ready-made maps, with what they show and whose data they are made of. */
@Component({
  selector: 'app-map-shelf',
  templateUrl: './map-shelf.html',
  styleUrl: './map-shelf.css',
})
export class MapShelf {
  protected readonly words = inject(Language).words;
  protected readonly maps = READY_MAP_IDS;
  protected readonly data = MAP_DATA;
  /** Somebody asked for one. */
  readonly chosen = output<ReadyMapId>();
}
