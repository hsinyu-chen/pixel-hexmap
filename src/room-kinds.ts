/** What a room of a house can be, in the order they are offered. `stairs` is where one goes from floor to floor, and `room` any that is none of the others. */
export const ROOM_KINDS = [
  'hall', 'corridor', 'entrance', 'living', 'dining', 'kitchen', 'bar', 'bedroom', 'dormitory', 'bathroom', 'storage', 'study', 'library', 'shop', 'workshop', 'office', 'meeting', 'classroom',
  'infirmary', 'laboratory', 'machines', 'control', 'airlock', 'cell', 'armoury', 'shrine', 'vault', 'garage', 'stairs', 'balcony', 'courtyard', 'room',
] as const;
export type RoomKind = typeof ROOM_KINDS[number];

export function isRoomKind(value: unknown): value is RoomKind {
  return ROOM_KINDS.some(kind => kind === value);
}
