import { JSON_ONLY, allOf, amount, oneOf, text, wholeFrom, yesOrNo } from './answer-schema.js';
import { STYLE_SUBJECTS } from './map-prompts.js';
import { CLIMATES, type ClimateName } from './random/biomes.js';
import { DIRECTIONS, type Between, type Ways, type WorldGround, type WorldPlace } from './random/world.js';

type Nature = Omit<WorldGround, 'at' | 'radius' | 'height'>;

/** How high the land is, in the words of a model. */
export const HEIGHTS = { flat: 0.25, rolling: 0.5, hills: 0.78, mountains: 0.95 } as const;

/** What covers the land, in the words of a model, and what the land is like there. `built` is streets, yards or floors, as all around it; see `coversOf`. */
export const COVERS = {
  grass: { moisture: 0.42, temperature: 0.5 },
  some_fields: { moisture: 0.45, temperature: 0.5, fields: 0.5 },
  mostly_fields: { moisture: 0.45, temperature: 0.5, fields: 0.95 },
  forest: { moisture: 0.72, temperature: 0.5 },
  swamp: { moisture: 0.95, temperature: 0.6 },
  desert: { moisture: 0.12, temperature: 0.85 },
  bare_rock: { moisture: 0.06, temperature: 0.42 },
  snow: { moisture: 0.5, temperature: 0.08 },
  built: {},
} as const satisfies Readonly<Record<string, Nature>>;

/** How large a land is, and how far it goes from its middle as a part of how far the map goes across. */
export const SIZES = { small: 0.05, medium: 0.12, large: 0.2 } as const;

/** What a place is to a model, what that is on a map, and what to tell the model of it. */
export const SITES = {
  walled_city: { kind: 'city', walled: true, subject: 'a large town with a wall around it' },
  city: { kind: 'city', walled: false, subject: 'a large town' },
  town: { kind: 'town', walled: false, subject: 'a small town' },
  village: { kind: 'village', walled: false, subject: 'a few houses among fields' },
  castle: { kind: 'castle', walled: false, subject: 'a castle, a fort or another stronghold on its own' },
  manor: { kind: 'manor', walled: false, subject: 'one large house to live in, with its grounds, on its own' },
  large_building: { kind: 'castle', walled: false, subject: 'any other large building, or a few together, on its own' },
  pass: { kind: 'pass', walled: false, subject: 'a way through mountains' },
  footbridge: { kind: 'bridge', size: 'small', walled: false, subject: 'a bridge over a river for people on foot, narrow or light' },
  bridge: { kind: 'bridge', size: 'normal', walled: false, subject: 'a bridge over a river, as they mostly are' },
  great_bridge: { kind: 'bridge', size: 'large', walled: false, subject: 'a bridge over a river that the setting has as far larger, longer or grander than others' },
  ferry: { kind: 'spot', walled: false, subject: 'where a boat takes people over a river and back' },
  ship: { kind: 'spot', afloat: true, walled: false, subject: 'a ship, a boat or a raft that is out on the water, and not one that lies in a harbour' },
  landmark: { kind: 'spot', walled: false, subject: 'any other spot with a name and no buildings' },
} as const satisfies Readonly<Record<string, Pick<WorldPlace, 'kind' | 'size' | 'afloat'> & { readonly walled: boolean; readonly subject: string }>>;

/** How many kilometres each of the lengths is that a setting is written in. */
export const LENGTHS = { m: 0.001, km: 1, miles: 1.6, li: 0.5, leagues: 5, minutes_on_foot: 0.08, hours_on_foot: 4.5, days_on_foot: 30, days_by_carriage: 40, days_on_horseback: 50, hours_by_car: 70, days_by_ship: 150 } as const;

const CLIMATE_SUBJECTS: Readonly<Record<ClimateName, string>> = {
  temperate: 'warm and cold seasons',
  arctic: 'cold all year',
  desert: 'hot and dry',
  tropical: 'hot and wet',
  swampy: 'hot, wet and low, with standing water',
  alpine: 'high up and cool',
};

/** What a map can be of, in the words of a model, and how far across it goes at first. `hasTowns` is for one with whole towns on it. */
export const SCALES = {
  world: { hasTowns: true, across: 800, unit: 'km', subject: 'a world, a country, a region: it has more than one town in it, or lands to go to' },
  town: { hasTowns: false, across: 5000, unit: 'm', subject: 'one town, village, school, castle, base or ship, with what is right around it' },
} as const satisfies Readonly<Record<string, Pick<WorldScope, 'across' | 'unit'> & { readonly hasTowns: boolean; readonly subject: string }>>;

