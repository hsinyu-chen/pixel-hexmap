import { Injectable, inject } from '@angular/core';
import type { RoomKind } from 'pixel-hexmap/rooms';
import { Language } from '../language';
import { Houses } from './houses';
import { isOld } from './ready-houses';
import { numberOf } from './room-id';

/** What the rooms of the house are called, in the language of the page and after what there is in its style. */
@Injectable({ providedIn: 'root' })
export class RoomNames {
  private readonly language = inject(Language);
  private readonly houses = inject(Houses);

  ofKind(kind: RoomKind): string {
    const { rooms, oldRooms } = this.language.words();
    return (isOld(this.houses.plan().style) && oldRooms[kind]) || rooms[kind];
  }

  /** After its kind, with a number from the second of that on. */
  of(id: string, kind: RoomKind): string {
    const number = numberOf(id);
    return number === 1 ? this.ofKind(kind) : `${this.ofKind(kind)} ${number}`;
  }
}
