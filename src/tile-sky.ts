import { cellIn, centerIn, placeOf, type MapPoint } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import { one, type AboveLook } from './tile-above.js';
import { distanceTo, pointsAround } from './tile-around.js';
import { farthestAlong, widened, type Box, type Reach } from './tile-box.js';
import type { Standing } from './tile-land.js';
import { hash } from './tile-noise.js';
import { lightReach } from './tile-sprite.js';
import { CELL_SIDE } from './tile-recipe.js';
import type { HexScene } from './hex-scene.js';
import { remembered } from './tile-values.js';

/** How far past the last of it what floats there would be gone, in cells: it thins out on the way. */
const FADE = 0.6;

/** Something that floats over a map, as strong as `share`, behind what stands there or before it. */
export interface Floating extends Standing {
  readonly share: number;
  readonly isBehind: boolean;
}

/** What floats over the terrains of a scene. Cells with the same over them are one piece of it, whatever their ground is. */
export interface Sky {
  /** How far off its cell anything is drawn, in cells. */
  readonly reach: Reach;
  /** How many cells off one that changes the last are that something else floats over then. */
  readonly influence: number;
  /** How many cells around a part of the map what floats there goes by at most. */
  readonly room: number;
  /** What has its middle in a cell. */
  readonly over: (cell: number) => readonly Floating[];
}

/** The sky of `scene`; null where nothing floats. */
export function skyOf(scene: HexScene): Sky | null {
  const { terrain, looks, side } = scene;
  const part = placeOf(scene);
  const layers = [...new Map(looks.flatMap(({ above }) => (above ? [[above.key, above] as const] : []))).values()];
  if (layers.length === 0) return null;
  const keyOf = (cell: number) => (cell < 0 || terrain[cell] === UNSEEN ? undefined : looks[terrain[cell]].above?.key);

  const layerOver = (cell: number, { key, salt, share, pictures, rule: { apart, spreads, behind } }: AboveLook): readonly Floating[] => {
    const centre = centerIn(part, cell);
    const isOver = keyOf(cell) === key;
    const outside = (at: MapPoint) => (isOver ? 0 : distanceTo(part, at, spreads + FADE, other => keyOf(other) === key));
    if (outside(centre) >= spreads + FADE) return [];
    const [across, down] = [apart[0] / CELL_SIDE, apart[1] / CELL_SIDE];
    return pointsAround(centre, [across, down], (i, j) => {
      const chance = (k: number) => hash(i, j, salt + k);
      return { x: (i + chance(1)) * across, y: (j + chance(2)) * down, chance };
    }).filter(at => cellIn(part, at) === cell).flatMap(({ x, y, chance }): readonly Floating[] => {
      const off = outside({ x, y });
      const near = 1 - off / (spreads + FADE);
      if (off > spreads || chance(3) >= share * (off > 0 ? 0.35 + near * 0.6 : 1)) return [];
      const prop = one(pictures, chance(4));
      return [{ prop, x, foot: y + prop.height / 2, share: 0.45 + near * 0.55, isBehind: chance(5) < behind }];
    });
  };

  const farthest = (length: 'width' | 'height') => Math.max(...layers.map(({ pictures }) => pictures[0][length])) / 2 + 1 / side + lightReach(layers.flatMap(({ pictures }) => pictures));
  // The place of a picture is rounded to whole pixels.
  const reach: Reach = { side: farthest('width'), up: farthest('height'), down: farthest('height') };
  const influence = Math.ceil(Math.max(...layers.map(({ rule }) => rule.spreads)) * 1.2) + 1;
  return {
    reach,
    influence,
    room: farthestAlong(reach) + influence + 1,
    over: remembered(cell => (terrain[cell] === UNSEEN ? [] : layers.flatMap(layer => layerOver(cell, layer)))),
  };
}

/** What `floating` is drawn in at `side` pixels a cell, in cells. */
export function boxOfFloating({ prop, x, foot }: Floating, side: number): Box {
  const room = 1 / side + lightReach([prop]);
  return widened({ left: x - prop.width / 2, top: foot - prop.height, right: x + prop.width / 2, bottom: foot }, { side: room, up: room, down: room });
}
