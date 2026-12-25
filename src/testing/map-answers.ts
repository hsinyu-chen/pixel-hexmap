/** Answers of Gemma 4 26B for maps of 32 × 20 cells, with the names of the terrains that the prompt has. */

/** 「一條大河從北邊的雪山往南流,穿過森林,流進南邊的海。河口有一座有城牆的港口城。」 */
export const RIVER_ANSWER = {
  plan: 'A large river flows from the snowy mountains in the north through a central forest down to the southern sea. A walled port city is situated at the river mouth where it meets the ocean.',
  style: 'medieval',
  base: 'grass',
  things: [
    { what: 'snowy mountains', terrain: 'mountain', shape: 'area', points: [{ x: 0, y: 0 }, { x: 12, y: 0 }, { x: 10, y: 5 }, { x: 0, y: 5 }] },
    { what: 'the great river', terrain: 'river', shape: 'path', points: [{ x: 6, y: 0 }, { x: 7, y: 8 }, { x: 15, y: 14 }, { x: 18, y: 19 }] },
    { what: 'ancient forest', terrain: 'forest', shape: 'area', points: [{ x: 5, y: 7 }, { x: 20, y: 7 }, { x: 22, y: 13 }, { x: 4, y: 13 }] },
    { what: 'the southern sea', terrain: 'sea', shape: 'area', points: [{ x: 0, y: 17 }, { x: 31, y: 17 }, { x: 31, y: 19 }, { x: 0, y: 19 }] },
    { what: 'port city', terrain: 'town', shape: 'area', points: [{ x: 15, y: 15 }, { x: 21, y: 15 }, { x: 21, y: 18 }, { x: 15, y: 18 }] },
    { what: 'city walls', terrain: 'wall', shape: 'ring', points: [{ x: 15, y: 15 }, { x: 21, y: 15 }, { x: 21, y: 18 }, { x: 15, y: 18 }] },
    { what: 'harbor gate', terrain: 'gate', shape: 'spot', points: [{ x: 18, y: 18 }] },
  ],
};

/** “A snowy plain with a lone castle in the north-east corner. A road runs from the castle to a small town in the south-west.” */
export const CASTLE_ANSWER = {
  plan: 'The map is a vast snowy expanse. A large stone castle sits in the far north-east, connected by a winding road that travels diagonally across the snow to a small town located in the south-west.',
  style: 'medieval',
  base: 'tundra',
  things: [
    { what: 'lone castle', terrain: 'structure', shape: 'area', points: [{ x: 27, y: 0 }, { x: 31, y: 0 }, { x: 31, y: 5 }, { x: 27, y: 5 }] },
    { what: 'small town', terrain: 'town', shape: 'area', points: [{ x: 2, y: 14 }, { x: 7, y: 14 }, { x: 7, y: 19 }, { x: 2, y: 19 }] },
    { what: 'winding road', terrain: 'road', shape: 'path', points: [{ x: 27, y: 5 }, { x: 18, y: 10 }, { x: 10, y: 14 }, { x: 7, y: 14 }] },
  ],
};

/** 「一道東西向的長城橫過整張地圖,只有中間一座城門。城牆北邊是雪原,南邊是農田和村莊。」 */
export const WALL_ANSWER = {
  plan: 'A long wall runs east-to-west across the middle of the map at y=10. To the north lies a vast snowy expanse, and to the south are fertile farmlands containing several villages.',
  style: 'medieval',
  base: 'tundra',
  things: [
    { what: 'The Great Wall', terrain: 'wall', shape: 'path', points: [{ x: 0, y: 10 }, { x: 31, y: 10 }] },
    { what: 'Central Gate', terrain: 'gate', shape: 'spot', points: [{ x: 15, y: 10 }] },
    { what: 'Northern Snowfields', terrain: 'tundra', shape: 'area', points: [{ x: 0, y: 0 }, { x: 31, y: 0 }, { x: 31, y: 9 }, { x: 0, y: 9 }] },
    { what: 'Southern Farmlands', terrain: 'farmland', shape: 'area', points: [{ x: 0, y: 11 }, { x: 31, y: 11 }, { x: 31, y: 19 }, { x: 0, y: 19 }] },
    { what: 'Southern Village', terrain: 'town', shape: 'area', points: [{ x: 5, y: 14 }, { x: 10, y: 14 }, { x: 10, y: 17 }, { x: 5, y: 17 }] },
    { what: 'Eastern Hamlet', terrain: 'town', shape: 'area', points: [{ x: 22, y: 13 }, { x: 27, y: 13 }, { x: 27, y: 16 }, { x: 22, y: 16 }] },
    { what: 'Main Road', terrain: 'road', shape: 'path', points: [{ x: 15, y: 10 }, { x: 15, y: 19 }] },
  ],
};
