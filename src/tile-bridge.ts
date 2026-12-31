import type { BridgeCell } from './bridge-cells.js';
import { BridgeWalk, StretchLine, type StretchCells } from './bridge-line.js';
import { BridgePainter, type BridgePiece } from './bridge-paint.js';
import { RULES } from './bridge-rules.js';
import { Stretch, reachOf, type BridgeColors } from './bridge-stretch.js';
import { SIDES, cellsIn, colIn, numberIn, rowIn, type CellRect, type MapPart, type MapPoint } from './hex-layout.js';
import { around, boxOfCells, cellsReaching, farthest, meet, widened, type Box, type Reach } from './tile-box.js';
import { ferryIn, picturesOf, type FerryPictures } from './tile-ferry.js';
import type { Land } from './tile-land.js';
import { LIT, type BridgeLook } from './tile-look.js';
import { BLACK, mixed, type Rgb } from './tile-pixels.js';
import { CELL_SIDE } from './tile-terms.js';
import { clamp, remembered } from './tile-values.js';

/** How far past the cells it is in a bridge is drawn, in cells. */
export const BRIDGE_REACH: Reach = { side: 1.5, up: 4.5, down: 2 };
/** The same of a ferry: no further than a bridge by what is most of that. */
const FERRY_REACH: Reach = { ...BRIDGE_REACH, side: 2.5, down: 2.6 };
/** How dark the water is under a bridge, and where one looks down on it from beside that. */
const SHADE = { under: 0.6, low: 0.45 } as const;

/** A stretch of a bridge, or all of a ferry, as it is drawn: what that goes by but for the ground around it, and what it lies in, in cells. */
export interface DrawnStretch {
  readonly key: string;
  readonly box: Box;
  /** Its pictures, drawn when they are first asked for. */
  readonly pieces: () => readonly BridgePiece[];
  /** {@link BridgePainter.carries}. */
  readonly carries: (px: number, py: number) => boolean;
}

/** The bridges of a map, a stretch at a time, and the ferries, each by itself: a stretch goes by the cells that it is in and those right around them, never by all of the bridge, so that a part of a map has the same as all of it. */
export class Bridges {
  private readonly walk: BridgeWalk;
  /** By their cells. */
  private readonly ferries: ReadonlyMap<number, BridgeCell>;
  /** By the index of its look. */
  private readonly pictures = remembered((of: number): FerryPictures => picturesOf(this.land.scene.looks[of].ferry!, this.land));
  /** By the first cell of a stretch and the side it goes on from there by; a ferry has a cell to itself. */
  private readonly known = new Map<number, DrawnStretch>();
  /** By column and row: 1 where a bridge can be drawn in that square of the map, once it is asked for. */
  private squares: Uint8Array | null = null;

  /** Those of `land`; null without any. */
  static of(land: Land): Bridges | null {
    return land.scene.bridges.length > 0 ? new Bridges(land) : null;
  }

  private constructor(private readonly land: Land) {
    const { part, scene: { bridges, looks } } = land;
    this.walk = new BridgeWalk(part, bridges.filter(({ of }) => looks[of].bridge));
    this.ferries = new Map(bridges.filter(({ of }) => looks[of].ferry).map(ferry => [ferry.cell, ferry]));
  }

  /** The pictures of the bridges that can show in `box`, in pixels, always in the same order. */
  piecesIn({ left, top, right, bottom }: Box): readonly BridgePiece[] {
    const { land: { part, scene: { side } } } = this;
    const box = { left: left / side, top: top / side, right: right / side, bottom: bottom / side };
    return this.stretchesOf(cellsReaching(part, box, this.ferries.size > 0 ? farthest([BRIDGE_REACH, FERRY_REACH]) : BRIDGE_REACH)).filter(stretch => meet(stretch.box, box)).flatMap(stretch => stretch.pieces());
  }

  /** Whether anything of a bridge is drawn in `box`, in cells. */
  isIn(box: Box): boolean {
    if (!this.mayBeIn(box)) return false;
    const { side } = this.land.scene;
    const [west, north, east, south] = [box.left, box.top, box.right, box.bottom].map(at => Math.round(at * side));
    return this.piecesIn({ left: west, top: north, right: east, bottom: south }).some(({ left, top, pixels: { width, height, data } }) => {
      for (let y = Math.max(0, north - top); y < Math.min(height, south - top); y++) {
        for (let x = Math.max(0, west - left); x < Math.min(width, east - left); x++) if (data[(y * width + x) * 4 + 3] > 0) return true;
      }
      return false;
    });
  }

