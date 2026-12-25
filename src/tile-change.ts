import { CELL_REACH } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { Land } from './tile-land.js';
import { boxOf, type CellBox, type Grown, type Relief } from './tile-relief.js';
import { pictureSize, wholeBox, type PixelBox, type TileScene } from './tile-scene.js';

/** How far past its row and its column, counted from 0, a cell changes the ground, in cells: its border blends into the cells around it. */
const GROUND_REACH = { before: 1, after: 2.5 };
/** How many cells off a cell that is another terrain than it was changes how a band runs, on a map that has any: where it goes under another, where it ends and which way it bends each go by the cells one further along. */
const BAND_REACH = 6;

/** A rectangle of cells by their columns and rows, counted from 0, `east` and `south` the last. */
interface CellRect {
  readonly west: number;
  readonly north: number;
  readonly east: number;
  readonly south: number;
}

/** Finds the part of the picture of `next`, in whole pixels, that differs from the picture of `before`, null for none; a step at a time, each short, for a caller that must not hold up the page. */
export function* changedBox(before: Land, next: Land): Generator<void, PixelBox | null> {
  const [was, now] = [before.scene, next.scene];
  const { cols, rows, side } = now;
  if (was.cols !== cols || was.rows !== rows || was.side !== side || was.gridLines !== now.gridLines) return wholeBox(now);
  const same = now.keys.map((key, i) => key === was.keys[i]);
  const sameGround = now.groundKeys.map((key, i) => key === was.groundKeys[i]);
  /** Whether a cell is the land it was, which is what the props around it go by, and whether it shows as it did. */
  const isKept = (at: number) => was.terrain[at] === now.terrain[at] && was.ground[at] === now.ground[at]
    && (now.terrain[at] === UNSEEN || (same[now.terrain[at]] && sameGround[now.ground[at]] && was.marked.has(at) === now.marked.has(at)));
  const looksKept = (at: number) => isKept(at) && (now.terrain[at] === UNSEEN || was.shade[at] === now.shade[at]);

  const changed = rectOf({ west: 0, north: 0, east: cols - 1, south: rows - 1 }, cols, at => !looksKept(at));
  if (!changed) return null;
  const withProps = ({ left, top, right, bottom }: CellBox) => [before, next].map(({ propReach: { changed: { side: aside, up, down } } }): CellBox => ({
    left: left - aside,
    top: top - up,
    right: right + aside,
    bottom: bottom + down,
  })).reduce(around);
  let box = withProps({ left: changed.west - GROUND_REACH.before, top: changed.north - GROUND_REACH.before, right: changed.east + GROUND_REACH.after, bottom: changed.south + GROUND_REACH.after });
  const moved = rectOf(changed, cols, at => !isKept(at));
  if (moved && (before.bands || next.bands)) {
    const reached = { west: moved.west - BAND_REACH, north: moved.north - BAND_REACH, east: moved.east + BAND_REACH, south: moved.south + BAND_REACH };
    box = around(box, withProps(boxOfCells(reached)));
  }
  if (moved && (before.relief || next.relief)) {
    for (const parts of changedRelief(before, next, moved)) {
      box = parts.reduce(around, box);
      yield;
    }
  }
  return pixelBoxOf(box, now);
}

/** The pixels of the picture of `scene` that `box` reaches over. */
function pixelBoxOf({ left, top, right, bottom }: CellBox, scene: TileScene): PixelBox {
  const { width, height } = pictureSize(scene);
  const { side } = scene;
  return {
    left: Math.max(0, Math.floor(left * side)),
    top: Math.max(0, Math.floor(top * side)),
    right: Math.min(width, Math.ceil(right * side)),
    bottom: Math.min(height, Math.ceil(bottom * side)),
  };
}

/** The part of the picture of `land` that water moves in, in whole pixels; null for none. */
export function movingBox(land: Land): PixelBox | null {
  const { cols, rows, terrain } = land.scene;
  const flowing = rectOf({ west: 0, north: 0, east: cols - 1, south: rows - 1 }, cols, at => terrain[at] !== UNSEEN && land.around(at).flows);
  if (!flowing) return null;
  return pixelBoxOf(boxOfCells(flowing), land.scene);
}

