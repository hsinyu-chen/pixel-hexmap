import { eachOnce, headingOf, isKeyOf, isOneOf, listOf, namesOf, textOf } from './answer-values.js';
import { farFrom, type MapPoint } from './hex-layout.js';
import { STYLE_SUBJECTS } from './map-prompts.js';
import { CLIMATES, type ClimateName } from './random/biomes.js';
import { DIRECTIONS, WAYS, type Direction, type World, type WorldPlace, type WorldRiver } from './random/world.js';
import type { MapProblem } from './random/world-problem.js';
import type { StyleId } from './styles.js';
import { clamp, isRecord } from './tile-values.js';
import { BETWEEN, COVERS, HEIGHTS, LENGTHS, MOST, NO_LAND, SCALES, SITES, SIZES, WATERS, coversOf, type ScopedPlace, type WorldScope } from './world-prompts.js';
import { distanceSaid, isDistance } from './world-said.js';
import { FARTHEST, USUAL_OFF, apart, coverOf, guessesOf, harboured, isSamePoint, isWordless, offLand, placed, reachOf, type KnownPoints, type Placed, type Relation, type Spot, type WhereField } from './world-where.js';

const DIRECTION_NAMES = Object.keys(DIRECTIONS) as readonly Direction[];
/** Without the words of the setting for it, and with more than `far` times as far as the map goes, the unit was not meant where the number alone is at least `near` of that. */
const MISREAD = { far: 1.5, near: 0.1 } as const;
/** How far the other way a map goes at least, against its longer side. */
const NARROW = 0.6;
/** Two places that are nearer to each other than this part of how far the map goes lie as good as in one spot of it. */
const ONE_SPOT = 1 / 50;
/** As many things as a map shows apart from each other at least, where the setting has them. */
const LEAST_SHOWN = 3;

/** What a model decided that a map of a setting shows. */
export interface PlannedScope extends WorldScope {
  /** What the people there can build and how they travel, in the words of the model. */
  readonly age: string;
  /** The style that the buildings of that world look most like; null where the model did not say, or named none that there is. */
  readonly style: StyleId | null;
  /** What the setting says of this map that cannot all be true, in sentences with the words of it. */
  readonly contradictions: readonly string[];
  /** The names `inside` a place that the setting does not say the place of: the model put them where they most likely are. */
  readonly guessed: readonly string[];
  /**
   * The names of its lands, places, lakes and rivers, and after them what else the model named as in it, of up to 80 names. The others that are not `inside`
   * a place either were too many for the map, or were left out of the lists; a model takes a family or an order for a place at times.
   */
  readonly named: readonly string[];
}

/** What the setting says of where a thing is. */
export interface Located {
  readonly name: string;
  /** Whether the setting does not say which way it is from what it is placed by, so that it could as well be on another side of that. */
  readonly guess: boolean;
  /** What the setting does not say, and a model or this package made up. */
  readonly guesses: readonly WhereField[];
  /** What it does say, in the words that the model copied. */
  readonly words: Readonly<Partial<Record<WhereField, string>>>;
}

/** What a model wrote of a place. */
export interface PlannedPlace extends ScopedPlace, Located {
  readonly about: string;
}

/** What a setting says of a thing. All lengths are in the unit of the scope. */
interface ToldThing {
  readonly name: string;
  /** From which others it is how far and which way: the first two count. Nothing for the first place. */
  readonly where: readonly Relation[];
}
export interface ToldPlace extends ToldThing {
  /** The land that it is in, by the name of that, or null for none of them; left out where nobody says. It says nothing of where in that it is: that is for `where`. */
  readonly in?: string | null;
  readonly kind: keyof typeof SITES;
  /** The water that it is at. */
  readonly by: typeof WATERS[number];
  readonly about: string;
}
export interface ToldLake extends ToldThing {
  readonly radius: number;
}
export interface ToldLand extends ToldThing {
  /** How far it goes from its middle: a number, or how large it is on this map, which `landRadius` makes a number of. */
  readonly radius: number | keyof typeof SIZES;
  readonly height: keyof typeof HEIGHTS;
  readonly cover: keyof typeof COVERS;
  readonly island: boolean;
  /** What the setting says of it. */
  readonly about: string;
}
/** A river by the names of what it goes through, and of the water it ends in, or `sea` or `edge`. */
export interface ToldRiver {
  readonly name: string;
  readonly through: readonly string[];
  readonly into: string;
}

