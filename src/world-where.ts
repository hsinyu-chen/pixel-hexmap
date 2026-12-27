import type { MapPoint } from './hex-layout.js';
import { farFrom } from './random/grid.js';
import { DIRECTIONS, type Direction, type WorldPlace } from './random/world.js';
import type { MapProblem, ThingKind } from './random/world-problem.js';

/** What can be said of where a thing is. */
export type WhereField = 'direction' | 'distance';

/** How a setting places one thing by another. */
export interface Relation {
  /** The name of the other. */
  readonly from: string;
  /** Null where the setting does not say. */
  readonly direction: Direction | 'here' | null;
  readonly distance: number;
  /** What the setting says of the two, in its own words: empty where it says nothing, and left out where nobody asked for them. */
  readonly words?: Readonly<Partial<Record<WhereField, string>>>;
}

export interface Placed {
  readonly name: string;
  /** A point that is at a lake, or that a lake is at, is on its shore and not under it. */
  readonly of: Exclude<ThingKind, 'river'>;
  readonly where: readonly Relation[];
  /** How far it goes from its middle; 0 for a point. */
  readonly radius: number;
  /** The sides it is rather on where nobody says which way it is. */
  readonly toward?: readonly Direction[];
}

/** Where a thing is, and by what. */
export interface Spot {
  readonly at: MapPoint;
  /** What was said of it that has it there, with the number of the other thing: nothing where its point is made up, and null for the first, which all is counted from. */
  readonly by: readonly (Relation & { readonly other: number })[] | null;
}

/** How far a thing can be off what is said of it, as a part of the distance, and the cosine of how far off the direction. */
const SLACK = { distance: 0.2, direction: 0.92 } as const;
/** How far from the first a thing is that nobody says a distance of, by how far it is across the map. */
const USUAL_OFF = 0.25;
/** What is farther from the first than so many times across the map is not on it. */
export const FARTHEST = 3;
/** How far a land goes past the places in it, how far of the way to the nearest place that is not in it, and how far of the way across the map at least where it goes less far for that. */
const ROOM = { within: 1.15, toOthers: 0.8, least: 0.05 } as const;
/** The cosine of how far off a side one still goes toward it. */
const TOWARD = 0.7;
/** Ways all around, even enough: those to the cells along the edge of a square. */
const AROUND = Array.from({ length: 32 }, (_, i) => {
  const [side, at] = [Math.floor(i / 8), i % 8 - 4];
  const [x, y] = ([[at, -4], [4, at], [-at, 4], [-4, -at]] as const)[side];
  return along([x, y]);
});

function along([x, y]: readonly [number, number]): MapPoint {
  const length = Math.sqrt(x * x + y * y) || 1;
  return { x: x / length, y: y / length };
}

const moved = (from: MapPoint, way: MapPoint, far: number): MapPoint => ({ x: from.x + way.x * far, y: from.y + way.y * far });

/** How far apart two things are that are at each other: a point is on the shore of a lake. 0 for all others. */
const shoreOf = (one: Placed, other: Placed) => (one.of === 'lake' && other.radius === 0 ? one.radius : other.of === 'lake' && one.radius === 0 ? other.radius : 0);

/**
 * Where each of `things` is, in their order, by what is said of where they are from each other: the first that is placed by nothing else is at 0, 0.
 * What cannot be true of one is told to `report`, and it is put where the first that is said of it has it. The map is about `across` from side to side:
 * a point that is said to be farther off than {@link FARTHEST} has it is told too, and is no farther, while a land or a lake is as far as it is said to be.
 */
