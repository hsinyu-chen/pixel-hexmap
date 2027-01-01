import type { RoomKind } from '../room-kinds.js';
import type { SeatName, ThingName, ThingSpot, WantedThing } from '../room-things.js';
import { namedIn, type Companion, type Family, type Pick, type Spot } from './furnishings.js';
import { PIECES, type PieceName } from './pieces.js';
import { SPACES } from './spaces.js';

/** How something that is told to stand in a room is drawn. */
interface ToldThing {
  /** The pieces that it can be, from the smallest on: a table is the first that has room for its seats. */
  readonly pieces: readonly Pick[];
  /** Where it goes unless that is told. */
  readonly at: Spot;
  /** Whether people sit at it. */
  readonly hasSeats?: boolean;
  /** What it is in a place outside, and in the middle of the floor. */
  readonly outside?: Pick;
  readonly inMiddle?: Pick;
}

const one = (piece: Pick, at: Spot = 'wall', more: Omit<ToldThing, 'pieces' | 'at'> = {}): ToldThing => ({ pieces: [piece], at, ...more });

/** What each thing is in the rooms of each family; `other` is nothing that can be drawn. */
export const THINGS: Readonly<Record<Exclude<ThingName, 'other'>, ToldThing>> = {
  bed: one('bed'), wide_bed: one({ old: 'wideBed', low: 'canopyBed' }), bunk: one('bunk'), mat: one('mat'),
  sofa: one('sofa', 'free'), corner_sofa: one('cornerSofa', 'free'), armchair: one('armchair', 'corner'), chair: one('chair', 'free'), stool: one('stool', 'free'), bench: one('bench', 'free'), cushion: one('cushion', 'free'),
  table: { pieces: [{ old: 'roundTable', low: 'teaTable', modern: 'diningTable' }, { old: 'longTable', modern: 'meetingTable', space: 'meetingTable' }, 'banquetTable'], at: 'free', hasSeats: true },
  long_table: { pieces: [{ old: 'longTable', modern: 'meetingTable', space: 'meetingTable' }, 'banquetTable'], at: 'free', hasSeats: true },
  low_table: one({ old: 'lowTable', low: 'teaTable' }, 'free', { hasSeats: true }),
  desk: one('desk', 'end', { hasSeats: true }), computer: one('computer', 'end', { hasSeats: true }), counter: one('bar', 'free', { hasSeats: true }),
  shelf: one('shelf'), bookcase: one('bookcase'), cabinet: one('cabinet'), wardrobe: one('wardrobe'), locker: one('locker'), chest: one('chest', 'corner'), safe: one('safe'),
  crate: one({ old: 'crate', modern: 'box', space: 'box' }, 'corner'), barrel: one('barrel', 'corner'), sack: one('sack', 'corner'),
  hearth: one({ old: 'hearth', low: 'firepit' }, 'middle', { outside: 'firepit', inMiddle: 'firepit' }), stove: one({ old: 'stove', modern: 'range', space: 'range' }, 'end'),
  sink: one({ old: 'washstand', modern: 'basin', space: 'basin' }), fridge: one('fridge'), washer: one('washer', 'corner'), bath: one({ old: 'woodTub', modern: 'tub', space: 'tub' }, 'end'), toilet: one('toilet'),
  weapon_rack: one('weapons'), armour: one({ old: 'armour', modern: 'suit', space: 'suit' }), workbench: one('workbench'), forge: one('forge', 'end'), anvil: one('anvil', 'free'),
  machine: one({ old: 'generator', space: 'core' }, 'free'), tank: one('tanks'), console: one('console'), projector: one('projector', 'free'), crystal: one('crystal', 'free'),
  altar: one('altar', 'middle'), statue: one('statue', 'end'), screen: one('screen', 'free'), board: one('board', 'middle'), lamp: one({ old: 'candles', modern: 'lamp', space: 'lamp' }, 'end', { outside: 'stoneLamp' }),
  rug: one('rug', 'free'), plant: one('plant', 'corner'), tree: one('tree', 'free'), well: one('well', 'free'), vehicle: one({ old: 'cartAlong', modern: 'car', space: 'rover' }, 'gate'),
};

/** What people sit on: in the north of a table, in the south of it, and at its ends, if it can be there. `up` and `down` are how far its foot is from the back and from the foot of the table. */
interface Seat {
  readonly north: PieceName;
  readonly south: PieceName;
  readonly ends?: readonly [west: PieceName, east: PieceName];
  readonly up: number;
  readonly down: number;
}
export const SEATS: Readonly<Record<SeatName, Seat>> = {
  chair: { north: 'chair', south: 'chairBack', ends: ['chairEast', 'chairWest'], up: 4, down: 12 },
  stool: { north: 'stool', south: 'stool', ends: ['stool', 'stool'], up: -1, down: 9 },
  bench: { north: 'bench', south: 'bench', up: -2, down: 7 },
  cushion: { north: 'cushion', south: 'cushion', ends: ['cushion', 'cushion'], up: -2, down: 10 },
  armchair: { north: 'armchair', south: 'armchairBack', up: -1, down: 13 },
  sofa: { north: 'sofa', south: 'sofaBack', up: -1, down: 15 },
};
/** What people sit only in the south of: behind a bar somebody serves. */
const FROM_FRONT: readonly PieceName[] = ['bar'];
/** What is mostly at a table, for who does not say. */
const USUAL: Partial<Readonly<Record<PieceName, NonNullable<WantedThing['seats']>>>> = {
  roundTable: { what: 'stool', count: 4 }, teaTable: { what: 'cushion', count: 4 }, diningTable: { what: 'chair', count: 4 }, longTable: { what: 'bench', count: 2 }, meetingTable: { what: 'chair', count: 6 }, banquetTable: { what: 'bench', count: 4 },
  desk: { what: 'chair', count: 1 }, computer: { what: 'chair', count: 1 },
};

