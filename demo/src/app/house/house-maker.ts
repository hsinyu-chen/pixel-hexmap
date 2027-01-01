import { Component, computed, inject } from '@angular/core';
import { STYLE_IDS, isStyleId } from 'pixel-hexmap';
import { ROOM_KINDS, isRoomKind } from 'pixel-hexmap/rooms';
import { Language } from '../language';
import { Houses } from './houses';
import { hasRoom } from './ready-houses';
import { RoomNames } from './room-names';

/** The ways to another house: a ready-made one, more rooms, another style. */
@Component({
  selector: 'app-house-maker',
  templateUrl: './house-maker.html',
  styleUrl: './house-maker.css',
})
export class HouseMaker {
  protected readonly houses = inject(Houses);
  protected readonly names = inject(RoomNames);
  protected readonly words = inject(Language).words;
  protected readonly styles = STYLE_IDS;
  protected readonly kinds = computed(() => ROOM_KINDS.filter(kind => hasRoom(this.houses.plan().style, kind)));

  protected readonly chosen = computed(() => this.houses.rooms().find(({ id }) => id !== null && id === this.houses.chosen()) ?? null);

  protected setStyle(style: string): void {
    if (isStyleId(style)) this.houses.setStyle(style);
  }

  protected add(kind: string, floor: string): void {
    if (isRoomKind(kind)) this.houses.add(kind, Number(floor));
  }
}
