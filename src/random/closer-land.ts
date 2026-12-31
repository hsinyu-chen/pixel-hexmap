import type { Beside } from '../bridge-cells.js';
import { groundUnderBridges, waterUnderFerries } from '../bridge-ground.js';
import { centerAt, farFrom, neighborsOf, wholeOf, type GridSize, type MapPoint } from '../hex-layout.js';
import { UNSEEN, kindOf, type HexMap } from '../hex-map.js';
import { WAY, type Net } from './closer-lines.js';
import { ALONE, RING, WATER, type Kind, type Settlements } from './closer-towns.js';
import { stepsFrom, type Grid } from './grid.js';

type Kinds = readonly Kind[];

/** What the picture counts a kind of terrain as where two of them are as many. */
const heightOf = (kind: Kind) => (WATER.includes(kind) ? 0 : 1);

/** What is known of a cell of the first map: its number, that of its look on the closer one or {@link UNSEEN}, the settlement that is built there, the one whose walls are around it, both -1 for none, and the sum of its {@link TRAITS}. */
export type KnownCell = readonly [cell: number, look: number, town: number, inside: number, traits: number];
/** The cells that a cell takes its land from on the side of a wall that has the settlement `inside` in it, -1 for outside of all; there are none where nobody ever saw one. */
export type KnownLand = readonly [cell: number, inside: number, ...from: number[]];

/** A cell with something on it that is no land, one that a wall goes through, and one that is on both sides of a wall, or of a river that a town ends at, under a bridge too. */
const TRAITS = { covered: 1, walled: 2, between: 4 } as const;
/** How many cells away the land is at most that a line takes. */
const FARTHEST = 9;

/** `map` without its ferries: with the water beside them in their cells, and a lake where there is none. */
export function withoutFerries(map: HexMap): HexMap {
  const kinds = map.looks.map(kindOf);
  if (!kinds.includes('ferry')) return map;
  const cells = waterUnderFerries(Int16Array.from(map.cells), wholeOf(map), kinds.map(kind => ({ height: heightOf(kind), isWater: kind === 'river' || WATER.includes(kind), isFerry: kind === 'ferry' })));
  return { ...map, cells, looks: map.looks.map((look, i) => (kinds[i] !== 'ferry' ? look : typeof look === 'object' ? { ...look, kind: 'lake' as const } : 'lake')) };
}

/** The terrain of each cell of a map, but of a bridge over the sea or a lake that of the water, as the picture of a map in built-in looks has it there. Only the picture counts two looks of one water as one, so where several waters meet it can have another of them. */
export function terrainUnderBridges(map: HexMap): readonly number[] {
  const kinds = map.looks.map(kindOf);
  const besides = kinds.map((kind): Beside => (kind === 'bridge' ? 'bridge' : kind === 'river' || WATER.includes(kind) ? 'water' : WAY.includes(kind) ? 'way' : RING.includes(kind) ? 'wall' : 'land'));
  const under = groundUnderBridges(Int16Array.from(map.cells), wholeOf(map), kinds.map(kind => ({ footing: 'land', height: heightOf(kind) })), besides);
  return Array.from(under, (look, cell) => (look !== UNSEEN && WATER.includes(kinds[look]) ? look : map.cells[cell]));
}

/** The land of a map, to tell what the closer one takes from where. */
export class FirstLand {
  private readonly areAlone: readonly boolean[];
  private readonly found = new Map<string, readonly number[]>();

  constructor(private readonly grid: Grid, private readonly kinds: Kinds, private readonly settlements: Settlements, private readonly walls: Net, private readonly isSeen: (cell: number) => boolean) {
    this.areAlone = settlements.all.map(({ cells }) => cells.every(cell => ALONE.includes(kinds[cell])));
  }

  traitsOf(cell: number): number {
    const outside = this.isInside(cell) ? this.grid.neighbours[cell].filter(one => !this.isInside(one)) : [];
    const isParted = this.kinds[cell] === 'river' ? outside.some(one => this.isLand(one)) : WAY.includes(this.kinds[cell]) && outside.some(one => !RING.includes(this.kinds[one]));
    return (this.isLand(cell) ? 0 : TRAITS.covered) + (this.walls.has(cell) ? TRAITS.walled : 0) + (this.walls.has(cell) || isParted ? TRAITS.between : 0);
  }

  /** The cells that {@link LandUnder} asks for `cell`, and all that it asks for the land of. */
  readonly askedFor = (cell: number): { readonly cells: readonly number[]; readonly lands: readonly KnownLand[] } => {
    if (!this.isSeen(cell)) return { cells: [cell], lands: [] };
    const sides = (this.traitsOf(cell) & TRAITS.between) === 0 ? [] : this.grid.neighbours[cell];
    const lands = [cell, ...sides.filter(side => this.isSeen(side))].filter(side => !this.isLand(side) || side !== cell && WATER.includes(this.kinds[side]))
      .map((side): KnownLand => this.landOf(side !== cell && WATER.includes(this.kinds[side]) ? cell : side, this.settlements.walledIn[side]));
    return { cells: [cell, ...sides, ...lands.flatMap(([, , ...from]) => from)], lands };
  };

