import { BridgeWalk, StretchLine, type StretchCells } from './bridge-line.js';
import { drawStretch, type BridgePiece } from './bridge-paint.js';
import { RULES } from './bridge-rules.js';
import { Stretch, reachOf, type BridgeColors } from './bridge-stretch.js';
import { SIDES, cellsIn, colIn, rowIn, type CellRect } from './hex-layout.js';
import { around, boxOfCells, cellsReaching, meet, widened, type Box, type Reach } from './tile-box.js';
import type { Land } from './tile-land.js';
import { LIT, type BridgeLook } from './tile-look.js';
import { BLACK, mixed, type Rgb } from './tile-pixels.js';
import { CELL_SIDE } from './tile-terms.js';

/** How far past the cells it is in a bridge is drawn, in cells. */
export const BRIDGE_REACH: Reach = { side: 1.5, up: 4.5, down: 2 };
/** How dark the water is under a bridge, and where one looks down on it from beside that. */
const SHADE = { under: 0.6, low: 0.45 } as const;

/** A stretch of a bridge as it is drawn: what that goes by but for the ground around it, and what it lies in, in cells. */
export interface DrawnStretch {
  readonly key: string;
  readonly box: Box;
  /** Its pictures, drawn when they are first asked for. */
  readonly pieces: () => readonly BridgePiece[];
}

/** The bridges of a map, a stretch at a time: each goes by the cells that it is in and those right around them, never by all of the bridge, so that a part of a map has the same as all of it. */
export class Bridges {
  private readonly walk: BridgeWalk;
  /** By the first cell of a stretch and the side it goes on from there by. */
  private readonly known = new Map<number, DrawnStretch>();

  /** Those of `land`; null without any. */
  static of(land: Land): Bridges | null {
    return land.scene.bridges.length > 0 ? new Bridges(land) : null;
  }

  private constructor(private readonly land: Land) {
    this.walk = new BridgeWalk(land.part, land.scene.bridges);
  }

  /** The pictures of the bridges that can show in `box`, in pixels, always in the same order. */
  piecesIn({ left, top, right, bottom }: Box): readonly BridgePiece[] {
    const { land: { part, scene: { side } } } = this;
    const box = { left: left / side, top: top / side, right: right / side, bottom: bottom / side };
    return this.stretchesOf(cellsReaching(part, box, BRIDGE_REACH)).filter(stretch => meet(stretch.box, box)).flatMap(stretch => stretch.pieces());
  }

  /** The stretches that have a cell in `rect`. */
  stretchesIn(rect: CellRect): readonly DrawnStretch[] {
    return this.stretchesOf(cellsIn(this.land.part, rect));
  }

  private stretchesOf(cells: readonly number[]): readonly DrawnStretch[] {
    const found = new Map(cells.flatMap(cell => this.walk.stretchesIn(cell)).map(stretch => [stretch.steps[0].cell * SIDES.length + stretch.steps[0].to, stretch]));
    // By row and column, which go before each other in the same way in every part of a map.
    return [...found].sort(([a], [b]) => a - b).map(([name, cells]) => {
      let stretch = this.known.get(name);
      if (!stretch) this.known.set(name, stretch = this.stretchOf(cells));
      return stretch;
    });
  }

  private stretchOf(cells: StretchCells): DrawnStretch {
    const { land, land: { part, scene } } = this;
    const { side, view: { widens }, looks, terrain, ground, keys } = scene;
    const { steps, ends, hasHold, before, after } = cells;
    const of = terrain[steps[0].cell];
    const look = looks[of].bridge!;
    const rule = RULES[look.form](look);
    const line = new StretchLine(part, cells);
    const reach = reachOf(line, ends, look.size, (at, off) => {
      const [x, y] = line.beside(at, off * widens);
      return land.showsWater(Math.floor(x * side), Math.floor(y * side));
    });
    const water = looks[ground[steps[steps.length >> 1].cell]].base;
    const stretch = new Stretch(line, cells, reach, rule.shape, colorsOf(look, water), CELL_SIDE / side / widens);
    let pieces: readonly BridgePiece[] | null = null;
    return {
      key: JSON.stringify([keys[of], steps, before, after, ends, hasHold, reach, water]),
      box: widened(around(steps.map(({ cell }) => {
        const [col, row] = [colIn(part, cell), rowIn(part, cell)];
        return boxOfCells({ west: col, north: row, east: col, south: row });
      })), BRIDGE_REACH),
      pieces: () => pieces ??= drawStretch(land, looks[of], rule, stretch, hasHold),
    };
  }
}

function colorsOf({ body, trim, roof, shines, lamp, inlay }: BridgeLook, water: Rgb): BridgeColors {
  return {
    body, light: mixed(body, LIT, 0.4), dark: mixed(body, BLACK, 0.25), outline: mixed(body, BLACK, 0.6), trim, trimDark: mixed(trim, BLACK, 0.3), roof, shines, lamp, inlay,
    under: mixed(water, BLACK, SHADE.under), low: mixed(water, BLACK, SHADE.low),
  };
}