  /** Whether a bridge can be drawn in `box`, in cells: most of a map is far from any, and this tells it at once. */
  mayBeIn(box: Box): boolean {
    const { land: { part, scene: { bridges } } } = this;
    if (!this.squares) {
      this.squares = new Uint8Array(part.cols * part.rows);
      for (const { cell } of bridges) for (const at of cellsIn(part, squaresOf(part, widened(boxOfCell(part, cell), this.ferries.has(cell) ? FERRY_REACH : BRIDGE_REACH)))) this.squares[at] = 1;
    }
    const { west, north, east, south } = squaresOf(part, box);
    for (let row = north; row <= south; row++) for (let col = west; col <= east; col++) if (this.squares[numberIn(part, col, row)] === 1) return true;
    return false;
  }

  /** The stretches and the ferries that have a cell in `rect`. */
  stretchesIn(rect: CellRect): readonly DrawnStretch[] {
    return this.stretchesOf(cellsIn(this.land.part, rect));
  }

  /** Whether somebody with their feet at a point of the ground, in cells, is on a bridge. */
  carries({ x, y }: MapPoint): boolean {
    const { land: { part, scene: { side } } } = this;
    // The way right before a bridge is in the cell past its last one.
    return this.stretchesOf(cellsIn(part, { west: x - 2, north: y - 2, east: x + 1, south: y + 1 })).some(stretch => stretch.carries(Math.floor(x * side), Math.floor(y * side)));
  }

  private stretchesOf(cells: readonly number[]): readonly DrawnStretch[] {
    const found = new Map(cells.flatMap(cell => this.walk.stretchesIn(cell)).map(stretch => [stretch.steps[0].cell * SIDES.length + stretch.steps[0].to, () => this.stretchOf(stretch)]));
    if (this.ferries.size > 0) {
      for (const cell of cells) {
        const ferry = this.ferries.get(cell);
        if (ferry) found.set(cell * SIDES.length, () => this.ferryOf(ferry));
      }
    }
    // By row and column, which go before each other in the same way in every part of a map.
    return [...found].sort(([a], [b]) => a - b).map(([name, drawn]) => {
      let stretch = this.known.get(name);
      if (!stretch) this.known.set(name, stretch = drawn());
      return stretch;
    });
  }

  /** The water that a ferry is in is nothing to walk on, nor are its jetties, which nobody is on in that cell. */
  private ferryOf(ferry: BridgeCell): DrawnStretch {
    const { part, scene: { keys } } = this.land;
    const { key, pieces } = ferryIn(this.land, ferry, this.pictures(ferry.of), FERRY_REACH.side + 0.5);
    let drawn: readonly BridgePiece[] | null = null;
    return { key: `${keys[ferry.of]} ${key}`, box: widened(boxOfCell(part, ferry.cell), FERRY_REACH), pieces: () => drawn ??= pieces(), carries: () => false };
  }

  private stretchOf(cells: StretchCells): DrawnStretch {
    const { land, land: { part, scene } } = this;
    const { side, view: { widens }, looks, terrain, ground, keys, marked } = scene;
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
    const painter = () => new BridgePainter(land, looks[of], rule, stretch, hasHold);
    let pieces: readonly BridgePiece[] | null = null;
    // What it knows of each pixel around the stretch is only kept where somebody walks.
    let walked: BridgePainter | null = null;
    return {
      key: JSON.stringify([keys[of], steps, before, after, ends, hasHold, reach, water, steps.map(({ cell }) => marked.has(cell))]),
      box: widened(around(steps.map(({ cell }) => boxOfCell(part, cell))), BRIDGE_REACH),
      pieces: () => pieces ??= painter().pieces(),
      carries: (px, py) => (walked ??= painter()).carries(px, py),
    };
  }
}

function boxOfCell(part: MapPart, cell: number): Box {
  const [col, row] = [colIn(part, cell), rowIn(part, cell)];
  return boxOfCells({ west: col, north: row, east: col, south: row });
}

/** The columns and rows of `part` that `box` has something of; what is past the edge counts to those along that. */
function squaresOf({ west, north, cols, rows }: MapPart, { left, top, right, bottom }: Box): CellRect {
  const [east, south] = [west + cols - 1, north + rows - 1];
  return { west: clamp(Math.floor(left), west, east), north: clamp(Math.floor(top), north, south), east: clamp(Math.floor(right), west, east), south: clamp(Math.floor(bottom), north, south) };
}

function colorsOf({ body, trim, roof, shines, lamp, inlay }: BridgeLook, water: Rgb): BridgeColors {
  return {
    body, light: mixed(body, LIT, 0.4), dark: mixed(body, BLACK, 0.25), outline: mixed(body, BLACK, 0.6), trim, trimDark: mixed(trim, BLACK, 0.3), roof, shines, lamp, inlay,
    under: mixed(water, BLACK, SHADE.under), low: mixed(water, BLACK, SHADE.low),
  };
}
