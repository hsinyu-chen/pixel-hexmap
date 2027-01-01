import type { RoomKind } from '../room-kinds.js';
import type { PieceName } from './pieces.js';

/** Which pieces the rooms of a style have where there are several: those of an old house, low ones on the floor, those of an old house with engines, those with a plug, or those of a ship among the stars. */
export type Family = 'old' | 'low' | 'steam' | 'modern' | 'space';
/** A piece, for each family its own; one that is left out has that of an old house, and null has none. */
export type Pick = PieceName | { readonly old: PieceName | null } & Partial<Readonly<Record<Family, PieceName | null>>>;

/** Where a piece goes: to the north wall, somewhere, at an end or in the middle; before the piece that came last; in a corner in the south; somewhere on the floor; in rows on all of it; in line with the gate, as one drives in; in the middle of the floor; or by an outside wall. */
/** What a pick is in a family; null where that has none. */
export function namedIn(pick: Pick, family: Family): PieceName | null {
  if (typeof pick === 'string') return pick;
  const own = pick[family];
  return own === undefined ? pick.old : own;
}

export type Spot = 'wall' | 'end' | 'middle' | 'before' | 'corner' | 'free' | 'rows' | 'gate' | 'centre' | 'window';

/** What goes with a piece, by how far its left side and its foot are from those of the piece. */
export type Companion = readonly [piece: Pick, x: number, y: number];

export interface Furnishing {
  readonly piece: Pick;
  readonly at: Spot;
  readonly times?: number;
  readonly with?: readonly Companion[];
  /** How much of the floor is for one, from 1 on, for what there is the more of the larger the room is. */
  readonly each?: number;
}

/** The sides of a room. */
export type Side = 'north' | 'east' | 'south' | 'west';
/** What one drives, by the side that it faces: each is named by the one that faces south. */
export const TURNED: Partial<Readonly<Record<PieceName, Readonly<Record<Side, PieceName>>>>> = {
  cartAlong: { north: 'cartAlong', east: 'cart', south: 'cartAlong', west: 'cart' },
  car: { north: 'carBack', east: 'carEast', south: 'car', west: 'carWest' },
  rover: { north: 'roverBack', east: 'roverEast', south: 'rover', west: 'roverWest' },
};

const SEAT: Pick = { old: 'stool', modern: 'chair', space: 'stool' };
const AROUND: readonly Companion[] = [['stool', -11, -5], ['stool', 25, -4], ['stool', 7, -16], ['stool', 6, 9]];
const ON_CUSHIONS: readonly Companion[] = [['cushion', -13, -2], ['cushion', 28, -2], ['cushion', 8, -16], ['cushion', 8, 10]];
const BENCHES: readonly Companion[] = [['bench', 4, -15], ['bench', 4, 7]];
const DINERS: readonly Companion[] = [['chair', 3, -12], ['chair', 18, -12], ['chairBack', 3, 12], ['chairBack', 18, 12]];
const WRITER: readonly Companion[] = [[{ old: 'chairBack', low: 'cushion', modern: 'swivel', space: 'swivel' }, 11, 13]];
/** A stand beside the pillow, by how wide the bed of each family is. */
const SLEEPER: readonly Companion[] = [[{ old: 'stand', low: null, modern: null, space: null }, 20, -24], [{ old: null, low: 'stand' }, 38, -23], [{ old: null, modern: 'stand' }, 34, -25]];

/** A table with its seats; the seats of another family are left out. */
function tables(times: number, each: number): readonly Furnishing[] {
  return [
    { piece: { old: 'longTable', low: null, modern: null, space: null }, at: 'free', with: BENCHES },
    { piece: { old: 'roundTable', low: null, space: 'roundTable' }, at: 'free', times, each, with: AROUND },
    { piece: { old: null, low: 'teaTable' }, at: 'free', times: times + 1, each, with: ON_CUSHIONS },
  ];
}