export type ScaleName = keyof typeof SCALES;

/** What a map of each scale is of where nobody says it, in the words of a model. */
const MAP_OF: Readonly<Record<ScaleName, string>> = {
  world: 'the name of the smallest one in the setting that has more than one town or land in it, and all the places the story plays in or can go to',
  town: 'the name of the one that the story plays in now',
};

/** What is between the places of a map that a setting has no names for, in the words of a model, and whether that is on a map with whole towns on it. */
export const BETWEEN = {
  farmland: { hasTowns: true, subject: 'farms and villages' },
  wilderness: { hasTowns: true, subject: 'land that nobody lives on' },
  streets: { hasTowns: false, subject: 'streets with houses on them, as inside a town' },
  yards: { hasTowns: false, subject: 'yards, gardens and open ground, as around a school or a castle' },
  halls: { hasTowns: false, subject: 'halls, cabins and corridors, as in a station, a ship or under the ground' },
} as const satisfies Readonly<Record<Between, { readonly hasTowns: boolean; readonly subject: string }>>;

/** What can cover a land of a world, by what that has between its places: only what people made all of is built over. */
export function coversOf(between: Between): readonly (keyof typeof COVERS)[] {
  const all = Object.keys(COVERS) as (keyof typeof COVERS)[];
  return BETWEEN[between].hasTowns ? all.filter(cover => cover !== 'built') : all;
}

const WAY_SUBJECTS: Readonly<Record<Ways, string>> = {
  none: 'nobody goes from place to place over land',
  tracks: 'trodden earth',
  paved_near_cities: 'trodden earth, paved for a few hours around the large towns',
  paved: 'paved from place to place: the great roads of an empire, and the roads and paths of an age of cars',
};

/** The styles a map can be drawn in, and what a model says where a setting tells of none. */
const STYLES_SAID = { ...STYLE_SUBJECTS, unsaid: 'nothing in the setting tells what world it is' } as const;

/** The most of each that are asked for and read. */
export const MOST = { grounds: 14, places: 40, waters: 8, outside: 8, within: 80, inside: 30, relations: 2, through: 6, contradictions: 5 } as const;

const listed = (subjects: Readonly<Record<string, string>>) => Object.entries(subjects).map(([key, subject]) => `  ${key}: ${subject}`).join('\n');
const subjectsOf = (all: Readonly<Record<string, { readonly subject: string }>>) => Object.fromEntries(Object.entries(all).map(([key, { subject }]) => [key, subject]));
/** Many servers do not show a model the schema: a value that is not in the prompt is one it does not know of. */
const oneOfThese = (values: object) => Object.keys(values).join(', ');
const upTo = (maxItems: number, items: object, minItems = 0) => ({ type: 'array', items, minItems, maxItems });
const SIDES = Object.keys(DIRECTIONS);
/** What water a place can be at, in the words of a model. */
export const WATERS = ['sea', 'river', 'lake', 'none'] as const;
/** What a model has for the land of a place that is in none of them. */
export const NO_LAND = 'none';
const named = (names: readonly string[]) => names.join(', ') || 'none';

/** A place on a map, and what the map does not show of it. */
export interface ScopedPlace {
  readonly name: string;
  /** The names of what the setting has in it. */
  readonly inside: readonly string[];
}

/** What a map of a setting shows, and what the world there is like as a whole. */
export interface WorldScope {
  /** Its name in the setting. */
  readonly mapOf: string;
  /** How far it is from one side to the other. */
  readonly across: number;
  /** How far across a model was told that it goes, where `fittedScope` has made it another size since. */
  readonly askedAcross?: number;
  readonly unit: 'km' | 'm';
  /** The unit that a model was told the map has, where that is another. To ask once more, take the scope without it, and without `askedAcross`. */
  readonly askedUnit?: 'km' | 'm';
  /** The sides the sea is on; null where nobody said, and then it is where the places by the sea have it. */
  readonly sea: readonly (keyof typeof DIRECTIONS)[] | null;
  readonly climate: ClimateName;
  readonly ways: Ways;
  /** What lies between its places. */
  readonly between: Between;
  /** The names of all that is on the map: its lands, what stands on it, its lakes and its rivers. */
  readonly lands: readonly string[];
  readonly places: readonly ScopedPlace[];
  readonly lakes: readonly string[];
  readonly rivers: readonly string[];
  /** The names of what lies around the map. */
  readonly outside: readonly string[];
}

