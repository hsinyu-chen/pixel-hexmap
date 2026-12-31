import { JSON_ONLY, allOf, amount, oneOf, text, whole, yesOrNo } from './answer-schema.js';
import { QUARTER_KINDS, type QuarterKind } from './quarter-kinds.js';
import { DIRECTIONS } from './random/world.js';
import { LENGTHS, WATERS } from './world-prompts.js';

/** What to tell a model of each kind of quarter. */
export const QUARTER_SUBJECTS: Readonly<Record<QuarterKind, string>> = {
  fine: 'large houses with room around them, for people with money',
  ordinary: 'homes as anywhere, neither rich nor poor nor old',
  poor: 'small or broken homes, crowded together',
  old: 'narrow streets between old houses',
  shops: 'shops for people with money',
  market: 'stalls and small shops around open squares',
  pleasure: 'where people go to drink, gamble, or see a show',
  works: 'yards, workshops, factories and warehouses more than homes',
  harbour: 'quays where ships of any sort come in, and what they bring',
  station: 'where travellers and goods set off or change by land or rail',
  government: 'the halls and offices of those who rule, judge or police',
  temples: 'places of worship, and those who serve there',
  learning: 'schools, libraries or laboratories',
  military: 'soldiers and what they need, closed to others',
  gardens: 'trees, lawns or ponds, and few houses',
  farms: 'fields and orchards between a few houses',
  ruined: 'burnt, fallen in, or left by nearly all',
};

/** How it is known of what kind a quarter is. */
export const KIND_SOURCES = ['setting', 'guess'] as const;

/** The kinds that the houses of a town outside of its quarters can be of. */
export const REST_KINDS = ['fine', 'ordinary', 'poor', 'old', 'works'] as const satisfies readonly QuarterKind[];

/** How far out in a town something is, in the words of a model. */
export const OUTS = {
  center: 'in the middle of it',
  halfway: 'between the middle and the edge',
  edge: 'at the edge, or along the walls, with the last houses',
  outside: 'past the last houses, or outside of the walls',
} as const;

/** What an area outside of the houses is, in the words of a model. */
export const TOWN_COVERS = {
  fields: 'farmland', grass: 'open grass or graves', woods: 'trees', bare: 'bare or dug up ground', works: 'yards, tanks or machines', ruins: 'what is left of buildings',
} as const;

/** How large such an area is, in the words of a model. */
export const GROUND_SIZES = { small: 'a few houses across', medium: 'as wide as a quarter', large: 'half as wide as the town or more' } as const;

/** What a building or a spot of a town is as a way over water, in the words of a model. */
export const CROSSINGS = {
  none: 'no way over water, as nearly all are; so is one that a bridge or a ferry leads to, one beside it, one that has it only in its name, and a way over what is no water',
  footbridge: 'a bridge over water for people on foot, narrow or light',
  bridge: 'a bridge over water, as they mostly are',
  great_bridge: 'a bridge over water that the setting has as far larger, longer or grander than others',
  ferry: 'a boat that takes people over the water and back, or a landing that is there for nothing else',
} as const;

/** The most of each that are asked for and read. */
export const MOST_IN_TOWN = { quarters: 12, sites: 24, grounds: 6, near: 2, bridges: 50 } as const;

const listed = (subjects: Readonly<Record<string, string>>) => Object.entries(subjects).map(([key, subject]) => `  ${key}: ${subject}`).join('\n');
const oneOfThese = (values: object) => Object.keys(values).join(', ');
const upTo = (maxItems: number, items: object) => ({ type: 'array', items, minItems: 0, maxItems });
const SIDES = Object.keys(DIRECTIONS);

/**
 * What to ask a model for what is in the town `name` of a setting, and where in it. The system message, and the JSON Schema of its answer. The user message is
 * the setting, as for {@link scopePrompt}. `inside` are the names that are known to be in it.
 */
