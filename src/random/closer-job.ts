import type { GridSize, MapPart, MapPoint } from '../hex-layout.js';
import type { QuarterKind, QuarterZone } from '../quarter-kinds.js';
import type { DrawnCurve, Spot } from './closer-drawn.js';
import type { KnownCell, KnownLand } from './closer-land.js';
import type { Life } from './closer-life.js';
import type { Houses } from './closer-looks.js';
import type { JobPainting } from './closer-painting.js';
import type { Scenes } from './closer-scenes.js';
import type { Slide } from './closer-slide.js';
import type { Gathering, Kind } from './closer-towns.js';

/** Goes up whenever the same job gives other cells. */
export const VERSION = 6;

/** One of the quarters of a {@link CloserJob}. */
export interface JobQuarter {
  /** The `cell` that its town is given by in the settings, and its place among the `quarters` of that. */
  readonly cell: number;
  readonly quarter: number;
  readonly town: number;
  /** The look of its houses, -1 for those that the settlement has there without it. */
  readonly look: number;
  /** What kind of quarter it is; null where that is not said. */
  readonly kind: QuarterKind | null;
  /** What it is meant for, where that is said. */
  readonly zone?: QuarterZone;
  /** What houses that has if it does not say how close they stand. */
  readonly plain: Houses | null;
  readonly middle: MapPoint;
  /** How far it goes from there, in cells of the first map, where that is said. */
  readonly far?: number;
  /** Whether it has a group of buildings in its middle. */
  readonly hasGroup?: true;
}

/** How life in a town is another one than it would be, by how much, in all of it or `around` a point as if nothing were bent, as `far` as that is in cells of the first map. */
export interface Lever {
  readonly by: Partial<Life>;
  readonly around?: { readonly middle: MapPoint; readonly far: number };
}

/** A group of buildings in a town. */
export interface JobGroup {
  /** The one that it is, by its place among those of a size that quarters of a kind have, and by its place in `TURNS` how it lies. */
  readonly kind: QuarterKind;
  readonly size: keyof Scenes;
  readonly scene: number;
  readonly turn: number;
  /** Its middle cell, and the places of the cells that are as without it. */
  readonly at: Spot;
  readonly without: readonly number[];
}

/** A settlement of a {@link CloserJob}. */
export interface JobTown {
  /** Its middle as if nothing were bent, and how far its outermost houses are from there, both in cells of the first map. */
  readonly middle: MapPoint;
  readonly far: number;
  /** The column and the row of its middle cell on the first map. */
  readonly heart: Spot;
  /** What stands around a large building of it. */
  readonly houses: Houses;
  /** Where its wards go by what life is like there: what the settings say of that. Without it they go by how far out they are. */
  readonly life?: readonly Lever[];
}

/** How points go between a map and the closer one, as plain data that goes through `JSON` and to a worker as it is. What it has can be other fields in any version. */
export interface CloserBend {
  readonly seed: string | number;
  /** How many kilometres a cell of the first map is across, and how many cells of the closer one that is. */
  readonly cellSize: number;
  readonly by: number;
  readonly gatherings: readonly Gathering[];
  readonly slides: readonly Slide[];
  /** Where the corner of the map was before it grew, in cells of the closer one. */
  readonly corner?: MapPoint;
}

/**
 * All that a part of a closer map depends on, as plain data that goes through `JSON` and to a worker as it is: the same job always gives the same cells, and
 * what changes somewhere else on the map changes nothing in it, but for the numbers of the looks that are said of towns: a look that none of the `towns` before it has, and a further one of the map, move those of the towns after it and of looks that are only painted; so does a town that goes by life for the first time. Settlements have numbers of their own in it. All but the part, `version` and `quarters` can be other fields in any version.
 */
export interface CloserJob extends MapPart, CloserBend {
  /** That of what makes the cells: another one makes others. */
  readonly version: number;
  /** How large the first map is. */
  readonly first: GridSize;
  /** The cells of the first map around, the land of those that have none of their own, and what the looks are that these and the lines have. */
  readonly cells: readonly KnownCell[];
  readonly lands: readonly KnownLand[];
  readonly kinds: readonly (readonly [look: number, kind: Kind])[];
  /** The settlements around, by the numbers that they have in the job. */
  readonly towns: readonly JobTown[];
  readonly rivers: readonly DrawnCurve[];
  readonly walls: readonly DrawnCurve[];
  readonly roads: readonly DrawnCurve[];
  /** The cells of bridges in towns and of the streets to these and to ferries, and those of rivers that no road goes over. */
  readonly bridges: readonly Spot[];
  readonly unbridged: readonly Spot[];
  /** The cells of water that ferries land in, and their looks. */
  readonly landings: readonly { readonly at: Spot; readonly look: number }[];
  /** The cells over rivers of the bridges that the settings say something of, and of further ones that their roads do not show to be bridges, and the look of each of these; -1 for that of a street that it joins. */
  readonly crossings: readonly { readonly cells: readonly Spot[]; readonly look: number }[];
  /** The quarters of the towns around: what `quarters` of {@link closerCells} has the places in. */
  readonly quarters: readonly JobQuarter[];
  /** The groups of buildings around, where there are any. */
  readonly groups?: readonly JobGroup[];
  /** The cells of the lanes among small houses, where there are any. */
  readonly lanes?: readonly Spot[];
  /** Cells that have houses of a settlement where the first map has none of it, in a row from one column to another, and the look of those houses. */
  readonly homes: readonly { readonly town: number; readonly look: number; readonly rows: readonly (readonly [row: number, west: number, east: number])[] }[];
  readonly grounds: readonly { readonly middle: MapPoint; readonly far: number; readonly look: number }[];
  /** The large buildings in their order: where each is, the settlement whose houses it takes the place of if there is no room right there, -1 for any and null for one that has room, and its look, -1 for a large `structure`. */
  readonly buildings: readonly { readonly at: Spot; readonly town: number | null; readonly look: number }[];
  /** What is painted on the part, over all else and each over those before it; not there where nothing is. */
  readonly paintings?: readonly JobPainting[];
}
