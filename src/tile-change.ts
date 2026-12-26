import type { GridSize } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { around, boxOfCells, cellsIn, widened, type Box, type CellRect } from './tile-box.js';
import type { House } from './tile-city.js';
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
  const isKept = (at: number) => was.terrain[at] === now.terrain[at] && was.ground[at] === now.ground[at] && was.under[at] === now.under[at]
    && (now.terrain[at] === UNSEEN || (same[now.terrain[at]] && sameGround[now.ground[at]] && sameGround[now.under[at]] && was.marked.has(at) === now.marked.has(at)));
  const looksKept = (at: number) => isKept(at) && (now.terrain[at] === UNSEEN || was.shade[at] === now.shade[at]);

  const changed = rectOf({ west: 0, north: 0, east: cols - 1, south: rows - 1 }, cols, at => !looksKept(at));
  if (!changed) return null;
  const withProps = (box: Box) => around([before, next].map(({ propReach }) => widened(box, propReach.changed)));
  let ground: Box = { left: changed.west - GROUND_REACH.before, top: changed.north - GROUND_REACH.before, right: changed.east + GROUND_REACH.after, bottom: changed.south + GROUND_REACH.after };
  const moved = rectOf(changed, cols, at => !isKept(at));
  if (!moved) return pixelBoxOf(withProps(ground), now);
  const banded = before.bands || next.bands ? changedBands(before, next, moved) : moved;
  if (banded !== moved) ground = around([ground, boxOfCells(banded)]);
  let box = withProps(ground);
  yield;
  if (before.city) next.city?.takeOver(before.city, ground, box);
  for (const changes of [changedRelief(before, next, moved), changedCity(before, next, banded), changedSky(before, next, moved)]) {
    for (const parts of changes) {
      box = around([box, ...parts]);
      yield;
    }
  }
  return pixelBoxOf(box, now);
}

/** The rectangle around the cells of `moved` and those near it in which a band runs, or a gate stands, another way. */
function changedBands(before: Land, next: Land, moved: CellRect): CellRect {
  const { cols, rows, terrain } = next.scene;
  const { west, north, east, south } = beyond(moved, BAND_REACH);
  const within = { west: Math.max(0, west), north: Math.max(0, north), east: Math.min(cols - 1, east), south: Math.min(rows - 1, south) };
  const isIn = (at: number) => at >= 0 && at % cols >= moved.west && at % cols <= moved.east && Math.floor(at / cols) >= moved.north && Math.floor(at / cols) <= moved.south;
  return rectOf(within, cols, at => isIn(at) || (terrain[at] !== UNSEEN && keyOfBands(before, at) !== keyOfBands(next, at))) ?? moved;
}

/** Tells apart how the bands run through a cell, and how a gate stands there. */
function keyOfBands(land: Land, cell: number): string {
  const { bands, faint, kinds } = land.around(cell);
  const isGate = land.scene.looks[land.scene.terrain[cell]].gate !== null;
  return JSON.stringify([bands.map(({ terrain, courses }) => [terrain, courses]), faint?.map(({ x, y, kind }) => [x, y, kinds[kind]]), isGate && land.bands?.gateIn(cell)]);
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
  const { cols } = next.scene;
  const reliefs = [before.relief, next.relief].filter(relief => relief !== null);
  if (reliefs.length === 0) return;
  yield reliefs.flatMap(relief => {
    const growing = rectOf(moved, cols, at => relief.grows(at));
    return growing ? [reachOf(growing, relief)] : [];
  });
  yield* ringsAround(moved, next.scene, Math.max(...reliefs.map(relief => relief.influence)), cell => differencesIn(cell, before, next));
}

/** Where the houses of the cities may differ: all of those of `within`, which holds every cell whose ground is another, and those that do around it, a cell at a time. */
function* changedCity(before: Land, next: Land, within: CellRect): Generator<readonly Box[], void> {
  const cities = [before.city, next.city].filter(city => city !== null);
  if (cities.length === 0) return;
  yield cities.map(city => widened(boxOfCells(within), city.reach));
  yield* ringsAround(within, next.scene, Math.max(...cities.map(city => city.influence)), cell => unlike([before, next], ({ city }) => city?.housesOf(cell), keyOfHouse).map(house => cities[0].boxOf(house)));
}

/** Where what floats over the cells around `moved` differs, a cell at a time. */
function* changedSky(before: Land, next: Land, moved: CellRect): Generator<readonly Box[], void> {
  const by = Math.max(before.sky?.influence ?? 0, next.sky?.influence ?? 0);
  if (by === 0) return;
  for (const cell of cellsIn(next.scene, beyond(moved, by))) {
    yield unlike([before, next], ({ sky }) => sky?.over(cell), keyOfFloating).map(thing => boxOfFloating(thing, next.scene.side));
  }
}

/** What `differencesOf` finds in the cells around `rect`, ring by ring, until `influence` rings have none: over so many a difference can reach. */
function* ringsAround(rect: CellRect, size: GridSize, influence: number, differencesOf: (cell: number) => readonly Box[]): Generator<readonly Box[], void> {
  for (let ring = 1, quiet = 0; quiet < influence && ring < Math.max(size.cols, size.rows); ring++) {
    quiet++;
    for (const cell of ringOf(rect, ring, size)) {
      const parts = differencesOf(cell);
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

function differencesIn(cell: number, before: Land, next: Land): Box[] {
  const { cols, side } = next.scene;
  const [col, row] = [cell % cols, Math.floor(cell / cols)];
  const parts = unlike([before, next], ({ relief }) => relief?.standingOn(cell), keyOfGrown).map(grown => boxOf(grown, side));
  if ((before.relief?.depthOf(cell) ?? 0) !== (next.relief?.depthOf(cell) ?? 0)) parts.push({ left: col - 1, top: row - 1, right: col + 2.5, bottom: row + 2.5 });
  return parts;
}

/** Those of the `thingsOf` two maps that the other has none the same as, by what `keyOf` tells of one. */
function unlike<T>(lands: readonly Land[], thingsOf: (land: Land) => readonly T[] | undefined, keyOf: (thing: T, scene: TileScene) => readonly unknown[]): T[] {
  const [old, now] = lands.map(land => new Map(thingsOf(land)?.map(thing => [JSON.stringify(keyOf(thing, land.scene)), thing])));
  return [[old, now], [now, old]].flatMap(([some, others]) => [...some].flatMap(([key, thing]) => (others.has(key) ? [] : [thing])));
}

function keyOfGrown({ x, foot, height, form: { kind, blunt, seed } }: Grown): readonly unknown[] {
  return [x, foot, height, kind, blunt, seed];
}

function keyOfHouse({ of, plot, prop }: House, { groundKeys }: TileScene): readonly unknown[] {
  return [groundKeys[of], plot, prop && [prop.x, prop.prop.width, prop.prop.height]];
}

function keyOfFloating({ x, foot, share }: Floating): readonly unknown[] {
  return [x, foot, share];
}