/** How many of a seat there is room for along a side of a table. */
function along(table: PieceName, { north }: Seat): number {
  return Math.max(1, Math.floor((PIECES[table][0] + 5) / (PIECES[north][0] + 1)));
}

/** How many of a seat there is room for at a table. */
function roomAt(table: PieceName, seat: Seat): number {
  return along(table, seat) * (FROM_FRONT.includes(table) ? 1 : 2) + (hasEnds(table, seat) ? 2 : 0);
}

const hasEnds = (table: PieceName, { ends }: Seat) => !!ends && !FROM_FRONT.includes(table);

/** Seats at a table: as many in the north as in the south, or one less, and then at its ends; at a round one there first. */
function seated(table: PieceName, seat: Seat, count: number): readonly Companion[] {
  const [width, deep] = PIECES[table];
  const { north, south, ends = [], up, down } = seat;
  const sides = hasEnds(table, seat) ? ends.map((name, i): Companion => [name, i === 0 ? -PIECES[name][0] - 1 : width + 1, -Math.round((deep - PIECES[name][1]) / 2)]) : [];
  const first = table === 'roundTable' ? sides.slice(0, count) : [];
  const left = count - first.length;
  const most = along(table, seat);
  const behind = FROM_FRONT.includes(table) ? 0 : Math.min(most, Math.floor(left / 2));
  const before = Math.min(most, left - behind);
  const row = (name: PieceName, many: number, y: number): readonly Companion[] => {
    const apart = Math.max(PIECES[name][0] + 1, Math.min(PIECES[name][0] + 6, width / Math.max(1, many)));
    return Array.from({ length: many }, (_, i): Companion => [name, Math.round((width - PIECES[name][0]) / 2 + (i - (many - 1) / 2) * apart), y]);
  };
  return [...first, ...row(north, behind, up - deep), ...row(south, before, down), ...(first.length > 0 ? [] : sides.slice(0, left - behind - before))];
}

/** What something that was told to be there is made of in a kind of room: its piece, and what goes with it, which are the seats that it was told to have, or that it mostly has. Null for what cannot be drawn, and for all in a stairwell, where the stairs are. */
export function groupOf({ what, seats, at }: WantedThing, family: Family, kind: RoomKind): { readonly piece: PieceName; readonly with: readonly Companion[] } | null {
  const thing = thingOf(what);
  if (!thing || kind === 'stairs') return null;
  const picks = SPACES[kind].isOutside && thing.outside ? [thing.outside] : at === 'middle' && thing.inMiddle ? [thing.inMiddle] : thing.pieces;
  const pieces = picks.map(pick => namedIn(pick, family)).filter(name => name !== null);
  const asked = seats ?? USUAL[pieces[0]];
  if (!asked || !Object.hasOwn(SEATS, asked.what) || asked.count === 0 || !thing.hasSeats) return { piece: pieces[0], with: [] };
  const seat = SEATS[asked.what];
  const piece = pieces.find(table => roomAt(table, seat) >= asked.count) ?? pieces[pieces.length - 1];
  return { piece, with: seated(piece, seat, Math.min(asked.count, roomAt(piece, seat))) };
}

/** Not so for one from a later version. */
const thingOf = (what: string): ToldThing | null => (Object.hasOwn(THINGS, what) ? THINGS[what as keyof typeof THINGS] : null);

/** Where something that was told to be there goes, best first, and where it goes when there is no room there. What stands at the wall in the back is at an end of it for a corner. */
export function spotsOf({ what, at }: WantedThing): { readonly best: readonly Spot[]; readonly other: readonly Spot[] } {
  const own = thingOf(what)?.at ?? 'free';
  const isAtWall = own === 'wall' || own === 'end' || own === 'middle';
  const told: Readonly<Record<ThingSpot, Spot>> = { window: isAtWall ? 'wall' : 'window', wall: 'wall', corner: isAtWall ? 'end' : 'corner', middle: 'centre' };
  const best = [...new Set<Spot>([at && Object.hasOwn(told, at) ? told[at] : own, ...(isAtWall ? ['wall', 'end'] as const : [])])];
  const other = isAtWall ? ['corner', 'free'] as const : ['free', 'corner'] as const;
  return { best, other: other.filter(spot => !best.includes(spot)) };
}
