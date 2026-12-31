import { SIDES, besideIn, placeOf, runsOf, type CellRect, type GridSize, type MapPart } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { HexScene } from './hex-scene.js';
import type { Bands } from './tile-bands.js';
import { Depth } from './tile-depth.js';
import type { GrowingProp, TileLook } from './tile-look.js';
import { clamp, decided, remembered, shared } from './tile-values.js';

/** How many cells around another whether that one climbs goes by at most. */
export const CLIMB_ROOM = 9;

/** From how far off all that is no mountain a cell counts as inside the mountains, and from how far on as deep in them, in cells. */
const INSIDE = { from: 0.35, to: 1.75 } as const;
/** How many cells beside each other around one of a water are wet at most where its arms meet: along one two cells wide there are more. */
const MOST_IN_ARMS = 3;
/** How many waters run off at least from four cells side by side that are where those meet, not a pond. */
const LEAST_ARMS = 3;
/** The most that {@link ClimbCells.apart} counts, in cells. */
const FAR_OFF = 255;

/** The cells of the ways and waters of a scene that climb, as those with mountains around them do: the waters by themselves, then the ways by what they go over. Each is looked at once it is asked for. */
export class ClimbCells {
  /** Those of `scene`, whose ways run as `bands` has them; null where by its looks alone none can climb. */
  static of(scene: HexScene, bands: Bands | null): ClimbCells | null {
    return mayClimb(scene) ? new ClimbCells(scene, bands) : null;
  }

  private overMountains: HexScene | null = null;
  private distances: Uint8Array | null = null;
  private climbing: readonly number[] | null = null;
  private depth: Depth | null = null;
  private readonly part: MapPart;
  /** The cells of the bridges and the ferries. */
  private readonly crossed: ReadonlySet<number>;

  private constructor(private readonly scene: HexScene, private readonly bands: Bands | null) {
    this.part = placeOf(scene);
    this.crossed = new Set(scene.bridges.map(({ cell }) => cell));
  }

  /** The scene with the mountains beside it in each cell that climbs; the scene itself where none does. */
  get risen(): HexScene {
    return this.overMountains ??= this.newRisen();
  }

  /** By cell: how many columns or rows off the nearest one is that climbs, at most {@link FAR_OFF}. */
  get apart(): Uint8Array {
    return this.distances ??= apartFrom(this.part, this.allThatClimb);
  }

  /** What `of` has for each of the cells that climb in `rect`, row by row. */
  near<T>({ west, north, east, south }: CellRect, of: (cell: number) => readonly T[]): readonly T[] {
    const { apart, part, part: { cols, rows } } = this;
    const [firstCol, lastCol] = [Math.max(0, Math.floor(west) - part.west), Math.min(cols - 1, Math.floor(east) - part.west)];
    const lastRow = Math.min(rows - 1, Math.floor(south) - part.north);
    const all: T[] = [];
    for (let row = Math.max(0, Math.floor(north) - part.north); row <= lastRow; row++) {
      // None of the cells climbs that are nearer than the nearest that does.
      for (let col = firstCol; col <= lastCol; col += Math.max(1, apart[row * cols + col])) {
        if (apart[row * cols + col] === 0) for (const one of of(row * cols + col)) all.push(one);
      }
    }
    return all;
  }

  /** Whether a cell climbs. A water that goes under something flat lies flat on both sides of it, or it would end there twice. */
  readonly climbs = decided((cell: number): boolean => this.goesUp(cell) && !(this.isWater(cell) && [cell, ...this.beside(cell)].some(at => this.isFlatBridge(at))));

  /** How far inside the mountains a cell of {@link risen} is, from 0 at their edge to 1 deep in them. */
  insideOf(cell: number): number {
    const { risen, risen: { looks } } = this;
    this.depth ??= new Depth(risen, risen.terrain, of => of !== undefined && of !== UNSEEN && isMountain(looks[of]));
    return clamp((this.depth.ofCell(cell) - INSIDE.from) / (INSIDE.to - INSIDE.from), 0, 1);
  }

  isWater(cell: number): boolean {
    return this.lookOf(cell)?.liquid === true;
  }

  private get allThatClimb(): readonly number[] {
    if (this.climbing) return this.climbing;
    const { terrain, looks } = this.scene;
    const cells: number[] = [];
    terrain.forEach((of, cell) => { if (of !== UNSEEN && looks[of].climbs && this.climbs(cell)) cells.push(cell); });
    return this.climbing = cells;
  }

