import type { GridSize } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { insideOf, joinedBox, wholeBox, type HexScene, type PixelBox } from './hex-scene.js';
import { around, boxOfCells, cellsIn, widened, type Box, type CellRect } from './tile-box.js';
import type { House } from './tile-city.js';
import type { Land } from './tile-land.js';
import { drawnBoxOf, type Grown, type Relief } from './tile-relief.js';
import { boxOfFloating, type Floating } from './tile-sky.js';

/** How far past its row and its column, counted from 0, a cell changes the ground, in cells: its border blends into the cells around it. */
const GROUND_REACH = { before: 1, after: 2.5 };
/** How many cells off a cell that is another terrain than it was changes how a band runs, on a map that has any: where it goes under another, where it ends and which way it bends each go by the cells one further along. */
const BAND_REACH = 6;

/** How near each other changed cells are looked at together, in cells, and the most places they are looked at in: past that all together. */
const TOGETHER = 6;
const MOST_PLACES = 24;

/** Finds the part of the picture of `next`, in whole pixels, that differs from the picture of `before`, null for none; a step at a time, each short, for a caller that must not hold up the page. */
export function* changedBox(before: Land, next: Land): Generator<void, PixelBox | null> {
  const { scene } = next;
  if (!isAsLarge(before.scene, scene)) return wholeBox(scene);
  const moved = rectOf(gridOf(scene), scene.cols, isOther(before.scene, scene));
  const boxes = yield* boxesAround(before, next, moved ? [moved] : []);
  return boxes.reduce<PixelBox | null>((all, box) => joinedBox(all, box, scene), null);
}

/** {@link changedBox} in parts, one for each place where cells changed, which can lie over each other: far less than the box around them all where two are far apart. */
export function* changedBoxes(before: Land, next: Land): Generator<void, readonly PixelBox[]> {
  const { scene } = next;
  if (!isAsLarge(before.scene, scene)) return [wholeBox(scene)];
  return yield* boxesAround(before, next, placesOf(scene, isOther(before.scene, scene)));
}

/** Whether two maps have the same cells and lines and are seen from as far away, so that parts of their pictures can be the same. */
function isAsLarge(was: HexScene, now: HexScene): boolean {
  return was.cols === now.cols && was.rows === now.rows && was.side === now.side && was.gridLines === now.gridLines && JSON.stringify(was.view) === JSON.stringify(now.view);
}

/** Tells whether a cell is another land than it was, which is what the props around it go by, or shows otherwise. */
function isOther(was: HexScene, now: HexScene): (at: number) => boolean {
  const same = now.keys.map((key, i) => key === was.keys[i]);
  const sameGround = now.groundKeys.map((key, i) => key === was.groundKeys[i]);
  return at => was.terrain[at] !== now.terrain[at] || was.ground[at] !== now.ground[at] || was.under[at] !== now.under[at]
    || (now.terrain[at] !== UNSEEN && (!same[now.terrain[at]] || !sameGround[now.ground[at]] || !sameGround[now.under[at]] || was.marked.has(at) !== now.marked.has(at)));
}

