import type { Pixels } from '../tile-pixels.js';
import { AROUNDS, groundOf } from './arounds.js';
import { FloorPainter, type FloorMarks } from './floor-painter.js';
import type { HousePlan } from './house-plan.js';
import { floorByWell } from './reach.js';
import { ROOM_LOOKS } from './room-looks.js';
import { SPACES } from './spaces.js';
import { JOKES } from './wall-jokes.js';

export interface FloorPicture {
  readonly pixels: Pixels;
  /** What shines of it, in its own colours, and nothing elsewhere: for {@link FloorLights}. */
  readonly lights: Pixels;
  /** Where the upper left corner of the picture is in the plan. */
  readonly west: number;
  readonly north: number;
}

/** Draws a floor of a house with some ground around it, a pixel for each of its plan: enlarge it by whole numbers and without smoothing. */
export function drawFloor(plan: HousePlan, floor: number, marks: FloorMarks = {}): FloorPicture {
  const levels = plan.floors.map(one => one.floor);
  const found = plan.floors.find(one => one.floor === floor);
  if (!found) throw new Error(`${String(floor)}: The house has no such floor; there are ${levels.join(', ')}.`);
  if (marks.around !== undefined && !AROUNDS.includes(marks.around)) throw new Error(`"${String(marks.around)}": Nothing of this name can be around a house; there are ${AROUNDS.join(', ')}.`);
  // A way out of a room of which nothing shows is not seen from outside either.
  const doors = found.doors.filter(({ between: [a], exit }) => exit === undefined || !marks.hidden?.includes(found.rooms[a].id ?? ''));
  const look = ROOM_LOOKS[plan.style];
  const roofed = plan.floors.flatMap(one => (one.floor >= 0 && one.floor < floor ? one.rooms.filter(({ kind }) => !SPACES[kind].isOutside) : []));
  const { pixels, lights, west, north } = new FloorPainter({ ...found, doors }, look, JOKES[plan.style], `${plan.seed} jokes ${floor}`, { isUnder: floor < 0, ground: groundOf(look, floor < 0, marks.around), roofed, isUp: !!floorByWell(plan.floors, floor, 'above'), isDown: !!floorByWell(plan.floors, floor, 'under') }).painted(marks);
  return { pixels, lights, west, north };
}
