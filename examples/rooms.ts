// #region house
import { drawFloor, housePlan, type HouseRoom } from 'pixel-hexmap/rooms';

const rooms: readonly HouseRoom[] = [
  { id: 'Taproom', kind: 'hall' },
  { id: 'Counter', kind: 'bar' },
  { id: 'Kitchen', kind: 'kitchen' },
  { id: 'Blue room', kind: 'bedroom', floor: 1 },
  { id: 'Red room', kind: 'bedroom', floor: 1 },
  { id: 'Cellar', kind: 'storage', floor: -1 },
];
const inn = housePlan({ rooms, style: 'medieval', seed: 5 });
const { pixels } = drawFloor(inn, 0);
// #endregion

// #region grows
const larger = housePlan({ rooms: [...rooms, { id: 'Pantry', kind: 'storage' }], before: inn });
// #endregion

// #region moves
import { moveRoom } from 'pixel-hexmap/rooms';

const pantry = larger.floors.flatMap(floor => floor.rooms).find(({ id }) => id === 'Pantry')!;
const moved = moveRoom(larger, 'Pantry', { x: pantry.x + 160, y: pantry.y });
// #endregion

// #region things
import { missingIn } from 'pixel-hexmap/rooms';

const diner = housePlan({
  rooms: [
    {
      id: 'Dining room', kind: 'dining', things: [
        { what: 'table', count: 3, seats: { what: 'chair', count: 4 } },
        { what: 'table', seats: { what: 'sofa', count: 2 }, at: 'window' },
        { what: 'counter', seats: { what: 'stool', count: 3 } },
        { what: 'screen' },
        { what: 'plant', count: 2 },
      ],
    },
    { id: 'Kitchen', kind: 'kitchen' },
  ],
  style: 'modern',
});
const missing = diner.floors[0].rooms.flatMap(missingIn);   // empty: there is room for all of it
// #endregion

// #region places
const manor = housePlan({
  rooms: [
    { id: 'Hall', kind: 'hall', size: 120, side: 'front' },
    { id: 'Kitchen', kind: 'kitchen', side: 'back' },
    { id: 'Pantry', kind: 'storage', beside: 'Kitchen', side: 'right' },
    { id: 'Library', kind: 'library', side: 'left' },
    { id: 'Bedroom', kind: 'bedroom', floor: 1 },
  ],
  seed: 1,
});
const upstairs = drawFloor(manor, 1, { around: 'street' });
// #endregion

// #region joins
import { missingWays } from 'pixel-hexmap/rooms';

const lair = housePlan({
  rooms: [
    { id: 'Shop', kind: 'shop' },
    { id: 'Workshop', kind: 'workshop', joins: [{ to: 'Shop', by: 'arch' }] },
    { id: 'Office', kind: 'office', joins: [{ to: 'Shop', by: 'door' }, { to: 'Hideout', by: 'stairs' }] },
    { id: 'Bedroom', kind: 'bedroom', inside: 'Office' },
    { id: 'Hideout', kind: 'meeting', floor: -1 },
    { id: 'Strongroom', kind: 'vault', floor: -1, joins: [{ to: 'Hideout', by: 'heavy_door' }] },
  ],
  seed: 2,
});
const apart = missingWays(lair);   // empty: each pair has its way
// #endregion

// #region exits
import { exitAt } from 'pixel-hexmap/rooms';

const tavern = housePlan({
  rooms: [
    { id: 'Taproom', kind: 'bar' },
    { id: 'Kitchen', kind: 'kitchen', exits: [{ to: 'alley', by: 'door' }] },
    { id: 'Cellar', kind: 'storage', floor: -1, joins: [{ to: 'Kitchen', by: 'stairs' }], exits: [{ to: 'old mill', by: 'tunnel' }, { to: 'sewers', by: 'stairs' }] },
  ],
  seed: 3,
});
const found = exitAt(tavern.floors[0], { x: 70, y: 10 });   // the way out at a point: { room: 'Cellar', to: 'old mill' }, or null
// #endregion

// #region kept
import { readHousePlan } from 'pixel-hexmap/rooms';

const kept = JSON.stringify(larger);
const again = readHousePlan(JSON.parse(kept));   // null where it is no plan
// #endregion

export { again, apart, diner, found, inn, lair, larger, manor, missing, moved, pixels, tavern, upstairs };