export function townPrompt(name: string, inside: readonly string[] = []): { readonly system: string; readonly schema: object } {
  const thing = { name: text(60), about: text(160), place: text(80), side: oneOf([...SIDES, 'here', 'unsaid']), out: oneOf([...Object.keys(OUTS), 'unsaid']), by: oneOf(WATERS),
    near: upTo(MOST_IN_TOWN.near, allOf({ from: text(60), heading: text(40), direction: oneOf([...SIDES, 'unsaid']), said: text(40), unit: oneOf(Object.keys(LENGTHS)), distance: amount(20000) })) };
  return {
    system: `You read the setting of a story and write down what is in ${name} and where in it, for a program that draws ${name} from above.
The program works out all positions, and makes up what you do not write: streets, houses, walls, and the course of a river.
A thing is on this map where the setting has it in ${name}, or right outside of its last houses, and has a name for it. What is inside of a building, such as a room, is too small for the map. What the setting has in another place, or all over the land, is off it. Each thing is in one of the lists only, and its name is copied letter by letter and never translated.${inside.length > 0 ? `\nSome of what the setting has there: ${inside.join(', ')}.` : ''}
rest: what the houses are like where the setting has no quarter, one of
${listed(Object.fromEntries(REST_KINDS.map(kind => [kind, QUARTER_SUBJECTS[kind]])))}
  unsaid: where it does not say
bridges_said: how many bridges there are in ${name}, or that there is none, in the very words of the setting; empty where it does not say.
bridges: the number in those words; 0 where these are empty.
quarters: the parts that ${name} is divided into, with streets and houses in them. Each has:
- kind: what sort of quarter it is, one of
${listed(QUARTER_SUBJECTS)}
  Every quarter has one. Where the setting does not say, it is the likeliest by its name, by what is in it and by what is beside it.
- kind_from: how that is known, one of
  setting: the setting says what is there or what it is like there
  guess: the setting has the name alone, or only where it is
sites: what is one building or one spot in ${name}. Each has:
- in: the name of the quarter that the setting has it in; empty where it names none.
- large: true where the setting has it as far larger than the houses around, or else false.
- crossing: what the site is itself, one of
${listed(CROSSINGS)}
  Each bridge and each ferry is one site only, by the name that the setting has for it; one without a name is no site.
grounds: what has an area and no houses, right outside of ${name}. Each has:
- cover: what is on it, one of
${listed(TOWN_COVERS)}
- size: one of
${listed(GROUND_SIZES)}
All of quarters, sites and grounds have:
- about: what the setting says of it, in one short sentence in the language of the setting.
- place: where in ${name} it is, in the very words of the setting; empty where the setting does not say.
- side: the side of ${name} in those words, one of ${SIDES.join(', ')}; here where it is right in the middle; unsaid where they name no side.
- out: how far out it is by those words, one of
${listed(OUTS)}
  unsaid: where they do not say
- by: the water that it stands right at itself, by what the setting says of it, one of ${WATERS.join(', ')}. That ${name} is at a water says nothing of what is in it.
- near: only what the setting itself says of the way from another of these things to it; empty where it says nothing of the kind. Each has:
  - from: the name of the other thing, or ${name} for the middle of it.
  - heading: which way that is, in the very words of the setting; empty where it gives no direction.
  - direction: the one in those words, one of ${SIDES.join(', ')}; unsaid where the heading is empty.
  - said: how far that is, in the very words of the setting, with the unit; empty where it gives none.
  - unit: the one in those words, one of ${oneOfThese(LENGTHS)}. Work it out, in m, only where its unit is none of these.
  - distance: the number in those words, not worked out; 0 where it gives none.
${JSON_ONLY}`,
    schema: allOf({
      rest: oneOf([...REST_KINDS, 'unsaid']),
      bridges_said: text(80),
      bridges: whole(0, MOST_IN_TOWN.bridges),
      quarters: upTo(MOST_IN_TOWN.quarters, allOf({ ...thing, kind: oneOf(QUARTER_KINDS), kind_from: oneOf(KIND_SOURCES) })),
      sites: upTo(MOST_IN_TOWN.sites, allOf({ ...thing, in: text(60), large: yesOrNo, crossing: oneOf(Object.keys(CROSSINGS)) })),
      grounds: upTo(MOST_IN_TOWN.grounds, allOf({ ...thing, cover: oneOf(Object.keys(TOWN_COVERS)), size: oneOf(Object.keys(GROUND_SIZES)) })),
    }),
  };
}