  private newRisen(): HexScene {
    const { scene, allThatClimb: cells } = this;
    if (cells.length === 0) return scene;
    const [terrain, land, ground] = [scene.terrain, scene.land, scene.ground].map(list => list.slice());
    const under = scene.under === scene.ground ? ground : scene.under.slice();
    for (const cell of cells) {
      const mountain = this.mountainOf(cell);
      terrain[cell] = scene.terrain[mountain];
      land[cell] = ground[cell] = under[cell] = scene.land[mountain];
    }
    return { ...scene, terrain, land, ground, under };
  }

  /** The cell with the highest mountains beside one that climbs; without any there, beside the ones that it goes along with. */
  private mountainOf(cell: number): number {
    const mountainsBeside = (at: number) => this.beside(at).filter(next => this.isMountainous(next));
    const own = mountainsBeside(cell);
    const heightOf = (at: number) => tallestIn(this.scene.looks[this.scene.terrain[at]]);
    return (own.length > 0 ? own : this.climbingAlong(cell).flatMap(mountainsBeside)).reduce((best, at) => (heightOf(at) > heightOf(best) ? at : best));
  }

  /** Whether a cell goes up by the mountains around it, or fills a gap between others of the same way that do. */
  private readonly goesUp = decided((cell: number): boolean => this.goesUpByItself(cell) || (this.isFree(cell) && this.climbingAlong(cell).length > 1));

  /** The cells of the same way or water beside a cell that go up without it. */
  private climbingAlong(cell: number): number[] {
    const { ground } = this.scene;
    return this.beside(cell).filter(at => ground[at] === ground[cell] && this.goesUpByItself(at));
  }

  /** A single cell between mountains stays flat; a water beside nothing but ways is one. */
  private readonly goesUpByItself = decided((cell: number): boolean => this.fits(cell) && this.beside(cell).some(at => (this.isWater(at) || !this.isWater(cell)) && this.fits(at)));

  /** Whether at least two cells beside a free one, and more than half of the land there, are mountains. */
  private readonly fits = decided((cell: number): boolean => {
    if (!this.isFree(cell)) return false;
    const land = this.beside(cell).filter(at => this.isLand(at));
    const mountains = land.filter(at => this.isMountainous(at));
    return mountains.length > 1 && mountains.length * 2 > land.length;
  });

  /** Whether a cell is of what climbs and nothing keeps it flat: not being water wider than a cell, no wall that it goes through, and no water that it goes over that does not go up itself. */
  private readonly isFree = decided((cell: number): boolean => {
    const look = this.lookOf(cell);
    if (!look?.climbs) return false;
    if (look.liquid) return !this.isWide(cell);
    if (this.beside(cell).some(at => this.lookOf(at)?.band?.wall && this.bands?.isGate(cell, this.scene.ground[at]))) return false;
    return !this.isOverWater(cell) || this.beside(cell).every(at => !this.isWater(at) || this.goesUp(at));
  });

  /** Whether a water, with the ways that run along in it, is wider than a cell at one, or has a corner of such a part there. Arms of it that touch where they meet are not. */
  private readonly isWide = decided((cell: number): boolean => {
    const most = this.wetInRow(cell);
    return most > MOST_IN_ARMS || (most > 1 && (this.beside(cell).some(at => this.isWet(at) && this.wetInRow(at) > MOST_IN_ARMS) || this.isInPond(cell)));
  });

  /** Whether a cell is one of four of water as close to each other as they can lie, with too few arms to be where waters meet. */
  private isInPond(cell: number): boolean {
    const pondsFrom = (end: number) => SIDES.map((_, side) => {
      const next = (side + 1) % SIDES.length;
      const [one, other] = [side, next].map(by => this.besideBy(end, by));
      return [end, one, other, this.besideBy(one, next)];
    });
    return [cell, ...this.beside(cell)].flatMap(pondsFrom).some(pond => pond.includes(cell) && pond.every(at => this.isWater(at)) && this.armsOf(pond) < LEAST_ARMS);
  }

  private besideBy(cell: number, side: number): number {
    return cell < 0 ? cell : besideIn(this.scene, cell)[side];
  }

  /** How many waters run off from `cells`, those that touch each other there counted as one. */
  private armsOf(cells: readonly number[]): number {
    const around = [...new Set(cells.flatMap(at => this.beside(at)))].filter(at => !cells.includes(at) && this.isWater(at));
    return around.length - around.flatMap(at => this.beside(at)).filter(at => around.includes(at)).length / 2;
  }