/** What a setting says of a world, as a model read it, before anything is placed. */
export interface ToldWorld {
  /** All are counted from the first, or from what that is placed by in the end: a land in the middle, say. */
  readonly places: readonly ToldPlace[];
  readonly lands: readonly ToldLand[];
  readonly lakes: readonly ToldLake[];
  readonly rivers: readonly ToldRiver[];
  readonly outside: readonly { readonly name: string; readonly direction: Direction }[];
  /** What was read otherwise than the model wrote it. */
  readonly problems: readonly MapProblem[];
}

/** A world as a model read it out of a setting, in the unit of its scope. */
export interface PlannedWorld {
  readonly world: World;
  /** In the order of the places of the world. */
  readonly places: readonly PlannedPlace[];
  /** In the order of the grounds of the world. */
  readonly lands: readonly Located[];
  /** In the order of the lakes of the world. */
  readonly lakes: readonly Located[];
  /** What lies around the map, and which way one leaves for it. `at` is where it would be, for what was told of like the things on the map and is too far away. */
  readonly outside: readonly { readonly name: string; readonly direction: Direction; readonly at?: MapPoint }[];
  /** What was said of where things are that cannot be so, and the lands with a size that is none or a cover that is not for such a map. What concerns a thing that is not in the scope is left out. */
  readonly problems: readonly MapProblem[];
}

/** What `answer`, the parsed answer of a model asked with `scopePrompt`, says. What cannot be read is as usual; a map without a name has that of its first place. Null without a place on it. */
export function scopeFromAnswer(answer: unknown): PlannedScope | null {
  if (!isRecord(answer)) return null;
  const { map_of, scale, in_it, sea, climate, ways, between, age, style, contradictions } = answer;
  const mapOf = textOf(map_of);
  const { hasTowns, across, unit } = SCALES[isKeyOf(SCALES, scale) ? scale : 'world'];
  const sides = namesOf(sea, DIRECTION_NAMES.length).filter(isOneOf(DIRECTION_NAMES));
  const isOther = (name: string) => name !== '' && name !== mapOf;
  const outside = namesOf(answer['outside'], MOST.outside).filter(isOther);
  const isOnMap = (name: string) => isOther(name) && !outside.includes(name);
  const listed = eachOnce(answer['places'], MOST.places).map(({ name, inside }): ScopedPlace => ({ name: textOf(name), inside: namesOf(inside, MOST.inside) })).filter(({ name }) => name !== '');
  // Where the one that the map is of is listed too, what is inside it is on the map, and the others are beside it unless they were said to be in it.
  // Nothing is in itself: where that was said, it was of something larger.
  const own = listed.find(({ name }) => name === mapOf)?.inside ?? [];
  // A map with whole towns on it can be named after one of them: what is inside that is too small for it, and the others are not beside the map.
  const isTown = hasTowns && ![...listed.map(({ name }) => name), ...['lands', 'lakes', 'rivers'].flatMap(key => namesOf(answer[key], MOST.places))].some(name => name !== mapOf && own.includes(name));
  const within = isTown ? [] : own.filter(isOther);
  const inIt = namesOf(in_it, MOST.within);
  const isPart = (name: string) => within.length === 0 || within.includes(name) || (!inIt.includes(mapOf) && inIt.includes(name));
  const onMap = (key: string, most: number) => namesOf(answer[key], most).filter(isOnMap);
  const [lands, lakes, rivers] = [onMap('lands', MOST.grounds).filter(isPart), onMap('lakes', MOST.waters), onMap('rivers', MOST.waters)];
  const points = listed.filter(({ name }) => isOnMap(name) && isPart(name) && !lands.includes(name));
  const known = new Set([...lands, ...lakes, ...rivers, ...points.flatMap(({ name, inside }) => [name, ...inside])]);
  // A land is no point that things are too small to be shown in.
  const inLands = listed.filter(({ name }) => lands.includes(name)).flatMap(({ inside }) => inside);
  const others = [...new Set([...within, ...inLands])].filter(name => isOnMap(name) && !known.has(name));
  const inLand = [...points, ...others.map((name): ScopedPlace => ({ name, inside: [] }))];
  // Some models name a map after the place in its middle: that has no other place inside it then, and other things around it.
  const isNamedAfterPlace = isTown || ((within.length === 0 || inLand.length === 0) && inLand.length + lands.length + lakes.length + rivers.length > 0);
  const places = isNamedAfterPlace ? [...listed.filter(({ name }) => name === mapOf).map(({ name }): ScopedPlace => ({ name, inside: isTown ? own.filter(isOther) : [] })), ...inLand] : inLand;
  if (places.length === 0) return null;
  const moreListed = [...listOf(answer['places'], MOST.within).map(({ name }) => textOf(name)), ...['lands', 'lakes', 'rivers'].flatMap(key => namesOf(answer[key], MOST.within))];
  return {
    mapOf: mapOf || places[0].name,
    across,
    unit,
    sea: sides.length > 0 ? sides : null,
    climate: isOneOf(Object.keys(CLIMATES) as readonly ClimateName[])(climate) ? climate : 'temperate',
    ways: isOneOf(WAYS)(ways) ? ways : 'tracks',
    between: isKeyOf(BETWEEN, between) && BETWEEN[between].hasTowns === hasTowns ? between : hasTowns ? 'farmland' : 'streets',
    age: textOf(age),
    style: isKeyOf(STYLE_SUBJECTS, style) ? style : null,
    lands,
    places,
    lakes,
    rivers,
    outside,
    contradictions: namesOf(contradictions, MOST.contradictions),
    guessed: namesOf(answer['guessed'], MOST.within).filter(name => places.some(({ inside }) => inside.includes(name))),
    named: [...new Set([...lands, ...places.map(({ name }) => name), ...lakes, ...rivers, ...[...inIt, ...moreListed].filter(name => isOnMap(name) && isPart(name))])],
  };
}

