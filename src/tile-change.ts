import { CLIMB_ROOM } from './climb-cells.js';
import { PIECES_REACH } from './climb-pieces.js';
import { cellsIn, colIn, extentOf, inside, numberIn, rowIn, share, type CellRect, type MapPart } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { insideOf, joinedBox, wholeBox, type HexScene, type PixelBox } from './hex-scene.js';
import { partOf, roomOf } from './scene-part.js';
import { around, boxOfCells, widened, type Box } from './tile-box.js';
import { BAND_REACH } from './tile-bands.js';
import type { House } from './tile-city.js';
import { BRIDGE_ROOM, Land } from './tile-land.js';
import { drawnBoxOf, type Grown, type Relief } from './tile-relief.js';
import { boxOfFloating, type Floating } from './tile-sky.js';

/** How far past its row and its column, counted from 0, a cell changes the ground, in cells: its border blends into the cells around it. */
const GROUND_REACH = { before: 1, after: 2.5 };

/** How near each other changed cells are looked at together, in cells, and the most places they are looked at in: past that all together. */
const TOGETHER = 6;
const MOST_PLACES = 24;

/** Finds the part of the picture of `next`, in whole pixels, that differs from the picture of `before`, null for none; a step at a time, each short, for a caller that must not hold up the page. */
export function* changedBox(before: Land, next: Land): Generator<void, PixelBox | null> {
  const { scene } = next;
  if (!isAsLarge(before.scene, scene)) return wholeBox(scene);
  const moved = rectOf(scene, extentOf(scene), isOther(before.scene, scene));
  const places = yield* changedGround(before, next, moved ? [moved] : []);
  if (before.city && places.length > 0) next.city?.takeOver(before.city, around(places.map(({ ground }) => ground)), around(places.map(({ box }) => box)));
  const boxes = [...yield* changedThings(before, next, places), ...changedMarks(before.scene, scene)];
  return boxes.reduce<PixelBox | null>((all, box) => joinedBox(all, box, scene), null);
}

/**
 * {@link changedBox} for two scenes, in parts: one for each place where cells changed, which can lie over each other, far less than the box around them all where two are far apart. Only what is
 * around those places is made ready.
 */
export function* changedBoxes(before: HexScene, next: HexScene): Generator<void, readonly PixelBox[]> {
  if (!isAsLarge(before, next)) return [wholeBox(next)];
  const boxes: PixelBox[] = [];
  // What differs lies up to one room off, and goes by what is up to one more around it.
  const room = 2 * Math.max(roomOf(before), roomOf(next));
  for (const { rect, places } of partsAround(placesOf(next, isOther(before, next)), room, next)) {
    const [was, now] = [before, next].map(scene => new Land(partOf(scene, rect)));
    boxes.push(...yield* changedThings(was, now, yield* changedGround(was, now, places)));
  }
  return [...boxes, ...changedMarks(before, next)];
}

/** Whether a part of a map has the same picture as the same part before. */
export function isSamePart(before: HexScene, next: HexScene): boolean {
  if (!isAsLarge(before, next) || changedMarks(before, next).length > 0) return false;
  const isChanged = isOther(before, next);
  return next.terrain.every((_, at) => !isChanged(at));
}

/** The parts of `scene` with up to `room` cells around `places`, each with the places in it, none over another; all of it where they would have more cells than that. */
function partsAround(places: readonly CellRect[], room: number, scene: HexScene): readonly { readonly rect: CellRect; readonly places: readonly CellRect[] }[] {
  const all = extentOf(scene);
  let parts: { readonly rect: CellRect; readonly places: readonly CellRect[] }[] = [];
  for (const place of places) {
    let part = { rect: inside(beyond(place, room), all), places: [place] };
    for (let over = parts.filter(({ rect }) => share(rect, part.rect)); over.length > 0; over = parts.filter(({ rect }) => share(rect, part.rect))) {
      parts = parts.filter(other => !over.includes(other));
      part = { rect: [part, ...over].map(({ rect }) => rect).reduce(joined), places: [...over.flatMap(other => other.places), ...part.places] };
    }
    parts.push(part);
  }
  const cells = parts.reduce((sum, { rect: { west, north, east, south } }) => sum + (east - west + 1) * (south - north + 1), 0);
  return cells > scene.cols * scene.rows ? [{ rect: all, places }] : parts;
}

