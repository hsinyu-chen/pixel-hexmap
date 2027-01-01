import type { RoomKind } from '../room-kinds.js';

/** The least, the usual and the largest length of a side, in steps of half a metre, walls included. */
export type Lengths = readonly [least: number, usual: number, most: number];

/** What is under foot, which each style has in its own way. */
export type FloorUse = 'main' | 'quiet' | 'hard' | 'wet' | 'grate' | 'open';

export interface Space {
  readonly across: Lengths;
  readonly deep: Lengths;
  /** The lower, the earlier it gets its place. */
  readonly rank: number;
  readonly floor: FloorUse;
  /** Whether others can have their door to it. */
  readonly leadsOn?: boolean;
  /** What it is best beside, of all that it can have its door to: also of those that lead nowhere else. */
  readonly beside?: readonly RoomKind[];
  /** What it has a wide opening to instead of a door. */
  readonly opensTo?: readonly RoomKind[];
  /** Whether nothing of it is indoors: it has no walls of its own. */
  readonly isOutside?: boolean;
  readonly hasWindows?: boolean;
}

export const SPACES: Readonly<Record<RoomKind, Space>> = {
  hall: { across: [17, 21, 25], deep: [14, 17, 21], rank: 0, floor: 'main', leadsOn: true, opensTo: ['corridor', 'stairs', 'entrance', 'bar', 'dining'], hasWindows: true },
  living: { across: [14, 18, 21], deep: [13, 14, 16], rank: 1, floor: 'main', leadsOn: true, opensTo: ['corridor', 'stairs', 'entrance', 'dining', 'hall'], hasWindows: true },
  shop: { across: [14, 17, 20], deep: [11, 13, 15], rank: 2, floor: 'main', leadsOn: true, opensTo: ['corridor', 'stairs', 'entrance'], hasWindows: true },
  bar: { across: [14, 17, 20], deep: [11, 13, 15], rank: 3, floor: 'main', leadsOn: true, opensTo: ['hall', 'dining', 'corridor', 'stairs', 'entrance'], hasWindows: true },
  courtyard: { across: [14, 18, 22], deep: [12, 14, 17], rank: 4, floor: 'open', leadsOn: true, isOutside: true },
  corridor: { across: [12, 16, 30], deep: [7, 7, 7], rank: 5, floor: 'main', leadsOn: true, opensTo: ['corridor', 'stairs', 'hall', 'living', 'shop', 'bar', 'entrance'], hasWindows: true },
  stairs: { across: [8, 8, 8], deep: [10, 10, 10], rank: 6, floor: 'main', leadsOn: true, opensTo: ['corridor', 'hall', 'living', 'shop', 'bar', 'entrance'], hasWindows: true },
  entrance: { across: [8, 10, 12], deep: [7, 7, 8], rank: 7, floor: 'main', leadsOn: true, opensTo: ['corridor', 'hall', 'living', 'stairs'], hasWindows: true },
  dining: { across: [11, 13, 16], deep: [10, 11, 13], rank: 8, floor: 'main', leadsOn: true, beside: ['living', 'hall', 'kitchen'], opensTo: ['living', 'hall', 'bar'], hasWindows: true },
  kitchen: { across: [12, 13, 15], deep: [9, 10, 12], rank: 9, floor: 'hard', beside: ['dining', 'bar', 'hall', 'living'], hasWindows: true },
  machines: { across: [13, 16, 19], deep: [10, 12, 14], rank: 10, floor: 'grate', beside: ['corridor', 'control'] },
  control: { across: [13, 15, 18], deep: [10, 11, 13], rank: 11, floor: 'hard', beside: ['corridor'], hasWindows: true },
  library: { across: [14, 17, 20], deep: [13, 15, 16], rank: 12, floor: 'quiet', beside: ['hall', 'study'], hasWindows: true },
  classroom: { across: [15, 17, 20], deep: [13, 14, 16], rank: 13, floor: 'main', beside: ['corridor'], hasWindows: true },
  workshop: { across: [13, 16, 19], deep: [11, 12, 14], rank: 14, floor: 'hard', beside: ['shop', 'hall'], hasWindows: true },
  garage: { across: [14, 16, 18], deep: [13, 14, 16], rank: 15, floor: 'hard', beside: ['entrance', 'hall'] },
  shrine: { across: [10, 12, 15], deep: [11, 13, 15], rank: 16, floor: 'quiet', beside: ['hall', 'courtyard'], hasWindows: true },
  infirmary: { across: [13, 16, 19], deep: [10, 11, 13], rank: 17, floor: 'wet', beside: ['corridor'], hasWindows: true },
  laboratory: { across: [12, 15, 18], deep: [10, 11, 13], rank: 18, floor: 'wet', beside: ['corridor'], hasWindows: true },
  meeting: { across: [12, 14, 17], deep: [10, 11, 13], rank: 19, floor: 'quiet', beside: ['hall', 'corridor'], hasWindows: true },
  dormitory: { across: [14, 17, 21], deep: [10, 11, 13], rank: 20, floor: 'quiet', beside: ['corridor'], hasWindows: true },
  office: { across: [10, 12, 14], deep: [9, 10, 12], rank: 21, floor: 'quiet', beside: ['corridor', 'shop'], hasWindows: true },
  study: { across: [9, 11, 13], deep: [9, 10, 12], rank: 22, floor: 'quiet', beside: ['corridor', 'living', 'library'], hasWindows: true },
  bedroom: { across: [9, 11, 13], deep: [10, 11, 13], rank: 23, floor: 'quiet', beside: ['corridor', 'living', 'hall'], hasWindows: true },
  room: { across: [9, 11, 13], deep: [9, 10, 12], rank: 24, floor: 'main', hasWindows: true },
  armoury: { across: [9, 11, 14], deep: [9, 9, 11], rank: 25, floor: 'hard', beside: ['hall', 'corridor'] },
  bathroom: { across: [8, 9, 10], deep: [10, 10, 11], rank: 26, floor: 'wet', beside: ['corridor', 'living', 'hall', 'bedroom'], hasWindows: true },
  cell: { across: [8, 8, 9], deep: [9, 9, 10], rank: 27, floor: 'hard', beside: ['corridor'] },
  storage: { across: [8, 10, 13], deep: [8, 9, 11], rank: 28, floor: 'hard', beside: ['kitchen', 'shop', 'bar', 'corridor'] },
  vault: { across: [8, 9, 11], deep: [8, 9, 10], rank: 29, floor: 'hard', beside: ['office', 'study', 'corridor'] },
  airlock: { across: [7, 8, 9], deep: [9, 10, 11], rank: 30, floor: 'hard', beside: ['corridor', 'control'] },
  balcony: { across: [10, 14, 18], deep: [6, 6, 7], rank: 31, floor: 'open', beside: ['living', 'bedroom', 'hall', 'corridor'], isOutside: true },
};

/** What a floor can begin with. */
export const MAIN_KINDS: readonly RoomKind[] = ['hall', 'living', 'shop', 'bar', 'courtyard'];