/** Whether `scope` is of one town though the setting tells of something outside of it: ask once more then, for a map of the `world`. How much is outside only that answer shows, as a model names more or less of it here. */
export function isTownOfMore({ across, unit, outside }: WorldScope): boolean {
  return across === SCALES.town.across && unit === SCALES.town.unit && outside.length > 0;
}

/** How far across a map of a building is, or of a town where its places are as near to each other as rooms. */
const BUILDING = 1000;

/**
 * `scope` with a map of one town as large as it has to be for what `answer`, that to `worldPrompt`, says of how far apart things are: of the world where the setting
 * has one of them farther off than such a map goes, and finer where a place would lie in one spot with the first one, as in a school or a station, as long as that
 * leaves enough on it. Nothing is around the halls of a station, which stay one map.
 */
export function fittedScope<T extends WorldScope>(answer: unknown, scope: T): T {
  if (scope.across !== SCALES.town.across || scope.unit !== SCALES.town.unit) return scope;
  if (BETWEEN[scope.between] !== BETWEEN.halls && goesFarther(answer, scope)) return { ...scope, across: SCALES.world.across, unit: SCALES.world.unit, between: 'farmland', askedAcross: scope.across, askedUnit: scope.unit };
  const finer: T = { ...scope, across: BUILDING, askedAcross: scope.across };
  const [now, then] = [scope, finer].map(each => ({ planned: worldFromAnswer(answer, each), across: each.across })).map(({ planned, across }) => planned && shownOn(planned.world, across));
  return now?.isCrowded && then && !then.isCrowded && then.shown >= Math.min(LEAST_SHOWN, now.shown) ? finer : scope;
}

/** Whether something in `answer` is too far off for a map of `scope` by the distances alone that are in the words of the setting. */
function goesFarther(answer: unknown, scope: WorldScope): boolean {
  const told = toldFromAnswer(answer, scope);
  if (!told) return false;
  const asSaid = <T extends ToldThing>(things: readonly T[]) => things.map((thing): T => ({ ...thing, where: thing.where.filter(({ direction, words }) => direction === 'here' || words?.distance) }));
  return worldFromTold({ ...told, places: asSaid(told.places), lands: asSaid(told.lands), lakes: asSaid(told.lakes) }, scope).outside.some(({ at }) => at);
}

/** Whether a place of `world` lies in one spot with the first, and how many things of it lie apart from each other, on a map that goes `across`. What is at the very point of another belongs there. */
function shownOn({ places, grounds = [], lakes = [] }: World, across: number): { readonly isCrowded: boolean; readonly shown: number } {
  const isNear = (one: MapPoint, other: MapPoint) => farFrom(one, other) <= across * ONE_SPOT;
  const apart: MapPoint[] = [];
  for (const { at } of [...places, ...grounds, ...lakes]) if (!apart.some(other => isNear(other, at))) apart.push(at);
  const [{ at: first }] = places;
  return { isCrowded: places.some(({ at }) => !isSamePoint(at, first, across) && isNear(at, first)), shown: apart.length };
}

/** What `answer`, the parsed answer of a model asked with `worldPrompt` for `scope`, describes. What cannot be read is left out; null where that leaves no place. */
export function worldFromAnswer(answer: unknown, scope: WorldScope): PlannedWorld | null {
  const told = toldFromAnswer(answer, scope);
  if (!told) return null;
  const planned = worldFromTold(told, scope);
  return { ...planned, problems: [...told.problems, ...planned.problems] };
}

