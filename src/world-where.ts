import { farFrom, type MapPoint } from './hex-layout.js';
import { clamp } from './tile-values.js';
import { DIRECTIONS, type Direction, type WorldGround, type WorldPlace } from './random/world.js';
import type { MapProblem, ThingKind } from './random/world-problem.js';

/** What can be said of where a thing is. */
export type WhereField = 'direction' | 'distance';

/** How a setting places one thing by another. */
export interface Relation {
  /** The name of the other. */
  readonly from: string;
  /** Null where nobody says. One that the setting has no words for is a guess, and the thing is only rather on that side. */
  readonly direction: Direction | 'here' | null;
  /** Where one of the two is a lake it is to the shore of that, as somebody there would say it, and to the middle of all else. */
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

/** Where things are that need no placing any more, by their names. */
export type KnownPoints = ReadonlyMap<string, MapPoint>;

/** Where a thing is, and by what. */
export interface Spot {
  readonly at: MapPoint;
  /** What was said of it that has it there, with the number of the other thing: nothing where its point is made up, and null for the first, which all is counted from. Of one whose point is known it is the first two that were said, `isOut` where it is not in or at the other any more. */
  readonly by: readonly (Relation & { readonly other: number; readonly isOut?: boolean })[] | null;
}

/** How far a thing can be off what is said of it, as a part of the distance, and the cosine of how far off the direction. */
const SLACK = { distance: 0.2, direction: 0.92 } as const;
/** How far from another a thing is that nobody says a distance of, by how far it is across the map. */
export const USUAL_OFF = 0.25;
/** What is farther from the first place than so many times across the map is not on it. */
export const FARTHEST = 1.5;
/** How far a land goes past the places in it, how far of the way to the nearest place that is not in it, how far of the way across the map at least where it goes less far for that, and how many radii out a place can be that it would come to. */
const ROOM = { within: 1.15, toOthers: 0.8, least: 0.05, past: 2 } as const;
/** The cosine of how far off a side one still goes toward it. */
const TOWARD = 0.7;
/** How far from all other places a point is that a thing which is only rather there still goes to, by how far it is from what it is placed by. */
const ROOMY = 0.5;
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

const isToward = (from: MapPoint, { x, y }: MapPoint, side: Direction) => {
  const [way, wanted] = [along([x - from.x, y - from.y]), along(DIRECTIONS[side])];
  return way.x * wanted.x + way.y * wanted.y > TOWARD;
};
const moved = (from: MapPoint, way: MapPoint, far: number): MapPoint => ({ x: from.x + way.x * far, y: from.y + way.y * far });

/** How far it is from the middles of those of two things that are lakes to their shores, where what is said to be off them is counted from. All other land is counted from its middle. */
const shoresOf = (...things: readonly Placed[]) => things.reduce((sum, { of, radius }) => (of === 'lake' ? sum + radius : sum), 0);
/** How far apart the middles of two things are that are at each other: a point is on the shore of a lake. 0 for all others. */
const shoreOf = (one: Placed, other: Placed) => (one.radius === 0 || other.radius === 0 ? shoresOf(one, other) : 0);

/**
 * Where each of `things` is, in their order, by what is said of where they are from each other: what the first of them is placed by in the end, or
 * else the first place that is by nothing, is at 0, 0.
 * What cannot be true of one is told to `report`, and it is put where the first that is said of it has it, or the second where that would have it in the lake that it is off. The map is about `across` from side to side.
 * What `known` has the number of is at its point there, whatever is said of it, and the first is placed as the others are where all that it is said to be from
 * is known. `usual` has where all of them are without that: what is still there, with all that it is said to be from, is as it always was.
 */
export function placed(things: readonly Placed[], across: number, report: (problem: MapProblem) => void, known: ReadonlyMap<number, MapPoint> = new Map(), usual: readonly MapPoint[] = []): Spot[] {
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
  /** How far from the middle of the other the middle of `thing` is said to be. */
  const farOf = ({ other, direction, distance }: Said, thing: Placed) => (direction === 'here' ? shoreOf(thing, things[other]) : distance + shoresOf(thing, things[other]));

  /** How far a point is off the distance, and off the direction, that is said of `thing`: up to 1 within the slack. */
  const missesOf = (point: MapPoint, said: Said, thing: Placed) => {
    const { other, distance } = said;
    const direction = saidWay(said);
    const from = points[other]!;
    const [far, wantedFar] = [farFrom(from, point), farOf(said, thing)];
    if (direction === 'here') return { distance: wantedFar > 0 ? Math.abs(far - wantedFar) / (wantedFar * SLACK.distance) : far / Math.max(things[other].radius, 1e-9), direction: 0 };
    const slack = Math.max(wantedFar, things[other].radius) * SLACK.distance;
    // What is off a lake is not in it.
    const off = Math.abs(far - wantedFar) / Math.max(far < wantedFar && shoresOf(thing, things[other]) > 0 ? Math.min(slack, distance) : slack, wantedFar * 1e-9, 1e-9);
    if (direction === null || far === 0) return { distance: off, direction: 0 };
    const [way, wanted] = [along([point.x - from.x, point.y - from.y]), along(DIRECTIONS[direction])];
    return { distance: off, direction: (1 - way.x * wanted.x - way.y * wanted.y) / (1 - SLACK.direction) };
  };
  const missBy = (point: MapPoint, said: Said, thing: Placed) => {
    const misses = missesOf(point, said, thing);
    return Math.max(misses.distance, misses.direction);
  };
  /** Whether a thing is not where the setting has it, which says no more than it has words for. */
  const isBroken = (said: Said, i: number) => {
    const isIn = said.direction === 'here' && things[said.other].of !== 'place';
    if (!isIn && isWordless(said)) return false;
    const { distance, direction } = missesOf(points[i]!, said, things[i]);
    return direction > 1 || (distance > 1 && (said.direction === 'here' || said.words?.distance !== ''));
  };
  /** Whether a thing is farther from the one that it is said to be in or at than that goes. */
  const isOut = (said: Said, i: number) => (said.direction === 'here' ? missesOf(points[i]!, said, things[i]).distance > 1 : farFrom(points[said.other]!, points[i]!) > Math.max(things[said.other].radius, farOf(said, things[i]) * (1 + SLACK.distance)));
  /** How far a point is from each of the other places. */
  const offPlaces = (point: MapPoint) => points.flatMap((other, i) => (other && things[i].radius === 0 ? [farFrom(other, point)] : []));
  const crowdAt = (point: MapPoint) => offPlaces(point).reduce((sum, far) => sum + 1 / Math.max(far * far, 1e-9), 0);
  /** The one of `candidates` with the most room around it. */
  const roomiest = (candidates: readonly MapPoint[]) => candidates.reduce((best, point) => (crowdAt(point) < crowdAt(best) * (1 - 1e-9) ? point : best));

  /** The one with the most room `far` from a point, on the sides that the thing is rather on. */
  const somewhere = (from: MapPoint, far: number, { toward = [] }: Pick<Placed, 'toward'>) => {
    const sides = toward.map(side => along(DIRECTIONS[side]));
    const ways = sides.length > 0 ? AROUND.filter(way => sides.some(side => way.x * side.x + way.y * side.y > TOWARD)) : AROUND;
    return roomiest(ways.map(way => moved(from, way, far)));
  };

  /** Where the one thing that is said of it has a thing. */
  const byOne = (said: Said, thing: Placed): MapPoint => {
    const { other, direction } = said;
    const [from, far, { radius, toward }] = [points[other]!, farOf(said, thing), thing];
    if (direction === null || (toward?.length && saidWay(said) === null)) return somewhere(from, far, thing);
    if (direction !== 'here') {
      const there = moved(from, along(DIRECTIONS[direction]), far);
      return saidWay(said) || Math.min(...offPlaces(there)) > far * ROOMY ? there : somewhere(from, far, { toward: [direction] });
    }
    if (far > 0) return somewhere(from, far, thing);
    // Several places in one land do not all stand in its middle.
    const within = things[other].radius / 2;
    return radius > 0 || within === 0 || Math.min(...offPlaces(from)) > within / 2 ? from : somewhere(from, within, thing);
  };
  const byAll = (said: readonly Said[], i: number): Spot => {
    const [first, second] = said;
    if (!second) return { at: byOne(first, things[i]), by: [first] };
    const by = [first, second];
    const candidates = said.flatMap(one => {
      const [from, far] = [points[one.other]!, farOf(one, things[i])];
      return far === 0 ? [from] : [0.85, 1, 1.15].flatMap(share => AROUND.map(way => moved(from, way, far * share)));
    });
    const missOf = (point: MapPoint) => Math.max(missBy(point, first, things[i]), missBy(point, second, things[i]));
    const leaning = by.filter(one => one.direction !== null && saidWay(one) === null);
    const { toward = [] } = things[i];
    const isLeant = (point: MapPoint) => leaning.every(({ other, direction }) => (toward.length > 0 ? toward : [direction as Direction]).some(side => isToward(points[other]!, point, side)));
    const nearest = (all: readonly MapPoint[]) => all.reduce((least, point) => (missOf(point) < missOf(least) ? point : least));
    const all = [byOne(first, things[i]), ...candidates];
    const leant = leaning.length > 0 ? all.filter(point => missOf(point) <= 1 && isLeant(point)) : [];
    const best = nearest(leant.length > 0 ? leant : all);
    if (missOf(best) <= 1) return { at: best, by };
    // A place and the lake that it is at are as far from a third thing as each other: what puts the one in the other means its shore.
    for (const [lake, third] of [[first, second], [second, first]]) {
      const shore = lake.direction === 'here' ? shoreOf(things[i], things[lake.other]) : 0;
      const [from, point] = [points[lake.other]!, byOne(third, things[i])];
      const far = farFrom(from, point);
      if (shore > 0 && far <= shore * (1 + SLACK.distance)) return { at: far > 0 ? moved(from, along([point.x - from.x, point.y - from.y]), shore) : somewhere(from, shore, things[i]), by };
    }
    const isIn = (point: MapPoint, { other, direction }: Said) => direction !== 'here' && farFrom(points[other]!, point) < shoresOf(things[i], things[other]);
    const [asFirst, asSecond] = [byOne(first, things[i]), byOne(second, things[i])];
    const [kept, left, at] = isIn(asFirst, second) && !isIn(asSecond, first) ? [second, first, asSecond] : [first, second, asFirst];
    report({ code: 'contradiction', of: things[i].of, name: things[i].name, from: kept.from, other: left.from });
    return { at, by: [kept] };
  };

  /** What all is counted from: the point of the first. */
  let origin: MapPoint = { x: 0, y: 0 };
  const isUsual = (i: number, point = points[i]) => i in usual && point !== null && isSamePoint(point, usual[i], across);
  const settled = new Set<number>();
  // What is known has its turn as all others have, so that one that is where it would be anyway changes nothing.
  const put = (i: number, placedBy: readonly Said[], spotOf: () => Spot) => {
    const given = known.get(i);
    if (given && isUsual(i, given) && placedBy.every(({ other }) => isUsual(other))) settled.add(i);
    else if (given) {
      points[i] = given;
      return;
    }
    const { at: point, by } = spotOf();
    reasons[i] = by;
    points[i] = given ?? point;
  };
  const isFree = (i: number) => saidOf(i).length === 0;
  const chain = new Set(things.length > 0 ? [0] : []);
  // A set goes on to what is added to it meanwhile.
  for (const i of chain) for (const { other } of saidOf(i).slice(0, 1)) chain.add(other);
  const end = [...chain].find(isFree);
  const start = end ?? Math.max(0, things.findIndex(({ radius }, i) => radius === 0 && isFree(i)));
  const base = things.length > 0 && !known.has(start) ? saidOf(start).map(({ other }) => other) : [];
  const hasBase = base.length > 0 && base.every(other => known.has(other));
  if (hasBase) for (const other of base) points[other] = known.get(other)!;
  else if (things.length > 0) {
    put(start, [], () => ({ at: origin, by: null }));
    origin = points[start]!;
  }
  while (points.includes(null)) {
    const waiting = things.flatMap((_, i) => {
      const said = saidOf(i);
      const placedBy = said.filter(({ other }) => points[other]);
      return points[i] ? [] : [{ i, placedBy, isWhole: placedBy.length === said.length && placedBy.length > 0, isGuess: placedBy.every(one => saidWay(one) === null) }];
    });
    // What has a direction first, so that a guess goes to where there is still room.
    const next = waiting.find(({ isWhole, isGuess }) => isWhole && !isGuess) ?? waiting.find(({ isWhole }) => isWhole) ?? waiting.find(({ placedBy }) => placedBy.length > 0);
    if (next) put(next.i, next.placedBy, () => byAll(next.placedBy, next.i));
    else {
      const { i } = waiting.find(one => isFree(one.i)) ?? waiting[0];
      put(i, [], () => {
        report({ code: 'unconnected', of: things[i].of, name: things[i].name });
        return { at: somewhere(points[0] ?? origin, across * USUAL_OFF + shoresOf(things[i]), things[i]), by: [] };
      });
    }
  }
  things.forEach((thing, i) => {
    const isFirst = i === start && !hasBase;
    const said = saidOf(i).slice(0, 2);
    if (!isFirst && (!known.has(i) || (settled.has(i) && said.every(({ other }) => isUsual(other))))) return;
    if (!isFirst) reasons[i] = said.map(one => ({ ...one, isOut: isOut(one, i) }));
    for (const one of said) if (isBroken(one, i)) report({ code: 'not-as-said', of: thing.of, name: thing.name, from: one.from });
  });
  return points.map((point, i) => ({ at: point!, by: reasons[i] }));
}

/** Whether two points are the same but for what is lost in counting, on a map that is about `across` from side to side. */
export const isSamePoint = (one: MapPoint, other: MapPoint, across: number) => farFrom(one, other) <= across * 1e-9;

/** The direction as the setting has it, and not a model alone. */
const saidWay = ({ direction, words }: Relation) => (direction !== 'here' && words?.direction === '' ? null : direction);

/** Whether the setting was asked for its words, and has none. */
export const isWordless = ({ words }: Relation) => words?.direction === '' && words.distance === '';

/** What the setting does not say of where the thing at `spot` is. To be in a land or at a lake says both; `here` from a place is what some models write where they know neither. */
export function guessesOf({ by }: Spot, things: readonly Placed[]): WhereField[] {
  if (!by || by.some(said => said.direction === 'here' && (things[said.other].of !== 'place' || !isWordless(said)))) return [];
  const hasDirection = by.some(said => saidWay(said) !== null && said.direction !== 'here');
  const hasDistance = by.some(({ direction, words }) => direction !== 'here' && words?.distance !== '');
  return [...(hasDirection ? [] : ['direction' as const]), ...(hasDistance ? [] : ['distance' as const])];
}

/** What is in the land with the number `land`, by its number, that land too. */
function withinOf(land: number, things: readonly Placed[], spots: readonly Spot[]): ReadonlySet<number> {
  const isLand = (i: number) => things[i].of === 'land';
  /** What each thing is in or at. Some models make up a way and a distance from a land for a place that the setting has in it. */
  const holders = spots.map(({ by }, i) => (by ?? []).flatMap(said => (!said.isOut && (said.direction === 'here' || (!isLand(i) && isLand(said.other) && isWordless(said))) ? [said.other] : [])));
  // A set goes on to what is added to it meanwhile.
  const within = new Set([land]);
  for (const i of within) for (const other of holders[i]) if (!isLand(other)) within.add(other);
  // Two lands at one place are not in each other.
  for (const i of within) holders.forEach((all, inner) => {
    if (all.includes(i) && (isLand(i) || !isLand(inner))) within.add(inner);
  });
  return within;
}

/** How far the land with the number `land` is sure to go, whatever the sea does: as far as its radius, but not over a place that is not in it. */
export function reachOf(land: number, things: readonly Placed[], spots: readonly Spot[], across: number): number {
  const within = withinOf(land, things, spots);
  const farOff = (isWithin: boolean) => things.flatMap(({ of }, i) => (of === 'place' && within.has(i) === isWithin ? [farFrom(spots[i].at, spots[land].at)] : []));
  return Math.min(things[land].radius, Math.max(across * ROOM.least, ...farOff(true).map(far => far * ROOM.within), Math.min(...farOff(false)) * ROOM.toOthers));
}

/** How far what the land with the number `land` is like goes from its middle, all being at `points`: as far as its radius and over all places that are in it, past those of the others that it would come to. What is not `isOn` the map counts for nothing. */
export function coverOf(land: number, things: readonly Placed[], spots: readonly Spot[], points: readonly MapPoint[], isOn: readonly boolean[]): NonNullable<WorldGround['cover']> {
  const within = withinOf(land, things, spots);
  const places = things.flatMap(({ of }, i) => (of === 'place' && isOn[i] ? [{ at: points[i], isIn: within.has(i), far: farFrom(points[i], points[land]) }] : []));
  const radius = Math.max(things[land].radius, ...places.map(({ isIn, far }) => (isIn ? far * ROOM.within : 0)));
  return { radius, past: places.flatMap(({ at, isIn, far }) => (!isIn && far < radius * ROOM.past ? [at] : [])) };
}

/** How much water there is at least between an island and the land that it is off, by how far the island goes. */
const STRAIT = 1;
/** By how much an island is at least farther out for another try, as a part of the way across the map, and how many tries there are. */
const OUTWARD = { by: 0.005, tries: 50 } as const;

/**
 * `things`, in which each of the `islands` that would cover the middle of the land it is off is smaller, down to a small one, as all land goes less far for what
 * is not in it. Where that is not enough and its distance is a guess it is farther out too. `off` has the numbers of such islands, each with those
 * of all land that is not placed by it, that one first.
 * An island is off a land that it is said to be on a side of, or on a side of a place in that, unless the land may be a part of the island: smaller, or placed by it.
 */
export function offLand(things: readonly Placed[], islands: readonly number[], across: number): { readonly things: readonly Placed[]; readonly off: ReadonlyMap<number, readonly number[]> } {
  const spotsOf = (all: readonly Placed[]) => placed(all, across, () => undefined);
  const [spots, off] = [spotsOf(things), new Map<number, readonly number[]>()];
  let all = things;
  for (const island of islands) {
    const { radius } = things[island];
    const [relation, second] = spots[island].by ?? [];
    if (!relation || second || relation.direction === 'here') continue;
    const isIn = (inner: number, outer: number) => Boolean(spots[inner].by?.some(({ other, direction }) => other === outer && direction === 'here'));
    const land = things.findIndex(({ of, radius: far }, i) => of === 'land' && !islands.includes(i) && farFrom(spots[i].at, spots[island].at) <= radius
      && (i === relation.other ? far >= radius : far > radius && (isIn(relation.other, i) || isIn(i, relation.other))));
    if (land < 0) continue;
    const lands = [land, ...things.flatMap(({ of }, i) => (of === 'land' && i !== land && !islands.includes(i) && !spots[i].by?.some(({ other }) => other === island) ? [i] : []))];
    off.set(island, lands);
    const least = Math.min(radius, across * ROOM.least);
    const roomIn = (tried: readonly Placed[]) => {
      const at = spotsOf(tried);
      return Math.min(...lands.map(i => farFrom(at[i].at, at[island].at) - reachOf(i, tried, at, across))) / (1 + STRAIT);
    };
    const put = (far: number, distance: number) => all.map((thing, i) => (i === island ? { ...thing, radius: far, where: thing.where.map(one => (one.from === relation.from ? { ...one, distance } : one)) } : thing));
    let { distance } = relation;
    let room = roomIn(put(least, distance));
    for (let i = 0; i < OUTWARD.tries && room < least && relation.words?.distance === ''; i++) {
      distance += Math.max((least - room) * (1 + STRAIT), across * OUTWARD.by);
      room = roomIn(put(least, distance));
    }
    all = put(clamp(room, least, radius), room < least ? relation.distance : distance);
  }
  return { things: all, off };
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
 * counted from, and the other harbours to it. What `known` has the number of is at its point there.
 */
export function harboured(points: readonly MapPoint[], places: readonly Pick<WorldPlace, 'kind' | 'bySea'>[], islands: readonly Island[], known: ReadonlyMap<number, MapPoint> = new Map()): MapPoint[] {
  const settled = points.map((point, i) => known.get(i) ?? point);
  for (const { index, radius } of islands) {
    const on = places.flatMap((place, i) => (farFrom(points[i], points[index]) <= radius ? [{ ...place, i }] : []));
    for (const { i, kind, bySea } of on) {
      if (!bySea || kind === 'spot') continue;
      const [middle, harbour] = [settled[index], settled[i]];
      const out = farFrom(middle, harbour);
      if (out > radius * ON_SHORE.from) continue;
      const others = on.flatMap(other => (other.bySea || farFrom(settled[other.i], harbour) === 0 ? [] : [settled[other.i]]));
      const inland = others.length > 0 ? along([others.reduce((sum, { x }) => sum + x - harbour.x, 0), others.reduce((sum, { y }) => sum + y - harbour.y, 0)]) : { x: 0, y: -1 };
      if (known.has(i === 0 ? index : i)) continue;
      if (i === 0) settled[index] = moved(harbour, inland, radius * ON_SHORE.at);
      else settled[i] = moved(middle, out > 0 ? along([harbour.x - middle.x, harbour.y - middle.y]) : inland, radius * (out > 0 ? 1 : -1) * ON_SHORE.at);
    }
  }
  return settled;
}
