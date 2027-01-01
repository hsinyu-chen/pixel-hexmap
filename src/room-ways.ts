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

/** What a way can be that leads out of a house to another place: a door, an opening in a wall, a hole with a ladder in it, or the lock that a craft is made fast to. */
export const EXIT_NAMES = ['door', 'tunnel', 'stairs', 'dock'] as const;
export type ExitName = typeof EXIT_NAMES[number];

/** A way out of a room to a place that is no part of the house. */
export interface RoomExit {
  /** Your own id for that place. */
  readonly to: string;
  readonly by: ExitName;
}

export function isExitName(value: unknown): value is ExitName {
  return EXIT_NAMES.some(name => name === value);
}