/** What is in each kind of room, the things that tell most of what it is for first. */
export const FURNISHINGS: Readonly<Record<RoomKind, readonly Furnishing[]>> = {
  hall: [
    { piece: { old: 'hearth', low: 'screen', modern: 'till', space: 'screens' }, at: 'middle' },
    { piece: { old: null, modern: 'lowTable', space: 'lowTable' }, at: 'free', with: [['rug', -10, 8], ['sofa', -9, 24], ['armchair', -34, 4]] },
    ...tables(2, 6500),
    { piece: { old: 'rug', modern: null, space: null }, at: 'free' },
    { piece: { old: 'barrel', low: 'vase', modern: 'plant', space: 'growing' }, at: 'corner', times: 2 },
    { piece: { old: 'plant', modern: null, space: null }, at: 'corner' },
  ],
  living: [
    { piece: { old: 'hearth', low: 'cabinet', modern: 'television', space: 'screens' }, at: 'middle' },
    { piece: { old: null, low: 'teaTable' }, at: 'free', with: ON_CUSHIONS },
    { piece: { old: 'lowTable', low: null }, at: 'free', with: [['rug', -10, 8], ['sofa', -9, 24], ['armchair', -34, 4]] },
    { piece: { old: 'bookcase', low: 'screen', space: 'locker' }, at: 'wall' },
    { piece: { old: 'plant', space: 'growing' }, at: 'end' },
    { piece: { old: 'chest', low: 'vase', modern: 'plant', space: null }, at: 'corner' },
  ],
  shop: [
    { piece: 'shelf', at: 'end' },
    { piece: 'till', at: 'before' },
    { piece: 'shelf', at: 'wall', times: 2 },
    { piece: 'wares', at: 'free', times: 3, each: 3600 },
    { piece: { old: 'crate', modern: 'box', space: 'box' }, at: 'corner', times: 2 },
    { piece: { old: 'barrel', low: 'vase', modern: 'plant', space: null }, at: 'corner' },
  ],
  bar: [
    { piece: 'shelf', at: 'end' },
    { piece: 'bar', at: 'before', with: [['stool', 6, 11], ['stool', 21, 12], ['stool', 36, 11]] },
    { piece: { old: 'kegs', low: 'shelf', modern: 'fridge', space: 'fridge' }, at: 'wall' },
    ...tables(2, 5200),
    { piece: { old: null, modern: 'roundTable' }, at: 'free', times: 2, each: 5200, with: AROUND },
    { piece: { old: 'barrel', modern: 'plant', space: 'box' }, at: 'corner', times: 2 },
  ],
  courtyard: [
    { piece: { old: 'well', modern: 'tree', space: 'growing' }, at: 'free' },
    { piece: { old: 'tree', space: 'growing' }, at: 'free', times: 2, each: 6000 },
    { piece: { old: 'bench', low: 'stoneLamp' }, at: 'free', times: 2 },
    { piece: 'planter', at: 'wall', times: 2 },
  ],
  corridor: [{ piece: { old: 'runner', space: null }, at: 'free' }, { piece: { old: 'stand', low: 'vase', modern: 'bench', space: 'locker' }, at: 'wall' }, { piece: { old: 'plant', space: 'box' }, at: 'end' }],
  stairs: [],
  entrance: [{ piece: { old: 'wardrobe', low: 'cabinet', space: 'locker' }, at: 'wall' }, { piece: { old: 'plant', space: null }, at: 'end' }, { piece: { old: 'chest', low: 'vase', modern: null, space: 'box' }, at: 'corner' }],
  dining: [
    { piece: { old: 'longTable', low: 'teaTable', modern: null, space: null }, at: 'free', with: BENCHES },
    { piece: { old: null, modern: 'diningTable', space: 'diningTable' }, at: 'free', with: DINERS },
    { piece: 'cabinet', at: 'wall' },
    { piece: { old: 'candles', modern: 'lamp', space: 'growing' }, at: 'end' },
    { piece: { old: 'plant', space: null }, at: 'corner' },
  ],
  kitchen: [
    { piece: { old: 'stove', modern: 'range', space: 'range' }, at: 'end' },
    { piece: { old: 'shelf', modern: 'fridge', space: 'fridge' }, at: 'wall' },
    { piece: { old: 'worktop', modern: null, space: null }, at: 'free' },
    { piece: { old: null, modern: 'diningTable' }, at: 'free', with: DINERS },
    { piece: { old: 'sack', modern: null, space: 'box' }, at: 'corner', times: 2 },
    { piece: { old: 'barrel', modern: 'plant', space: null }, at: 'corner' },
    { piece: { old: 'crate', modern: null, space: null }, at: 'corner' },
  ],
  machines: [
    { piece: { old: null, space: 'core' }, at: 'free' },
    { piece: { old: 'stove', steam: 'boiler', modern: 'rack', space: 'console' }, at: 'end' },
    { piece: { old: null, steam: 'generator', modern: 'generator' }, at: 'free', times: 2, each: 5000 },
    { piece: { old: 'shelf', steam: 'tanks', modern: 'rack', space: 'rack' }, at: 'wall', times: 2 },
    { piece: { old: 'workbench', modern: 'console', space: 'tanks' }, at: 'wall' },
    { piece: { old: 'barrel', modern: 'box', space: 'box' }, at: 'corner', times: 2 },
    { piece: { old: 'sack', modern: null, space: null }, at: 'corner', times: 2 },
  ],
  control: [
    { piece: { old: 'weapons', steam: 'board', modern: 'screens', space: 'screens' }, at: 'middle' },
    { piece: { old: 'desk', modern: 'console', space: 'console' }, at: 'free', times: 2, each: 3500, with: [[{ old: 'chairBack', modern: 'swivel', space: 'swivel' }, 13, 13]] },
    { piece: { old: 'bookcase', modern: 'rack', space: 'rack' }, at: 'end', times: 2 },
    { piece: { old: 'chest', modern: 'plant', space: 'box' }, at: 'corner' },
  ],
  library: [
    { piece: 'bookcase', at: 'wall', times: 5 },
    { piece: 'bookcase', at: 'rows', times: 3 },
    { piece: { old: 'desk', low: 'teaTable' }, at: 'free', with: [[{ old: 'chairBack', low: 'cushion' }, 11, 12]] },
    { piece: { old: 'lectern', modern: 'armchair' }, at: 'corner' },
    { piece: 'plant', at: 'corner' },
  ],
  classroom: [{ piece: 'board', at: 'middle' }, { piece: 'lectern', at: 'end' }, { piece: 'schoolDesk', at: 'rows', times: 16, with: [['stool', 4, 8]] }, { piece: 'bookcase', at: 'end' }, { piece: 'plant', at: 'corner' }],
  workshop: [
    { piece: { old: 'forge', modern: 'workbench', space: 'workbench' }, at: 'end' },
    { piece: { old: 'anvil', modern: 'generator', space: 'generator' }, at: 'free' },
    { piece: { old: 'workbench', modern: 'locker', space: 'rack' }, at: 'wall' },
    { piece: { old: 'weapons', low: 'shelf', modern: 'shelf', space: 'tanks' }, at: 'wall' },
    { piece: 'workbench', at: 'free' },
    { piece: { old: 'crate', modern: 'box', space: 'box' }, at: 'corner', times: 2 },
    { piece: { old: 'barrel', space: null }, at: 'corner', times: 2 },
  ],
  garage: [
    { piece: { old: 'cartAlong', modern: 'car', space: 'rover' }, at: 'gate' },
    { piece: 'workbench', at: 'end' },
    { piece: { old: 'shelf', modern: 'locker', space: 'tanks' }, at: 'wall' },
    { piece: { old: 'barrel', modern: 'box', space: 'box' }, at: 'corner', times: 3 },
  ],
  shrine: [
    { piece: 'altar', at: 'middle' },
    { piece: { old: 'candles', modern: 'vase', space: 'growing' }, at: 'wall', times: 2 },
    { piece: { old: 'statue', modern: 'plant', space: null }, at: 'end' },
    { piece: { old: null, low: 'burner' }, at: 'free', with: [-15, 2, 19].map(x => ['cushion', x, 17] as const) },
    { piece: { old: 'bench', low: null }, at: 'rows', times: 4 },
  ],
  infirmary: [
    { piece: { old: 'cot', space: 'cot' }, at: 'wall', times: 4, with: [['stand', 20, -24]] },
    { piece: { old: 'washstand', modern: 'basin', space: 'basin' }, at: 'wall' },
    { piece: { old: 'cabinet', modern: 'locker', space: 'locker' }, at: 'wall' },
    { piece: { old: 'desk', modern: 'computer', space: 'computer' }, at: 'free', with: WRITER },
    { piece: 'plant', at: 'corner' },
  ],
  laboratory: [
    { piece: 'labBench', at: 'end' },
    { piece: { old: 'shelf', modern: 'rack', space: 'rack' }, at: 'wall', times: 2 },
    { piece: 'labBench', at: 'free', times: 2, each: 4200, with: [['stool', 16, 10]] },
    { piece: { old: 'bookcase', modern: 'fridge', space: 'tanks' }, at: 'wall' },
    { piece: { old: 'barrel', modern: 'box', space: 'growing' }, at: 'corner' },
  ],
  meeting: [
    { piece: { old: null, modern: 'screens', space: 'screens' }, at: 'middle' },
    { piece: 'meetingTable', at: 'free', with: [4, 22, 40].flatMap(x => [[{ old: 'chair', low: 'cushion' }, x, -16], [{ old: 'chairBack', low: 'cushion' }, x, 12]] as const) },
    { piece: { old: 'bookcase', modern: 'plant', space: null }, at: 'end' },
    { piece: { old: 'candles', modern: 'plant', space: 'growing' }, at: 'end' },
  ],
  dormitory: [
    { piece: { old: 'bed', low: 'mat', space: 'bunk' }, at: 'wall', times: 6 },
    { piece: { old: 'chest', space: 'box' }, at: 'corner', times: 3 },
    { piece: { old: 'roundTable', low: 'teaTable' }, at: 'free', with: [['stool', -11, -5], ['stool', 25, -4]] },
    { piece: { old: 'wardrobe', space: 'locker' }, at: 'wall' },
  ],
  office: [
    { piece: { old: 'desk', modern: 'computer', space: 'computer' }, at: 'free', with: [[{ old: 'chair', low: 'stool' }, 11, -12], [{ old: 'chairBack', low: 'stool' }, 11, 13]] },
    { piece: { old: 'bookcase', modern: 'locker', space: 'locker' }, at: 'wall', times: 2 },
    { piece: { old: 'chest', modern: 'plant', space: 'growing' }, at: 'corner' },
    { piece: { old: 'lamp', low: 'vase' }, at: 'end' },
  ],
  study: [
    { piece: { old: 'desk', modern: 'computer', space: 'computer' }, at: 'end', with: WRITER },
    { piece: 'bookcase', at: 'wall', times: 2 },
    { piece: { old: 'armchair', low: 'vase' }, at: 'corner' },
    { piece: { old: 'rug', space: null }, at: 'free' },
    { piece: 'plant', at: 'corner' },
  ],
  bedroom: [
    { piece: { old: 'bed', low: 'canopyBed', modern: 'wideBed', space: 'bunk' }, at: 'end', with: SLEEPER },
    { piece: { old: 'wardrobe', low: 'cabinet', space: 'locker' }, at: 'wall' },
    { piece: { old: 'washstand', modern: null, space: 'computer' }, at: 'wall' },
    { piece: { old: 'chest', modern: 'plant', space: 'box' }, at: 'corner' },
    { piece: { old: 'rug', space: null }, at: 'free' },
    { piece: { old: 'stool', low: 'vase', modern: 'armchair', space: 'growing' }, at: 'corner' },
  ],
  room: [
    { piece: { old: 'roundTable', low: 'teaTable' }, at: 'free', with: [[SEAT, -12, -4], [SEAT, 25, -4]] },
    { piece: { old: 'shelf', space: 'locker' }, at: 'wall' },
    { piece: { old: 'chest', space: 'box' }, at: 'corner', times: 2 },
    { piece: { old: 'plant', space: 'growing' }, at: 'end' },
  ],
  armoury: [{ piece: 'weapons', at: 'wall', times: 2 }, { piece: { old: 'armour', modern: 'locker', space: 'suit' }, at: 'wall', times: 3 }, { piece: { old: 'crate', modern: 'box', space: 'box' }, at: 'corner', times: 3 }, { piece: 'chest', at: 'corner', times: 2 }, { piece: 'workbench', at: 'free' }],
  bathroom: [
    { piece: { old: 'woodTub', modern: 'tub', space: 'tub' }, at: 'end' },
    { piece: { old: 'washstand', modern: 'basin', space: 'basin' }, at: 'end' },
    { piece: { old: 'bench', low: 'screen', modern: 'toilet', space: 'toilet' }, at: 'wall' },
    { piece: { old: 'barrel', low: 'vase', modern: 'washer', space: null }, at: 'corner' },
  ],
  cell: [{ piece: { old: 'plankBed', low: 'mat' }, at: 'end' }, { piece: { old: 'stool', modern: 'toilet', space: 'toilet' }, at: 'corner' }],
  storage: [
    { piece: { old: 'shelf', space: 'tanks' }, at: 'end', times: 2 },
    { piece: { old: 'crate', modern: 'box', space: 'box' }, at: 'corner', times: 4 },
    { piece: { old: 'barrel', space: 'box' }, at: 'corner', times: 3 },
    { piece: { old: 'sack', modern: 'crate', space: null }, at: 'corner', times: 3 },
  ],
  vault: [{ piece: 'safe', at: 'wall', times: 3 }, { piece: 'coins', at: 'corner', times: 3 }, { piece: { old: 'chest', modern: 'safe', space: 'safe' }, at: 'corner', times: 3 }],
  airlock: [{ piece: { old: 'armour', steam: 'suit', modern: 'suit', space: 'suit' }, at: 'wall', times: 2 }, { piece: { old: 'bench', steam: 'tanks', modern: 'tanks', space: 'tanks' }, at: 'wall' }, { piece: { old: 'crate', modern: 'box', space: 'box' }, at: 'corner' }],
  balcony: [{ piece: 'planter', at: 'end' }, { piece: { old: 'bench', modern: 'laundry', space: 'growing' }, at: 'wall' }, { piece: { old: null, modern: 'deckChair' }, at: 'free' }, { piece: 'plant', at: 'corner' }],
};
