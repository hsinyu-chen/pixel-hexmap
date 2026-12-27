import { besideIn } from './hex-layout.js';
import { UNSEEN } from './hex-map.js';
import type { HexScene } from './hex-scene.js';
import { runsOf, type Bands } from './tile-bands.js';
import type { TileLook } from './tile-look.js';
import { remembered } from './tile-values.js';

/** How many cells around another whether that one climbs goes by at most. */
export const CLIMB_ROOM = 7;

/** The cells of the ways and waters of a scene that climb, as those with mountains around them do. Each is looked at once it is asked for. */
export class ClimbCells {
  /** Those of `scene`, whose ways run as `bands` has them; null where by its looks alone none can climb. */
  static of(scene: HexScene, bands: Bands | null): ClimbCells | null {
    return scene.looks.some(look => look.climbs) && scene.looks.some(isMountain) ? new ClimbCells(scene, bands) : null;
  }

  private overMountains: HexScene | null = null;

  private constructor(private readonly scene: HexScene, private readonly bands: Bands | null) {}

  /** The scene with the mountains beside it in each cell that climbs; the scene itself where none does. */
  get risen(): HexScene {
    return this.overMountains ??= this.newRisen();
  }

  /** Whether a cell climbs. A river that goes under a way that does not lies flat on both sides of it, or it would end there twice. */
  readonly climbs = remembered((cell: number): boolean => (
    this.goesUp(cell) && !(this.isWater(cell) && this.beside(cell).some(at => this.isWay(at) && !this.goesUp(at) && this.isBetweenWater(at)))
  ));

  private newRisen(): HexScene {
    const { scene, scene: { looks } } = this;
    const cells: number[] = [];
    scene.terrain.forEach((of, cell) => { if (of !== UNSEEN && looks[of].climbs && this.climbs(cell)) cells.push(cell); });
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
  private readonly goesUp = remembered((cell: number): boolean => this.goesUpByItself(cell) || (this.isFree(cell) && this.climbingAlong(cell).length > 1));

  /** The cells of the same way or water beside a cell that go up without it. */
  private climbingAlong(cell: number): number[] {
    const { ground } = this.scene;
    return this.beside(cell).filter(at => ground[at] === ground[cell] && this.goesUpByItself(at));
  }

  /** A single cell between mountains stays flat. */
  private readonly goesUpByItself = remembered((cell: number): boolean => this.fits(cell) && this.beside(cell).some(at => this.fits(at)));

  /** Whether at least two cells beside a free one, and more than half of the land there, are mountains. */
  private readonly fits = remembered((cell: number): boolean => {
    if (!this.isFree(cell)) return false;
    const land = this.beside(cell).filter(at => this.isLand(at));
    const mountains = land.filter(at => this.isMountainous(at));
    return mountains.length > 1 && mountains.length * 2 > land.length;
  });

  /** Whether a cell is of what climbs and nothing keeps it flat: no wall that it goes through, not being water wider than a cell, and no such water nor any that is to be level that it goes over. */
  private readonly isFree = remembered((cell: number): boolean => {
    const look = this.lookOf(cell);
    if (!look?.climbs) return false;
    if (look.liquid) return !this.isWide(cell);
    if (this.beside(cell).some(at => this.lookOf(at)?.band?.wall && this.bands?.isGate(cell, this.scene.ground[at]))) return false;
    return !this.isBetweenWater(cell) || this.beside(cell).every(at => !this.isWater(at) || this.isFree(at));
  });

  /** Whether a water, with the ways that run along in it, is wider than a cell at one, or has a corner of such a part there. */
  private readonly isWide = remembered((cell: number): boolean => {
    const most = this.wetInRow(cell);
    return most > 2 || (most > 1 && this.beside(cell).some(at => this.isWet(at) && this.wetInRow(at) > 2));
  });

  /** How many cells beside each other around one are wet. */
  private wetInRow(cell: number): number {
    return Math.max(0, ...this.sidesWhere(cell, at => this.isWet(at)).map(run => run.length));
  }

  private isWet(cell: number): boolean {
    return this.isWater(cell) || (this.isWay(cell) && this.beside(cell).filter(at => this.isWater(at)).length > 2);
  }

  private isBetweenWater(cell: number): boolean {
    return this.sidesWhere(cell, at => this.isWater(at)).length > 1;
  }

  /** The runs of sides beside each other past which `is` holds for the cell. */
  private sidesWhere(cell: number, is: (at: number) => boolean): readonly number[][] {
    return runsOf(this.pastSides(cell).flatMap((at, side) => (at >= 0 && is(at) ? [side] : [])));
  }

  private beside(cell: number): number[] {
    return this.pastSides(cell).filter(at => at >= 0);
  }

  private readonly pastSides = remembered((cell: number): readonly number[] => besideIn(this.scene, cell));

  private isWater(cell: number): boolean {
    return this.lookOf(cell)?.liquid === true;
  }

  private isWay(cell: number): boolean {
    return this.bands?.isWay(this.scene.terrain[cell]) === true;
  }

  /** Whether a cell is seen and nothing runs through it: neither a way nor a water that climbs. */
  private isLand(cell: number): boolean {
    const look = this.lookOf(cell);
    return look !== null && !look.climbs && !this.isWay(cell);
  }

  private isMountainous(cell: number): boolean {
    return this.isLand(cell) && isMountain(this.scene.looks[this.scene.terrain[cell]]);
  }

  /** The look of the terrain of a cell; null for one never seen. */
  private lookOf(cell: number): TileLook | null {
    const of = this.scene.terrain[cell];
    return of === UNSEEN ? null : this.scene.looks[of];
  }
}

/** Whether what rises on a terrain are mountains, not hills. */
function isMountain({ growing }: TileLook): boolean {
  return growing.some(({ isPeak }) => isPeak);
}

/** How high the tallest that grows on a terrain is. */
function tallestIn({ growing }: TileLook): number {
  return growing.reduce((most, { tallest }) => Math.max(most, tallest), 0);
}