/**
 * What to ask a model first for the map of a setting: what the map shows and by what rules. The system message, and the JSON Schema of its answer. The
 * user message is the setting. A long one can go first there, with the text of the system message after it: some models think before they answer only then.
 * `of` is what the map is to show; without it that is the world that the story goes through or the one town that it stays in, by `scale`, or else as the
 * model picks.
 */
export function scopePrompt(of?: string, scale?: ScaleName): { readonly system: string; readonly schema: object } {
  const it = of ?? 'map_of';
  return {
    system: `You read the setting of a story and list what one map of it shows, for a program that draws the map.
Places lie inside each other: each has smaller ones in it, and is itself in a larger one. This map shows one of them${of === undefined ? '' : `, ${of}`}: the parts that it is divided into, and what is in these as points. What is inside such a point is too small for this map, however much the setting tells of it, and what is not in ${it} is off it.
scale: ${scale !== undefined ? `${scale}, which is ${SCALES[scale].subject}` : `${of === undefined ? 'what the story needs a map of: town only where all of it stays in one, and world also where it begins in a small place and has not left that yet. One of' : `what ${it} is, one of`}
${listed(subjectsOf(SCALES))}`}
map_of: ${of ?? `${scale === undefined ? 'the name of that: of the smallest one in the setting that all the places the story plays in, or can go to, are in' : MAP_OF[scale]}.`}
in_it: the names of all that the setting has in ${it}, copied letter by letter. List the parts, the places and the waters of ${it} first, then what is in those. Look through all of the setting for them: some places are described nowhere, and are named only where it tells of a person, of something that happened or of another place. What is beside ${it} or farther off is not in it.
plan: two or three short sentences: what ${it} is, how large that is, and what the map shows of it.
climate: of most of it, one of
${listed(CLIMATE_SUBJECTS)}
age: in one sentence, what the people there can build and how they travel.
style: what the buildings of that world look like, the nearest of
${listed(STYLES_SAID)}
ways: what the roads between its places are in that age, one of
${listed(WAY_SUBJECTS)}
between: what is between its places where the setting has no name for it, one of
${listed(subjectsOf(BETWEEN))}
Then the names in the setting, each in one of these lists only, copied letter by letter and never translated. A list with nothing in it is empty.
outside: what is not in ${it}: what that is itself in, and what lies beside it or farther off.
lands: what has an area in ${it}: the domains, provinces or quarters it is divided into, a wood, a plain, a range of mountains. On a map with towns on it no town and no village is a land: each of them is one of the places, and this list is empty where the setting has nothing else.
places: what is a point in ${it}, in all of its lands: a town, a village, a building on its own, a pass, a monument. First the one that the protagonist is in, which is their town where they are in one, then those of which the setting tells where they are, then the others; of each of these the most important first. inside: the names of what the setting has in it: its quarters, its buildings, its rooms. On a map with towns on it, a street, a shop, an inn, an office or whatever else one finds in a town is inside of its town, and where the setting does not say of which, of the one that it most likely is in. It is a place of its own only where the setting has it out in the land.
guessed: of what you have put inside of a town or a village, the names of which the setting does not say which one that is.
lakes, rivers: the waters of ${it}.
sea: the sides of ${it} that the setting says the sea is on, of ${SIDES.join(', ')}.
contradictions: what the setting says of places or ways on this map that cannot all be true, each in one sentence in the language of the setting.
${JSON_ONLY}`,
    schema: allOf({
      scale: oneOf(scale === undefined ? Object.keys(SCALES) : [scale]),
      map_of: of === undefined ? text(80) : oneOf([of]),
      in_it: upTo(MOST.within, text(60)),
      plan: text(500),
      climate: oneOf(Object.keys(CLIMATES)),
      age: text(300),
      style: oneOf(Object.keys(STYLES_SAID)),
      ways: oneOf(Object.keys(WAY_SUBJECTS)),
      between: oneOf(Object.keys(BETWEEN)),
      outside: upTo(MOST.outside, text(60)),
      lands: upTo(MOST.grounds, text(60)),
      places: upTo(MOST.places, allOf({ name: text(60), inside: upTo(MOST.inside, text(60)) }), 1),
      guessed: upTo(MOST.within, text(60)),
      lakes: upTo(MOST.waters, text(60)),
      rivers: upTo(MOST.waters, text(60)),
      sea: upTo(SIDES.length, oneOf(SIDES)),
      contradictions: upTo(MOST.contradictions, text(200)),
    }),
  };
}