/** What `answer` says of the things of `scope`, for a player or a game to look through and change before `worldFromTold` places it; null as for `worldFromAnswer`. */
export function toldFromAnswer(answer: unknown, scope: WorldScope): ToldWorld | null {
  if (!isRecord(answer)) return null;
  const { askedUnit = scope.unit, askedAcross = scope.across } = scope;
  if (askedUnit !== scope.unit) {
    const asked: WorldScope = { ...scope, across: askedAcross, unit: askedUnit, askedUnit };
    const told = toldFromAnswer(answer, asked);
    return told && inUnitOf(scope, told, asked);
  }
  const problems: MapProblem[] = [];
  const report = reportOf(scope, problems);
  const given = (key: 'lands' | 'places' | 'lakes' | 'rivers') => eachOnce(answer[key], Math.max(MOST.places, scope[key].length));
  const solid = new Set([...given('lands'), ...given('places'), ...given('lakes')].map(({ name }) => textOf(name)));
  const lands = given('lands').flatMap((land): ToldLand[] => {
    const thing = thingOf('land', land, scope, solid, report);
    return thing && isKeyOf(HEIGHTS, land['height']) && isKeyOf(COVERS, land['cover']) ? [{ ...thing, height: land['height'], cover: land['cover'], island: land['island'] === true, about: textOf(land['land']) }] : [];
  });
  const landSaid = (land: string, place: string): Pick<ToldPlace, 'in'> => (land !== place && lands.some(({ name }) => name === land) ? { in: land } : land === NO_LAND ? { in: null } : {});
  const places = given('places').flatMap((place): ToldPlace[] => {
    const thing = thingOf('place', place, scope, solid, report);
    if (!thing || !isKeyOf(SITES, place['kind'])) return [];
    const { name, where } = thing, into = textOf(place['in']);
    const by = isOneOf(WATERS)(place['by']) ? place['by'] : 'none';
    // What is at no water is not out on any: a ship of the air or among the stars.
    const kind = place['kind'] === 'ship' && by === 'none' ? 'landmark' : place['kind'];
    return [{ name, where, ...landSaid(into, name), kind, by, about: textOf(place['about']) }];
  });
  if (places.length === 0) return null;
  const lakes = given('lakes').map(lake => thingOf('lake', lake, scope, solid, report)).filter(lake => lake !== null);
  const rivers = given('rivers').flatMap((river): ToldRiver[] => {
    const [name, through] = [textOf(river['name']), namesOf(river['through'], MOST.through)];
    return name ? [{ name, through, into: textOf(river['into']) }] : [];
  });
  const outside = listOf(answer['outside'], MOST.outside).flatMap(({ name, direction }) => (textOf(name) && isOneOf(DIRECTION_NAMES)(direction) ? [{ name: textOf(name), direction }] : []));
  const others: Neighbour[] = [...places.map(place => ({ ...place, usual: scope.across * USUAL_OFF })), ...lands.map(land => ({ ...land, usual: landRadius(land.radius, scope.across) })), ...lakes.map(lake => ({ ...lake, usual: 0 }))];
  const whereOf = (thing: ToldThing) => thing.where.filter(relation => !isSaidBack(relation, thing, places[0], others)).map(relation => withDistance(relation, thing, others, lands));
  const placedAnew = <T extends ToldThing>(things: readonly T[]) => things.map((thing): T => ({ ...thing, where: whereOf(thing) }));
  return { places: placedAnew(places), lands: placedAnew(lands), lakes: placedAnew(lakes), rivers, outside, problems };
}

/**
 * `told`, which is of the map that was `asked` for, in the unit of `scope`. What nothing tells the place of is as far off as it would be there, and what is
 * built over in a town is as good as fields beside one.
 */
function inUnitOf(scope: WorldScope, told: ToldWorld, asked: WorldScope): ToldWorld {
  const times = LENGTHS[asked.unit] / LENGTHS[scope.unit];
  const lost = worldFromTold(told, asked).problems.filter(({ code }) => code === 'unconnected');
  const somewhere: Relation = { from: told.places[0].name, direction: null, distance: asked.across * USUAL_OFF, words: { direction: '', distance: '' } };
  const anew = <T extends ToldThing>(of: Placed['of'], things: readonly T[]) => things.map((thing): T => {
    const where = lost.some(problem => 'of' in problem && problem.of === of && problem.name === thing.name) ? [somewhere] : thing.where;
    return { ...thing, where: where.map(relation => ({ ...relation, distance: relation.distance * times })) };
  });
  return {
    ...told,
    places: anew('place', told.places),
    lands: anew('land', told.lands).map(land => ({ ...land, radius: landRadius(land.radius, asked.across) * times, cover: land.cover === 'built' ? 'some_fields' : land.cover })),
    lakes: anew('lake', told.lakes).map(lake => ({ ...lake, radius: lake.radius * times })),
  };
}