/** What differs between the pictures of `before` and `next` around each of `places`, which hold every cell that is another, and where a town got or lost its mark. */
function* boxesAround(before: Land, next: Land, places: readonly CellRect[]): Generator<void, PixelBox[]> {
  const marks = changedMarks(before, next).map(box => pixelBoxOf(box, next.scene));
  if (places.length === 0) return marks;
  const withProps = (box: Box) => around([before, next].map(({ propReach }) => widened(box, propReach.changed)));
  const parts: { readonly moved: CellRect; readonly banded: CellRect; readonly ground: Box; box: Box }[] = [];
  for (const moved of places) {
    let ground: Box = { left: moved.west - GROUND_REACH.before, top: moved.north - GROUND_REACH.before, right: moved.east + GROUND_REACH.after, bottom: moved.south + GROUND_REACH.after };
    const banded = before.bands || next.bands ? changedBands(before, next, moved) : moved;
    if (banded !== moved) ground = around([ground, boxOfCells(banded)]);
    parts.push({ moved, banded, ground, box: withProps(ground) });
    yield;
  }
  if (before.city) next.city?.takeOver(before.city, around(parts.map(({ ground }) => ground)), around(parts.map(({ box }) => box)));
  for (const part of parts) {
    for (const changes of [changedRelief(before, next, part.moved), changedCity(before, next, part.banded), changedSky(before, next, part.moved)]) {
      for (const boxes of changes) {
        part.box = around([part.box, ...boxes]);
        yield;
      }
    }
  }
  return [...parts.map(({ box }) => pixelBoxOf(box, next.scene)), ...marks];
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
function pixelBoxOf({ left, top, right, bottom }: Box, scene: HexScene): PixelBox {
  const { side } = scene;
  return insideOf({ left: Math.floor(left * side), top: Math.floor(top * side), right: Math.ceil(right * side), bottom: Math.ceil(bottom * side) }, scene);
}

/** `rect` with the cells up to `by` further out on every side. */
function beyond({ west, north, east, south }: CellRect, by: number): CellRect {
  return { west: west - by, north: north - by, east: east + by, south: south + by };
}

/** All cells of a map. */
function gridOf({ cols, rows }: GridSize): CellRect {
  return { west: 0, north: 0, east: cols - 1, south: rows - 1 };
}

/** The part of the picture of `land` that water moves in, in whole pixels; null for none. */
export function movingBox(land: Land): PixelBox | null {
  const { cols, terrain } = land.scene;
  const flowing = rectOf(gridOf(land.scene), cols, at => terrain[at] !== UNSEEN && land.around(at).flows);
  if (!flowing) return null;
  return pixelBoxOf(boxOfCells(flowing), land.scene);
}

/** Rectangles around the cells of a map that `isIn` holds for: one for those near each other, but a single one where that would give too many. */
function placesOf(size: GridSize, isIn: (at: number) => boolean): readonly CellRect[] {
  const { cols, rows } = size;
  const places: { west: number; north: number; east: number; south: number }[] = [];
  for (let at = 0; at < cols * rows; at++) {
    if (!isIn(at)) continue;
    const [col, row] = [at % cols, Math.floor(at / cols)];
    const place = places.find(({ west, east, south }) => col >= west - TOGETHER && col <= east + TOGETHER && row <= south + TOGETHER);
    if (!place) {
      if (places.length === MOST_PLACES) return [rectOf(gridOf(size), cols, isIn)!];
      places.push({ west: col, north: row, east: col, south: row });
    } else [place.west, place.east, place.south] = [Math.min(place.west, col), Math.max(place.east, col), row];
  }
  return places;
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

/** Where the pictures over the towns differ: one is in the middle of all the cells of its town, however far that is from one that changed, and there is none over a recipe that looks the same. */
function changedMarks(before: Land, next: Land): Box[] {
  return unlike([before, next], ({ marks }) => marks, ({ key, box }) => [key, box]).map(({ box }) => box);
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
  const parts = unlike([before, next], ({ relief }) => relief?.standingOn(cell), keyOfGrown).map(grown => drawnBoxOf(grown, side));
  if ((before.relief?.depthOf(cell) ?? 0) !== (next.relief?.depthOf(cell) ?? 0)) parts.push({ left: col - 1, top: row - 1, right: col + 2.5, bottom: row + 2.5 });
  return parts;
}

/** Those of the `thingsOf` two maps that the other has none the same as, by what `keyOf` tells of one. */
function unlike<T>(lands: readonly Land[], thingsOf: (land: Land) => readonly T[] | undefined, keyOf: (thing: T, scene: HexScene) => readonly unknown[]): T[] {
  const [old, now] = lands.map(land => new Map(thingsOf(land)?.map(thing => [JSON.stringify(keyOf(thing, land.scene)), thing])));
  return [[old, now], [now, old]].flatMap(([some, others]) => [...some].flatMap(([key, thing]) => (others.has(key) ? [] : [thing])));
}

function keyOfGrown({ x, foot, height, form: { kind, blunt, seed } }: Grown): readonly unknown[] {
  return [x, foot, height, kind, blunt, seed];
}

function keyOfHouse({ of, plot, prop }: House, { groundKeys }: HexScene): readonly unknown[] {
  return [groundKeys[of], plot, prop && [prop.x, prop.prop.width, prop.prop.height]];
}

function keyOfFloating({ x, foot, share }: Floating): readonly unknown[] {
  return [x, foot, share];
}
