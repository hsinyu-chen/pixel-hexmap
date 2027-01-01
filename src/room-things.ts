/** What can be told to stand in a room, whatever the style: each has a piece of its own there. `other` is what none of these is, and is not drawn. */
export const THING_NAMES = [
  'bed', 'wide_bed', 'bunk', 'mat',
  'sofa', 'corner_sofa', 'armchair', 'chair', 'stool', 'bench', 'cushion',
  'table', 'long_table', 'low_table', 'desk', 'computer', 'counter',
  'shelf', 'bookcase', 'cabinet', 'wardrobe', 'locker', 'chest', 'safe', 'crate', 'barrel', 'sack',
  'hearth', 'stove', 'sink', 'fridge', 'washer', 'bath', 'toilet',
  'weapon_rack', 'armour', 'workbench', 'forge', 'anvil', 'machine', 'tank', 'console', 'projector', 'crystal',
  'altar', 'statue', 'screen', 'board', 'lamp', 'rug', 'plant', 'tree', 'well', 'vehicle', 'other',
] as const;
export type ThingName = typeof THING_NAMES[number];

/** What people can sit on at a table. */
export const SEAT_NAMES = ['chair', 'stool', 'bench', 'cushion', 'armchair', 'sofa'] as const satisfies readonly ThingName[];
export type SeatName = typeof SEAT_NAMES[number];

/** Where in a room a thing can be told to be: by an outside wall, which is where windows are, by the wall in the back, in a corner, or in the middle of the floor. */
export const THING_SPOTS = ['window', 'wall', 'corner', 'middle'] as const;
export type ThingSpot = typeof THING_SPOTS[number];

/** Something that is to stand in a room. */
export interface WantedThing {
  readonly what: ThingName;
  /** 1 when left out. */
  readonly count?: number;
  /** What people sit on at each one of these tables or desks, and how many of them. Those that it mostly has when left out; for a `count` of 0 it has none. */
  readonly seats?: { readonly what: SeatName; readonly count: number };
  /** Where it mostly stands when left out. */
  readonly at?: ThingSpot;
}

export function isThingName(value: unknown): value is ThingName {
  return THING_NAMES.some(name => name === value);
}
