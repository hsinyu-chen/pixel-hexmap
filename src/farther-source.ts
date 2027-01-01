import type { CellSource } from './cell-source.js';
import { SIDES, pastSide, type GridSize, type MapPart } from './hex-layout.js';
import { UNSEEN, assertHexMap, assertPart, kindOf } from './hex-map.js';
import type { TerrainLook } from './looks.js';
import type { TerrainKind } from './styles.js';

/** The side of the parts that a source is asked for, in cells, and how many of them at once at most. */
export const [ASKED, AT_ONCE] = [256, 4];
/** How many times a line is made thinner, by the cells of one of three colors at a time. */
const [ROUNDS, COLORS] = [2, 3];
/** How far around a part its cells depend on others: one each time, and one more for whether houses are shown, which goes by the cells beside those. */
export const RIM = ROUNDS * COLORS + 1;

/** What a cell farther away tells apart in what it stands for. */
const GROUP = { land: 0, river: 1, road: 2, wall: 3, gate: 4, houses: 5, ferry: 6, jetty: 7, yard: 8 } as const;
const GROUP_NAMES = Object.keys(GROUP);
const GROUP_OF: Readonly<Partial<Record<TerrainKind, keyof typeof GROUP>>> = {
  river: 'river', road: 'road', track: 'road', bridge: 'road', wall: 'wall', fence: 'wall', gate: 'gate', ferry: 'ferry',
  town: 'houses', city: 'houses', villas: 'houses', structure: 'houses', manor: 'houses', square: 'houses', industry: 'houses', ruins: 'houses',
};
/** What is no more than a part of its surroundings when it is small: a ferry is a jetty in a harbour and no way across, a wall is around a yard and not around a town, a track is a lane among houses and no road. */
const SMALL_GROUP_OF: Readonly<Partial<Record<TerrainKind, keyof typeof GROUP>>> = { ferry: 'jetty', wall: 'yard', gate: 'yard', track: 'yard' };
const groupOf = (look: TerrainLook): number => {
  const kind = kindOf(look);
  const isSmall = look && typeof look === 'object' && 'kind' in look && look.size === 'small';
  return GROUP[(kind && (isSmall && SMALL_GROUP_OF[kind] || GROUP_OF[kind])) ?? 'land'];
};
/** What a river ends in. */
const WATER: readonly (TerrainKind | null)[] = ['sea', 'lake'];

/** The same land as that of another source from farther away. */
export interface FartherSource extends CellSource {
  /** The parts of the other source that a part of this one is made from. As long as none of these changes, neither does it: a key to keep it under is made from theirs and the part itself. */
  partsUnder(part: MapPart): readonly MapPart[];
  cellsIn(part: MapPart): Promise<Int32Array>;
}

/**
 * The land of `source` with `by` × `by` of its cells in each: the terrain that most of them have, but rivers and roads, and the tracks, walls, gates and ferries that are not `small`, wherever they are,
 * one cell wide unless they were wider than `by`. Houses show where they are a third of a cell, and in a cell that has more of them than any beside it, but for one with a gate or a ferry. It is unseen
 * where most of it is. A part has the same cells whichever others are asked for. For each one `source` is asked anew, for parts of 256 × 256 cells counted from its corner, or less at its edges,
 * four at once at most; nothing of them is kept. `by` is an odd number, so that the rows stand as those of `source` do.
 */
