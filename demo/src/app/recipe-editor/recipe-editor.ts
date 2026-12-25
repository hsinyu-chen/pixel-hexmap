import { Component, ElementRef, Injector, afterNextRender, computed, inject, viewChild } from '@angular/core';
import { TILE_PIECES, type HexMap } from 'pixel-hexmap';
import { recipeOf } from 'pixel-hexmap/draw';
import { lettered } from '../../../../examples/maps';
import { MOST_ADDED } from '../blocks';
import { HexMapView } from '../hex-map-view/hex-map-view';
import { Language } from '../language';
import { MapState, readRecipeText } from '../map-state';

/** `message` in its parts, those between two backticks being code. */
function parted(message: string): readonly { readonly text: string; readonly isCode: boolean }[] {
  return message.split('`').map((text, i) => ({ text, isCode: i % 2 === 1 }));
}

/** The recipe of the chosen block as text, a picture of it, and what is wrong in it; for a block with a built-in picture, the way to a recipe. */
@Component({
  selector: 'app-recipe-editor',
  imports: [HexMapView],
  templateUrl: './recipe-editor.html',
  styleUrl: './recipe-editor.css',
})
export class RecipeEditor {
  protected readonly state = inject(MapState);
  private readonly language = inject(Language);
  protected readonly words = this.language.words;
  private readonly injector = inject(Injector);
  private readonly text = viewChild<ElementRef<HTMLTextAreaElement>>('text');

  protected readonly most = MOST_ADDED;
  protected readonly pieces = TILE_PIECES;
  protected readonly piecesTitle = computed(() => parted(this.words().pieces(TILE_PIECES.length)));
  protected readonly name = computed(() => this.language.nameOf(this.state.block()));

  protected readonly sample = computed<HexMap>(() => {
    const style = this.state.style();
    return { ...lettered(['..OOO..r...', '.OOOOO.r...', '.OOOOOO.r..', '..OOO...r..'], { O: recipeOf(this.state.block().look, style) }), ...style };
  });
  private readonly reading = computed(() => readRecipeText(this.state.recipeText() ?? 'null'));
  protected readonly problems = computed(() => {
    const { problems, noJson } = this.reading();
    if (noJson !== undefined) return [{ at: '', words: [{ text: this.words().noJson(noJson), isCode: false }] }];
    return problems.map(({ path, message }) => ({ at: path.join('.'), words: parted(message) }));
  });
  protected readonly isShown = computed(() => this.reading().recipe !== null);

  protected copyAsRecipe(): void {
    this.state.copyAsRecipe();
    // The button that was pressed goes once there is a recipe.
    afterNextRender(() => this.text()?.nativeElement.focus(), { injector: this.injector });
  }
}
