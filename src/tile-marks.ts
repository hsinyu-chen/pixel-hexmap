import { cellsIn, centerIn, colIn, rowIn, type MapPart, type MapPoint } from './hex-layout.js';
import type { HexScene } from './hex-scene.js';
import type { StyleId } from './styles.js';
import type { Box } from './tile-box.js';
import type { Standing } from './tile-land.js';
import { BLACK } from './tile-pixels.js';
import { CELL_SIDE } from './tile-recipe.js';
import { drawSprite } from './tile-sprite.js';
import { recalled } from './tile-values.js';
import { townPicture } from './town-pictures.js';

/** How many columns and rows apart two cells of one town are at most, and from how many cells on it is a large one. */
const TOGETHER = 3;
const LARGE = 3;
/** From how many pixels on a town is a city that anybody sees: a picture over it would only hide its houses. */
const SEEN_BY_ITSELF = 64 ** 2;

/** How many pictures are kept: all there are. */
const KEPT_PICTURES = 100;

const pictureOf = recalled(KEPT_PICTURES, (key: string) => {
  const [size, style] = key.split(' ') as ['small' | 'large', StyleId];
  return drawSprite(townPicture(size, style), BLACK, CELL_SIDE);
});

/** The picture over a town. */
export interface Mark extends Standing {
  /** Which picture it is. */
  readonly key: string;
  /** What it is drawn in with its light, in cells. */
  readonly box: Box;
}

/** The pictures over the towns of `scene` but its great cities, each in the middle of one and as large in pixels from however far away, from north to south; none where they do not show, nor one that would cover a cell kept clear. */
export function marksOf(scene: Omit<HexScene, 'marks'>): readonly Mark[] {
  const { side, terrain, towns, view } = scene;
  if (!view.marks || towns.every(style => style === null)) return [];
  const isTown = (cell: number) => terrain[cell] >= 0 && towns[terrain[cell]] !== null;
  const seen = new Set<number>();
  const marks: Mark[] = [];
  for (let first = 0; first < terrain.length; first++) {
    if (!isTown(first) || seen.has(first)) continue;
    const cells = townFrom(scene, first, isTown, seen);
    const mark = cells.length * side ** 2 < SEEN_BY_ITSELF && markOver(scene, cells);
    if (mark) marks.push(mark);
  }
  return marks.sort((a, b) => a.foot - b.foot || a.x - b.x);
}

/** The cells of the town that `first` is in, which are `seen` from then on. */
function townFrom(part: MapPart, first: number, isTown: (cell: number) => boolean, seen: Set<number>): readonly number[] {
  const cells = [first];
  seen.add(first);
  for (const cell of cells) {
    const [col, row] = [colIn(part, cell), rowIn(part, cell)];
    for (const near of cellsIn(part, { west: col - TOGETHER, north: row - TOGETHER, east: col + TOGETHER, south: row + TOGETHER })) {
      if (!isTown(near) || seen.has(near)) continue;
      seen.add(near);
      cells.push(near);
    }
  }
  return cells;
}

/** The picture over the town in `cells`; null where it would cover a cell kept clear. */
function markOver(scene: Omit<HexScene, 'marks'>, cells: readonly number[]): Mark | null {
  const { side, terrain, towns, marked } = scene;
  const { x, y } = middleOf(cells.map(cell => centerIn(scene, cell)));
  const key = `${cells.length < LARGE ? 'small' : 'large'} ${towns[terrain[cells[0]]]!}`;
  const sprite = pictureOf(key);
  const { pixels, rim, light = pixels } = sprite;
  const [width, height] = [pixels.width, pixels.height].map(length => (length - 2 * rim) / side);
  // Its place is rounded to whole pixels.
  const [aside, up] = [light.width, light.height].map(length => (length / 2 + 1) / side);
  const covers = (cell: number) => {
    const at = centerIn(scene, cell);
    return Math.abs(at.x - x) < width / 2 + 1 / side && Math.abs(at.y - y) < height / 2 + 1 / side;
  };
  if (marked.size > 0 && cellsIn(scene, { west: x - aside - 1, north: y - up - 1, east: x + aside, south: y + up }).some(cell => marked.has(cell) && covers(cell))) return null;
  return { key, prop: { sprite, width, height }, x, foot: y + height / 2, box: { left: x - aside, top: y - up, right: x + aside, bottom: y + up } };
}

function middleOf(points: readonly MapPoint[]): MapPoint {
  const mean = (of: 'x' | 'y') => points.reduce((sum, point) => sum + point[of], 0) / points.length;
  return { x: mean('x'), y: mean('y') };
}