export function placed(things: readonly Placed[], across: number, report: (problem: MapProblem) => void): Spot[] {
  const points: (MapPoint | null)[] = things.map(() => null);
  const reasons: Spot['by'][] = things.map(() => null);
  /** The number of what `name` is for the thing with the number `asking`: something else with a point, where there are more of that name. */
  const numberOf = (name: string, asking: number) => {
    const named = things.flatMap((thing, i) => (thing.name === name && i !== asking ? [i] : []));
    return named.find(i => points[i]) ?? named[0] ?? -1;
  };
  const saidOf = (i: number) => things[i].where.flatMap(relation => {
    const other = numberOf(relation.from, i);
    return other < 0 ? [] : [{ ...relation, other }];
  });
  type Said = ReturnType<typeof saidOf>[number];

  /** How far a point is off what is said of `thing`: up to 1 within the slack. */
  const missBy = (point: MapPoint, { other, direction, distance }: Said, thing: Placed) => {
    const from = points[other]!;
    const far = farFrom(from, point);
    const shore = shoreOf(thing, things[other]);
    if (direction === 'here') return shore > 0 ? Math.abs(far - shore) / (shore * SLACK.distance) : far / Math.max(things[other].radius, 1e-9);
    const off = Math.abs(far - distance) / Math.max(distance * SLACK.distance, things[other].radius * SLACK.distance, 1e-9);
    if (direction === null || far === 0) return off;
    const [way, wanted] = [along([point.x - from.x, point.y - from.y]), along(DIRECTIONS[direction])];
    return Math.max(off, (1 - way.x * wanted.x - way.y * wanted.y) / (1 - SLACK.direction));
  };
  /** How far a point is from each of the other places. */
  const offPlaces = (point: MapPoint) => points.flatMap((other, i) => (other && things[i].radius === 0 ? [farFrom(other, point)] : []));
  const crowdAt = (point: MapPoint) => offPlaces(point).reduce((sum, far) => sum + 1 / Math.max(far * far, 1e-9), 0);
  /** The one of `candidates` with the most room around it. */
  const roomiest = (candidates: readonly MapPoint[]) => candidates.reduce((best, point) => (crowdAt(point) < crowdAt(best) * (1 - 1e-9) ? point : best));

  /** The one with the most room `far` from a point, on the sides that the thing is rather on. */
  const somewhere = (from: MapPoint, far: number, { toward = [] }: Placed) => {
    const sides = toward.map(side => along(DIRECTIONS[side]));
    const ways = sides.length > 0 ? AROUND.filter(way => sides.some(side => way.x * side.x + way.y * side.y > TOWARD)) : AROUND;
    return roomiest(ways.map(way => moved(from, way, far)));
  };

  /** Where the one thing that is said of it has a thing. */
  const byOne = ({ other, direction, distance }: Said, thing: Placed): MapPoint => {
    const [from, { radius }] = [points[other]!, thing];
    if (direction !== 'here') return direction ? moved(from, along(DIRECTIONS[direction]), distance) : somewhere(from, distance, thing);
    const shore = shoreOf(thing, things[other]);
    if (shore > 0) return somewhere(from, shore, thing);
    // Several places in one land do not all stand in its middle.
    const within = things[other].radius / 2;
    return radius > 0 || within === 0 || Math.min(...offPlaces(from)) > within / 2 ? from : somewhere(from, within, thing);
  };
  const byAll = (said: readonly Said[], i: number): Spot => {
    const [first, second] = said;
    if (!second) return { at: byOne(first, things[i]), by: [first] };
    const by = [first, second];
    const candidates = said.flatMap(({ other, direction, distance }) => {
      const far = direction === 'here' ? shoreOf(things[i], things[other]) : distance;
      return far === 0 ? [points[other]!] : [0.85, 1, 1.15].flatMap(share => AROUND.map(way => moved(points[other]!, way, far * share)));
    });
    const missOf = (point: MapPoint) => Math.max(missBy(point, first, things[i]), missBy(point, second, things[i]));
    const best = [byOne(first, things[i]), ...candidates].reduce((least, point) => (missOf(point) < missOf(least) ? point : least));
    if (missOf(best) <= 1) return { at: best, by };
    // A place and the lake that it is at are as far from a third thing as each other: what puts the one in the other means its shore.
    for (const [lake, third] of [[first, second], [second, first]]) {
      const shore = lake.direction === 'here' ? shoreOf(things[i], things[lake.other]) : 0;
      const [from, point] = [points[lake.other]!, byOne(third, things[i])];
      const far = farFrom(from, point);
      if (shore > 0 && far <= shore * (1 + SLACK.distance)) return { at: far > 0 ? moved(from, along([point.x - from.x, point.y - from.y]), shore) : somewhere(from, shore, things[i]), by };
    }
    report({ code: 'contradiction', of: things[i].of, name: things[i].name, from: first.from, other: second.from });
    return { at: byOne(first, things[i]), by: [first] };
  };

  const put = (i: number, { at: point, by }: Spot) => {
    reasons[i] = by;
    const [far, most] = [farFrom({ x: 0, y: 0 }, point), across * FARTHEST];
    if (far <= most || things[i].radius > 0) {
      points[i] = point;
      return;
    }
    report({ code: 'too-far', of: 'place', name: things[i].name, times: far / across });
    points[i] = moved({ x: 0, y: 0 }, { x: point.x / far, y: point.y / far }, most);
  };
  const start = Math.max(0, things.findIndex((_, i) => saidOf(i).length === 0 && things[i].radius === 0));
  if (things.length > 0) put(start, { at: { x: 0, y: 0 }, by: null });
  for (let left = things.length - 1; left > 0; left--) {
    const waiting = things.flatMap((_, i) => {
      const said = saidOf(i);
      const known = said.filter(({ other }) => points[other]);
      return points[i] ? [] : [{ i, known, isWhole: known.length === said.length && known.length > 0 }];
    });
    const next = waiting.find(({ isWhole }) => isWhole) ?? waiting.find(({ known }) => known.length > 0);
    if (next) put(next.i, byAll(next.known, next.i));
    else {
      const [{ i }] = waiting;
      report({ code: 'unconnected', of: things[i].of, name: things[i].name });
      put(i, { at: somewhere({ x: 0, y: 0 }, across * USUAL_OFF, things[i]), by: [] });
    }
  }
  return points.map((point, i) => ({ at: point!, by: reasons[i] }));
}

