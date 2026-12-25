import { Component, computed, inject } from '@angular/core';
import { TILE_PIECES, type HexMap } from 'pixel-hexmap';
import { lettered } from '../../../../examples/maps';
import { HexMapView } from '../hex-map-view/hex-map-view';
import { MapState } from '../map-state';

/** The recipe of the look of one's own as text, a picture of it, and what is wrong in it. */
@Component({
  selector: 'app-recipe-editor',
  imports: [HexMapView],
  templateUrl: './recipe-editor.html',
  styleUrl: './recipe-editor.css',
})
export class RecipeEditor {
  protected readonly state = inject(MapState);
  protected readonly pieces = TILE_PIECES;

  protected readonly sample = computed<HexMap>(() => ({ ...lettered(['..OOO..r...', '.OOOOO.r...', '.OOOOOO.r..', '..OOO...r..'], { O: this.state.ownRecipe() }), ...this.state.style() }));
  protected readonly problems = computed(() => this.state.ownReading().problems.map(({ path, message }) => ({ at: path.join('.'), words: message.split('`').map((text, i) => ({ text, isCode: i % 2 === 1 })) })));
  protected readonly isShown = computed(() => this.state.ownReading().recipe !== null);
}