  private landOf(cell: number, inside: number): KnownLand {
    const { grid, kinds, settlements: { of, walledIn } } = this;
    const key = `${cell} ${inside}`;
    let land = this.found.get(key);
    if (!land) {
      const town = inside >= 0 ? inside : this.townAround(cell);
      land = [];
      for (let far = 1; land.length === 0 && far < FARTHEST; far++) {
        land = [...stepsFrom(grid, cell, far).keys()].filter(one => this.isLand(one) && this.isSeen(one) && !WATER.includes(kinds[one]) && walledIn[one] === inside && (of[one] < 0 || of[one] === town));
      }
      this.found.set(key, land);
    }
    return [cell, inside, ...land];
  }

  /** The settlement that `cell` is in the middle of, not only at its edge. */
  private townAround(cell: number): number {
    const { settlements: { of, walledIn } } = this;
    return walledIn[cell] >= 0 ? walledIn[cell] : this.grid.neighbours[cell].map(beside => of[beside]).find((town, i, towns) => town >= 0 && towns.indexOf(town) < i) ?? -1;
  }

  private isInside(cell: number): boolean {
    return this.settlements.walledIn[cell] >= 0;
  }

  private isLand(cell: number): boolean {
    const kind = this.kinds[cell];
    return !([...RING, ...WAY, 'river'] as Kinds).includes(kind) && !(ALONE.includes(kind) && this.areAlone[this.settlements.of[cell]]);
  }
}

/** Whose land there is on the closer map, from what is known of the first one. */
export class LandUnder {
  private readonly known: ReadonlyMap<number, KnownCell>;
  private readonly from: ReadonlyMap<string, readonly number[]>;
  private readonly sides = new Map<number, readonly number[]>();

  constructor(private readonly first: GridSize, cells: readonly KnownCell[], lands: readonly KnownLand[], private readonly kinds: ReadonlyMap<number, Kind>) {
    this.known = new Map(cells.map(one => [one[0], one]));
    this.from = new Map(lands.map(([cell, inside, ...from]) => [`${cell} ${inside}`, from]));
  }

  lookOf(cell: number): number {
    return this.known.get(cell)![1];
  }

  /** The kind of a cell; null for none, and for -1. */
  kindOf(cell: number): Kind {
    return cell < 0 ? null : this.kinds.get(this.lookOf(cell)) ?? null;
  }

  /** The settlement that is built in a cell; -1 for none, and for a cell of -1. */
  townOf(cell: number): number {
    return cell < 0 ? -1 : this.known.get(cell)![2];
  }

  /** The settlement whose walls are around a cell; -1 for none, and for a cell of -1. */
  insideOf(cell: number): number {
    return cell < 0 ? -1 : this.known.get(cell)![3];
  }

  isSeen(cell: number): boolean {
    return this.lookOf(cell) !== UNSEEN;
  }

  /** Whether a wall goes through a cell, or a river that a town ends at, so that it is on both sides. */
  isBetween(cell: number): boolean {
    return this.has(cell, TRAITS.between);
  }

  /** The cell of the map whose land a point has that is in the cell `within`: that itself, or where that has a line on it the nearest beside it that has none, on the same side of a wall; -1 where nobody ever saw one. */
  at(within: number, point: MapPoint): number {
    if (!this.isSeen(within)) return within;
    if (!this.has(within, TRAITS.walled)) return this.beside(within, within, point);
    let sides = this.sides.get(within);
    if (!sides) this.sides.set(within, sides = neighborsOf(this.first, within).filter(one => !this.has(one, TRAITS.walled) && this.isSeen(one)));
    return this.beside(this.nearestOf(sides, point) ?? within, within, point);
  }

  /** In the same way what a point in `within` has that is on the side of a wall or a river that the cell `side` is on. */
  beside(side: number, within: number, point: MapPoint): number {
    const isPastWater = side !== within && WATER.includes(this.kindOf(side));
    if (!isPastWater && !this.has(side, TRAITS.covered)) return side;
    return this.nearestOf(this.from.get(`${isPastWater ? within : side} ${this.insideOf(side)}`)!, point) ?? -1;
  }

  private has(cell: number, trait: number): boolean {
    return (this.known.get(cell)![4] & trait) !== 0;
  }

  private nearestOf(cells: readonly number[], point: MapPoint): number | undefined {
    const { cols } = this.first;
    let [best, least]: [number | undefined, number] = [undefined, Infinity];
    for (const cell of cells) {
      const far = farFrom(centerAt(cell % cols, Math.floor(cell / cols)), point);
      if (far < least) [best, least] = [cell, far];
    }
    return best;
  }
}