/** One that others are placed by, and how far from it a thing on a side of it is where nobody says that: from a lake it is counted from the shore. */
interface Neighbour extends ToldThing {
  readonly usual: number;
}

/**
 * `relation`, where some models write 0 for the distance and the setting has a direction alone, or nothing: as far from a place as is usual, on the shore of a
 * lake, or for a land at the edge of another. What is no land and is on a side of a land is in that. Where no side is told either, a land is the one that the
 * other is in, and what is told of a lake is at it. What else is said of a thing tells better how far it is.
 */
function withDistance(relation: Relation, thing: ToldThing, others: readonly Neighbour[], lands: readonly ToldThing[]): Relation {
  if (relation.direction === 'here' || relation.distance > 0) return relation;
  const other = others.find(({ name, where }) => name === relation.from && where !== thing.where);
  const isLand = (one?: ToldThing) => lands.some(({ where }) => where === one?.where);
  const isIn = isLand(other) !== isLand(thing) && (isLand(other) || relation.direction === null);
  const isAtLake = other?.usual === 0 && relation.direction === null;
  if (!other || thing.where.length > 1 || isIn || isAtLake) return { ...relation, direction: 'here' };
  return { ...relation, distance: other.usual, words: { ...relation.words, distance: '' } };
}

/**
 * Whether some model has a thing `here`, or nowhere, without a word at one that has words for where it is from it. Between the first place, which all is counted from, and what
 * that is placed by, the words alone count. Any other thing keeps what it is said to be at, or nothing would tell where it is.
 */
function isSaidBack(relation: Relation, thing: ToldThing, first: ToldThing, others: readonly ToldThing[]): boolean {
  const isEmpty = (one: Relation) => (one.direction === 'here' || (one.direction === null && one.distance === 0)) && isWordless(one);
  const isBySaid = (one: ToldThing, other: ToldThing) => one.where.some(({ from, direction, words }) => from === other.name && direction !== 'here' && Boolean(words?.direction));
  if (!isEmpty(relation)) return false;
  if (thing.where === first.where) return others.some(other => other.name === relation.from && isBySaid(other, first));
  return thing.where.every(one => isEmpty(one) && one.from === first.name) && first.where[0]?.from === thing.name && isBySaid(first, thing);
}

/**
 * The world of `told`, all of it placed by what is said of it. What a player changes or adds there has no `words`, which are those of the setting: an empty
 * one says that the direction or the distance beside it is only a guess, so leave that in where the player changed the other. `problems` has only names of
 * `scope`, and tells of all of its places, lands, lakes and rivers that are not in `told`.
 *
 * To place it again after a change, `known` has the points that are settled, by the names of the places, lands and lakes. All else is placed from where these
 * are now: "10 km north of it" goes along.
 * - Give the old points of all that is to stay, from the earlier `world` and not rounded, or it may come to lie elsewhere. Of a place, a land and a lake of
 *   one name the first has the point.
 * - All is counted from the first place, or from what that is placed by in the end, so all goes along with it but what has a point.
 * - Where `sea` of the scope is null and the earlier `world` has sides in its `sea`, set it to these. An empty one is for no sea at all, and no islands.
 * - `guess`, `guesses` and `words` tell of the setting, whatever is known. Where that has it otherwise the problem is `not-as-said`:
 *   after a change also for an island and its harbours, which were brought together when they were placed.
 */
