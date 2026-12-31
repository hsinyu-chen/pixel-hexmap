import type { MapPoint } from '../hex-layout.js';
import { isOff, type Grid } from './grid.js';
import type { Waters } from './rivers.js';
import type { Stage } from './stages.js';
import type { MapProblem } from './world-problem.js';
import { courseOf, goOn, riverLandOf, toMouth, withStreams, type Lie, type RiverLand } from './world-rivers.js';
import type { WorldRiver } from './world.js';

/** What a step costs a river in the bed that it had before the map grew, against what it does elsewhere. */
const OWN_BED = 0.15;

type Course = readonly number[];
/** A river of the world in one of the frames of a map. */
interface Named {
  /** How many of its points the frame shows. */
  readonly points: number;
  readonly course: Course;
  readonly problems: readonly MapProblem[];
}
/** A river of the world as one of the frames shows it. */
interface Shown extends WorldRiver {
  /** Its points from the first in the frame on, with those that are not. */
  readonly onward: readonly MapPoint[];
}
/** The rivers in one frame, by the cells of the whole map. */
interface Rivers {
  /** Null for a river of the world that is not in it yet. */
  readonly named: readonly (Named | null)[];
  /** The places of all in `named`, each after the one it flows into. */
  readonly inOrder: readonly number[];
  readonly nameless: readonly Course[];
}

/**
 * The lakes and the rivers of a world on a map that grew, by its `stages`: what is on it in one goes on from its edge in the next. `lie` is that of the whole map, and
 * `mostIn` how many rivers without a name there are at most in a stage. One of the world whose points are not all shown at first goes by those that are, and is laid
 * again when more are, through its old bed where it can; one without a name goes into it then where they meet.
 */
export function grownWaters(stages: readonly Stage[], lie: Lie, rivers: readonly WorldRiver[], mostIn: (stage: Stage) => number, report: (problem: MapProblem) => void): Waters {
  let made: Rivers = { named: rivers.map(() => null), inOrder: rivers.map((_, i) => i), nameless: [] };
  let waters: Waters = { isLake: new Uint8Array(lie.isLand.length), rivers: [] };
  stages.forEach((stage, i) => {
    const { grid, up, down } = stage;
    const part = partOf(lie, stage);
    const isLast = i === stages.length - 1;
    const isShown = (at: MapPoint) => isLast || !isOff(grid, at);
    const shown = rivers.map(river => ({ ...river, through: river.through.filter(isShown), onward: river.through.slice(river.through.findIndex(isShown)) }));
    const isOld = (cell: number) => i > 0 && stages[i - 1].has(up(cell));
    const { named, inOrder, nameless } = new Growing(grid, part, isOld).goneOn(inCells(made, down), shown);
    const courses = [...inOrder.map(i => named[i]?.course ?? []), ...nameless];
    const { isLake, rivers: laid } = withStreams(grid, part, courses, Math.max(0, mostIn(stage) - nameless.length), isOld);
    const streams = laid.slice(named.length);
    waters = { isLake, rivers: [...named.map((_, i) => laid[inOrder.indexOf(i)]), ...streams] };
    made = inCells({ named, inOrder, nameless: streams }, up);
  });
  for (const one of made.named) one?.problems.forEach(report);
  return waters;
}

/** The rivers of one stage as they are made: each goes only into one that is made already, so that none ends in itself. All by the cells of the stage. */
class Growing {
  private readonly isMade = new Set<number>();
  /** For a cell of a river that is made the next one of that; null for its mouth. */
  private readonly next = new Map<number, number | null>();
  private readonly land: RiverLand;

  /** @param isOld Whether a cell is in the frame of the stage before. */
  constructor(private readonly grid: Grid, lie: Lie, private readonly isOld: (cell: number) => boolean) {
    this.land = riverLandOf(grid, lie, this.isMade);
  }