  /** How many cells beside each other around one are wet. */
  private wetInRow(cell: number): number {
    return Math.max(0, ...runsOf(besideIn(this.scene, cell).flatMap((at, side) => (at >= 0 && this.isWet(at) ? [side] : []))).map(run => run.length));
  }

  private isWet(cell: number): boolean {
    return this.isWater(cell) || (this.isWay(cell) && this.beside(cell).filter(at => this.isWater(at)).length > 2);
  }

  /** Whether a cell is one of a bridge or a ferry, or of a way, a wall or a gate that water goes under and that does not go up. */
  private isFlatBridge(cell: number): boolean {
    const look = this.lookOf(cell);
    return this.crossed.has(cell) || (look?.band?.isStrip === true && this.isOverWater(cell) && !this.goesUp(cell));
  }

  private isOverWater(cell: number): boolean {
    return this.bands?.isOverWater(cell) === true;
  }

  private readonly beside = remembered((cell: number): readonly number[] => besideIn(this.scene, cell).filter(at => at >= 0));

  private isWay(cell: number): boolean {
    return this.bands?.isWay(this.scene.terrain[cell]) === true;
  }

  /** Whether a cell is seen and nothing runs through it: neither a way nor a water that climbs, nor a bridge. */
  private isLand(cell: number): boolean {
    const look = this.lookOf(cell);
    return look !== null && !look.climbs && !look.bridge && !this.isWay(cell);
  }

  /** Whether a cell is of mountains, not one of what climbs among them. */
  isMountainous(cell: number): boolean {
    return this.isLand(cell) && isMountain(this.scene.looks[this.scene.terrain[cell]]);
  }

  /** The look of the terrain of a cell; null for one never seen. */
  private lookOf(cell: number): TileLook | null {
    const of = this.scene.terrain[cell];
    return of === UNSEEN ? null : this.scene.looks[of];
  }
}

/** Whether anything on a map of the looks of `scene` can climb, whatever its cells are. */
export function mayClimb({ looks }: Pick<HexScene, 'looks'>): boolean {
  return looks.some(look => look.climbs) && looks.some(isMountain);
}

/** Whether what rises on a terrain are mountains, not hills. */
export function isMountain({ growing }: TileLook): boolean {
  return growing.some(({ isPeak }) => isPeak);
}

/** The mountains among what grows on a terrain, which hills can stand between, each with its share of them alone. */
export function mountainsOf({ growing }: TileLook): readonly GrowingProp[] {
  const shares = growing.map(({ upTo }, i) => upTo - (growing[i - 1]?.upTo ?? 0));
  return shared(growing.filter(({ isPeak }) => isPeak), shares.filter((_, i) => growing[i].isPeak));
}

/** How high the tallest mountain on a terrain is. */
export function tallestIn({ growing }: TileLook): number {
  return growing.reduce((most, { isPeak, tallest }) => (isPeak ? Math.max(most, tallest) : most), 0);
}

/** By cell of a grid: how many columns or rows off the nearest of `cells` is, at most {@link FAR_OFF}. */
function apartFrom({ cols, rows }: GridSize, cells: readonly number[]): Uint8Array {
  // With one more all around, so that none here has to look whether there is another beside it.
  const wide = cols + 2;
  const apart = new Uint8Array(wide * (rows + 2)).fill(FAR_OFF);
  for (const cell of cells) apart[(Math.floor(cell / cols) + 1) * wide + cell % cols + 1] = 0;
  /** Goes by those beside a place that come before it on the way down the map, or up it with `way` -1. */
  const settle = (at: number, way: 1 | -1) => {
    const before = at - way * wide;
    apart[at] = Math.min(apart[at], 1 + Math.min(apart[at - way], apart[before - 1], apart[before], apart[before + 1]));
  };
  for (let row = 1; row <= rows; row++) for (let col = 1; col <= cols; col++) settle(row * wide + col, 1);
  for (let row = rows; row > 0; row--) for (let col = cols; col > 0; col--) settle(row * wide + col, -1);
  const found = new Uint8Array(cols * rows);
  for (let row = 0; row < rows; row++) found.set(apart.subarray((row + 1) * wide + 1, (row + 1) * wide + 1 + cols), row * cols);
  return found;
}