export function worldFromTold(told: Omit<ToldWorld, 'problems'>, scope: WorldScope, known: KnownPoints = new Map()): PlannedWorld {
  const problems: MapProblem[] = [];
  const report = reportOf(scope, problems);
  const asked = [...scope.places.map(({ name }) => ({ of: 'place' as const, name })), ...scope.lands.map(name => ({ of: 'land' as const, name })), ...scope.lakes.map(name => ({ of: 'lake' as const, name }))];
  for (const { name, radius } of told.lands) if (typeof radius !== 'number' && !isKeyOf(SIZES, radius)) report({ code: 'unknown-size', of: 'land', name, taken: OTHER_SIZE });
  const covers: readonly string[] = coversOf(scope.between);
  const fits = (cover: string) => covers.includes(cover);
  for (const { name, cover } of told.lands) if (!fits(cover)) report({ code: 'unfit-cover', of: 'land', name, taken: OTHER_COVER });
  const saidGrounds = told.lands.map(({ name, where, radius, height, cover, island }) => ({
    thing: { name, of: 'land' as const, where, radius: radiusOf(landRadius(radius, scope.across), scope) }, island: island && scope.sea?.length !== 0, nature: { height: HEIGHTS[height], ...COVERS[fits(cover) ? cover : OTHER_COVER] },
  }));
  const places = told.places.map(({ name, where, in: into, kind: site, by, about }) => {
    const { kind, walled, size, afloat = false }: Pick<WorldPlace, 'kind' | 'walled' | 'size' | 'afloat'> = SITES[site];
    const [bySea, byLake] = [by === 'sea', by === 'lake'];
    return { name, of: 'place' as const, where, ...(into !== undefined && { in: into }), radius: 0, ...(bySea && scope.sea && { toward: scope.sea }), kind, walled, size, bySea, byLake, afloat: afloat && by !== 'none', onLake: afloat && byLake, about };
  });
  const saidLakes = told.lakes.map(({ name, where, radius }): Placed => ({ name, of: 'lake', where, radius: radiusOf(radius, scope) }));

  // Places first: the most important of them is where the others are counted from.
  const { things: all, off } = offLand([...places, ...saidGrounds.map(({ thing }) => thing), ...saidLakes], saidGrounds.flatMap(({ island }, i) => (island ? [places.length + i] : [])), scope.across);
  const named = new Set(all.map(({ name }) => name));
  for (const { of, name } of asked) {
    if (!named.has(name)) report({ code: 'unplaced', of, name });
    named.add(name);
  }
  const world = { all, places, across: scope.across, islands: saidGrounds.flatMap(({ island, thing: { name } }, i) => (island ? [{ index: places.length + i, radius: all[places.length + i].radius, holds: places.flatMap((place, at) => (place.in === name ? [at] : [])) }] : [])) };
  // Of a place, a land and a lake of one name it is the point of the first, as a river has it.
  const held = new Map([...known].map(([name, at]) => [all.findIndex(thing => thing.name === name), at] as const).filter(([i]) => i >= 0));
  const usual = laidOut(world, held.size > 0 ? () => undefined : report);
  const { spots, isOn, islands, settled } = held.size > 0 ? laidOut(world, report, held, usual) : usual;
  const grounds = saidGrounds.map((ground, i) => ({ ...ground, index: places.length + i, radius: ground.island ? all[places.length + i].radius : reachOf(places.length + i, all, spots, scope.across),
    nature: ground.island ? ground.nature : { ...ground.nature, cover: coverOf(places.length + i, all, spots, settled, isOn) } })).filter(({ index }) => isOn[index]);
  for (const [island, lands] of off) {
    const land = lands.find(i => isOn[i] && isOn[island] && farFrom(settled[island], settled[i]) < reachOf(i, all, spots, scope.across) + all[island].radius);
    if (land !== undefined) report({ code: 'no-strait', of: 'land', name: all[island].name, from: all[land].name });
  }
  const lakes = saidLakes.filter((_, i) => isOn[places.length + saidGrounds.length + i]);
  const beyond = all.flatMap(({ name }, i) => (isOn[i] ? [] : [{ name, direction: sideOf(settled[i], settled[0]), at: settled[i] }]));
  const [things, points] = [all.filter((_, i) => isOn[i]), settled.filter((_, i) => isOn[i])];
  const sites = places.filter((_, i) => isOn[i]);
  // The setting says the same of a thing wherever that is now.
  const located = usual.spots.map((spot, i): Located => locatedAt(all[i].name, spot, all)).filter((_, i) => isOn[i]);
  const ashore = points.filter((_, i) => sites[i]?.bySea && !sites[i].afloat), harbours = ashore.length > 0 ? ashore : points.filter((_, i) => sites[i]?.bySea);
  const sea = scope.sea ?? (harbours.length === 0 ? [] : [openSideOf(harbours, points.filter((_, i) => !sites[i]?.bySea))]);
  const pointOf = new Map(things.map(({ name }, i) => [name, points[i]] as const).reverse());
  const isBeyond = (name: string) => beyond.some(other => other.name === name);
  const listed = listedIn(scope);
  const rivers = told.rivers.flatMap(({ name, through: stops, into }): WorldRiver[] => {
    const onMap = stops.filter(stop => pointOf.has(stop));
    if (onMap.length === 0) return [];
    const missing = stops.filter(stop => !pointOf.has(stop) && !isBeyond(stop));
    for (const stop of new Set(missing.map(stop => (listed.has(stop) ? stop : undefined)))) report({ code: 'unknown-stop', of: 'river', name, ...(stop !== undefined && { stop }) });
    const lake = lakes.some(other => other.name === into) ? [into] : [];
    // The sea can lie beyond the map.
    const end = into === 'sea' && sea.length > 0 ? { into: 'sea' as const } : into === 'sea' || into === 'edge' || isBeyond(into) ? { into: 'edge' as const } : {};
    return [{ name, through: [...onMap, ...lake].map(stop => pointOf.get(stop)!), ...end }];
  });
  for (const name of new Set(scope.rivers)) if (!rivers.some(river => river.name === name)) report({ code: 'unrouted', of: 'river', name });
  const [wide, high] = (['x', 'y'] as const).map(way => Math.max(...points.map(point => point[way])) - Math.min(...points.map(point => point[way])));
  const [longer, shorter] = [scope.across, scope.across * NARROW];
  return {
    world: {
      ...(high > wide ? { width: shorter, height: longer } : { width: longer, height: shorter }),
      sea,
      ways: scope.ways,
      between: scope.between,
      climate: CLIMATES[scope.climate],
      places: sites.map(({ name, kind, walled, size, bySea, byLake, afloat }, i) => ({ name, at: points[i], kind, ...(walled && { walled }), ...(size && { size }), ...(bySea && { bySea }), ...(byLake && { byLake }), ...(afloat && { afloat }) })),
      grounds: grounds.map(({ radius, nature, index }, i) => {
        const island = islands.find(other => other.index === index);
        return { at: points[sites.length + i], ...nature, ...(island ? { island: true, radius: island.radius } : { radius }) };
      }),
      lakes: lakes.map(({ name, radius }, i) => ({ name, radius, at: points[sites.length + grounds.length + i] })),
      rivers,
    },
    places: sites.map(({ name, about }, i) => ({ ...located[i], about, inside: scope.places.find(place => place.name === name)?.inside ?? [] })),
    lands: located.slice(sites.length, sites.length + grounds.length),
    lakes: located.slice(sites.length + grounds.length),
    outside: [...told.outside.filter(({ name }) => !isBeyond(name)), ...beyond],
    problems,
  };
}

