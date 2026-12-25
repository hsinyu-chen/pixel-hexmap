import { Component, ElementRef, Injector, afterNextRender, computed, inject, output, viewChild } from '@angular/core';
import { BUILTIN_TILE_IDS, TILE_PARAMS, TILE_SET_IDS, kindsAt, type TileParam } from 'pixel-hexmap';
import { paramsOf, recipeOf, usefulParams, variesByStyle } from 'pixel-hexmap/draw';
import { LONGEST_NAME, MOST_ADDED, ORIGINS } from '../blocks';
import { Choice } from '../choice/choice';
import { Language } from '../language';
import { MapState } from '../map-state';
import { TileSample } from '../tile-sample/tile-sample';

/** The block to paint with, and what can be done to the one that is chosen. */
@Component({
  selector: 'app-block-picker',
  imports: [Choice, TileSample],
  templateUrl: './block-picker.html',
  styleUrl: './block-picker.css',
})
export class BlockPicker {
  protected readonly state = inject(MapState);
  private readonly language = inject(Language);
  protected readonly words = this.language.words;
  /** The recipe of the chosen block is to be shown. */
  readonly editRecipe = output();
  /** Something was done that is to be told. */
  readonly told = output<string>();
  private readonly injector = inject(Injector);
  private readonly editButton = viewChild.required<ElementRef<HTMLButtonElement>>('editButton');

  protected readonly styles = TILE_SET_IDS;
  protected readonly longestName = LONGEST_NAME;
  protected readonly most = MOST_ADDED;

  /** The blocks that a map of this scale is painted with and the chosen one, those that come from the same side by side. */
  protected readonly cards = computed(() => {
    const [chosen, style, offered] = [this.state.chosen(), this.state.style(), kindsAt(this.state.scale())];
    const hidden: readonly string[] = BUILTIN_TILE_IDS.filter(kind => !offered.includes(kind));
    return this.state.blocks()
      .map((block, place) => ({ place, from: block.from, key: `${block.from} ${block.number}`, name: this.language.nameOf(block), recipe: recipeOf(block.look, style) }))
      .filter(({ from, place }) => place === chosen || !hidden.includes(from))
      .sort((a, b) => ORIGINS.indexOf(a.from) - ORIGINS.indexOf(b.from));
  });

  protected readonly name = computed(() => this.language.nameOf(this.state.block()));
  /** What the chosen block is called without a name of its own. */
  protected readonly plainName = computed(() => this.language.nameOf({ ...this.state.block(), name: undefined }));

  /** The settings that make a difference to the chosen block; `set` is null where no other style draws it with another picture. */
  protected readonly settings = computed(() => {
    const { look } = this.state.block();
    const recipe = recipeOf(look, this.state.style());
    const values = paramsOf(recipe);
    return {
      isChanged: 'kind' in look && Object.keys(look).length > 1,
      set: variesByStyle(look, this.state.scale()) ? look.set ?? '' : null,
      choices: usefulParams(recipe).map(key => ({ key, value: values[key], options: TILE_PARAMS[key] as readonly string[] })),
    };
  });

  protected set(key: TileParam | 'set', value: string): void {
    this.state.set(key, value || undefined);
  }

  protected rename(field: HTMLInputElement): void {
    // The plain name typed as it is stays one that follows the language.
    this.state.rename(field.value.trim() === this.plainName() ? '' : field.value);
    field.value = this.name();
  }

  protected copy(): void {
    this.state.copy();
    this.told.emit(this.words().copied(this.name()));
    if (this.state.isFull()) this.focusEdit();
  }

  protected remove(): void {
    const gone = this.name();
    this.state.remove();
    this.told.emit(this.words().removed(gone, this.name()));
    this.focusEdit();
  }

  protected reset(): void {
    this.state.reset();
    this.focusEdit();
  }

  /** For when the button that was pressed goes away or can be pressed no more; this one always can. */
  private focusEdit(): void {
    afterNextRender(() => this.editButton().nativeElement.focus(), { injector: this.injector });
  }
}
