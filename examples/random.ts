import { vineyard } from './looks.ts';
// #region map
import { hexScene } from 'pixel-hexmap/draw';
import { CLIMATES, randomMap } from 'pixel-hexmap/random';

const { map, towns, rivers, roads } = randomMap({ ...CLIMATES.tropical, land: 'archipelago', seed: 'treasure' });
const scene = hexScene({ ...map, style: 'medieval' });
// #endregion

// #region biomes
import type { Biome } from 'pixel-hexmap/random';

const biomes: readonly Biome[] = [
  { look: 'mountain', height: [0.85, 1] },
  { look: 'beach', coast: true },
  { look: { kind: 'forest', density: 'dense' }, moisture: [0.6, 1] },
  { look: vineyard, temperature: [0.5, 1], height: [0, 0.7] },
  { look: 'grass' },
];
const foodOfBiome = [0, 1, 2, 5, 3];

const island = randomMap({ cols: 30, rows: 18, seed: 7, biomes }).map;
const foodAt = (cell: number) => {
  const look = island.cells[cell];
  if (look < biomes.length) return foodOfBiome[look];
  return island.looks[look] === 'farmland' ? 6 : 0;   // none on water, on roads and in towns
};
// #endregion

// #region world
import { sentenceOf, worldMap, type World } from 'pixel-hexmap/random';

const world: World = {
  sea: ['west'],
  ways: 'paved_near_cities',
  places: [
    { name: 'Harrowgate', at: { x: 0, y: 0 }, kind: 'city', walled: true },
    { name: 'Saltmouth', at: { x: -110, y: 20 }, kind: 'town', bySea: true },
    { name: 'High Pass', at: { x: 90, y: -20 }, kind: 'pass' },
  ],
  grounds: [
    { at: { x: 0, y: 70 }, radius: 50, height: 0.3, fields: 0.9 },
    { at: { x: 100, y: -20 }, radius: 40, height: 0.95 },
  ],
  rivers: [{ name: 'The Harrow', through: [{ x: 100, y: -20 }, { x: 0, y: 0 }], into: 'sea' }],
};
const realm = worldMap({ world, cellSize: 5 });
for (const problem of realm.problems) console.warn(sentenceOf(problem));
// #endregion

// #region grow
import { frameFor } from 'pixel-hexmap/random';

const wider: World = { ...world, places: [...world.places, { name: 'Northgate', at: { x: 20, y: -160 }, kind: 'town' }] };
const frames = [realm.frame, frameFor(wider, 5, realm.frame)];
const grown = worldMap({ world: wider, cellSize: 5, frame: frames });
frames[1] = grown.frame;   // the list to keep with the map
// #endregion

// #region closer
import { centerOf, type HexMap } from 'pixel-hexmap';
import { closerCells, closerTown, closerWorld } from 'pixel-hexmap/random';

const [harrowgate] = realm.places;
const near = closerWorld({
  map: realm.map,
  cellSize: 5,
  towns: [{
    cell: harrowgate,
    quarters: [
      { at: { x: 0, y: 0 }, look: 'city' },
      { at: { x: 0.7, y: 0.3 }, look: { kind: 'town', density: 'dense' } },
    ],
    grounds: [{ at: { x: -1.2, y: -0.9 }, size: 0.4, look: 'graveyard' }],
    buildings: [{ at: { x: 0.2, y: -0.4 } }],
  }],
});

// 66 × 54 cells around it, from an even row on: its rows stand as they do on the whole.
const { x, y } = near.closer(centerOf(realm.map, harrowgate));
const part = { west: Math.round(x) - 33, north: 2 * Math.round((y - 27) / 2), cols: 66, rows: 54 };
const { cells } = closerCells(near.job(part));
const city: HexMap = { cols: part.cols, rows: part.rows, cells, looks: near.looks };

const { buildings: [cathedral], gates, walk } = closerTown(near.townJob(0));
const way = walk(gates[0], cathedral!.at);   // { meters, cells }, or null where there is none
// #endregion

// #region quarters
const quartered = closerWorld({
  map: realm.map,
  cellSize: 5,
  towns: [{
    cell: harrowgate,
    across: 6,
    quarters: [
      { at: { x: 0, y: 0 }, kind: 'market' },
      { at: { x: -0.6, y: 0.2 }, kind: 'learning' },
      { at: { x: 0.6, y: 0.3 }, kind: 'harbour', by: 'river' },
    ],
  }],
});
// #endregion

// #region life
const lived = closerWorld({
  map: realm.map,
  cellSize: 5,
  towns: [{
    cell: harrowgate,
    across: 10,
    life: [
      { wealth: 0.3 },
      { at: { x: 0.5, y: -0.1 }, size: 0.6, wealth: -1, disorder: 1 },
    ],
    quarters: [
      { at: { x: -0.5, y: -0.4 }, size: 0.3, zone: 'campus' },
      { at: { x: 0, y: 0.5 }, size: 0.25, kind: 'harbour', by: 'river' },
    ],
  }],
});
// #endregion

// #region painting
const painted = closerWorld({
  map: realm.map,
  cellSize: 5,
  towns: [{
    cell: harrowgate,
    across: 6,
    spots: [{ at: { x: 0, y: 0 } }],
    painting: {
      west: -4,
      north: -2,
      looks: { g: 'grass', f: 'forest', w: 'lake', r: 'road', t: { kind: 'structure', building: 'temple' } },
      rows: [
        '.rrrrrr.',
        'rfggggfr',
        'rgwwtggr',
        'rfggggfr',
        '.rrrrrr.',
      ],
      places: { spots: [[0, 0]] },   // the temple
    },
  }],
});
// #endregion

// #region farther
import { fartherSource, type CellSource, type MapPart } from 'pixel-hexmap';

const source: CellSource = { cols: near.cols, rows: near.rows, looks: near.looks, cellsIn: asked => closerCells(near.job(asked)).cells };

/** `of`, with each part kept under a key that is another one when the cells are. */
function keeping(of: CellSource, keyOf: (asked: MapPart) => string): CellSource {
  const kept = new Map<string, Promise<ArrayLike<number>>>();
  const cellsIn = (asked: MapPart) => {
    const key = keyOf(asked);
    const known = kept.get(key);
    if (known) return known;
    const cells = Promise.resolve(of.cellsIn(asked));
    kept.set(key, cells);
    cells.catch(() => kept.delete(key));
    return cells;
  };
  return { ...of, cellsIn };
}

const keyNear = (asked: MapPart) => JSON.stringify(near.job(asked));
const five = fartherSource(keeping(source, keyNear), 5);   // 5 × 5 cells in each
const keyFive = (asked: MapPart) => JSON.stringify([5, asked, five.partsUnder(asked).map(keyNear)]);
const fifteen = fartherSource(keeping(five, keyFive), 3);   // 15 × 15 of the closest ones

// Harrowgate with the land around it.
const around = { west: Math.round(x / 5) - 20, north: 2 * Math.round(y / 10) - 16, cols: 40, rows: 32 };
const farOff: HexMap = { cols: 40, rows: 32, cells: await five.cellsIn(around), looks: five.looks };
// #endregion

export { biomes, cathedral, city, farOff, fifteen, foodAt, island, keyFive, lived, map, near, painted, part, quartered, realm, rivers, roads, scene, towns, way, world };