/** The smallest rectangle around two. */
function joined(a: CellRect, b: CellRect): CellRect {
  return { west: Math.min(a.west, b.west), north: Math.min(a.north, b.north), east: Math.max(a.east, b.east), south: Math.max(a.south, b.south) };
}

function isIn({ west, north, east, south }: CellRect, col: number, row: number): boolean {
  return col >= west && col <= east && row >= north && row <= south;
}

/** Whether two scenes have the same cells of a map and the same lines and are seen from as far away, so that parts of their pictures can be the same. */
function isAsLarge(was: HexScene, now: HexScene): boolean {
  return was.cols === now.cols && was.rows === now.rows && was.west === now.west && was.north === now.north && was.side === now.side && was.gridLines === now.gridLines && JSON.stringify(was.view) === JSON.stringify(now.view);
}

/** Tells whether a cell is another land than it was, which is what the props around it go by, or shows otherwise. */
function isOther(was: HexScene, now: HexScene): (at: number) => boolean {
  const same = now.keys.map((key, i) => key === was.keys[i]);
  const sameGround = now.groundKeys.map((key, i) => key === was.groundKeys[i]);
  const otherBridges = new Set(unlike([was, now].map(({ bridges }, i) => bridges.map(bridge => ({ ...bridge, of: same[bridge.of] ? bridge.of : -1 - i }))), bridge => [bridge]).map(({ cell }) => cell));
  return at => was.terrain[at] !== now.terrain[at] || was.ground[at] !== now.ground[at] || was.under[at] !== now.under[at]
    || (now.terrain[at] !== UNSEEN && (!same[now.terrain[at]] || !sameGround[now.ground[at]] || !sameGround[now.under[at]] || was.marked.has(at) !== now.marked.has(at) || (otherBridges.size > 0 && otherBridges.has(at))));
}

/** A place where cells changed. */
interface ChangedPlace {
  /** What holds every cell there that is another, on the map or as the mountains have it, and those too in which a band or what climbs runs another way. */
  readonly moved: CellRect;
  readonly banded: CellRect;
  /** What the ground differs in, and that with the bridges and with the evenly spread props that go by both. */
  readonly ground: Box;
  readonly box: Box;
}

/** Where the ground differs between the pictures of `before` and `next` around each of `places`, which hold every cell that is another. */
function* changedGround(before: Land, next: Land, places: readonly CellRect[]): Generator<void, readonly ChangedPlace[]> {
  const found: ChangedPlace[] = [];
  for (const place of places) {
    const moved = changedRisen(before, next, place);
    const banded = before.bands || next.bands ? changedBands(before, next, moved) : moved;
    const climbed = changedClimbs(before, next, moved);
    const ground = around([groundOf(moved), ...(banded === moved ? [] : [boxOfCells(banded)]), ...(climbed ? [climbsOf(climbed)] : [])]);
    const stands = around([ground, ...changedBridges(before, next, moved)]);
    found.push({ moved, banded: climbed ? joined(banded, climbed) : banded, ground, box: around([before, next].map(({ propReach }) => widened(stands, propReach.changed))) });
    yield;
  }
  return found;
}

/** What all that stands there or floats over it differs in too, for each of `places`. */
function* changedThings(before: Land, next: Land, places: readonly ChangedPlace[]): Generator<void, PixelBox[]> {
  const found: PixelBox[] = [];
  for (const { moved, banded, box } of places) {
    let all = box;
    for (const changes of [changedRelief(before, next, moved), changedCity(before, next, banded), changedSky(before, next, moved)]) {
      for (const boxes of changes) {
        all = around([all, ...boxes]);
        yield;
      }
    }
    found.push(pixelBoxOf(all, next.scene));
  }
  return found;
}

/** What the pictures of ways can differ in where those do that climb in the cells of `rect`. */
function climbsOf(rect: CellRect): Box {
  return widened(boxOfCells(rect), PIECES_REACH);
}

/** What the ground can differ in where the cells of `rect` do. */
function groundOf({ west, north, east, south }: CellRect): Box {
  return { left: west - GROUND_REACH.before, top: north - GROUND_REACH.before, right: east + GROUND_REACH.after, bottom: south + GROUND_REACH.after };
}

