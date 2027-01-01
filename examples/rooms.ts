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

// #region kept
import { readHousePlan } from 'pixel-hexmap/rooms';

const kept = JSON.stringify(larger);
const again = readHousePlan(JSON.parse(kept));   // null where it is no plan
// #endregion

export { again, diner, inn, larger, missing, moved, pixels };
