/** What there can be between two rooms of a house: a door, one of iron, an opening with no door in it, no wall at all, or stairs, which is what there is between two floors. */
export const JOIN_NAMES = ['door', 'heavy_door', 'arch', 'open', 'stairs'] as const;
export type JoinName = typeof JOIN_NAMES[number];

/** What is to be between a room and another. */
export interface RoomJoin {
  /** The `id` of the other room. */
  readonly to: string;
  readonly by: JoinName;
}

export function isJoinName(value: unknown): value is JoinName {
  return JOIN_NAMES.some(name => name === value);
}