/** What to ask a model next: what lies where on the map of `scope`, which has a place at least. The user message is the setting again, as for {@link scopePrompt}. */
export function worldPrompt({ mapOf, across, unit, between, lands, places, lakes, rivers, outside }: WorldScope): { readonly system: string; readonly schema: object } {
  if (places.length === 0) throw new Error('`places` is []; it takes at least one.');
  const sites = places.map(({ name }) => name);
  const solid = [...new Set([...sites, ...lands, ...lakes])];
  /** One for each of `names`. Servers turn down an `enum` without a value. */
  const each = (names: readonly string[], properties: Readonly<Record<string, object>>) => upTo(names.length, allOf({ name: names.length > 0 ? oneOf([...new Set(names)]) : text(60), ...properties }), names.length);
  // `heading` and `said` before what is in them: a model that has not copied the words yet writes a direction that nobody gave, or a number that goes with one unit after the name of another.
  const where = upTo(MOST.relations, allOf({ from: oneOf(solid), heading: text(40), direction: oneOf([...SIDES, 'here', 'unsaid']), said: text(40), unit: oneOf(Object.keys(LENGTHS)), distance: amount(20000) }), 1);
  return {
    system: `You read the setting of a story and write down what lies where on a map of ${mapOf}, for a program that draws the map. It is about ${across} ${unit} across.
The program works out all positions, and makes up what you do not write: coasts, hills, woods, villages, and the course of rivers and roads.
lands: ${named(lands)}. Each has:
- land: what the setting says the land there is like and what grows on it, in a few of its own words.
- island: true where the sea is all around it, or else false.
- radius: how far it goes from its middle, in ${unit}: where the setting does not say, what is usual, and an island ends before the next land.
- height: what most of it is like by that, one of ${oneOfThese(HEIGHTS)}.
- cover: what is on most of it by that, one of ${coversOf(between).join(', ')}.
places: ${named(sites)}. Each has:
- kind: one of
${listed(subjectsOf(SITES))}
- about: what the setting says of it, in one short sentence in the language of the setting.
${lands.length > 0 ? `- in: the land that it is in, one of those above, or ${NO_LAND}. The capital of a land is in it, and so is all that the setting counts to that land. In none is what it counts to no land, or to a people or a realm that is not above, and what it has only near a land or on the way there.\n` : ''}- by: the water that the setting has it at, one of ${WATERS.join(', ')}.
lakes: ${named(lakes)}. Each has its radius in ${unit}.
rivers: ${named(rivers)}. Each has:
- through: the lands and places that it passes, from its spring on.
- into: the lake or river that it ends in, or sea, or edge where it leaves the map.
where, of all but rivers: how the setting places it:
- from: which other of them that is from. One is enough; a second one only where the setting has it from another of them too.
- heading: which way that is, in the very words of the setting; empty where it gives no direction.
- direction: the one in those words, one of ${SIDES.join(', ')}; here where it is right there, or in it; unsaid where the heading is empty.
- said: how far that is, in the very words of the setting, with the unit; empty where it gives none.
- unit: the one in those words, one of ${oneOfThese(LENGTHS)}. Where it has both a length and a time, take the length. Work it out, in km, only where its unit is none of these.
- distance: the number in those words, not worked out; half a day is 0.5. Where it gives none, what is usual.
${sites[0]} is where the others are counted from: its where is its own name, no heading, here, nothing said, ${unit}, 0.
outside: ${named(outside)}. Each has the direction in which one leaves the map for it, or unsaid.
${JSON_ONLY}`,
    schema: allOf({
      lands: each(lands, { land: text(100), where, island: yesOrNo, radius: wholeFrom(1), height: oneOf(Object.keys(HEIGHTS)), cover: oneOf(coversOf(between)) }),
      places: each(sites, { kind: oneOf(Object.keys(SITES)), about: text(160), ...(lands.length > 0 && { in: oneOf([...new Set([...lands, NO_LAND])]) }), where, by: oneOf(WATERS) }),
      lakes: each(lakes, { where, radius: wholeFrom(1) }),
      rivers: each(rivers, { through: upTo(MOST.through, oneOf(solid), 1), into: oneOf([...new Set([...lakes, ...rivers, 'sea', 'edge'])]) }),
      outside: each(outside, { direction: oneOf([...SIDES, 'unsaid']) }),
    }),
  };
}
