import type { RoomKind } from './room-kinds.js';
import type { WantedThing } from './room-things.js';
import type { RoomExit, RoomJoin, RoomSide } from './room-ways.js';

/** What a room of a house is to be. */
export interface HouseRoom {
  /** Your own name for it, of which there is one in the house. */
  readonly id: string;
  readonly kind: RoomKind;
  /** 0, which it is when left out, is on the ground, 1 above that and -1 under it. */
  readonly floor?: number;
  /** About how large it is, in square metres, from the least that such a room has to twice the largest on each side. As large as it needs to be when left out. */
  readonly size?: number;
  /** The `id` of a room that it is to lie next to, whatever is between them. */
  readonly beside?: string;
  /** On which side of that room it is to lie, or of the house where there is none. */
  readonly side?: RoomSide;
  /** All that stands in it, no more and no less, as far as there is room; none for an empty list. When left out it has what such a room mostly has. */
  readonly things?: readonly WantedThing[];
  /** What is between it and others, of which it is enough to tell in one of the two. Other doors are where they are needed to get everywhere. */
  readonly joins?: readonly RoomJoin[];
  /** The `id` of the one room that one gets into it from: it has no door to any other, but for those that are told. */
  readonly inside?: string;
  /** Where it leads to that is no part of the house. The front door is none of these, which the house has by itself. */
  readonly exits?: readonly RoomExit[];
}
