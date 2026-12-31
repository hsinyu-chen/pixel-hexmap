import { FAR_VIEWS } from '../far-view.js';
import { colIn, numberIn, rowIn, type CellRect, type MapPart } from '../hex-layout.js';
import type { HexMap } from '../hex-map.js';
import { GROUND_ROOM, insideOf, scenesOf, scenesOfPart, terrainsOf, type HexScene } from '../hex-scene.js';
import { partOf, roomOf } from '../scene-part.js';
import { Land } from '../tile-land.js';
import { mapPainter } from '../tile-paint.js';
import { firstDifference } from './picture-compare.js';

/** The views that a map is drawn in, each with how many come before it. */
export const LEVELS = FAR_VIEWS.map((view, level) => ({ ...view, level }));

/** The part of `map` in `rect` as somebody has it who reads a map a part at a time. */
function readPart(map: HexMap, rect: CellRect, at: (typeof LEVELS)[number]): HexScene {
  const all = scenesOf(map)(at.side, at.view);
  const [west, north] = [Math.max(0, rect.west - GROUND_ROOM), Math.max(0, rect.north - GROUND_ROOM)];
  const part: MapPart = { west, north, cols: Math.min(map.cols - 1, rect.east + GROUND_ROOM) - west + 1, rows: Math.min(map.rows - 1, rect.south + GROUND_ROOM) - north + 1 };
  const cells = Int16Array.from({ length: part.cols * part.rows }, (_, cell) => map.cells[numberIn(all, colIn(part, cell), rowIn(part, cell))]);
  return partOf(scenesOfPart(part, cells, terrainsOf(map))(at.side, at.view), rect);
}

/** The blocks of `map` that are not painted from the parts around them as they are in all of the picture, with what shines there. */
export function otherBlocks(map: HexMap, at: (typeof LEVELS)[number]): readonly string[] {
  const block = 9;
  const whole = scenesOf(map)(at.side, at.view);
  const paintAll = mapPainter(new Land(whole));
  const room = roomOf(whole);
  const others: string[] = [];
  for (let north = 0; north < map.rows; north += block) for (let west = 0; west < map.cols; west += block) {
    const box = insideOf({ left: west * at.side, top: north * at.side, right: (west + block) * at.side, bottom: (north + block) * at.side }, whole);
    if (box.left >= box.right || box.top >= box.bottom) continue;
    const rect = { west: west - room, north: north - room, east: west + block + room, south: north + block + room };
    const expected = paintAll(box);
    for (const [name, scene] of [['cut', partOf(whole, rect)], ['read', readPart(map, rect, at)]] as const) {
      const own = mapPainter(new Land(scene))(box);
      const lights = [own.lights, expected.lights].map(some => (some?.data.some(value => value > 0) ? some : null));
      const isLitAlike = lights[0] && lights[1] ? firstDifference(lights[0], lights[1]) === null : lights[0] === lights[1];
      if (firstDifference(own.picture, expected.picture) !== null || !isLitAlike) others.push(`${name} ${west},${north}`);
    }
  }
  return others;
}
