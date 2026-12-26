import { Component, computed, inject } from '@angular/core';
import { STYLE_IDS, type HexMap } from 'pixel-hexmap';
import { lettered } from '../../../../examples/maps';
import { HexMapView } from '../hex-map-view/hex-map-view';
import { Language } from '../language';
import { MapState, styleOf, type PageStyleId } from '../map-state';

/** `map` with only the looks that some cell has: each is made ready to draw for every style. */
function withLooksUsed(map: ReturnType<typeof lettered>): HexMap {
  const used = [...new Set(map.cells)].sort((a, b) => a - b);
  return { ...map, looks: used.map(look => map.looks[look]), cells: map.cells.map(look => used.indexOf(look)) };
}

/** A corner of land with what differs most between the styles. */
const CORNER = withLooksUsed(lettered(['^^ff~~', '^h..T~', 'f.TTb~', '....b~']));

const PAGE_STYLE_IDS: readonly PageStyleId[] = [...STYLE_IDS, 'parchment'];

/** The style of the map, by a small picture of each. */
@Component({
  selector: 'app-style-picker',
  imports: [HexMapView],
  templateUrl: './style-picker.html',
  styleUrl: './style-picker.css',
})
export class StylePicker {
  protected readonly state = inject(MapState);
  protected readonly words = inject(Language).words;
  protected readonly styles = computed(() => PAGE_STYLE_IDS.map((id): { readonly id: PageStyleId; readonly map: HexMap } => ({ id, map: { ...CORNER, ...styleOf(id, 'region') } })));
}
