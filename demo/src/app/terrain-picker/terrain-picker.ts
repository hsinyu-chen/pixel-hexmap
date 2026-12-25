import { Component, computed, inject, output } from '@angular/core';
import { TILE_PARAMS, TILE_SET_IDS, type TileParam } from 'pixel-hexmap';
import { paramsOf, recipeOf, usefulParams, variesByStyle } from 'pixel-hexmap/draw';
import { Choice } from '../choice/choice';
import { MapState, nameOf, type Brush } from '../map-state';
import { TileSample } from '../tile-sample/tile-sample';

/** The kind of terrain to paint, and the settings of the one that is chosen. */
@Component({
  selector: 'app-terrain-picker',
  imports: [Choice, TileSample],
  templateUrl: './terrain-picker.html',
  styleUrl: './terrain-picker.css',
})
export class TerrainPicker {
  protected readonly state = inject(MapState);
  /** The recipe of one's own is to be shown. */
  readonly editOwn = output();

  protected readonly styles = TILE_SET_IDS;
  protected readonly nameOf = nameOf;
  protected readonly brushes = computed(() => {
    const [state, style] = [this.state, this.state.style()];
    return [
      ...state.kinds().map((id): { readonly id: Brush; readonly recipe: ReturnType<typeof recipeOf> } => ({ id, recipe: recipeOf(state.lookOf(id), style) })),
      { id: 'own' as const, recipe: recipeOf(state.ownRecipe()) },
    ];
  });

  /** The chosen kind with the settings that make a difference to it; null for the look of one's own. */
  protected readonly chosen = computed(() => {
    const kind = this.state.brush();
    if (kind === 'own') return null;
    const look = this.state.lookOf(kind);
    const recipe = recipeOf(look, this.state.style());
    const values = paramsOf(recipe);
    return {
      kind,
      set: look.set ?? '',
      varies: variesByStyle({ kind }, this.state.scale()),
      isChanged: Object.values(this.state.changes()[kind] ?? {}).some(value => value !== undefined),
      settings: usefulParams(recipe).map(key => ({ key, value: values[key], options: TILE_PARAMS[key] as readonly string[] })),
    };
  });

  protected set(key: TileParam | 'set', value: string): void {
    const chosen = this.chosen();
    if (chosen) this.state.change(chosen.kind, key, value || undefined);
  }

  protected copyToOwn(): void {
    const chosen = this.chosen();
    if (chosen) this.state.copyToOwn(chosen.kind);
    this.editOwn.emit();
  }
}