/** The rectangle around the cells of `place` and those near it that climb now and did not, or did before, or along other mountains. */
function changedRisen(before: Land, next: Land, place: CellRect): CellRect {
  if (!before.climbs && !next.climbs) return place;
  const { scene } = next;
  const isChanged = isOther(before.risen, next.risen);
  return rectOf(scene, beyond(place, CLIMB_ROOM + 1), at => isIn(place, colIn(scene, at), rowIn(scene, at)) || isChanged(at)) ?? place;
}

/** The rectangle around the cells near `moved` that a way or a water climbs through otherwise than before; null for none. */
function changedClimbs(before: Land, next: Land, moved: CellRect): CellRect | null {
  if (!before.climbs && !next.climbs) return null;
  // Its line goes by how the bands run, and by how far inside the mountains it is, which is not as far.
  return rectOf(next.scene, beyond(moved, BAND_REACH), at => isOtherClimb(before, next, at));
}

function isOtherClimb(before: Land, next: Land, cell: number): boolean {
  return (before.climbs?.keyOf(cell) ?? '') !== (next.climbs?.keyOf(cell) ?? '');
}

/** The rectangle around the cells of `moved` and those near it in which a band runs, or a gate stands, another way. */
function changedBands(before: Land, next: Land, moved: CellRect): CellRect {
  const { scene } = next;
  // A cell seen in only one of the two is in a place of its own.
  const isSeen = (at: number) => [before, next].every(land => land.scene.terrain[at] !== UNSEEN);
  return rectOf(scene, beyond(moved, BAND_REACH), at => isIn(moved, colIn(scene, at), rowIn(scene, at)) || (isSeen(at) && keyOfBands(before, at) !== keyOfBands(next, at))) ?? moved;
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

/** The part of the picture of `land` that water moves in, in whole pixels; null for none. */
export function movingBox(land: Land): PixelBox | null {
  const { scene, scene: { terrain }, climbs } = land;
  const flowing = rectOf(scene, extentOf(scene), at => terrain[at] !== UNSEEN && land.around(at).flows);
  const boxes = climbs ? Array.from(terrain, (_, cell) => climbs.watersIn(cell)).flat() : [];
  if (flowing) boxes.push(pixelBoxOf(boxOfCells(flowing), scene));
  return boxes.length > 0 ? insideOf(around(boxes), scene) : null;
}

/** Rectangles around the cells of `part` that `isIn` holds for: one for those near each other, but a single one where that would give too many. */
function placesOf(part: MapPart, isIn: (at: number) => boolean): readonly CellRect[] {
  const places: { west: number; north: number; east: number; south: number }[] = [];
  for (let at = 0; at < part.cols * part.rows; at++) {
    if (!isIn(at)) continue;
    const [col, row] = [colIn(part, at), rowIn(part, at)];
    const place = places.find(({ west, east, south }) => col >= west - TOGETHER && col <= east + TOGETHER && row <= south + TOGETHER);
    if (!place) {
      if (places.length === MOST_PLACES) return [rectOf(part, extentOf(part), isIn)!];
      places.push({ west: col, north: row, east: col, south: row });
    } else [place.west, place.east, place.south] = [Math.min(place.west, col), Math.max(place.east, col), row];
  }
  return places;
}

/** The smallest rectangle around the cells of `part` in `within` that `isIn` holds for; null for none. */
function rectOf(part: MapPart, within: CellRect, isIn: (at: number) => boolean): CellRect | null {
  const all = extentOf(part);
  let [west, north, east, south] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let r = Math.max(all.north, within.north); r <= Math.min(all.south, within.south); r++) {
    for (let c = Math.max(all.west, within.west); c <= Math.min(all.east, within.east); c++) {
      if (!isIn(numberIn(part, c, r))) continue;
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
  const reliefs = [before.relief, next.relief].filter(relief => relief !== null);
  if (reliefs.length === 0) return;
  yield reliefs.flatMap(relief => {
    const growing = rectOf(next.scene, moved, at => relief.grows(at));
    return growing ? [reachOf(growing, relief)] : [];
  });
  yield* ringsAround(moved, next.scene, Math.max(...reliefs.map(relief => relief.influence)), cell => differencesIn(cell, before, next));
}

/** Where the houses of the cities may differ: all of those of `within`, which holds every cell whose ground is another, and those that do around it, a cell at a time. */
function* changedCity(before: Land, next: Land, within: CellRect): Generator<readonly Box[], void> {
  const cities = [before.city, next.city].filter(city => city !== null);
  if (cities.length === 0) return;
  yield cities.map(city => widened(boxOfCells(within), city.reach));
  yield* ringsAround(within, next.scene, Math.max(...cities.map(city => city.influence)), cell => unlike([before, next].map(({ city, scene }) => city?.housesOf(cell).map(house => ({ house, scene }))), keyOfHouse).map(({ house }) => cities[0].boxOf(house)));
}

/** Where the bridges around `moved` differ: all of a stretch, whose arches and towers can all come to stand elsewhere. */
function changedBridges(before: Land, next: Land, moved: CellRect): readonly Box[] {
  return unlike([before, next].map(({ bridges }) => bridges?.stretchesIn(beyond(moved, BRIDGE_ROOM))), ({ key }) => [key]).map(({ box }) => box);
}

/** Where what floats over the cells around `moved` differs, a cell at a time. */
function* changedSky(before: Land, next: Land, moved: CellRect): Generator<readonly Box[], void> {
  const by = Math.max(before.sky?.influence ?? 0, next.sky?.influence ?? 0);
  if (by === 0) return;
  for (const cell of cellsIn(next.scene, beyond(moved, by))) {
    yield unlike([before, next].map(({ sky }) => sky?.over(cell)), keyOfFloating).map(thing => boxOfFloating(thing, next.scene.side));
  }
}

/** Where the pictures over the towns differ: one is in the middle of all the cells of its town, however far that is from one that changed, and there is none over a recipe that looks the same. */
function changedMarks(before: HexScene, next: HexScene): PixelBox[] {
  return unlike([before.marks, next.marks], ({ key, box }) => [key, box]).map(({ box }) => pixelBoxOf(box, next));
}

/** What `differencesOf` finds in the cells around `rect`, ring by ring, until `influence` rings have none: over so many a difference can reach. */
function* ringsAround(rect: CellRect, part: MapPart, influence: number, differencesOf: (cell: number) => readonly Box[]): Generator<readonly Box[], void> {
  for (let ring = 1, quiet = 0; quiet < influence && ring < Math.max(part.cols, part.rows); ring++) {
    quiet++;
    for (const cell of ringOf(rect, ring, part)) {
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

/** The cells of `part` that are `ring` cells outside `rect`. */
function ringOf(rect: CellRect, ring: number, part: MapPart): number[] {
  const { west, north, east, south } = beyond(rect, ring);
  const between = { north: north + 1, south: south - 1 };
  return [{ west, north, east, south: north }, { ...between, west, east: west }, { ...between, west: east, east }, { west, north: south, east, south }].flatMap(side => cellsIn(part, side));
}

function differencesIn(cell: number, before: Land, next: Land): Box[] {
  const { scene, scene: { side } } = next;
  const [col, row] = [colIn(scene, cell), rowIn(scene, cell)];
  const parts = unlike([before, next].map(({ relief }) => relief?.standingOn(cell)), keyOfGrown).map(grown => drawnBoxOf(grown, side));
  if ((before.relief?.depthOf(cell) ?? 0) !== (next.relief?.depthOf(cell) ?? 0)) parts.push({ left: col - 1, top: row - 1, right: col + 2.5, bottom: row + 2.5 });
  if (isOtherClimb(before, next, cell)) parts.push(climbsOf({ west: col, north: row, east: col, south: row }));
  return parts;
}

/** Those of the `things` of two maps that the other has none the same as, by what `keyOf` tells of one. */
function unlike<T>(things: readonly (readonly T[] | undefined)[], keyOf: (thing: T) => readonly unknown[]): T[] {
  const [old, now] = things.map(some => new Map(some?.map(thing => [JSON.stringify(keyOf(thing)), thing])));
  return [[old, now], [now, old]].flatMap(([some, others]) => [...some].flatMap(([key, thing]) => (others.has(key) ? [] : [thing])));
}

function keyOfGrown({ prop: { width }, x, foot, height, form: { kind, blunt, seed }, order, cut }: Grown): readonly unknown[] {
  return [width, x, foot, height, kind, blunt, seed, order, cut?.key];
}

function keyOfHouse({ house: { of, plot, prop }, scene: { groundKeys } }: { readonly house: House; readonly scene: HexScene }): readonly unknown[] {
  return [groundKeys[of], plot, prop && [prop.x, prop.prop.width, prop.prop.height]];
}

function keyOfFloating({ x, foot, share }: Floating): readonly unknown[] {
  return [x, foot, share];
}