export function fartherSource(source: CellSource, by: number): FartherSource {
  if (!Number.isInteger(by) || by < 3 || by % 2 === 0) throw new Error(`\`by\` is ${String(by)}; it takes an odd number from 3.`);
  const { looks } = source;
  const size: GridSize = { cols: Math.ceil(source.cols / by), rows: Math.ceil(source.rows / by) };
  const [kinds, groups] = [looks.map(kindOf), looks.map(groupOf)];

  /** A part with what is around it, as far as the map goes. */
  const around = ({ west, north, cols, rows }: MapPart): MapPart => {
    const [left, top] = [Math.max(0, west - RIM), Math.max(0, north - RIM)];
    return { west: left, north: top, cols: Math.min(size.cols, west + cols + RIM) - left, rows: Math.min(size.rows, north + rows + RIM) - top };
  };
  const partsUnder = (part: MapPart): readonly MapPart[] => {
    assertPart(part, size);
    const { west, north, cols, rows } = around(part);
    const parts: MapPart[] = [];
    for (let top = Math.floor(north * by / ASKED) * ASKED; top < Math.min(source.rows, (north + rows) * by); top += ASKED) {
      for (let left = Math.floor(west * by / ASKED) * ASKED; left < Math.min(source.cols, (west + cols) * by); left += ASKED) {
        parts.push({ west: left, north: top, cols: Math.min(ASKED, source.cols - left), rows: Math.min(ASKED, source.rows - top) });
      }
    }
    return parts;
  };

  return {
    ...size,
    looks,
    partsUnder,
    cellsIn: async part => {
      const left = [...partsUnder(part)];
      const tally = new Tally(around(part), by, kinds, groups);
      const askOn = async () => {
        for (let under = left.shift(); under; under = left.shift()) {
          const cells = await source.cellsIn(under);
          assertHexMap({ cols: under.cols, rows: under.rows, cells, looks });
          tally.count(cells, under);
        }
      };
      try {
        await Promise.all(Array.from({ length: AT_ONCE }, askOn));
      } finally {
        left.length = 0;
      }
      return tally.cellsOf(part);
    },
  };
}

/** What there is of each terrain in the cells of a part of a map from farther away. */
class Tally {
  /** For each cell its terrains, each followed by how many of the cells in it have that. */
  private readonly found: number[][];
  private readonly times: Uint32Array;

  constructor(private readonly part: MapPart, private readonly by: number, private readonly kinds: readonly (TerrainKind | null)[], private readonly groups: readonly number[]) {
    this.found = Array.from({ length: part.cols * part.rows }, () => []);
    this.times = new Uint32Array(kinds.length + 1);
  }

  /** Counts the cells of a part of the map from close up. */
  count(cells: ArrayLike<number>, under: MapPart): void {
    const { part, by, times } = this;
    const [south, east] = [under.north + under.rows, under.west + under.cols];
    for (let row = Math.max(part.north, Math.floor(under.north / by)); row < Math.min(part.north + part.rows, Math.ceil(south / by)); row++) {
      for (let col = Math.max(part.west, Math.floor(under.west / by)); col < Math.min(part.west + part.cols, Math.ceil(east / by)); col++) {
        const seen: number[] = [];
        for (let y = Math.max(row * by, under.north); y < Math.min(row * by + by, south); y++) {
          for (let x = Math.max(col * by, under.west); x < Math.min(col * by + by, east); x++) {
            const look = cells[(y - under.north) * under.cols + x - under.west];
            if (times[look - UNSEEN]++ === 0) seen.push(look);
          }
        }
        this.add(this.found[(row - part.north) * part.cols + col - part.west], seen);
      }
    }
  }