  /** The rivers `before` in this stage, where `shown` are those of the world with the points that it has. */
  goneOn(before: Rivers, shown: readonly Shown[]): Rivers {
    const isSame = (one: Named | null, i: number) => one !== null && one.points === shown[i].through.length && !one.problems.some(({ code }) => code === 'no-mouth');
    // Those that are laid again, and all that flow into them, come after the others.
    const later = new Set<number>();
    const beds = new Set<number>();
    for (const i of before.inOrder) {
      const one = before.named[i];
      if (isSame(one, i) && !beds.has(one!.course[one!.course.length - 1])) continue;
      later.add(i);
      for (const cell of one?.course ?? []) beds.add(cell);
    }
    const inOrder = [...before.inOrder.filter(i => !later.has(i)), ...later];
    // A river can go through one that was made before it where one of its points is.
    const crossings = new Set(before.named.flatMap((one, i) => (one?.course ?? []).filter(cell => before.named.some((other, j) => j !== i && other?.course.includes(cell)))));
    const named: (Named | null)[] = before.named.map(() => null);
    for (const i of inOrder) {
      const one = before.named[i];
      const isKept = isSame(one, i) && one!.course.slice(0, -1).every(cell => this.land.isLand(cell) && (!this.isMade.has(cell) || crossings.has(cell)));
      named[i] = isKept ? this.longer(shown[i], one!) : shown[i].through.length > 0 ? this.laid(shown[i], one) : null;
      this.add(named[i]?.course ?? []);
    }
    const nameless = before.nameless.flatMap(stream => {
      const course = this.stream(stream);
      this.add(course);
      return course.length > 0 ? [course] : [];
    });
    return { named, inOrder, nameless };
  }

  private longer(river: WorldRiver, { points, course: before, problems }: Named): Named {
    const [course, more] = [[...before], [...problems]];
    toMouth(this.grid, river, this.land, course, problem => more.push(problem), this.isOld);
    return { points, course, problems: more };
  }

  private laid(river: Shown, before: Named | null): Named {
    const problems: MapProblem[] = [];
    const own = new Set(before?.course);
    const { springFor, costOf } = this.land;
    const course = courseOf(this.grid, river, {
      ...this.land,
      springFor: stop => (own.has(stop) ? before!.course[0] : springFor(stop, river.onward)),
      costOf: cell => costOf(cell) * (own.has(cell) ? OWN_BED : 1),
    }, problem => problems.push(problem));
    return { points: river.through.length, course, problems };
  }

  /** One without a name: it goes into the first river that it meets now, and on where it ends in nothing. Empty where it finds no water. */
  private stream(before: Course): Course {
    const { isLand, isMouth } = this.land;
    const met = before.findIndex(cell => this.isMade.has(cell) || !isLand(cell));
    const course = before.slice(0, met < 0 ? undefined : met + 1);
    const mouth = course[course.length - 1];
    const isThere = isMouth(mouth) || this.grid.neighbours[mouth].some(cell => !isLand(cell));
    return isThere || goOn(this.grid, this.land, course, isMouth, this.isOld) ? [...course, ...this.from(course[course.length - 1])] : [];
  }

  private add(course: Course): void {
    course.forEach((cell, i) => {
      this.isMade.add(cell);
      if (!this.next.has(cell)) this.next.set(cell, course[i + 1] ?? null);
    });
  }

  /** The cells of a river after `cell`, to its mouth. */
  private from(cell: number): Course {
    const way: number[] = [];
    for (let at = this.next.get(cell) ?? null; at !== null; at = this.next.get(at) ?? null) way.push(at);
    return way;
  }
}

function inCells({ named, inOrder, nameless }: Rivers, to: (cell: number) => number): Rivers {
  return { inOrder, named: named.map(one => one && { ...one, course: one.course.map(to) }), nameless: nameless.map(course => course.map(to)) };
}

/** What a stage has of the whole map. */
function partOf({ isLand, height, rough, bends, isLake }: Lie, { grid, up, down, has }: Stage): Lie {
  const cut = (values: Float64Array) => Float64Array.from({ length: grid.count }, (_, cell) => values[up(cell)]);
  return {
    isLand: Uint8Array.from({ length: grid.count }, (_, cell) => isLand[up(cell)]), height: cut(height), rough: cut(rough), bends: cut(bends),
    isLake: new Set([...isLake].filter(has).map(down)),
  };
}
