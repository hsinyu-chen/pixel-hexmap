import { colIn, extentOf, numberIn, rowIn, type CellRect, type MapPart } from './hex-layout.js';
import type { HexScene } from './hex-scene.js';
import { boxOfPart, meet } from './tile-box.js';
import { Land } from './tile-land.js';

/** The cells of `scene` in `rect` as a scene of their own. Its picture is that of `scene` there but for what is nearer than {@link roomOf} to a side that the map goes on past. */
export function partOf(scene: HexScene, rect: CellRect): HexScene {
  const all = extentOf(scene);
  const [west, north] = [Math.max(all.west, rect.west), Math.max(all.north, rect.north)];
  const part: MapPart = { cols: Math.min(all.east, rect.east) - west + 1, rows: Math.min(all.south, rect.south) - north + 1, west, north };
  const cut = (cells: Int16Array) => {
    const own = new Int16Array(part.cols * part.rows);
    for (let row = 0; row < part.rows; row++) {
      const from = numberIn(scene, west, north + row);
      own.set(cells.subarray(from, from + part.cols), row * part.cols);
    }
    return own;
  };
  const { terrain, land, ground, under, marks, bridges } = scene;
  const ownNumber = (cell: number) => numberIn(part, colIn(scene, cell), rowIn(scene, cell));
  const marked = new Set<number>();
  for (const cell of scene.marked) {
    const own = ownNumber(cell);
    if (own >= 0) marked.add(own);
  }
  const ownGround = cut(ground);
  const box = boxOfPart(part);
  return {
    ...scene,
    ...part,
    terrain: cut(terrain),
    land: cut(land),
    ground: ownGround,
    under: under === ground ? ownGround : cut(under),
    marked,
    marks: marks.filter(mark => meet(mark.box, box)),
    bridges: bridges.map(bridge => ({ ...bridge, cell: ownNumber(bridge.cell) })).filter(({ cell }) => cell >= 0),
  };
}

/** The numbers in `part` of those of its cells that `isIn` holds for by their numbers in `whole`. */
export function cellsOfPart(part: MapPart, whole: MapPart, isIn: (cell: number) => boolean): ReadonlySet<number> {
  const cells = new Set<number>();
  for (let cell = 0; cell < part.cols * part.rows; cell++) if (isIn(numberIn(whole, colIn(part, cell), rowIn(part, cell)))) cells.add(cell);
  return cells;
}

/** How many cells around a part of `scene` its picture goes by at most. */
export function roomOf(scene: HexScene): number {
  const { west, north, marked } = scene;
  // Props make way for a marker upwards, wherever on the map it is.
  return new Land({ ...partOf(scene, { west, north, east: west, south: north }), marked: new Set(marked.size > 0 ? [0] : []) }).room;
}