  /** The cells of `of`, which has all that they go by around it. */
  cellsOf(of: MapPart): Int32Array {
    const { part, found, groups, kinds } = this;
    /** By the group and the cell the terrain that there is most of, the lower one of two alike; -1 for none. */
    const most = GROUP_NAMES.map(() => new Int32Array(found.length).fill(-1));
    const houses = new Uint32Array(found.length);
    const all = new Uint32Array(found.length);
    const unseen = new Uint32Array(found.length);
    found.forEach((list, cell) => {
      const best = most.map(() => 0);
      for (let i = 0; i < list.length; i += 2) {
        const [look, times] = [list[i], list[i + 1]];
        all[cell] += times;
        if (look === UNSEEN) { unseen[cell] = times; continue; }
        const group = groups[look];
        if (group === GROUP.houses) houses[cell] += times;
        if (times < best[group] || times === best[group] && look > most[group][cell]) continue;
        best[group] = times;
        most[group][cell] = look;
      }
    });
    // Where a jetty is all of a river that is in a cell, the river is that beside it.
    most[GROUP.river] = most[GROUP.river].map((look, cell) => (look >= 0 || most[GROUP.jetty][cell] < 0 ? look : Math.max(-1, ...this.beside(cell).map(other => (other < 0 ? -1 : most[GROUP.river][other])))));
    /** Whether there are more houses in a cell than in any beside it, so that a small settlement can still be found. */
    const isPeak = (cell: number) => houses[cell] > 0 && this.beside(cell).every(other => other < 0 || houses[other] < houses[cell] || houses[other] === houses[cell] && other > cell);
    const isBuilt = found.map((_, cell) => houses[cell] * 3 >= all[cell] && houses[cell] > 0 || isPeak(cell));
    const isWater = found.map((_, cell) => most[GROUP.land][cell] >= 0 && WATER.includes(kinds[most[GROUP.land][cell]]));
    const lineOf = (...of: readonly number[]) => found.map((_, cell) => of.some(group => most[group][cell] >= 0));
    const river = this.thinned(lineOf(GROUP.river, GROUP.ferry), isWater);
    // A road that comes to a few houses goes on by them to where there are more.
    const road = this.thinned(lineOf(GROUP.road, GROUP.gate, GROUP.houses), isBuilt);
    const wall = this.thinned(lineOf(GROUP.wall, GROUP.gate), []);
    const lookIn = (cell: number): number => {
      if (unseen[cell] * 2 > all[cell]) return UNSEEN;
      const shown = [
        GROUP.gate, GROUP.ferry, ...isBuilt[cell] ? [GROUP.houses] : [],
        ...road[cell] ? [GROUP.road, GROUP.houses] : [], ...river[cell] ? [GROUP.river] : [], ...wall[cell] ? [GROUP.wall] : [],
        // Where a line is all there is it shows as wide as it is.
        GROUP.land, GROUP.river, GROUP.road, GROUP.wall, GROUP.houses, GROUP.jetty, GROUP.yard,
      ];
      return most[shown.find(group => most[group][cell] >= 0)!][cell];
    };
    return Int32Array.from({ length: of.cols * of.rows }, (_, cell) => lookIn((of.north - part.north + Math.floor(cell / of.cols)) * part.cols + of.west - part.west + cell % of.cols));
  }

  /** Takes note of the terrains `seen` in a cell, and forgets how many times they were. */
  private add(list: number[], seen: readonly number[]): void {
    for (const look of seen) {
      const at = list.findIndex((one, i) => i % 2 === 0 && one === look);
      if (at < 0) list.push(look, this.times[look - UNSEEN]);
      else list[at + 1] += this.times[look - UNSEEN];
      this.times[look - UNSEEN] = 0;
    }
  }

  /** A line without the cells that it, and what it leads to, hold together without. Those of a color are never beside each other, so that each can go by itself. */
  private thinned(line: boolean[], ends: readonly boolean[]): readonly boolean[] {
    const { part } = this;
    const cells = [...line.keys()].filter(cell => line[cell] && !ends[cell]);
    for (let turn = 0; turn < ROUNDS * COLORS; turn++) {
      for (const cell of cells) {
        const [col, row] = [part.west + cell % part.cols, part.north + Math.floor(cell / part.cols)];
        if (!line[cell] || (col - Math.floor(row / 2) + 2 * row) % COLORS !== turn % COLORS) continue;
        const on = this.beside(cell).map(other => other >= 0 && (line[other] || ends[other]));
        const count = on.filter(is => is).length;
        if (count > 1 && count < SIDES.length && on.filter((is, side) => is && !on.at(side - 1)).length === 1) line[cell] = false;
      }
    }
    return line;
  }

  /** The cells past each side of a cell; -1 for one that is off the part. */
  private beside(cell: number): readonly number[] {
    const { west, north, cols, rows } = this.part;
    return SIDES.map((_, side) => {
      const [col, row] = pastSide(west + cell % cols, north + Math.floor(cell / cols), side);
      return col >= west && row >= north && col < west + cols && row < north + rows ? (row - north) * cols + col - west : -1;
    });
  }
}
