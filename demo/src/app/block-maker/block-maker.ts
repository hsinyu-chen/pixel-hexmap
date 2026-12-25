import { Component, inject } from '@angular/core';
import { Asker } from '../asker/asker';
import { MOST_ADDED } from '../blocks';
import { Choice } from '../choice/choice';
import { Language } from '../language';
import { MapState } from '../map-state';
import { BlockMaking } from './block-making';

/** A sentence to have a new block made from. */
@Component({
  selector: 'app-block-maker',
  imports: [Asker, Choice],
  templateUrl: './block-maker.html',
})
export class BlockMaker {
  protected readonly making = inject(BlockMaking);
  protected readonly state = inject(MapState);
  protected readonly words = inject(Language).words;
  protected readonly most = MOST_ADDED;
}