/** Where the things of a world are, in the order of all of them. */
interface Layout {
  /** As they are said to be from each other, before any harbour is on the shore of its island. */
  readonly spots: readonly Spot[];
  readonly settled: readonly MapPoint[];
  /** The map does not reach what the setting has too far away. */
  readonly isOn: readonly boolean[];
  readonly islands: ReturnType<typeof apart>;
}

/** Lays out `all`, of which `places` come first. What is at its point of the `usual` layout is counted from as it is there, so that all by it stays too. */
function laidOut({ all, places, islands: said, across }: { readonly all: readonly Placed[]; readonly places: Parameters<typeof harboured>[1]; readonly islands: Parameters<typeof apart>[0]; readonly across: number }, report: (problem: MapProblem) => void, held: ReadonlyMap<number, MapPoint> = new Map(), usual?: Layout): Layout {
  const counted = new Map([...held].map(([i, at]) => [i, usual && isSamePoint(at, usual.settled[i], across) ? usual.spots[i].at : at]));
  const spots = placed(all, across, report, counted, usual?.spots.map(({ at }) => at));
  const points = spots.map(({ at }) => at);
  const isOn = points.map((point, i) => held.has(i) || farFrom(points[0], point) <= across * FARTHEST);
  all.forEach(({ of, name }, i) => {
    const distance = farFrom(points[0], points[i]);
    if (!isOn[i]) report({ code: 'too-far', of, name, times: distance / across, from: all[0].name, direction: sideOf(points[i], points[0]), distance });
  });
  const islands = apart(said.filter(({ index }) => isOn[index]), points);
  return { spots, isOn, islands, settled: harboured(points, places, islands, held) };
}

/** All names that `scope` has. */
function listedIn({ places, lands, lakes, rivers, outside }: WorldScope): ReadonlySet<string> {
  return new Set([...places.flatMap(({ name, inside }) => [name, ...inside]), ...lands, ...lakes, ...rivers, ...outside]);
}

/** Adds to `problems` those of the things of `scope`: a model can write anything for a name. */
function reportOf(scope: WorldScope, problems: MapProblem[]): (problem: MapProblem) => void {
  const listed = listedIn(scope);
  return problem => {
    const { name, from = name, other = name }: { name: string; from?: string; other?: string } = problem;
    if ([name, from, other].every(one => listed.has(one))) problems.push(problem);
  };
}

/** What a size is taken for that is none of `SIZES`, as in a table that was stored or written by hand. */
const OTHER_SIZE = 'medium';
/** What a cover is taken for that the map cannot have, as in a table whose `between` was changed. */
const OTHER_COVER = 'grass';

/** The `radius` of a land in a `ToldWorld` as a number, in the unit of `across`, which is how far the map goes from one side to the other. `worldFromTold` starts from the same; there a land goes around the places that are not in it and farther where one that is in it is, and an island before the next one or the land that it is off. */
export function landRadius(radius: ToldLand['radius'], across: number): number {
  return typeof radius === 'number' ? radius : SIZES[isKeyOf(SIZES, radius) ? radius : OTHER_SIZE] * across;
}

