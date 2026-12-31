import { UNSEEN } from './hex-map.js';
import { placeOf } from './hex-layout.js';
import { insideOf, type HexScene, type PixelBox } from './hex-scene.js';
import type { MapFilter } from './map-filter.js';
import { widened } from './tile-box.js';
import { Land, cellsOfPixels } from './tile-land.js';
import type { TileLook } from './tile-look.js';
import { FOG, landPainter, type PaintedMap } from './tile-paint.js';
import { emptyPixels, rgbOf, type Pixels } from './tile-pixels.js';
import { CELL_SIDE } from './tile-recipe.js';

/** How many cells across the small land is that a pattern is cut from, and how many of them at each side are left out, where one can see that it ends. */
const LAND = { cells: 14, edge: 3 } as const;
const PATTERN_CELLS = LAND.cells - 2 * LAND.edge;

/** A square of {@link PATTERN_CELLS} cells to repeat, the four parts of the colour of a pixel as one number. */
type Pattern = Uint32Array;

/** By a look, which is that of one size of a cell: its ground with nothing on it. */
const GROUNDS = new WeakMap<TileLook, Pattern>();
/** By a look and that of the ground it stands on: a land of nothing else. */
const LANDS = new WeakMap<TileLook, WeakMap<TileLook, Pattern>>();

/**
 * Paints parts of the picture of `scene` roughly, in a small part of the time that {@link mapPainter} takes: each cell is a piece of a land of its terrain alone, as if nothing else were around it. There are
 * no borders and no lights, and nothing reaches over the cell beside it. Any two parts agree where they meet.
 */
export function roughPainter(scene: HexScene): (box: PixelBox) => PaintedMap {
  const { side, looks, terrain, land, ground, under } = scene;
  const along = PATTERN_CELLS * side;
  const [fog] = new Uint32Array(Uint8ClampedArray.of(...FOG, 255).buffer);
  const patterns: Pattern[] = [];
  return box => {
    const [width, height] = [box.right - box.left, box.bottom - box.top];
    const picture = emptyPixels(width, height);
    const pixels = new Uint32Array(picture.data.buffer);
    let unseen: Pixels | null = null;
    let dark: Uint32Array | null = null;
    cellsOfPixels(placeOf(scene), side, box).forEach((cell, at) => {
      if (cell < 0) return;
      const of = terrain[cell];
      if (of === UNSEEN) {
        dark ??= new Uint32Array((unseen = emptyPixels(width, height)).data.buffer);
        pixels[at] = dark[at] = fog;
        return;
      }
      const on = looks[of].band?.covers === false ? under[cell] : ground[cell];
      const pattern = patterns[of * looks.length + on] ??= patternOf(scene, of, land[cell], on);
      pixels[at] = pattern[(box.top + Math.floor(at / width)) % along * along + (box.left + at % width) % along];
    });
    return { picture, lights: null, shining: null, unseen };
  };
}

/**
 * Paints parts of the picture of a filter over some cells of `scene`, those that `under` has 1 for, where {@link roughPainter} paints the map: its colour, as strong as it is, all over each of them and over the
 * pixels right around it, but none of a cell never seen. Null for a part that it is not in.
 */
export function roughRegionPainter(scene: HexScene, { color, opacity }: MapFilter, under: ArrayLike<number>): (box: PixelBox) => Pixels | null {
  const { side, terrain } = scene;
  const [veil] = new Uint32Array(Uint8ClampedArray.of(...rgbOf(color), opacity * 255).buffer);
  const isSeen = (cell: number) => cell >= 0 && terrain[cell] !== UNSEEN;
  return box => {
    // From close by the picture is shown far larger than it is, where each pixel runs into the next and would show some of what is hidden beside it.
    const around = insideOf(widened(box, { side: 1, up: 1, down: 1 }), scene);
    const [width, across, down] = [box.right - box.left, around.right - around.left, around.bottom - around.top];
    const cells = cellsOfPixels(placeOf(scene), side, around);
    let region: Pixels | null = null;
    let pixels: Uint32Array | null = null;
    cells.forEach((cell, at) => {
      if (under[cell] !== 1 || !isSeen(cell)) return;
      const [x, y] = [at % across, Math.floor(at / across)];
      for (let row = Math.max(0, y - 1); row <= Math.min(down - 1, y + 1); row++) {
        for (let col = Math.max(0, x - 1); col <= Math.min(across - 1, x + 1); col++) {
          const [px, py] = [around.left + col, around.top + row];
          if (px < box.left || px >= box.right || py < box.top || py >= box.bottom || !isSeen(cells[row * across + col])) continue;
          pixels ??= new Uint32Array((region = emptyPixels(width, box.bottom - box.top)).data.buffer);
          pixels[(py - box.top) * width + px - box.left] = veil;
        }
      }
    });
    return region;
  };
}

/** What a cell of the terrain `of` shows on the ground of the terrain `on`; `land` is what {@link HexScene.land} has for it. */
function patternOf(scene: HexScene, of: number, land: number, on: number): Pattern {
  const [look, below] = [scene.looks[of], scene.looks[on]];
  // Of a strip in the middle of a land of it nothing but its ground is left, and of a fence nothing.
  if (look.band || look.bridge) return groundOf(look.band?.covers === false ? below : look, scene.side);
  if (look.props.length === 0 && look.growing.length === 0 && !look.city) return groundOf(below, scene.side);
  const known = LANDS.get(look) ?? new WeakMap<TileLook, Pattern>();
  LANDS.set(look, known);
  let pattern = known.get(below);
  if (!pattern) known.set(below, pattern = landOf(scene, of, land, on));
  return pattern;
}

function groundOf(look: TileLook, side: number): Pattern {
  let pattern = GROUNDS.get(look);
  if (!pattern) {
    const along = PATTERN_CELLS * side;
    const { data } = emptyPixels(along, along);
    const middleOf = (at: number) => Math.floor((at + 0.5) * CELL_SIDE / side);
    for (let at = 0; at < along * along; at++) data.set([...look.ground(middleOf(at % along), middleOf(Math.floor(at / along)), 0), 255], at * 4);
    GROUNDS.set(look, pattern = new Uint32Array(data.buffer));
  }
  return pattern;
}

function landOf(scene: HexScene, of: number, land: number, on: number): Pattern {
  const { cells, edge } = LAND;
  const allOf = (index: number) => new Int16Array(cells * cells).fill(index);
  const small = new Land({ ...scene, cols: cells, rows: cells, west: 0, north: 0, terrain: allOf(of), land: allOf(land), ground: allOf(on), under: allOf(on), marked: new Set(), marks: [], bridges: [], gridLines: false });
  const [from, to] = [edge, cells - edge].map(cell => cell * scene.side);
  return new Uint32Array(landPainter(small)({ left: from, top: from, right: to, bottom: to }).data.buffer);
}
