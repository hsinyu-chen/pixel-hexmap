/** What stands in rooms: how wide each is, how much of the floor it takes from front to back, and how far it is seen above that, in pixels. Plans that are kept have the names, and the room that was for each: a size does not change. */
export const PIECES = {
  // To sleep in.
  bed: [18, 31, 13], wideBed: [32, 32, 13], canopyBed: [36, 30, 27], bunk: [34, 15, 19], cot: [18, 30, 14], mat: [16, 27, 2], plankBed: [28, 13, 7],
  // To keep things in.
  stand: [11, 7, 12], chest: [17, 8, 7], wardrobe: [22, 5, 26], cabinet: [26, 6, 21], shelf: [30, 4, 24], bookcase: [30, 4, 24], locker: [21, 5, 24], weapons: [32, 4, 22], armour: [13, 6, 23], safe: [17, 9, 16],
  crate: [14, 8, 9], box: [18, 9, 9], barrel: [13, 9, 13], sack: [11, 7, 7], kegs: [47, 5, 14], tanks: [27, 4, 18], coins: [18, 9, 5],
  // To sit on.
  stool: [9, 7, 4], chair: [11, 8, 13], chairBack: [11, 8, 7], chairEast: [10, 8, 9], chairWest: [10, 8, 9], cushion: [11, 8, 1], bench: [34, 4, 4], sofa: [46, 12, 15], sofaBack: [46, 12, 8], cornerSofa: [60, 34, 15], armchair: [20, 10, 14], armchairBack: [20, 10, 8], swivel: [13, 9, 4], deckChair: [13, 18, 4],
  // Tables.
  roundTable: [23, 15, 8], longTable: [42, 13, 7], diningTable: [32, 16, 7], lowTable: [28, 11, 5], teaTable: [26, 14, 5], meetingTable: [56, 20, 7], banquetTable: [92, 16, 7], desk: [34, 12, 11], computer: [34, 12, 18], schoolDesk: [18, 9, 8], lectern: [13, 6, 12],
  // To cook, to serve and to wash.
  hearth: [38, 7, 21], firepit: [28, 18, 3], stove: [34, 12, 13], range: [46, 11, 13], worktop: [36, 13, 8], fridge: [17, 9, 25], bar: [52, 9, 13], till: [44, 10, 16], wares: [34, 9, 14],
  tub: [20, 32, 7], woodTub: [25, 17, 9], toilet: [13, 15, 8], basin: [16, 8, 27], washstand: [14, 8, 9], washer: [16, 9, 15],
  // To work with.
  console: [40, 9, 24], rack: [16, 6, 26], core: [31, 19, 23], boiler: [34, 14, 36], generator: [36, 14, 14], forge: [34, 12, 23], anvil: [15, 7, 9], workbench: [36, 12, 9], labBench: [42, 11, 12], board: [54, 2, 18], screens: [56, 3, 20], suit: [16, 5, 25], growing: [24, 9, 18], television: [42, 8, 24], projector: [27, 16, 24], crystal: [17, 10, 24],
  // For guests, for gods and for the eye.
  rug: [48, 26, 0], runner: [72, 16, 0], plant: [15, 5, 19], vase: [9, 6, 14], screen: [36, 3, 21], altar: [36, 11, 14], statue: [15, 9, 28], candles: [11, 5, 14], burner: [15, 9, 12], lamp: [9, 6, 21],
  // To climb: from the one into the other, and so both at the same place of their floors.
  stairsUp: [26, 18, 14], stairsDown: [26, 18, 0],
  // To get out of the house by.
  hatch: [26, 18, 0], tunnel: [24, 1, 20],
  // Outside, and what one drives.
  well: [25, 15, 20], tree: [13, 8, 38], planter: [30, 6, 8], laundry: [35, 3, 21], stoneLamp: [11, 7, 15], cart: [34, 20, 6], cartAlong: [25, 36, 5],
  car: [34, 44, 6], carBack: [34, 44, 6], carEast: [52, 22, 13], carWest: [52, 22, 13], rover: [36, 30, 6], roverBack: [36, 30, 6], roverEast: [42, 22, 11], roverWest: [42, 22, 11],
} as const satisfies Readonly<Record<string, readonly [width: number, deep: number, above: number]>>;
export type PieceName = keyof typeof PIECES;

export function isPieceName(name: string): name is PieceName {
  return Object.hasOwn(PIECES, name);
}

/** How many numbers the looks of things have: as many as 3, 4 and 5 go into. */
export const LOOKS = 60;