/** Whether the setting was asked for its words, and has none. */
const isWordless = ({ words = {} }: Relation) => Object.values(words).length > 0 && Object.values(words).every(said => said === '');

/** What the setting does not say of where the thing at `spot` is. To be in a land or at a lake says both; `here` from a place is what some models write where they know neither. */
export function guessesOf({ by }: Spot, things: readonly Placed[]): WhereField[] {
  if (!by || by.some(said => said.direction === 'here' && (things[said.other].of !== 'place' || !isWordless(said)))) return [];
  const hasDirection = by.some(({ direction }) => direction !== null && direction !== 'here');
  const hasDistance = by.some(({ direction, words }) => direction !== 'here' && words?.distance !== '');
  return [...(hasDirection ? [] : ['direction' as const]), ...(hasDistance ? [] : ['distance' as const])];
}

/** How far the land with the number `land` goes, which has other land around it: as far as its radius, but not over a place that is not in it. */
export function reachOf(land: number, things: readonly Placed[], spots: readonly Spot[], across: number): number {
  const isLand = (i: number) => things[i].of === 'land';
  /** What each thing is in or at. Some models make up a way and a distance from a land for a place that the setting has in it. */
  const holders = spots.map(({ by }, i) => (by ?? []).flatMap(said => (said.direction === 'here' || (!isLand(i) && isLand(said.other) && isWordless(said)) ? [said.other] : [])));
  // A set goes on to what is added to it meanwhile.
  const within = new Set([land]);
  for (const i of within) for (const other of holders[i]) if (!isLand(other)) within.add(other);
  // Two lands at one place are not in each other.
  for (const i of within) holders.forEach((all, inner) => {
    if (all.includes(i) && (isLand(i) || !isLand(inner))) within.add(inner);
  });
  const farOff = (isWithin: boolean) => things.flatMap(({ of }, i) => (of === 'place' && within.has(i) === isWithin ? [farFrom(spots[i].at, spots[land].at)] : []));
  return Math.min(things[land].radius, Math.max(across * ROOM.least, ...farOff(true).map(far => far * ROOM.within), Math.min(...farOff(false)) * ROOM.toOthers));
}

/** An island among the things of a world. */
interface Island {
  readonly index: number;
  readonly radius: number;
}

/** How far an island goes at most toward the middle of the nearest other one: there is water between them. */
const TO_NEXT = 0.4;
/** How far out on an island its harbours are, in lengths of its radius, and how far out one already is so. */
const ON_SHORE = { at: 0.85, from: 0.6 } as const;

/** `islands`, none of which goes as far as the next one. */
export function apart(islands: readonly Island[], points: readonly MapPoint[]): Island[] {
  return islands.map(({ index, radius }) => {
    const toOthers = islands.map(other => farFrom(points[other.index], points[index])).filter(far => far > 0);
    return { index, radius: Math.min(radius, ...toOthers.map(far => far * TO_NEXT)) };
  });
}

/**
 * `points`, in which those of `places` come first, with the harbours of each island on its shore: the island goes to the first of the places, where all is
 * counted from, and the other harbours to it.
 */
export function harboured(points: readonly MapPoint[], places: readonly Pick<WorldPlace, 'kind' | 'bySea'>[], islands: readonly Island[]): MapPoint[] {
  const settled = [...points];
  for (const { index, radius } of islands) {
    const on = places.flatMap((place, i) => (farFrom(points[i], points[index]) <= radius ? [{ ...place, i }] : []));
    for (const { i, kind, bySea } of on) {
      if (!bySea || kind === 'spot') continue;
      const [middle, harbour] = [settled[index], settled[i]];
      const out = farFrom(middle, harbour);
      if (out > radius * ON_SHORE.from) continue;
      const others = on.flatMap(other => (other.bySea || farFrom(settled[other.i], harbour) === 0 ? [] : [settled[other.i]]));
      const inland = others.length > 0 ? along([others.reduce((sum, { x }) => sum + x - harbour.x, 0), others.reduce((sum, { y }) => sum + y - harbour.y, 0)]) : { x: 0, y: -1 };
      if (i === 0) settled[index] = moved(harbour, inland, radius * ON_SHORE.at);
      else settled[i] = moved(middle, out > 0 ? along([harbour.x - middle.x, harbour.y - middle.y]) : inland, radius * (out > 0 ? 1 : -1) * ON_SHORE.at);
    }
  }
  return settled;
}