/** What the pixels of the cells of `rect` lie in. */
function boxOfCells({ west, north, east, south }: CellRect): CellBox {
  return { left: west + CELL_REACH.west, top: north + CELL_REACH.north, right: east + CELL_REACH.east, bottom: south + CELL_REACH.south };
}

/** The smallest rectangle around the cells of `within`, on a grid of `cols` columns, that `isIn` holds for; null for none. */
function rectOf(within: CellRect, cols: number, isIn: (at: number) => boolean): CellRect | null {
  let [west, north, east, south] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let r = within.north; r <= within.south; r++) {
    for (let c = within.west; c <= within.east; c++) {
      if (!isIn(r * cols + c)) continue;
      [west, east, north, south] = [Math.min(west, c), Math.max(east, c), Math.min(north, r), Math.max(south, r)];
    }
  }
  return west === Infinity ? null : { west, north, east, south };
}

/**
 * Where the growing props and the depth of the ground may differ: all that the cells of `moved` reach, which holds every cell
 * that is another land, then what differs ring by ring around it, until as many rings are the same as a difference can reach over. A cell at a time, but for `moved`.
 */
function* changedRelief(before: Land, next: Land, moved: CellRect): Generator<readonly CellBox[], void> {
  const { cols, rows } = next.scene;
  const reliefs = [before.relief, next.relief].filter(relief => relief !== null);
  yield reliefs.flatMap(relief => {
    const growing = rectOf(moved, cols, at => relief.grows(at));
    return growing ? [reachOf(growing, relief)] : [];
  });
  const influence = Math.max(...reliefs.map(relief => relief.influence));
  for (let ring = 1, quiet = 0; quiet < influence && ring < Math.max(cols, rows); ring++) {
    quiet++;
    for (const cell of ringOf(moved, ring, cols, rows)) {
      const parts = differencesIn(cell, before, next);
      if (parts.length > 0) quiet = 0;
      yield parts;
    }
  }
}

/** The farthest what stands in the cells of `rect` can be drawn. */
function reachOf({ west, north, east, south }: CellRect, { reach: { side, up, down } }: Relief): CellBox {
  return { left: west - side, top: north - up, right: east + 1.5 + side, bottom: south + 1.5 + down };
}

/** The cells of the grid `ring` cells outside `rect`. */
function* ringOf(rect: CellRect, ring: number, cols: number, rows: number): Generator<number, void> {
  const [west, north, east, south] = [rect.west - ring, rect.north - ring, rect.east + ring, rect.south + ring];
  for (let row = Math.max(0, north); row <= Math.min(rows - 1, south); row++) {
    const whole = row === north || row === south;
    for (let col = Math.max(0, west); col <= Math.min(cols - 1, east); col++) {
      if (whole || col === west || col === east) yield row * cols + col;
    }
  }
}

function differencesIn(cell: number, { relief: before }: Land, { relief: next, scene: { cols, side } }: Land): CellBox[] {
  const [col, row] = [cell % cols, Math.floor(cell / cols)];
  const [old, now] = [before, next].map(relief => relief?.standingOn(cell) ?? []);
  const parts = [...old.filter(grown => !now.some(other => isSame(grown, other))), ...now.filter(grown => !old.some(other => isSame(grown, other)))].map(grown => boxOf(grown, side));
  if ((before?.depthOf(cell) ?? 0) !== (next?.depthOf(cell) ?? 0)) parts.push({ left: col - 1, top: row - 1, right: col + 2.5, bottom: row + 2.5 });
  return parts;
}

function isSame(a: Grown, b: Grown): boolean {
  return a.x === b.x && a.foot === b.foot && a.height === b.height && a.form.kind === b.form.kind && a.form.blunt === b.form.blunt && a.form.seed === b.form.seed;
}

function around(a: CellBox, b: CellBox): CellBox {
  return { left: Math.min(a.left, b.left), top: Math.min(a.top, b.top), right: Math.max(a.right, b.right), bottom: Math.max(a.bottom, b.bottom) };
}
