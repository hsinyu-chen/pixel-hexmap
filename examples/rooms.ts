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

export { inn, larger, moved, pixels };