const radiusOf = (radius: number, { across }: WorldScope) => clamp(radius, across / 200, across / 2);

function locatedAt(name: string, spot: Spot, things: readonly Placed[]): Located {
  const guesses = guessesOf(spot, things);
  const wordsOf = (field: WhereField) => (guesses.includes(field) ? undefined : spot.by?.map(({ direction, words }) => (field === 'direction' && direction === null ? '' : words?.[field])).find(Boolean));
  const [direction, distance] = [wordsOf('direction'), wordsOf('distance')];
  return { name, guess: guesses.includes('direction'), guesses, words: { ...(direction && { direction }), ...(distance && { distance }) } };
}

/** The direction that goes the nearest from `from` to `point`. */
function sideOf(point: MapPoint, from: MapPoint): Direction {
  const way = { x: point.x - from.x, y: point.y - from.y };
  return DIRECTION_NAMES.reduce((best, side) => (outOn(side, way) > outOn(best, way) + 1e-6 ? side : best));
}

/** How far out `point` is toward `side`. */
function outOn(side: Direction, { x, y }: MapPoint): number {
  const [toX, toY] = DIRECTIONS[side];
  return (x * toX + y * toY) / Math.sqrt(toX * toX + toY * toY);
}

/** The side that `harbours` lie the farthest out on past all `others`. */
function openSideOf(harbours: readonly MapPoint[], others: readonly MapPoint[]): Direction {
  const outBy = (side: Direction) => {
    const farOut = (point: MapPoint) => outOn(side, point);
    return Math.min(...harbours.map(farOut)) - (others.length > 0 ? Math.max(...others.map(farOut)) : 0);
  };
  return DIRECTION_NAMES.reduce((best, side) => (outBy(side) > outBy(best) + 1e-6 ? side : best));
}

function thingOf(of: Placed['of'], { name: named, where, radius }: Record<string, unknown>, scope: WorldScope, solid: ReadonlySet<string>, report: (problem: MapProblem) => void): ToldLake | null {
  const name = textOf(named);
  if (!name) return null;
  const known = listOf(where, MOST.relations).filter(({ from }) => solid.has(textOf(from)));
  return { name, where: oneOfEach(known).flatMap(relation => relationOf({ of, name }, relation, scope, report)), radius: radiusOf(typeof radius === 'number' ? radius : scope.across / 10, scope) };
}

/** One of `relations` for each thing that they are from: the first of those that have the most words of the setting, those for a direction before all. */
function oneOfEach(relations: readonly Record<string, unknown>[]): Record<string, unknown>[] {
  const wordsIn = ({ heading, said, distance }: Record<string, unknown>) => (isDistance(distance) ? (headingOf(heading) ? 2 : 0) + (textOf(said) ? 1 : 0) : -1);
  return relations.filter((relation, _, all) => {
    const same = all.filter(({ from }) => textOf(from) === textOf(relation['from']));
    return relation === same.reduce((best, other) => (wordsIn(other) > wordsIn(best) ? other : best));
  });
}

function relationOf(thing: Pick<Placed, 'of' | 'name'>, { from, heading, direction, said, distance: written, unit }: Record<string, unknown>, { across, askedAcross = across, unit: own }: WorldScope, report: (problem: MapProblem) => void): Relation[] {
  if (!isDistance(written)) return [];
  const known = isKeyOf(LENGTHS, unit) ? unit : own;
  const distance = known === unit ? distanceSaid(written, known, textOf(said)) : written;
  const far = known === unit ? distance * LENGTHS[known] / LENGTHS[own] : distance;
  const isMisread = !textOf(said) && far > askedAcross * MISREAD.far && distance <= askedAcross && distance >= askedAcross * MISREAD.near;
  if (isMisread) report({ code: 'misread', ...thing, from: textOf(from), distance, unit: known, taken: own });
  // What the setting has at a distance is not right there: some models write `here` where it has no direction.
  const isAside = isOneOf(DIRECTION_NAMES)(direction) && headingOf(heading) !== '' && !textOf(said);
  // "In the middle of it" is no direction either, and is there all the same: only without a word is 0 what a model writes where it knows nothing.
  const isUntold = direction === 'unsaid' && /^(none|unsaid)?$/i.test(textOf(heading)) && !textOf(said);
  const isHere = (distance === 0 && !isAside && !isUntold) || (direction === 'here' && !textOf(said));
  return [{ from: textOf(from), direction: isHere ? 'here' : isOneOf(DIRECTION_NAMES)(direction) ? direction : null, distance: isMisread ? distance : far, words: { ...(heading !== undefined && { direction: headingOf(heading) }), ...(said !== undefined && { distance: textOf(said) }) } }];
}
