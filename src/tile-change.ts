import type { GridSize } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { around, boxOfCells, cellsIn, widened, type Box, type CellRect } from './tile-box.js';
import type { Land } from './tile-land.js';
import { boxOf, type Grown, type Relief } from './tile-relief.js';
import { insideOf, wholeBox, type PixelBox, type TileScene } from './tile-scene.js';
import { boxOfFloating, type Floating } from './tile-sky.js';

/** How far past its row and its column, counted from 0, a cell changes the ground, in cells: its border blends into the cells around it. */
const GROUND_REACH = { before: 1, after: 2.5 };
/** How many cells off a cell that is another terrain than it was changes how a band runs, on a map that has any: where it goes under another, where it ends and which way it bends each go by the cells one further along. */
const BAND_REACH = 6;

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
  const withProps = (box: Box) => around([before, next].map(({ propReach }) => widened(box, propReach.changed)));
  let box = withProps({ left: changed.west - GROUND_REACH.before, top: changed.north - GROUND_REACH.before, right: changed.east + GROUND_REACH.after, bottom: changed.south + GROUND_REACH.after });
  const moved = rectOf(changed, cols, at => !isKept(at));
  if (moved && (before.bands || next.bands)) {
    box = around([box, withProps(boxOfCells(beyond(moved, BAND_REACH)))]);
  }
  if (moved && (before.relief || next.relief)) {
    for (const parts of changedRelief(before, next, moved)) {
      box = around([box, ...parts]);
      yield;
    }
  }
  if (moved && (before.sky || next.sky)) {
    const by = Math.max(before.sky?.influence ?? 0, next.sky?.influence ?? 0);
    for (const cell of cellsIn(now, beyond(moved, by))) {
      const [old, floating] = [before, next].map(({ sky }) => sky?.over(cell) ?? []);
      box = around([box, ...unlike(old, floating, floatsAlike).map(thing => boxOfFloating(thing, side))]);
      yield;
    }
  }
  return pixelBoxOf(box, now);
}

/** The pixels of the picture of `scene` that `box` reaches over. */
function pixelBoxOf({ left, top, right, bottom }: Box, scene: TileScene): PixelBox {
  const { side } = scene;
  return insideOf({ left: Math.floor(left * side), top: Math.floor(top * side), right: Math.ceil(right * side), bottom: Math.ceil(bottom * side) }, scene);
}

/** `rect` with the cells up to `by` further out on every side. */
function beyond({ west, north, east, south }: CellRect, by: number): CellRect {
  return { west: west - by, north: north - by, east: east + by, south: south + by };
}

/** The part of the picture of `land` that water moves in, in whole pixels; null for none. */
export function movingBox(land: Land): PixelBox | null {
  const { cols, rows, terrain } = land.scene;
  const flowing = rectOf({ west: 0, north: 0, east: cols - 1, south: rows - 1 }, cols, at => terrain[at] !== UNSEEN && land.around(at).flows);
  if (!flowing) return null;
  return pixelBoxOf(boxOfCells(flowing), land.scene);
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
function* changedRelief(before: Land, next: Land, moved: CellRect): Generator<readonly Box[], void> {
  const { cols, rows } = next.scene;
  const reliefs = [before.relief, next.relief].filter(relief => relief !== null);
  yield reliefs.flatMap(relief => {
    const growing = rectOf(moved, cols, at => relief.grows(at));
    return growing ? [reachOf(growing, relief)] : [];
  });
  const influence = Math.max(...reliefs.map(relief => relief.influence));
  for (let ring = 1, quiet = 0; quiet < influence && ring < Math.max(cols, rows); ring++) {
    quiet++;
    for (const cell of ringOf(moved, ring, next.scene)) {
      const parts = differencesIn(cell, before, next);
      if (parts.length > 0) quiet = 0;
      yield parts;
    }
  }
}

/** The farthest what stands in the cells of `rect` can be drawn. */
function reachOf({ west, north, east, south }: CellRect, { reach }: Relief): Box {
  return widened({ left: west, top: north, right: east + 1.5, bottom: south + 1.5 }, reach);
}

/** The cells of the grid `ring` cells outside `rect`. */
function ringOf(rect: CellRect, ring: number, size: GridSize): number[] {
  const outer = beyond(rect, ring);
  return cellsIn(size, outer).filter(cell => {
    const [col, row] = [cell % size.cols, Math.floor(cell / size.cols)];
    return row === outer.north || row === outer.south || col === outer.west || col === outer.east;
  });
}

function differencesIn(cell: number, { relief: before }: Land, { relief: next, scene: { cols, side } }: Land): Box[] {
  const [col, row] = [cell % cols, Math.floor(cell / cols)];
  const [old, now] = [before, next].map(relief => relief?.standingOn(cell) ?? []);
  const parts = unlike(old, now, isSame).map(grown => boxOf(grown, side));
  if ((before?.depthOf(cell) ?? 0) !== (next?.depthOf(cell) ?? 0)) parts.push({ left: col - 1, top: row - 1, right: col + 2.5, bottom: row + 2.5 });
  return parts;
}

/** Those of either list that the other has nothing the same as. */
function unlike<T>(a: readonly T[], b: readonly T[], isSame: (a: T, b: T) => boolean): T[] {
  return [[a, b], [b, a]].flatMap(([some, others]) => some.filter(thing => !others.some(other => isSame(thing, other))));
}

function floatsAlike(a: Floating, b: Floating): boolean {
  return a.x === b.x && a.foot === b.foot && a.share === b.share;
}

function isSame(a: Grown, b: Grown): boolean {
  return a.x === b.x && a.foot === b.foot && a.height === b.height && a.form.kind === b.form.kind && a.form.blunt === b.form.blunt && a.form.seed === b.form.seed;
}
